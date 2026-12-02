// Worker altyapısı: ilerleme kancası, simültane freze geometri önbelleği, istemcinin senkron yedeği.
import { describe, it, expect, beforeAll, afterEach } from 'vitest';
import fs from 'fs';
import { createRequire } from 'module';
import { readStep } from '../src/cad/stepImport.js';
import { partFromModel, toPart } from '../src/cad/featureRecog.js';
import { newProject, runPipeline } from '../src/project.js';
import { makeOp } from '../src/ops/program.js';
import { GEN } from '../src/ops/generators.js';
import { buildContext } from '../src/ops/context.js';
import { Prog } from '../src/toolpath/ir.js';
import { StockSim } from '../src/sim/stockSim.js';
import { suggestBar } from '../src/part/part.js';
import { simMillCacheClear, simMillCacheGet, simMillCachePut, simMillGeomKey } from '../src/ops/simMill.js';
import { setProgressHook } from '../src/util/progress.js';
import { runJob, setForceSync, cloneSafe } from '../src/workers/computeClient.js';
import { runJobSync } from '../src/workers/jobs.js';
import { newStarProject } from './helpers.js';

const require = createRequire(import.meta.url);
let model;
beforeAll(async () => {
  const occt = await require('occt-import-js')();
  model = readStep(occt, new Uint8Array(fs.readFileSync('tests/fixtures/altigen_pim.step')));
}, 60000);
afterEach(() => { setProgressHook(null); simMillCacheClear(); });

function flatFaces(part) {
  const m = part.mesh, A = part.fixture.A, N = m.normals, I = m.indices, info = {};
  for (let t = 0; t < I.length / 3; t++) {
    const f = m.faceOf[t], k = I[3 * t] * 3, n = [N[k], N[k + 1], N[k + 2]];
    const d = info[f] ||= { a: 0, v: 0, n0: n };
    d.a = Math.max(d.a, Math.abs(n[0] * A[0] + n[1] * A[1] + n[2] * A[2]));
    d.v = Math.max(d.v, Math.hypot(n[0] - d.n0[0], n[1] - d.n0[1], n[2] - d.n0[2]));
  }
  return Object.entries(info).filter(([, d]) => d.a < 0.1 && d.v < 0.02).map(([f]) => +f);
}
function simProject(strategy = 'parallelZ') {
  const { part } = partFromModel(model);
  part.mesh = model;
  const p = newProject(part);
  p.stock.barDia = suggestBar(part.maxDia) || 20;
  for (const o of p.ops) if (o.type === 'polygonMill') o.enabled = false;
  const em = p.tools.find(t => t.type === 'endmill' && t.unit === 'cross');
  const op = makeOp('simMill', em.id, { faceIds: flatFaces(part), strategy, ap: 1, stockLeave: 0.02 });
  p.ops.splice(p.ops.findIndex(o => o.type === 'cutoff'), 0, op);
  return { p, op, tool: em };
}
const gen = (p, op, tool) => { const prog = new Prog(1); GEN.simMill(prog, buildContext(p), op, tool); return prog.items; };
const increasing = (fr) => fr.every((f, i) => i === 0 || f >= fr[i - 1]);

describe('ilerleme kancası', () => {
  it('genSimMill: artan oranlar, 1 ile biter', () => {
    const { p, op, tool } = simProject();
    const fr = [], labels = new Set();
    setProgressHook((f, l) => { fr.push(f); labels.add(l); }, 0);
    gen(p, op, tool);
    expect(fr.length).toBeGreaterThan(3);
    expect(increasing(fr)).toBe(true);
    expect(fr[fr.length - 1]).toBe(1);
    expect(fr.every(f => f >= 0 && f <= 1)).toBe(true);
    expect([...labels].some(l => /Yükseklik/.test(l))).toBe(true);
  });
  it('StockSim.runAll: artan oranlar, 1 ile biter (örtüşen çevrim ön koşusu dahil)', () => {
    const p = newStarProject();
    const r = runPipeline(p);
    const fr = [];
    setProgressHook((f) => fr.push(f), 0);
    new StockSim(p, r.sim).runAll();
    expect(fr.length).toBeGreaterThan(3);
    expect(increasing(fr)).toBe(true);
    expect(fr[fr.length - 1]).toBe(1);
  });
});

describe('simültane freze önbelleği', () => {
  it('önbellekten gelen takım yolu doğrudan üretimle aynı', () => {
    const { p, op, tool } = simProject('circC');
    simMillCacheClear();
    const direct = gen(p, op, tool);
    const key = simMillGeomKey(p.part, op.params, tool);
    const geom = simMillCacheGet(key);
    expect(geom).toBeTruthy();
    // worker'dan gelmiş gibi: yapısal kopya önbelleğe konur, yeni hesap yapılmaz
    simMillCacheClear();
    simMillCachePut(key, structuredClone(geom));
    const fr = [];
    setProgressHook((f, l) => fr.push(l), 0);
    const cached = gen(p, op, tool);
    expect(cached).toEqual(direct);
    expect(fr.some(l => /önbellek/.test(l))).toBe(true);
    expect(fr.some(l => /Yükseklik/.test(l))).toBe(false);
  });
  it('simMillAnalyze işi + runPipeline: aynı NC, ikinci hesap yok', () => {
    const { p, op, tool } = simProject('parallelZ');
    simMillCacheClear();
    const plain = runPipeline(p).posted.text;
    simMillCacheClear();
    const { result } = runJobSync('simMillAnalyze', structuredClone(cloneSafe({ project: p, params: op.params, tool })));
    expect(result.moves).toBeGreaterThan(0);
    expect(result.region).toBeTruthy();
    simMillCacheClear();
    simMillCachePut(result.geom.key, result.geom);
    const labels = [];
    setProgressHook((f, l) => labels.push(l), 0);
    expect(runPipeline(p).posted.text).toBe(plain);
    expect(labels.some(l => /Yükseklik/.test(l))).toBe(false);
  });
  it('parametre değişince anahtar değişir', () => {
    const { p, op, tool } = simProject();
    const k1 = simMillGeomKey(p.part, op.params, tool);
    expect(simMillGeomKey(p.part, { ...op.params, stepover: 0.4 }, tool)).not.toBe(k1);
    expect(simMillGeomKey(p.part, { ...op.params, faceIds: op.params.faceIds.slice(1) }, tool)).not.toBe(k1);
    expect(simMillGeomKey(p.part, { ...op.params, ap: 2 }, tool)).toBe(k1);   // kat derinliği geometri aşamasını etkilemez
  });
});

describe('computeClient senkron yedek', () => {
  it('Worker yokken işi çalıştırır, ilerleme verir', async () => {
    setForceSync(true);
    const p = newStarProject();
    const r = runPipeline(p);
    const fr = [];
    const res = await runJob('stockRunAll:Doğrulama (Verify)', { project: p, sim: r.sim, opts: {}, verify: true }, (f) => fr.push(f));
    const ref = new StockSim(p, r.sim).runAll();
    expect(Array.from(res.stock.r)).toEqual(Array.from(ref.stock.r));
    expect(res.collisions.length).toBe(ref.collisions.length);
    expect(res.c).toBeTruthy();
    expect(fr[fr.length - 1]).toBe(1);
    setForceSync(false);
  });
  it('cloneSafe fonksiyon ve sınıf örneklerini atar, typed array korur', () => {
    class X {}
    const a = new Float32Array([1, 2]);
    const o = cloneSafe({ f() {}, x: new X(), a, n: { m: [1, { k: 2 }] } });
    expect(o).toEqual({ a, n: { m: [1, { k: 2 }] } });
    expect(o.a).toBe(a);
    expect(() => structuredClone(o)).not.toThrow();
  });
});
