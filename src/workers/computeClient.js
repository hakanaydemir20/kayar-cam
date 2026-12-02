// Hesap worker istemcisi: runJob(kind, payload, onProgress) → Promise<result>; cancel(kind?).
// Her iş türü için tek etkin iş: aynı türden yeni iş eskisini iptal eder (worker sonlandırılır).
// Worker yoksa (Node/vitest, eski tarayıcı) ya da veri kopyalanamazsa iş aynı iş parçacığında senkron çalışır.
import ComputeWorker from './compute.worker.js?worker&inline';
import { setProgressHook } from '../util/progress.js';
import { runJobSync } from './jobs.js';

const active = new Map();   // kind → { worker, reject, id }
let seq = 0;
let forceSync = false;

export function workersAvailable() { return !forceSync && typeof Worker !== 'undefined'; }
/** Testler için: worker'ı kapat (senkron yedek) */
export function setForceSync(v) { forceSync = !!v; }

export class CancelledError extends Error {
  constructor() { super('İptal edildi'); this.cancelled = true; }
}

/** postMessage için güvenli kopya: fonksiyonlar ve sınıf örnekleri (THREE vb.) atlanır; typed array'ler aynen */
export function cloneSafe(v, seen = new Map()) {
  if (v === null || typeof v !== 'object') return typeof v === 'function' || typeof v === 'symbol' ? undefined : v;
  if (seen.has(v)) return seen.get(v);
  if (ArrayBuffer.isView(v) || v instanceof ArrayBuffer || v instanceof Date || v instanceof RegExp) return v;
  if (Array.isArray(v)) {
    const out = []; seen.set(v, out);
    for (const x of v) out.push(cloneSafe(x, seen));
    return out;
  }
  if (v instanceof Map) { const out = new Map(); seen.set(v, out); for (const [k, x] of v) out.set(k, cloneSafe(x, seen)); return out; }
  if (v instanceof Set) { const out = new Set(); seen.set(v, out); for (const x of v) out.add(cloneSafe(x, seen)); return out; }
  const proto = Object.getPrototypeOf(v);
  if (proto !== Object.prototype && proto !== null) return undefined;   // THREE nesnesi, DOM vb.
  const out = {}; seen.set(v, out);
  for (const k of Object.keys(v)) { const x = cloneSafe(v[k], seen); if (x !== undefined) out[k] = x; }
  return out;
}

function runSync(kind, payload, onProgress) {
  return new Promise((resolve, reject) => {
    // tarayıcıda ilerleme çubuğu bir kez boyansın
    const go = () => {
      setProgressHook(onProgress ? (f, l) => onProgress(f, l) : null);
      try { resolve(runJobSync(kind, payload).result); }
      catch (e) { reject(e); }
      finally { setProgressHook(null); }
    };
    if (typeof window !== 'undefined') setTimeout(go, 30); else go();
  });
}

/** İşi çalıştır. onProgress(frac, label). Aynı türden önceki iş iptal edilir. */
export function runJob(kind, payload, onProgress) {
  cancel(kind);
  if (!workersAvailable()) return runSync(kind, payload, onProgress);
  let worker;
  try { worker = new ComputeWorker(); } catch { return runSync(kind, payload, onProgress); }
  const id = ++seq;
  return new Promise((resolve, reject) => {
    const job = { worker, reject, id };
    active.set(kind, job);
    const finish = () => { if (active.get(kind) === job) active.delete(kind); worker.terminate(); };
    worker.onmessage = (e) => {
      const m = e.data;
      if (!m || m.id !== id) return;
      if (m.type === 'progress') { onProgress?.(m.frac, m.label); return; }
      finish();
      if (m.type === 'done') resolve(m.result);
      else reject(new Error(m.message));
    };
    worker.onerror = (e) => { finish(); reject(new Error(e.message || 'Hesap worker hatası')); e.preventDefault?.(); };
    try { worker.postMessage({ id, kind, payload: cloneSafe(payload) }); }
    catch (err) {   // kopyalanamayan veri: senkron yedek
      finish();
      console.warn('Worker verisi kopyalanamadı, senkron hesap', err);
      runSync(kind, payload, onProgress).then(resolve, reject);
    }
  });
}

/** kind verilirse o türü, verilmezse bütün işleri iptal et */
export function cancel(kind) {
  for (const [k, job] of [...active]) {
    if (kind && k !== kind) continue;
    active.delete(k);
    job.worker.terminate();
    job.reject(new CancelledError());
  }
}

export function isBusy(kind) { return kind ? active.has(kind) : active.size > 0; }
