// Simültane frezeleme: yüzeyin kendi C aralığı ve eksene paralel düzlemde yan kesme (flank).
// (rev 17 BESLEME KAPAK KILIDI: işaretli yüzeyler 0–660° tarama + 1700 satır üretiyordu.)
import { describe, it, expect } from 'vitest';
import { genSimMill, selRegion, axialPlane, surfaceTris } from '../src/ops/simMill.js';
import { Stock } from '../src/sim/stockSim.js';

const DEG = Math.PI / 180;
const RC = 5, L = 20, H0 = 4;

/** Parça çerçevesinde ([d, a, b]) silindir; C = cDeg yönünde (θ = −C) eksenden H0 uzaklıkta düzlük.
 *  Yüz: 0 silindir, 1 düzlük, 2 uçlar. Uzun (L boyunda) üçgenler: eski nokta örneklemesinde boşluk bırakıyordu. */
function flatCylinder(cDeg, nSeg = 72) {
  const thF = -cDeg * DEG, half = Math.acos(H0 / RC);
  const ang = (x) => Math.atan2(Math.sin(x), Math.cos(x));
  const prof = [];   // {a,b,face} — kenar (k→k+1) yüzü
  for (let k = 0; k < nSeg; k++) {
    const th = k * 2 * Math.PI / nSeg;
    if (Math.abs(ang(th - thF)) < half) continue;
    prof.push({ th });
  }
  prof.push({ th: thF - half, f0: true }, { th: thF + half, f1: true });
  prof.sort((p, q) => ang(p.th - thF + Math.PI) - ang(q.th - thF + Math.PI));
  // sıralı: thF−π'den başlayıp dolaşır; f0 → f1 arası düzlük
  const pos = [], idx = [], faceOf = [];
  const P = prof.map(p => [Math.cos(p.th) * RC, Math.sin(p.th) * RC, p]);
  const n = P.length;
  for (const z of [0, L]) for (const q of P) pos.push(z, q[0], q[1]);
  pos.push(0, 0, 0, L, 0, 0);
  const c0 = 2 * n, c1 = 2 * n + 1;
  for (let k = 0; k < n; k++) {
    const j = (k + 1) % n, face = P[k][2].f0 && P[j][2].f1 ? 1 : 0;
    idx.push(k, j, n + j, k, n + j, n + k); faceOf.push(face, face);
    idx.push(c0, j, k, c1, n + k, n + j); faceOf.push(2, 2);
  }
  return { positions: Float32Array.from(pos), indices: Uint32Array.from(idx), faceOf };
}


function run(cDeg, params = {}) {
  const mesh = flatCylinder(cDeg);
  const moves = [];
  const prog = { comment() {}, rapid(t) { moves.push({ ...t, g: 0 }); }, line(t, F) { moves.push({ ...t, g: 1, F }); } };
  const op = { name: 'SM', params: { faceIds: [1], strategy: 'flank', ap: 2, stockLeave: 0, finishAllow: 0, ...params } };
  const ctx = { part: { mesh, fixture: {} }, project: { ops: [op] }, barR: RC, rAt: () => RC };
  const H = { toPart: (fx, q) => q, startLive() {}, endLive() {}, liveData: () => ({ feed: 100 }) };
  genSimMill(prog, ctx, op, { type: 'endmill', dia: 3 }, H);
  return moves;
}

describe('simMill yan kesme (flank)', () => {
  it('düzlem algısı: eksene paralel düzlük → açı ve uzaklık; silindir → null', () => {
    const pl = axialPlane(surfaceTris(flatCylinder(30), (q) => q, [1]));
    expect(pl.c).toBeCloseTo(H0, 3);
    expect(Math.cos(pl.th - (-30 * DEG))).toBeCloseTo(1, 4);
    expect(axialPlane(surfaceTris(flatCylinder(30), (q) => q, [0]))).toBeNull();
  });

  for (const cDeg of [0, 90, 200]) it(`C${cDeg} düzlüğü: sabit C, Y = c+R, az satır, stokta düz kiriş`, () => {
    const moves = run(cDeg);
    const cut = moves.filter(m => m.g === 1);
    expect(moves.length).toBeLessThan(40);                 // tüm çevre taraması değil
    const C = cut[0].C;
    for (const m of moves) if (m.C != null) expect(m.C).toBeCloseTo(C, 6);
    // tool at C cuts θ = −C; yan kesmede takım düzleme dik değil paralel: C = 90° − θdüzlük
    expect(Math.cos((C - (90 + cDeg)) * DEG)).toBeCloseTo(1, 6);
    expect(cut.at(-1).Y).toBeCloseTo(H0 + 1.5, 3);
    expect(cut.at(-1).X / 2).toBeLessThan(-Math.sqrt(RC * RC - H0 * H0));   // uç kirişin ötesinde
    // bağımsız stok kontrolü: kesit r(θ) = H0 / cos(θ − θF)
    const S = new Stock({ dMin: -3, dMax: L + 3, dz: 0.05, nth: 720, R: RC });
    let prev = null;
    for (const m of moves) {
      const cur = { X: m.X ?? prev?.X, Y: m.Y ?? prev?.Y ?? 0, Z: m.Z ?? prev?.Z ?? -5, C: m.C ?? prev?.C ?? 0 };
      if (m.g === 1 && prev) for (let k = 0; k <= 200; k++) {
        const z = prev.Z + (cur.Z - prev.Z) * k / 200;
        S.applyRadial(-cur.C * DEG, cur.X / 2, cur.Y, z, 1.5, 0, false);
      }
      prev = cur;
    }
    const i = S.idx(L / 2), thF = -cDeg * DEG;
    for (const dd of [-30, -15, 0, 20, 35]) {
      const th = thF + dd * DEG, j = ((Math.round(th / (2 * Math.PI) * S.nth) % S.nth) + S.nth) % S.nth;
      const tj = j * 2 * Math.PI / S.nth;
      expect(Math.abs(S.r[i * S.nth + j] - H0 / Math.cos(tj - thF))).toBeLessThan(0.01);
    }
    const jo = ((Math.round((thF + Math.PI) / (2 * Math.PI) * S.nth) % S.nth) + S.nth) % S.nth;
    expect(S.r[i * S.nth + jo]).toBeCloseTo(RC, 3);       // karşı taraf kesilmez
  });

  it('pay ve kat: kaba katlar dıştan içe, son paso Y = c + R + üst ölçü', () => {
    const moves = run(0, { ap: 0.4, finishAllow: 0.1, stockLeave: 0.05 });
    const ys = moves.filter(m => m.g === 1 && m.Z != null && m.X != null).map(m => m.Y);
    expect(ys.at(-1)).toBeCloseTo(H0 + 1.5 + 0.05, 3);
    for (let k = 1; k < ys.length; k++) expect(ys[k]).toBeLessThanOrEqual(ys[k - 1] + 1e-9);
  });

  it('düzlem olmayan yüzeyde açık hata (sessiz tam tur yok)', () => {
    expect(() => run(0, { faceIds: [0] })).toThrow(/düzlem değil/);
  });
});

describe('simMill bölge: eksen yakını noktalar C aralığını büyütmez', () => {
  it('eksenden geçen yüzey + dar dış yay → tam tur değil', () => {
    const d = [], a = [], b = [];
    for (let k = 0; k < 360; k++) { const t = k * DEG; d.push(1); a.push(0.2 * Math.cos(t)); b.push(0.2 * Math.sin(t)); }   // eksen çevresi
    for (let k = -20; k <= 20; k++) { const t = k * DEG; d.push(2); a.push(3 * Math.cos(t)); b.push(3 * Math.sin(t)); }
    const n = d.length;
    const reg = selRegion({ d, a, b, sel: new Uint8Array(n).fill(1), n });
    expect(reg.full).toBe(false);
    expect(reg.c1 - reg.c0).toBeLessThan(60);
  });
});
