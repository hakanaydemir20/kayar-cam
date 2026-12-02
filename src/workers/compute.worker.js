// Genel hesap worker'ı (modül worker, Vite ?worker&inline ile tek dosyaya gömülür).
// Mesaj: { id, kind, payload } → { id, type: 'progress', frac, label } … { id, type: 'done', result } | { id, type: 'error', message }
import { setProgressHook } from '../util/progress.js';
import { runJobSync } from './jobs.js';

self.onmessage = (e) => {
  const { id, kind, payload } = e.data || {};
  setProgressHook((frac, label) => self.postMessage({ id, type: 'progress', frac, label }));
  try {
    const { result, transfer } = runJobSync(kind, payload);
    self.postMessage({ id, type: 'done', result }, transfer || []);
  } catch (err) {
    self.postMessage({ id, type: 'error', message: err?.message || String(err) });
  } finally {
    setProgressHook(null);
  }
};
