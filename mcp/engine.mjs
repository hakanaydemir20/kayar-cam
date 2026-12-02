// Kayar CAM motor çekirdeği (DOM'suz). Yalnız mevcut src/ giriş noktalarını çağırır; geometri/post hesabı yapmaz.
// Bkz. docs/YAPAY_ZEKA_ASISTANI.md §2.4, §3.1.
import { readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { newProject, runPipeline, simulateText, saveProject as saveText, loadProject, clone } from '../src/project.js';
import { examplePart } from '../src/part/part.js';
import { splitChannels } from '../src/post/ncFiles.js';
import { OP_TYPES } from '../src/ops/generators.js';
import { toolNo } from '../src/tools/toolLibrary.js';

export class EngineError extends Error {
  constructor(code, msg) { super(msg); this.code = code; }
}

export function openProject(path) {
  let text;
  try { text = readFileSync(path, 'utf8'); } catch { throw new EngineError('DOSYA_YOK', `Proje dosyası okunamadı: ${path}`); }
  try { return loadProject(text); } catch (e) { throw new EngineError('GECERSIZ_PROJE', `Proje dosyası geçersiz: ${e.message}`); }
}

export function saveProject(project, path) {
  const tmp = path + '.' + randomUUID() + '.tmp';
  try {
    writeFileSync(tmp, saveText(project), { encoding: 'utf8', flag: 'wx' });
    renameSync(tmp, path);
  } catch (error) {
    throw new EngineError('DOSYA_YAZILAMADI', `Proje atomik olarak kaydedilemedi: ${error.code || error.message}`);
  } finally {
    rmSync(tmp, { force: true });
  }
}

// STEP ağı değişmez; JSON kopyası typed array'leri düz nesneye dönüştürür.
export function copyProject(project) {
  const { mesh } = project.part;
  if (!mesh) return clone(project);
  const copy = clone({ ...project, part: { ...project.part, mesh: null } });
  copy.part.mesh = mesh;
  return copy;
}

export function newFromExample() {
  return newProject(examplePart());
}

/** runPipeline + kanal dosyaları. Girdi projesi pipeline içinde (syncBladeRef) dokunulabileceğinden kopyada çalışılır. */
export function pipeline(project) {
  const p = copyProject(project);
  const manual = p.manualGcode;
  const r = manual == null ? runPipeline(p) : (() => {
    const sim = simulateText(p, manual);
    return { sim, errors: sim.errors, warnings: sim.warnings, posted: { text: manual } };
  })();
  const files = r.posted ? splitChannels(r.posted.text, p.post, p.part.name) : [];
  const fileOf = (n) => files.find((f, i) => i === n - 1)?.text ?? '';
  return {
    errors: r.errors, warnings: r.warnings,
    text: r.posted?.text ?? '', files,
    p1: fileOf(1), p2: fileOf(2),
    sim: r.sim,
    cycleTime: r.sim ? Math.max(0, ...r.sim.paths.map(x => x.totalTime || 0)) : null,
  };
}

const num = (v) => (typeof v === 'number' && isFinite(v) ? Math.round(v * 1000) / 1000 : v);

/** §3.1 get_project şekli; mesh ve büyük diziler çıkarılır. */
export function summarize(project, { rev = 0, pendingProposals = [], detail = 'summary' } = {}) {
  const P = project.part || {};
  const out = {
    rev,
    name: project.name,
    stock: { barDia: project.stock?.barDia, faceStock: project.stock?.faceStock, maxRpm: project.stock?.maxRpm, material: project.stock?.material ?? null },
    zero: project.zero,
    part: {
      source: P.source, length: num(P.length), maxDia: num(P.maxDia),
      features: (P.features || []).map(f => ({ ...f })),
    },
    tools: (project.tools || []).map(t => ({ id: t.id, num: t.num, toolNo: toolNo(t), name: t.name, unit: t.unit, type: t.type, dia: t.dia || undefined, live: t.live || undefined })),
    ops: (project.ops || []).map(o => ({ id: o.id, type: o.type, name: o.name, channel: o.channel ?? OP_TYPES[o.type]?.channel, toolId: o.toolId ?? null, enabled: o.enabled !== false, params: o.params })),
    post: { dialect: project.post?.dialect === 'kayar' ? 'kayar' : 'star' },
    pendingProposals,
  };
  if (detail === 'full') {
    out.part.profile = P.profile;
    out.part.rows = P.rows ?? null;
  }
  return out;
}
