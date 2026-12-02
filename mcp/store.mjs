// ProjeDeposu: tek doğru kaynak, geçmiş (en fazla 50), öneriler (changeset). Bkz. docs/YAPAY_ZEKA_ASISTANI.md §2.5.
import { randomUUID } from 'node:crypto';
import { copyProject, pipeline, EngineError } from './engine.mjs';

const HISTORY_MAX = 50;
const DIFF_MAX = 400;

/** Basit satır farkı (LCS). Yalnız değişen satırlar: '-' / '+'. */
export function lineDiff(a, b) {
  const A = a.split('\n'), B = b.split('\n');
  const n = A.length, m = B.length;
  if (a === b) return [];
  // Büyük freze programlarında LCS tablosunun belleğini sınırla.
  if (n * m > 1_000_000) {
    let start = 0, end = 0;
    while (start < Math.min(n, m) && A[start] === B[start]) start++;
    while (end < Math.min(n, m) - start && A[n - 1 - end] === B[m - 1 - end]) end++;
    const removed = A.slice(start, Math.min(n - end, start + DIFF_MAX / 2));
    const added = B.slice(start, Math.min(m - end, start + DIFF_MAX / 2));
    const out = [...removed.map((s, i) => `-${start + i + 1}: ${s}`), ...added.map((s, i) => `+${start + i + 1}: ${s}`)];
    if (n + m - 2 * (start + end) > out.length) out.push('… değişikliklerin bir bölümü gösteriliyor');
    return out;
  }
  const L = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = [];
  let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && A[i] === B[j]) { i++; j++; }
    else if (j < m && (i >= n || L[i][j + 1] >= L[i + 1][j])) { out.push(`+${j + 1}: ${B[j]}`); j++; }
    else { out.push(`-${i + 1}: ${A[i]}`); i++; }
  }
  return out.length > DIFF_MAX ? [...out.slice(0, DIFF_MAX), `… ${out.length - DIFF_MAX} satır daha`] : out;
}

const opRow = (o) => `${o.id} ${o.type} "${o.name}"${o.enabled === false ? ' (kapalı)' : ''}`;

export class ProjectStore {
  constructor(project) {
    this.project = project;
    this.rev = project?.rev ?? 0;
    this.history = [];
    this.proposals = Object.create(null);
    this._last = null;
  }

  /** Son pipeline sonucu (rev başına önbellek) */
  current() {
    if (!this._last || this._last.rev !== this.rev) this._last = { rev: this.rev, result: pipeline(this.project) };
    return this._last.result;
  }

  pendingIds() { return Object.values(this.proposals).filter(p => p.status === 'bekliyor').map(p => p.id); }

  propose(baseRev, label, mutateFn) {
    if (baseRev !== this.rev) throw new EngineError('ESKI_ONERI', `Proje değişti (rev ${this.rev}, öneri rev ${baseRev}). get_project ile yenileyin.`);
    const before = this.current();
    const copy = copyProject(this.project);
    mutateFn(copy);
    const after = pipeline(copy);
    const id = 'P-' + randomUUID();
    const diff = {
      ops: { before: this.project.ops.map(opRow), after: copy.ops.map(opRow) },
      parameters: {
        before: this.project.ops.filter(o => JSON.stringify(o) !== JSON.stringify(copy.ops.find(v => v.id === o.id))),
        after: copy.ops.filter(o => JSON.stringify(o) !== JSON.stringify(this.project.ops.find(v => v.id === o.id))),
      },
      tools: {
        before: this.project.tools.filter(t => JSON.stringify(t) !== JSON.stringify(copy.tools.find(v => v.id === t.id))),
        after: copy.tools.filter(t => JSON.stringify(t) !== JSON.stringify(this.project.tools.find(v => v.id === t.id))),
      },
      nc: { p1: lineDiff(before.p1, after.p1), p2: lineDiff(before.p2, after.p2) },
    };
    const preview = { errors: after.errors, warnings: after.warnings, cycleTime: after.cycleTime };
    this.proposals[id] = { id, baseRev, label, status: 'bekliyor', project: copy, diff, preview };
    return { proposalId: id, label, diff, preview };
  }

  apply(id) {
    const pr = this.proposals[id];
    if (!pr) throw new EngineError('ONERI_YOK', `Öneri bulunamadı: ${id}`);
    if (pr.status === 'eski') throw new EngineError('ESKI_ONERI', 'Proje değişti. get_project ile yenileyin.');
    if (pr.status !== 'bekliyor') throw new EngineError('ONERI_KAPALI', `Öneri zaten ${pr.status}: ${id}`);
    if (pr.baseRev !== this.rev) { pr.status = 'eski'; throw new EngineError('ESKI_ONERI', `Öneri eski (rev ${pr.baseRev}, proje rev ${this.rev}). Yeniden önerin.`); }
    this.commit?.(pr.project, this.rev + 1, pr.label);
    this._push(pr.label);
    this.project = pr.project;
    this.rev++;
    pr.status = 'uygulandı';
    delete pr.project;
    return { rev: this.rev };
  }

  reject(id) {
    const pr = this.proposals[id];
    if (!pr) throw new EngineError('ONERI_YOK', `Öneri bulunamadı: ${id}`);
    if (pr.status !== 'bekliyor') throw new EngineError('ONERI_KAPALI', `Öneri zaten ${pr.status}: ${id}`);
    pr.status = 'reddedildi';
    delete pr.project;
    return { ok: true };
  }

  undo(n = 1) {
    if (n < 1 || n > this.history.length) throw new EngineError('GERI_ALINAMAZ', `Geri alınacak ${n} adım yok (geçmiş: ${this.history.length}).`);
    const h = this.history.at(-n);
    this.commit?.(h.project, this.rev + 1, `Geri al: ${h.label}`);
    this.history.splice(-n);
    this.project = h.project;
    this.rev++;   // yeni durum: eski öneriler geçersiz kalır
    return { rev: this.rev };
  }

  _push(label) {
    this.history.push({ rev: this.rev, label, project: copyProject(this.project) });
    if (this.history.length > HISTORY_MAX) this.history.shift();
  }
}
