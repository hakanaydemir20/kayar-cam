// 3D stok ağı: çapraz delikte boş hücreler gizlenir (kama/yıldız yok), delik duvarı iç yüzeyde, normali deliğe dönük
import { describe, it, expect } from 'vitest';
import { Stock } from '../src/sim/stockSim.js';
import { StockMesh } from '../src/view3d/stockMesh.js';

describe('stok ağı — çapraz delik görüntüsü', () => {
  it('Ø4 boydan boya delik: deliğin içindeki hücreler gizli, yan hücreler duvar yarıçapında', () => {
    const S = new Stock({ dMin: 0, dMax: 20, dz: 0.05, nth: 120, R: 3 });
    S.applyRadial(0, -3.6, 0, 10, 2, 0);
    const M = new StockMesh(S, 0, S.nz - 1);
    const r = S.idx(10), ring = M.ring;
    expect(M.vis[r * ring + 0]).toBe(0);                    // delik ekseni yönünde: boş
    expect(M.vis[r * ring + 60]).toBe(0);                   // karşı taraf: boş
    const j90 = 30;                                         // yan: malzeme [2, 3]
    expect(M.vis[r * ring + j90]).toBe(1);
    const k = (M.nOuter + r * ring + j90) * 3;
    expect(Math.hypot(M.pos[k + 1], M.pos[k + 2])).toBeCloseTo(2, 2);
    // duvar normali deliğe (eksene) doğru: θ = 90° → −y yönünde bileşen yok, −z yönü
    expect(M.nrm[k + 2]).toBeLessThan(-0.5);
    expect(M.vis[S.idx(15) * ring + 0]).toBe(1);            // deliğin dışındaki satır dokunulmamış
  });
  it('matkap deliği analitik kaydedilir: duvar silindiri ve shader parametreleri, geri sarınca silinir', () => {
    const S = new Stock({ dMin: 0, dMax: 20, dz: 0.05, nth: 120, R: 3 });
    const slope = 1 / Math.tan(59 * Math.PI / 180);
    S.addHole(10, Math.PI / 2, 0, 2, 0.5, slope);           // kör delik, uç 0.5'te
    S.addHole(10, Math.PI / 2, 0, 2, -3.6, slope);          // aynı eksende daha derin dalma → birleşir
    expect(S.holes.length).toBe(1);
    expect(S.holes[0].h).toBeCloseTo(-3.6, 6);
    const M = new StockMesh(S, 0, S.nz - 1);
    expect(M.uHoleN.value).toBe(1);
    expect(M.uHoleA.value[0].w).toBeCloseTo(2, 6);
    expect(M.holeGroup.children.length).toBe(1);
    // duvar köşeleri delik ekseninden 2 mm uzakta (silindir kısmı)
    const p = M.holeGroup.children[0].geometry.getAttribute('position');
    let ok = 0;
    for (let k = 0; k < p.count; k++) { const x = p.getX(k), y = p.getY(k); if (Math.abs(Math.hypot(x + 10, y) - 2) < 1e-3) ok++; }
    expect(ok).toBeGreaterThan(p.count * 0.5);
    S.reinit(); M.update(true);
    expect(M.uHoleN.value).toBe(0);
    expect(M.holeGroup.children.length).toBe(0);
  });
});
