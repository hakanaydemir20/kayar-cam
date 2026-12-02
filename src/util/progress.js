// İlerleme bildirimi: ağır döngüler report(oran, etiket) çağırır; kanca yoksa hiçbir şey yapmaz (ucuz).
// Web Worker içinde kanca mesaj gönderir; testlerde/senkron yedekte doğrudan geri çağırım olur.
// phase(a, b, fn): iç içe hesaplar için oran aralığı (ör. örtüşen çevrimin ön koşusu 0–0,4).

let hook = null, lo = 0, hi = 1, last = -1, lastT = 0, lastLabel = '';
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** Kancayı ayarla (null = kapalı). minMs: iki bildirim arası en kısa süre (oran 1 her zaman bildirilir). */
export function setProgressHook(fn, minMs = 80) {
  hook = fn; lo = 0; hi = 1; last = -1; lastT = 0; lastLabel = ''; gap = minMs;
}
let gap = 80;

export function progressActive() { return !!hook; }

/** frac ∈ [0, 1] (geçerli aralık içinde). Bildirilen oran hiç azalmaz. */
export function report(frac, label) {
  if (!hook) return;
  if (label) lastLabel = label;
  let f = lo + (hi - lo) * Math.max(0, Math.min(1, +frac || 0));
  if (f < last) f = last;
  const t = now();
  if (f < 1 && (t - lastT < gap || f === last)) return;
  if (f === last && f >= 1) return;
  last = f; lastT = t;
  hook(f, lastLabel);
}

/** fn'i [a, b] alt aralığında çalıştır (a, b geçerli aralığa göredir) */
export function phase(a, b, fn) {
  if (!hook) return fn();
  const L = lo, H = hi;
  lo = L + (H - L) * a; hi = L + (H - L) * b;
  try { return fn(); } finally { lo = L; hi = H; }
}
