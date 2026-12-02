// Çapraz parmak freze: uç eksenin öbür tarafına geçince (X < 0) karşı taraftaki malzeme de kesilmeli;
// Y kaydırmalı düzlükte ışınlar yanal sınırda (y = s0 − R) kesilmeli. Kullanıcı hatası: freze stoktan geçiyor, stok kalıyor.
import { describe, it, expect } from 'vitest';
import { Stock } from '../src/sim/stockSim.js';

const mk = (R) => new Stock({ dMin: 0, dMax: 20, dz: 0.05, nth: 120, R });
const at = (S, d, deg) => S.r[S.idx(d) * S.nth + Math.round(deg / 360 * S.nth) % S.nth];

describe('çapraz freze — eksenden geçen ve Y kaydırmalı kesim', () => {
  it('uç X-7.2 (h = −3.6), Ø6 çubuk, Y0: Ø3 freze tam boydan kanal açar (iki taraf)', () => {
    const S = mk(3);
    S.applyRadial(0, -3.6, 0, 10, 1.5, 0);
    expect(at(S, 10, 0)).toBe(0);      // takım tarafı
    expect(at(S, 10, 180)).toBe(0);    // karşı taraf (önceden kesilmiyordu)
    expect(at(S, 10, 90)).toBeCloseTo(3, 5);   // yanal bant dışı: malzeme kalır
    expect(at(S, 14, 180)).toBeCloseTo(3, 5);  // Z aralığı dışı
  });
  it('Y3.569 kaydırmalı düzlük, Ø6.25 çubuk, uç eksenin ötesinde: yüzey y = s0 − R düzlemine iner', () => {
    const S = mk(3.126);
    const s0 = 3.569, Rt = 1.5;
    S.applyRadial(0, -3.6, s0, 10, Rt, 0);
    const y = s0 - Rt;
    for (const deg of [60, 90, 120]) {
      const r = at(S, 10, deg), sn = Math.sin(deg * Math.PI / 180);
      if (3.126 * sn > y + 0.01) expect(r * sn).toBeCloseTo(y, 2);
    }
    expect(at(S, 10, 270)).toBeCloseTo(3.126, 5);   // öbür yan dokunulmaz
  });
  it('eksenden geçen kesimde yan ışınlar iç yüzey kazanır (çapraz delik duvarı / kalan şerit)', () => {
    const S = mk(3);
    S.applyRadial(0, -3.6, 0, 10, 1.5, 0);           // düz uç
    const i = S.idx(10), j90 = Math.round(S.nth / 4);
    expect(S.r[i * S.nth + j90]).toBeCloseTo(3, 5);    // dış yüzey kalır
    expect(S.cellInner(i, j90)).toBeCloseTo(1.5, 3);   // malzeme yalnız [1.5, 3] (delik duvarı)
    const j60 = Math.round(S.nth / 6);                 // 60°: duvar 1.5 / sin60 = 1.732
    expect(S.cellInner(i, j60)).toBeCloseTo(1.5 / Math.sin(Math.PI / 3), 1);
    const T = mk(3);
    T.applyRadial(0, -3.6, 0, 10, 2, 1 / Math.tan(59 * Math.PI / 180));   // matkap (konik uç), Ø4 boydan boya
    expect(T.cellInner(i, j90)).toBeCloseTo(2, 2);
  });
  it('olağan durum değişmedi: uç eksenin önünde (h = 2), düz dip', () => {
    const S = mk(4);
    S.applyRadial(0, 2, 0, 10, 1.5, 0);
    expect(at(S, 10, 0)).toBeCloseTo(2, 3);
    expect(at(S, 10, 180)).toBeCloseTo(4, 5);
  });
});
