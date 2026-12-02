// Stok simülasyonu: silindirik yükseklik haritası r(d, θ) + eksenel delik profili rin(d).
// d = parça ön alnından mesafe (mm). θ parça çerçevesinde açı (0 = +y, artış +z yönüne).
// Yorumlanmış G-kod hareketleri zaman sırasında uygulanır; G0 ile malzemeye temas çarpışma sayılır.
import { insertLowerTable, isBallMill } from '../tools/toolLibrary.js';
import { movePoint } from './interpreter.js';
import { poseOf } from './pose.js';
import { Collider } from './collision.js';
import { engraveStrokes } from '../ops/generators.js';
import { surfaceCloud, selRegion } from '../ops/simMill.js';
import { toPart } from '../cad/featureRecog.js';
import { report, phase } from '../util/progress.js';

const DEG = Math.PI / 180;

export class Stock {
  constructor({ dMin, dMax, dz = 0.05, nth = 120, R }) {
    this.dMin = dMin; this.dz = dz; this.nth = nth; this.R = R;
    this.nz = Math.round((dMax - dMin) / dz) + 1;
    this.r = new Float32Array(this.nz * nth).fill(R);
    this.rin = new Float32Array(this.nz).fill(0);
    this.rowMax = new Float32Array(this.nz).fill(R);   // satır başına en büyük r (hızlı eleme)
    this.version = 0;
    this.rowVersion = new Uint32Array(this.nz);         // satır değişim damgası (görüntü güncellemesi için)
  }
  /** yerinde sıfırla (görüntü ağları aynı nesneyi kullanmaya devam eder) */
  reinit() {
    this.r.fill(this.R); this.rin.fill(0); this.rowMax.fill(this.R);
    if (this.crash) this.crash.fill(0);
    if (this.hLo) this.hLo.fill(Infinity);
    this.holes = []; this.holesVersion = (this.holesVersion || 0) + 1;
    this.version++; this.rowVersion.fill(this.version);
  }
  /** Radyal delik kaydı (görüntü için analitik delik): d ekseni konumu, phi açı, s0 yanal kaçıklık, R yarıçap, h uç yüksekliği.
   *  Aynı eksendeki tekrar dalmalar birleşir (en derin uç tutulur). */
  addHole(d, phi, s0, R, h, tipSlope) {
    const H = this.holes || (this.holes = []);
    const tw = 2 * Math.PI;
    const p = ((phi % tw) + tw) % tw;
    const e = H.find(o => Math.abs(o.d - d) < 0.02 && Math.abs(o.s0 - s0) < 0.02 && Math.abs(o.R - R) < 1e-3 && Math.min(Math.abs(o.phi - p), tw - Math.abs(o.phi - p)) < 0.01);
    if (e) { if (h < e.h - 1e-4) { e.h = h; this.holesVersion = (this.holesVersion || 0) + 1; } return; }
    if (H.length >= 24) return;
    H.push({ d, phi: p, s0, R, h, tipSlope: tipSlope || 0 });
    this.holesVersion = (this.holesVersion || 0) + 1;
  }
  get dMax() { return this.dMin + (this.nz - 1) * this.dz; }
  dAt(i) { return this.dMin + i * this.dz; }
  idx(d) { return Math.round((d - this.dMin) / this.dz); }
  clone() {
    const s = Object.create(Stock.prototype);
    Object.assign(s, this);
    s.r = this.r.slice(); s.rin = this.rin.slice(); s.rowMax = this.rowMax.slice(); s.rowVersion = this.rowVersion.slice();
    if (this.crash) s.crash = this.crash.slice();
    if (this.hLo) { s.hLo = this.hLo.slice(); s.hHi = this.hHi.slice(); }
    s.holes = (this.holes || []).map(o => ({ ...o }));
    return s;
  }
  copyFrom(o) { this.r.set(o.r); this.rin.set(o.rin); this.rowMax.set(o.rowMax); if (o.crash) (this.crash ||= new Uint8Array(this.r.length)).set(o.crash); else if (this.crash) this.crash.fill(0); if (o.hLo) { (this.hLo ||= new Float32Array(this.r.length)).set(o.hLo); (this.hHi ||= new Float32Array(this.r.length)).set(o.hHi); } else if (this.hLo) this.hLo.fill(Infinity); this.holes = (o.holes || []).map(q => ({ ...q })); this.holesVersion = (this.holesVersion || 0) + 1; this.version++; }
  /** Çarpışma kesiği: istenmeyen temas eden gövde malzemeyi rCap'e kadar keser, hücreler “çarpışma” işaretlenir.
   *  ring: iş mili dönüyor (bütün çevre); değilse yalnız [thc ± half] açısı (parça çerçevesi, radyan). */
  crashCut(i0, i1, rCap, ring, thc = 0, half = Math.PI) {
    i0 = Math.max(0, i0); i1 = Math.min(this.nz - 1, i1);
    if (i1 < i0) return 0;
    const nth = this.nth, dth = 2 * Math.PI / nth;
    const C = this.crash ||= new Uint8Array(this.r.length);
    rCap = Math.max(0, rCap);
    let removed = 0;
    for (let i = i0; i <= i1; i++) {
      if (this.rowMax[i] <= rCap + 1e-4) continue;
      const o = i * nth;
      let hit = false;
      for (let j = 0; j < nth; j++) {
        if (!ring) { let D = j * dth - thc; D = Math.atan2(Math.sin(D), Math.cos(D)); if (Math.abs(D) > half) continue; }
        if (this.r[o + j] > rCap + 1e-4) { removed = Math.max(removed, this.r[o + j] - rCap); this.r[o + j] = rCap; C[o + j] = 1; hit = true; }
      }
      if (hit) this.recomputeRow(i);
    }
    if (removed > 0) this.markDirty(i0, i1);
    return removed;
  }
  maxR(i) { return this.rowMax[i]; }
  recomputeRow(i) { let m = 0; const o = i * this.nth; for (let j = 0; j < this.nth; j++) if (this.r[o + j] > m) m = this.r[o + j]; this.rowMax[i] = m; }
  resetRows() { for (let i = 0; i < this.nz; i++) this.recomputeRow(i); }
  markDirty(i0, i1) {
    this.version++;
    for (let i = Math.max(0, i0); i <= Math.min(this.nz - 1, i1); i++) this.rowVersion[i] = this.version;
  }

  /** Dönen iş milinde: her d için tüm θ'yu cap değerine indir. cap: Map/array (index → r) */
  applyRotCap(i0, i1, cap, collide) {
    let removed = 0;
    for (let i = Math.max(0, i0); i <= Math.min(this.nz - 1, i1); i++) {
      const c = cap[i - i0];
      if (!(c < Infinity)) continue;
      if (this.rowMax[i] <= c + 1e-4) continue;
      const o = i * this.nth;
      for (let j = 0; j < this.nth; j++) {
        if (this.r[o + j] > c + 1e-4) {
          if (this.r[o + j] > this.rin[i] + 1e-4) removed = Math.max(removed, this.r[o + j] - Math.max(c, 0));
          this.r[o + j] = Math.max(c, 0);
        }
      }
      this.rowMax[i] = Math.min(this.rowMax[i], Math.max(c, 0));
    }
    if (removed > 0) this.markDirty(i0, i1);
    return removed;
  }
  /** Eksenel delik: rin(d) = max(rin, f(d)) */
  applyInner(i0, i1, fn) {
    let removed = 0;
    for (let i = Math.max(0, i0); i <= Math.min(this.nz - 1, i1); i++) {
      const v = fn(this.dAt(i));
      if (v > this.rin[i] + 1e-4) {
        if (this.maxR(i) > this.rin[i] + 1e-4) removed = Math.max(removed, Math.min(v, this.maxR(i)) - this.rin[i]);
        this.rin[i] = v;
      }
    }
    if (removed > 0) this.markDirty(i0, i1);
    return removed;
  }
  /** Eksenel freze (parça alnına dik takım) tarama kapsülü: A→B doğru parçası ⊕ rt diski, i0..i1 satırları.
   *  Kapsül dışbükey → her ışınla kesişimi tek aralık [s1, s2]. Dış yüzey (r) bu aralıktaysa r = s1.
   *  (Yükseklik haritası iç boşluğu temsil etmez; dışa ulaşan kesim yön ve adımdan bağımsız doğru çıkar.) */
  applyAxialCapsule(i0, i1, ay, az, by, bz, rt) {
    let removed = 0;
    const dth = 2 * Math.PI / this.nth;
    const L = Math.hypot(by - ay, bz - az), dy = L > 1e-9 ? (by - ay) / L : 0, dz = L > 1e-9 ? (bz - az) / L : 0;
    const crossA = ay * dz - az * dy, dotA = ay * dy + az * dz;
    const rows = [];
    for (let i = Math.max(0, i0); i <= Math.min(this.nz - 1, i1); i++) if (this.rowMax[i] > 0) rows.push(i);
    if (!rows.length) return 0;
    for (let j = 0; j < this.nth; j++) {
      const uy = Math.cos(j * dth), uz = Math.sin(j * dth);
      let s1 = Infinity, s2 = -Infinity;
      const disc = (cy, cz) => {
        const b = uy * cy + uz * cz, D = b * b - (cy * cy + cz * cz - rt * rt);
        if (D < 0) return;
        const q = Math.sqrt(D);
        if (b + q < 0) return;
        s1 = Math.min(s1, b - q); s2 = Math.max(s2, b + q);
      };
      disc(ay, az); disc(by, bz);
      if (L > 1e-9) {
        // şerit: |t·(u×d) − A×d| ≤ rt  ve  0 ≤ t·(u·d) − A·d ≤ L
        let lo = -Infinity, hi = Infinity;
        const cu = uy * dz - uz * dy, du = uy * dy + uz * dz;
        const band = (k, c0, a, b) => {           // a ≤ k·t − c0 ≤ b
          if (Math.abs(k) < 1e-12) { if (-c0 < a || -c0 > b) { lo = 1; hi = 0; } return; }
          let t1 = (a + c0) / k, t2 = (b + c0) / k;
          if (t1 > t2) [t1, t2] = [t2, t1];
          lo = Math.max(lo, t1); hi = Math.min(hi, t2);
        };
        band(cu, crossA, -rt, rt);
        band(du, dotA, 0, L);
        if (lo <= hi && hi >= 0) { s1 = Math.min(s1, lo); s2 = Math.max(s2, hi); }
      }
      if (!(s2 >= 0)) continue;
      const nr = Math.max(0, s1);
      for (const i of rows) {
        const k = i * this.nth + j, r = this.r[k];
        if (r > nr + 1e-4 && r <= s2 + 1e-4) { removed = Math.max(removed, r - nr); this.r[k] = nr; }
      }
    }
    if (removed > 0) { for (const i of rows) this.recomputeRow(i); this.markDirty(i0, i1); }
    return removed;
  }
  /** Hücre (ışın) kesimi: [lo, hi] aralığı kaldırılır; hi = Infinity → yüzeye ulaşır (r iner).
   *  İçte kalan kesim hücre başına tek boşluk [hLo, hHi] olarak saklanır; eksenden (veya iç çaptan) başlayan boşluk
   *  görüntüde iç yüzeydir (çapraz delik, eksenden geçen freze). Dönüş: kaldırılan dış yükseklik (≥0) ya da −1 (değişiklik yok). */
  cutCell(k, lo, hi) {
    const r = this.r[k];
    if (lo >= r - 1e-4) return -1;
    if (hi === Infinity || hi >= r - 1e-6) {
      let nr = Math.max(0, lo);
      // yeni yüzey eski boşluğa değiyorsa boşlukla birleşir
      if (this.hLo && this.hLo[k] !== Infinity && this.hLo[k] < nr && this.hHi[k] >= nr - 1e-4) nr = this.hLo[k];
      if (this.hLo && this.hLo[k] !== Infinity && this.hLo[k] >= nr - 1e-4) this.hLo[k] = Infinity;
      // iç yüzeyden başlayan boşluk ile yeni yüzey arasında malzeme kalmadıysa hücre boş
      if (this.hLo && this.hLo[k] !== Infinity && this.hLo[k] <= 1e-3 && this.hHi[k] >= nr - 1e-4) { nr = 0; this.hLo[k] = Infinity; }
      this.r[k] = nr;
      return r - nr;
    }
    if (!this.hLo) { this.hLo = new Float32Array(this.r.length).fill(Infinity); this.hHi = new Float32Array(this.r.length); }
    const a = this.hLo[k], b = this.hHi[k];
    if (a === Infinity) { this.hLo[k] = lo; this.hHi[k] = hi; }
    else if (lo <= b + 1e-4 && hi >= a - 1e-4) { this.hLo[k] = Math.min(a, lo); this.hHi[k] = Math.max(b, hi); }
    else if (lo <= 1e-3 || hi - lo > b - a) { this.hLo[k] = lo; this.hHi[k] = hi; }   // eksenden başlayan ya da daha büyük boşluk öncelikli
    else return -1;
    return 0;
  }
  /** Görüntü için hücrenin iç yarıçapı: eksenel delik (rin) ya da eksenden başlayan boşluğun dış sınırı */
  cellInner(i, j) {
    const rin = this.rin[i];
    if (!this.hLo) return rin;
    const k = i * this.nth + j, a = this.hLo[k];
    return a !== Infinity && a <= rin + 0.02 ? Math.max(rin, this.hHi[k]) : rin;
  }  /** Radyal tahrikli takım (part açısı phi, radyan). bottom(rho) → takım alt yüzeyinin eksenden yüksekliği */
  applyRadial(phi, h, s0, z0, Rt, bottomSlope, ball = false) {
    let removed = 0, dirty = false;
    const i0 = Math.max(0, this.idx(z0 - Rt)), i1 = Math.min(this.nz - 1, this.idx(z0 + Rt));
    const dth = 2 * Math.PI / this.nth;
    // hızlı eleme: takım alt noktası bu satırlardaki en büyük yarıçapın üstündeyse kesim yok
    let mx = 0;
    for (let i = i0; i <= i1; i++) if (this.rowMax[i] > mx) mx = this.rowMax[i];
    if (h >= mx - 1e-4) return 0;
    if (!ball && !bottomSlope) return this.applyRadialFlat(phi, h, s0, z0, Rt, i0, i1);
    // açısal pencere: |r sinΔ| ≤ |s0| + Rt ve r cosΔ > h
    // takım ucu eksenin öbür tarafına geçtiyse (h < 0) bütün çevre etkilenebilir
    let half = Math.PI / 2;
    if (h > 0.05) half = Math.min(Math.PI / 2, Math.asin(Math.min(1, (Math.abs(s0) + Rt) / h)) + 2 * dth);
    else if (h < 0) half = Math.PI;
    const jc = Math.round(phi / dth), jw = Math.min(Math.ceil(half / dth), Math.floor(this.nth / 2));
    for (let i = i0; i <= i1; i++) {
      const dd = this.dAt(i) - z0;
      if (Math.abs(dd) > Rt) continue;
      if (this.rowMax[i] <= h) continue;
      const o = i * this.nth;
      const w = Math.sqrt(Math.max(0, Rt * Rt - dd * dd));   // bu satırda takımın yanal yarı genişliği
      let touched = false;
      const qs = jw * 2 + 1 > this.nth ? this.nth : jw * 2 + 1;
      for (let qq = 0; qq < qs; qq++) {
        const q = qq - jw;
        const j = ((jc + q) % this.nth + this.nth) % this.nth;
        let D = j * dth - phi;
        D = Math.atan2(Math.sin(D), Math.cos(D));
        const cs = Math.cos(D), sn = Math.sin(D);
        const r = this.r[o + j];
        if (r <= 0) continue;
        // ışın noktaları P(t) = t·(cosD, sinD), t ∈ [0, r]. Takım: yanal |t·sinD − s0| ≤ w ve eksenel t·cosD ≥ alt yüzey.
        // küre / konik uç: alt yüzey ışın ucundaki yanal uzaklıkla (önceki yaklaşım)
        const rho2 = (r * sn - s0) ** 2 + dd * dd;
        const hb = ball ? h + Rt - Math.sqrt(Math.max(0, Rt * Rt - Math.min(rho2, Rt * Rt))) : h + Math.sqrt(Math.min(rho2, Rt * Rt)) * bottomSlope;
        // yanal aralık
        let a = 0, b = r;
        if (Math.abs(sn) < 1e-9) { if (Math.abs(s0) > w) continue; }
        else { let ta = (s0 - w) / sn, tb = (s0 + w) / sn; if (ta > tb) [ta, tb] = [tb, ta]; a = Math.max(a, ta); b = Math.min(b, tb); }
        // eksenel aralık (takım +x yönünden sonsuza uzanır)
        if (Math.abs(cs) < 1e-9) { if (hb > 0) continue; }
        else if (cs > 0) a = Math.max(a, hb / cs);
        else b = Math.min(b, hb / cs);
        if (a >= r - 1e-4 || !(a <= b)) continue;
        // ışın ucuna ulaşan kesim → yüzey iner; içte kalan kesim → hücre boşluğu (eksenden başlıyorsa görüntüde iç yüzey olur)
        const rem = this.cutCell(o + j, Math.max(0, a), b >= r - 1e-6 ? Infinity : b);
        if (rem >= 0) { removed = Math.max(removed, rem); touched = true; dirty = true; }
      }
      if (touched) this.recomputeRow(i);
    }
    if (dirty) this.markDirty(i0, i1);
    return removed;
  }
  /** Düz uçlu radyal freze, kesin: takım = {u ≥ h, (s − s0)² + dd² ≤ Rt²} (u: takım ekseni yönü, s: yanal).
   *  Her θ ışını için kesişim aralığı [t1, t2] (kapsül gibi dışbükey); yüzey bu aralıktaysa r = t1.
   *  Yan kesme (h < 0, takım eksenden geçer) ve Y kaçıklığında düz kiriş verir (r = c / cos). */
  applyRadialFlat(phi, h, s0, z0, Rt, i0, i1) {
    let removed = 0, dirty = false;
    const dth = 2 * Math.PI / this.nth;
    // dışarıdan dalma (h > 0): yalnız takım yönündeki açısal pencere (u = r·cosΔ ≥ h > 0, |r·sinΔ − s0| ≤ Rt)
    let jw = this.nth;
    if (h > 0.05) jw = Math.ceil((Math.min(Math.PI / 2, Math.asin(Math.min(1, (Math.abs(s0) + Rt) / h)) + 2 * dth)) / dth);
    const jc = Math.round(phi / dth), full = 2 * jw + 1 >= this.nth;
    for (let i = i0; i <= i1; i++) {
      const dd = this.dAt(i) - z0;
      if (Math.abs(dd) >= Rt || this.rowMax[i] <= h) continue;
      const w = Math.sqrt(Rt * Rt - dd * dd), sa = s0 - w, sb = s0 + w;
      const o = i * this.nth;
      let touched = false;
      for (let q = full ? 0 : -jw, qe = full ? this.nth - 1 : jw; q <= qe; q++) {
        const j = full ? q : ((jc + q) % this.nth + this.nth) % this.nth;
        const D = j * dth - phi, cs = Math.cos(D), sn = Math.sin(D);
        let lo = 0, hi = Infinity;
        // a ≤ k·t ≤ b
        const band = (k, a, b) => {
          if (Math.abs(k) < 1e-12) { if (0 < a - 1e-9 || 0 > b + 1e-9) { lo = 1; hi = 0; } return; }
          let t1 = a / k, t2 = b / k; if (t1 > t2) [t1, t2] = [t2, t1];
          if (t1 > lo) lo = t1; if (t2 < hi) hi = t2;
        };
        band(sn, sa, sb);
        band(cs, h, Infinity);
        if (!(lo <= hi)) continue;
        const k = o + j, r = this.r[k];
        if (r <= lo + 1e-4) continue;
        const rem = this.cutCell(k, lo, r <= hi + 1e-4 ? Infinity : hi);
        if (rem >= 0) { removed = Math.max(removed, rem); touched = true; dirty = true; }
      }
      if (touched) this.recomputeRow(i);
    }
    if (dirty) this.markDirty(i0, i1);
    return removed;
  }
}

// ---- takım kesme profilleri (dönen iş mili) ----
function turnLower(tool, rp, zp) {
  // kesme modeli = ekrandaki ucun dış hattı (insertOutline): x takım çerçevesinde arka yana (d = zp − x)
  const T = insertLowerTable(tool);
  return { d0: zp - T.xMax, d1: zp - T.xMin, f: (d) => rp + T.at(zp - d) };
}
function bladeLower(tool, rp, zp) {
  const w = tool.width || 2;
  // zRef 'back': takım Z referansı ayna tarafı kenar (atölye ofset alışkanlığı) → kesik [zp−w, zp]
  return tool.zRef === 'back' ? { d0: zp - w, d1: zp, f: () => rp } : { d0: zp, d1: zp + w, f: () => rp };
}
/** Hareketin t anındaki makine konumu. Yayda (G2/G3, her düzlem) program noktası + sabit ofset — doğrusal
 *  ara değer yayın ortasını kaçırır (G19 helis cebinde Z değişimi kaybolurdu). Bkz. pose.js poseOf. */
function machAt(m, t, p) {
  if (!m.mFrom || !m.mTo) return p;
  if (m.kind === 'arc') {
    const a = m.mFrom, f = m.from;
    return { X: p.X + (a.X - f.X), Y: (p.Y || 0) + ((a.Y || 0) - (f.Y || 0)), Z: p.Z + (a.Z - f.Z), C: p.C ?? a.C };
  }
  return lerpM(m.mFrom, m.mTo, t);
}
function threadLower(tool, rp, zp) {
  return { d0: zp - 1.2, d1: zp + 1.2, f: (d) => rp + Math.abs(d - zp) / Math.tan(30 * DEG) };
}
function shapeFor(tool) {
  if (tool.type === 'turn') return turnLower;
  if (tool.type === 'groove' || tool.type === 'cutoff') return bladeLower;
  if (tool.type === 'thread') return threadLower;
  return null;
}

/**
 * Simülasyon motoru. step(t) ile zamanda ileri gider.
 */
/** Çevre yönünde dilim sayısı: çubuk çevresinde ≈ 0.15 mm adım (çapraz delik ve düzlük kenarları düzgün görünür), 120…360, 8'in katı */
export function stockNth(barDia) { return Math.min(360, Math.max(120, Math.ceil(Math.PI * (barDia || 20) / 0.15 / 8) * 8)); }

/** Elle G-kod (işlem listesi yok): $2'de G131 yakalamadan ÖNCE G130 (G55) çerçevesinde takımla hareket varsa atölye
 *  örtüşen çevrimidir — karşı mil arka işlemleri önceki parçaya yapar (gerçek P2 düzeni: arka ops → N100 G131). */
export function gcodeOverlap(project, sim) {
  if (project.part?.source !== 'gcode') return false;
  const ms = sim.paths[1]?.moves || [];
  const pick = ms.findIndex(m => m.state?.wo === 'G131');
  if (pick < 0) return false;
  return ms.slice(0, pick).some(m => m.state?.tool && m.state.wo === 'G55' && (m.kind === 'feed' || m.kind === 'arc'));
}

export class StockSim {
  constructor(project, sim, opts = {}) {
    this.project = project;
    this.sim = sim;
    const L = project.part.length;
    this.L = L;
    const cut = project.tools.find(t => t.type === 'cutoff');
    this.cutW = cut ? cut.width : 2;
    const cutOp = project.ops.find(o => o.type === 'cutoff' && o.enabled);
    this.bs = cutOp ? Math.max(0, +cutOp.params.backStock || 0) : 0;   // arka alın payı (kesme L+bs'de)
    this.opts = { dMin: -(project.stock.faceStock + 1), dMax: L + this.cutW + 12, dz: 0.05, nth: stockNth(project.stock.barDia), R: project.stock.barDia / 2 };
    this.moves = [];
    for (const p of sim.paths) for (const m of p.moves) if (!opts.only || m.path === opts.only) this.moves.push(m);
    this.moves.sort((a, b) => a.t0 - b.t0 || a.path - b.path);
    // elle yazılan G-kod: hedef parça boyu yok → ızgara, P1'in kesici takımla gittiği en uzak Z'yi kapsar (en çok 400 mm)
    if (project.part.source === 'gcode') {
      let zm = 0;
      for (const m of this.moves) if (m.path === 1 && m.state?.tool && Number.isFinite(m.to?.Z)) zm = Math.max(zm, m.to.Z);
      this.opts.dMax = Math.min(400, Math.max(this.opts.dMax, zm + this.cutW + 2));
    }
    // ölçüm hassasiyeti (inceleme penceresi): daha ince ızgara
    if (opts.grid?.dz > 0) this.opts.dz = opts.grid.dz;
    if (opts.grid?.nth > 0) this.opts.nth = Math.round(opts.grid.nth / 8) * 8;
    this.totalTime = Math.max(0, ...sim.paths.map(p => p.totalTime || 0));
    this.collider = opts?.bodies === false ? null : new Collider(project, this);
    // örtüşen çevrim: karşı iş mili çevrim başında önceki parçayı tutar (ön işlemleri bu programın $1'i ile yapılmış)
    this.overlap = !opts.only && (!!project.sync?.overlap || project.post?.dialect === 'kayar') && (!!project.ops.find(o => o.type === 'pickoff' && o.enabled) || gcodeOverlap(project, sim)) && sim.paths.length > 1;
    if (this.overlap) {
      const pre = phase(0, 0.35, () => new StockSim(project, sim, { only: 1, bodies: false }).runAll());
      this.prevTemplate = pre.stock.clone();
      this.prev = pre.stock.clone();
    }
    this.reset();
  }
  reset() {
    if (this.stock) this.stock.reinit(); else this.stock = new Stock(this.opts);
    // çubuk ön alnının önünde malzeme yok
    const S = this.stock, fs = this.project.stock.faceStock;
    for (let i = 0; i < S.nz; i++) if (S.dAt(i) < -fs - 1e-6) { S.r.fill(0, i * S.nth, (i + 1) * S.nth); S.rowMax[i] = 0; }
    S.markDirty(0, S.nz - 1);
    this.mi = 0; this.t = 0; this.pending = [];
    this.state = { mainOpen: false, frontWorld: null, barOffset: 0, z1: -1, subClosed: !!this.overlap, separated: false, attached: 'main', mainC: 0, subC: 0, prev: this.overlap ? 'sub' : null };
    if (this.overlap) { this.prev.copyFrom(this.prevTemplate); this.prev.markDirty(0, this.prev.nz - 1); }
    this.collisions = [];
    this.events = [];
    if (this.collider) this.collider.found.clear();
  }
  /** t zamanına kadar ilerle (geri gidilirse baştan). Başlamış ama bitmemiş hareketler ayrı tutulur. */
  seek(t) {
    if (t < this.t - 1e-9) this.reset();
    const frac = (m) => (m.t1 > m.t0 ? Math.min(1, (t - m.t0) / (m.t1 - m.t0)) : 1);
    // önce yarım kalanlar (zaman sırasıyla)
    const still = [];
    for (const it of this.pending) {
      const f = frac(it.m);
      if (f > it.f) { this.applyMove(it.m, it.f, f); it.f = f; }
      if (it.f < 1) still.push(it);
    }
    this.pending = still;
    while (this.mi < this.moves.length && (this.moves[this.mi].t0 < t || (this.moves[this.mi].t0 <= t && this.moves[this.mi].t1 <= t))) {
      if ((this.mi & 63) === 0) report(this.mi / this.moves.length, 'Talaş kaldırma simülasyonu');
      const m = this.moves[this.mi++];
      const f = frac(m);
      this.applyMove(m, 0, f);
      if (f < 1) this.pending.push({ m, f });
    }
    this.t = t;
  }
  runAll() {
    if (this.overlap) phase(0.35, 1, () => this.seek(Infinity)); else this.seek(Infinity);
    report(1, 'Talaş kaldırma simülasyonu');
    return this;
  }
  /** Bitmiş parça ızgarası (Verify): örtüşen çevrimde arka işlemleri bu çevrimde yapılan önceki parça */
  resultStock() { return this.overlap ? this.prev : this.stock; }
  /** kanal için t anındaki hareket (ikili arama) */
  currentMove(path, t = this.t) {
    const ms = this.sim.paths[path - 1]?.moves;
    if (!ms || !ms.length) return null;
    let lo = 0, hi = ms.length - 1, best = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (ms[mid].t0 <= t) { best = mid; lo = mid + 1; } else hi = mid - 1;
    }
    // aynı t0'lı sıfır süreli olaylarda sonuncusunu al
    return ms[best];
  }

  applyMove(m, fa, fb) {
    const st = this.state;
    if (m.kind === 'event') {
      if (fb < 1) return;
      switch (m.event) {
        case 'zeroSet':
          // G125 (çubuk dayamada Z sıfırı): çubuk ön alnı bu anda dayamada → parça koordinatı 0 kesme düzleminde
          if (m.path === 1) { if (st.mainOpen) st.frontWorld = m.mTo?.Z ?? 0; else st.barOffset = 0; }   // program Z = parça koordinatı (ham alın −alın payında)
          break;
        case 'mainChuckOpen': st.frontWorld = this.mainFrontWorld(m.mTo.Z); st.mainOpen = true; break;
        case 'mainChuckClose': st.mainOpen = false; st.barOffset = st.frontWorld - m.mTo.Z; break;
        case 'subChuckClose': st.subClosed = true; this.checkSeparation(); break;
        case 'subChuckOpen':
          st.subClosed = false;
          if (st.prev === 'sub') { st.prev = 'ejected'; this.events.push({ t: m.t1, type: 'eject' }); }
          else if (st.attached === 'sub') { st.attached = 'ejected'; this.events.push({ t: m.t1, type: 'eject' }); }
          break;
        case 'partEject': if (st.prev === 'sub') st.prev = 'ejected'; else if (st.attached === 'sub') st.attached = 'ejected'; break;
      }
      return;
    }
    if (m.path === 1 && m.mTo) st.z1 = m.mTo.Z;
    if (m.kind === 'wait' || m.kind === 'dwell') return;
    const tool = m.state.tool;
    if (!tool) { this.checkBodies(m, fa, fb); return; } // takımsız hareket (karşı iş mili transferi) de kontrol edilir
    // gang takımlarında ızgaradan (0.05) ince adım: V/burun profili ayrıklaştırma hatası < 0.01 mm
    const stepLen = (m.path === 1 && tool.unit === 'gang') || (m.path === 2 && tool.type === 'turn') ? (tool.type === 'thread' ? 0.005 : 0.0125) : tool.unit === 'cross' ? 0.06 : 0.04;
    let steps = Math.max(1, Math.ceil(moveLen(m) * (fb - fa) / stepLen));
    // arka eksenel freze, sabit C'de doğrusal hareket: tek tarama kapsülü (yönden bağımsız kesin sonuç)
    if (m.path === 2 && tool.live && tool.unit === 'back' && m.kind !== 'arc' && Math.abs((m.to.C || 0) - (m.from.C || 0)) < 1e-9) steps = 1;
    let maxRemoved = 0;
    if (m.path === 1 && tool.unit === 'gang') {
      maxRemoved = this.gangSweep(m, tool, fa, fb, steps);
    } else {
      let prevP = movePoint(m, fa), prevM = machAt(m, fa, prevP);
      for (let k = 1; k <= steps; k++) {
        const t = fa + (fb - fa) * k / steps;
        const p = movePoint(m, t);
        const mp = machAt(m, t, p);
        const removed = this.cutAt(m, tool, p, mp, prevP, prevM);
        if (removed > maxRemoved) maxRemoved = removed;
        prevP = p; prevM = mp;
      }
    }
    if (m.kind === 'rapid' && this.collider?.cfg.checkRapid !== false && maxRemoved > (this.collider ? +this.collider.cfg.rapidTol : 0.02)) {
      if (!this.collisions.some(c => c.path === m.path && c.line === m.line)) {
        this.collisions.push({ path: m.path, line: m.line, msg: `Bindirme: G0 hızlı hareketle malzemeye girildi (${maxRemoved.toFixed(2)} mm) — ${tool.name}`, t: m.t0 });
      }
    }
    if (tool.type === 'cutoff') this.checkSeparation();
    this.checkBodies(m, fa, fb);
  }

  /** Makine gövdesi çarpışması: hareket boyunca ~1 mm aralıklarla iki kanalın eşzamanlı konumu */
  checkBodies(m, fa, fb) {
    if (!this.collider || !(fb > fa) || m.t1 <= m.t0) return;
    const n = Math.max(1, Math.ceil(moveLen(m) * (fb - fa) / 1.0));
    const other = m.path === 1 ? 2 : 1;
    for (let k = 1; k <= n; k++) {
      const f = fa + (fb - fa) * k / n;
      const t = m.t0 + (m.t1 - m.t0) * f;
      const mo = this.currentMove(other, t);
      const pm = poseOf(m, t, m.path, this.project.machine), po = poseOf(mo, t, other, this.project.machine);
      const [p1, p2] = m.path === 1 ? [pm, po] : [po, pm];
      const [s1, s2] = m.path === 1 ? [m.state, mo?.state] : [mo?.state, m.state];
      for (const c of this.collider.check(t, p1, p2, s1, s2, m.path, m.line)) this.collisions.push(c);
    }
  }

  /** Gang tornalama takımı: hareket boyunca alt sınırı biriktir, tek seferde uygula */
  gangSweep(m, tool, fa, fb, steps) {
    const S = this.stock, shape = shapeFor(tool);
    if (!shape) return 0;
    if (!this.capBuf || this.capBuf.length !== S.nz) this.capBuf = new Float32Array(S.nz);
    const cap = this.capBuf;
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k <= steps; k++) {
      const t = fa + (fb - fa) * k / steps;
      const p = movePoint(m, t);
      const mp = machAt(m, t, p);
      const sh = shape(tool, p.X / 2, this.mainFrontWorld(mp.Z));
      const i0 = Math.max(0, S.idx(sh.d0)), i1 = Math.min(S.nz - 1, S.idx(sh.d1));
      if (i0 > i1) continue;
      if (lo > hi) { for (let i = i0; i <= i1; i++) cap[i] = Infinity; lo = i0; hi = i1; }
      else {
        if (i0 < lo) { for (let i = i0; i < lo; i++) cap[i] = Infinity; lo = i0; }
        if (i1 > hi) { for (let i = hi + 1; i <= i1; i++) cap[i] = Infinity; hi = i1; }
      }
      for (let i = i0; i <= i1; i++) { const v = sh.f(S.dAt(i)); if (v < cap[i]) cap[i] = v; }
    }
    if (!(lo <= hi)) return 0;
    const spinning = m.state.main.dir !== 'stop' && !m.state.cAxis;
    const sub = cap.subarray(lo, hi + 1);
    return spinning ? S.applyRotCap(lo, hi, sub) : this.capCheckOnly(lo, hi, sub);
  }

  mainFrontWorld(z1) { return this.state.mainOpen ? this.state.frontWorld : z1 + this.state.barOffset; }

  cutAt(m, tool, p, mp, prevP = p, prevM = mp) {
    const st = this.state, S = this.stock;
    if (m.path === 1) {
      if (st.attached !== 'main' && st.separated && tool.type !== 'cutoff') {
        // parça ayrıldı: kalan çubuk (d > L+w) yalnızca
      }
      const d = this.mainFrontWorld(mp.Z); // takım ucu dünya x=0 → parça çerçevesinde d
      const rp = p.X / 2;
      const spinning = m.state.main.dir !== 'stop' && !m.state.cAxis;
      if (tool.unit === 'gang') {
        const shape = shapeFor(tool);
        if (!shape) return 0;
        const sh = shape(tool, rp, d);
        const i0 = S.idx(sh.d0), i1 = S.idx(sh.d1);
        const cap = new Array(i1 - i0 + 1);
        for (let i = i0; i <= i1; i++) cap[i - i0] = sh.f(S.dAt(i));
        if (!spinning) return this.capCheckOnly(i0, i1, cap);
        return S.applyRotCap(i0, i1, cap);
      }
      if (tool.unit === 'front') {
        // eksenel takım: uç d konumunda, eksende (X≈0)
        if (Math.abs(p.X) > 0.05 || Math.abs(p.Y) > 0.05) {
          // eksen dışında: dış yüzeye çarpma kontrolü
          return this.axialOffCenter(tool, d, p);
        }
        return S.applyInner(S.idx(-10), S.idx(d), innerFn(tool, d));
      }
      if (tool.unit === 'cross') {
        const phi = -(mp.C || 0) * DEG;
        const slope = tool.type === 'ldrill' ? 1 / Math.tan(((tool.tipAngle || 118) / 2) * DEG) : 0;
        const rem = S.applyRadial(phi, p.X / 2, p.Y, d, tool.dia / 2, slope, isBallMill(tool));
        // matkap: deliği görüntü için analitik kaydet (uç yarıçap altına indiyse)
        if (tool.type === 'ldrill' && p.X / 2 < S.R - 1e-3) S.addHole(d, phi, p.Y || 0, tool.dia / 2, p.X / 2, slope);
        return rem;
      }
      return 0;
    }
    // ---- kanal 2: karşı iş milindeki parça (örtüşen çevrimde önceki parça) ----
    if (m.state.wo !== 'G55') return 0;
    const S2 = this.subStock();
    return S2 ? this.cutSub(m, tool, p, mp, prevP, prevM, S2) : 0;
  }

  /** Karşı iş milinin tuttuğu parçanın ızgarası (yoksa null) */
  subStock() { return this.state.prev === 'sub' ? this.prev : this.state.attached === 'sub' ? this.stock : null; }

  cutSub(m, tool, p, mp, prevP, prevM, S) {
    const db = this.L - p.Z; // arka alından derinlik → ön çerçeve
    if (tool.type === 'turn') {
      // arka tornalama: ön tornalama kesme profili arka alından aynalanır (z' = L − d)
      const spinning = m.state.sub.dir !== 'stop' && !m.state.subCAxis;
      const sh = turnLower(tool, p.X / 2, p.Z);
      // yalnız karşı iş milindeki parça satırları (arkadaki çubuk aynı ızgarada; ona dokunulmaz)
      const i0 = S.idx(this.L - sh.d1), i1 = Math.min(S.idx(this.L - sh.d0), S.idx(this.L + this.bs + 0.5 * this.cutW));
      if (i1 < i0) return 0;
      const cap = new Array(i1 - i0 + 1);
      for (let i = i0; i <= i1; i++) cap[i - i0] = sh.f(this.L - S.dAt(i));
      return spinning ? S.applyRotCap(i0, i1, cap) : this.capCheckOnly(i0, i1, cap, S);
    }
    if (tool.live && tool.unit === 'back' && (tool.type === 'endmill' || tool.type === 'ldrill')) {
      // arka eksenel tahrikli takım: parça çerçevesinde disk merkezi (takım dünya +z'de, parça C2 kadar dönmüş)
      const rho = p.X / 2;
      if (Math.abs(rho) < 0.02 && Math.abs(prevP.X) < 0.04 && tool.type === 'ldrill') return S.applyInner(S.idx(db), S.idx(this.L + 1), innerFnBack(tool, db));
      const thA = Math.PI / 2 - (prevM.C || 0) * DEG, rA = prevP.X / 2;
      const thB = Math.PI / 2 - (mp.C || 0) * DEG;
      // derinlik: iki uçtan sığ olanı değil, adım boyunca en derin (adımlar küçük)
      const dTip = Math.min(db, this.L - prevP.Z);
      const ay = rA * Math.cos(thA), az = rA * Math.sin(thA), by = rho * Math.cos(thB), bz = rho * Math.sin(thB), Rt = tool.dia / 2;
      if (!isBallMill(tool)) return S.applyAxialCapsule(S.idx(dTip), S.idx(this.L + this.bs + 0.5), ay, az, by, bz, Rt);
      // küre uç: uçtan R içindeki satırlarda kesit yarıçapı √(R² − (R − e)²)
      let rm = 0;
      const iTip = S.idx(dTip), iBall = S.idx(dTip + Rt);
      for (let i = iTip; i < iBall; i++) {
        const e = S.dAt(i) - dTip; if (e < 0) continue;
        const ri = Math.sqrt(Math.max(0, Rt * Rt - (Rt - e) ** 2));
        if (ri > 1e-4) rm = Math.max(rm, S.applyAxialCapsule(i, i, ay, az, by, bz, ri));
      }
      return Math.max(rm, S.applyAxialCapsule(iBall, S.idx(this.L + this.bs + 0.5), ay, az, by, bz, Rt));
    }
    if (tool.unit === 'back' || tool.unit === 'rear') {
      if (tool.type === 'drill' || tool.type === 'center' || tool.type === 'tap') {
        if (Math.abs(p.X) > 0.05) return 0;
        return S.applyInner(S.idx(db), S.idx(this.L + 1), innerFnBack(tool, db));
      }
    }
    return 0;
  }

  capCheckOnly(i0, i1, cap, S = this.stock) {
    // iş mili dururken tornalama takımı malzemeye değerse çarpışma
    let worst = 0;
    for (let i = Math.max(0, i0); i <= Math.min(S.nz - 1, i1); i++) {
      const c = cap[i - i0];
      if (c < S.maxR(i) - 0.02 && S.maxR(i) > S.rin[i]) worst = Math.max(worst, S.maxR(i) - c);
    }
    return worst;
  }
  axialOffCenter(tool, d, p) {
    const S = this.stock, i = S.idx(d);
    if (i < 0 || i >= S.nz) return 0;
    const reach = Math.hypot(p.X / 2, p.Y) - tool.dia / 2;
    const mr = S.maxR(i);
    return mr > S.rin[i] + 1e-3 && mr > reach + 0.02 ? mr - Math.max(reach, S.rin[i]) : 0;
  }
  checkSeparation() {
    const st = this.state;
    if (st.separated) { if (st.subClosed && st.attached === 'main') st.attached = 'sub'; return; }
    const S = this.stock;
    const i0 = S.idx(this.L + this.bs + 0.05), i1 = S.idx(this.L + this.bs + this.cutW - 0.05);
    for (let i = i0; i <= i1; i++) if (S.maxR(i) > Math.max(0.15, S.rin[i] + 0.01)) {
      // en az bir dilim tam kesildiyse yeterli
      let full = false;
      for (let k = i0; k <= i1; k++) if (S.maxR(k) <= Math.max(0.15, S.rin[k] + 0.01)) { full = true; break; }
      if (!full) return;
      break;
    }
    st.separated = true;
    st.attached = st.subClosed ? 'sub' : 'dropped';
    this.events.push({ t: this.t, type: st.attached === 'sub' ? 'pick' : 'drop' });
  }
}

function innerFn(tool, dTip) {
  const R = (tool.type === 'tap' ? tool.dia - tool.pitch : tool.dia) / 2;
  const half = ((tool.type === 'tap' ? 118 : tool.tipAngle || 118) / 2) * DEG;
  return (d) => (d > dTip ? 0 : Math.min(R, (dTip - d) * Math.tan(half)));
}
function innerFnBack(tool, dTip) {
  const R = (tool.type === 'tap' ? tool.dia - tool.pitch : tool.dia) / 2;
  const half = ((tool.type === 'tap' ? 118 : tool.tipAngle || 118) / 2) * DEG;
  return (d) => (d < dTip ? 0 : Math.min(R, (d - dTip) * Math.tan(half)));
}
function moveLen(m) {
  if (m.kind === 'arc') return m.arc.length;
  const a = m.from, b = m.to;
  const dc = Math.abs((b.C || 0) - (a.C || 0)) * DEG;
  // C hareketi: yüzey yayı (G7.1 yarıçapı ya da güncel yarıçap) — adımlar yüzeyde ≤ adım boyu kalsın
  const rc = m.state?.cylR > 0 ? m.state.cylR : Math.max(Math.abs(a.X), Math.abs(b.X)) / 2 + 1;
  return Math.hypot((b.X - a.X) / 2, (b.Y || 0) - (a.Y || 0), b.Z - a.Z, dc * rc);
}
function lerpM(a, b, t) {
  return { X: a.X + (b.X - a.X) * t, Y: a.Y + (b.Y - a.Y) * t, Z: a.Z + (b.Z - a.Z) * t, C: a.C + (b.C - a.C) * t };
}

// ---- hedef (ideal parça) ve karşılaştırma ----
/** Profil + özelliklerden ideal hedef ızgarası */
export function buildTarget(project, opts) {
  const T = new Stock(opts);
  const prof = project.part.profile;
  // profil örnekle
  const L = project.part.length;
  for (let i = 0; i < T.nz; i++) {
    const d = T.dAt(i);
    let r = 0;
    if (d >= 0 && d <= L) r = profileR(prof, d);
    else r = -1; // parça dışı
    const o = i * T.nth;
    for (let j = 0; j < T.nth; j++) T.r[o + j] = r;
  }
  // serbest çizim parçası: iç profil (delik, düz dip, iç kanal) doğrudan hedefe
  if (project.part.inner) for (let i = 0; i < T.nz; i++) { const d = T.dAt(i); if (d >= 0 && d <= L) T.rin[i] = Math.max(T.rin[i], profileR(project.part.inner, d)); }
  T.lowAllowed = new Float32Array(T.nz).fill(NaN);   // diş bölgesi: izin verilen alt sınır
  T.innerFree = new Uint8Array(T.nz);                  // delik giriş pahı / matkap ucu konisi
  for (const f of project.part.features) {
    if (f.type === 'thread') {
      const minor = f.dia / 2 - 0.6134 * f.pitch - 0.01;
      // giriş (1.5P) ve V uçlu çıkış: yalnız diş çapını aşmayan malzeme (büyük omuz dişlenmez)
      const runOut = (f.dia / 2 - minor) / Math.tan(60 * DEG) + 0.05;
      for (let i = T.idx(f.z0 - 1.5 * f.pitch); i <= T.idx(f.z1 + runOut); i++) {
        if (i < 0 || i >= T.nz) continue;
        const d = T.dAt(i);
        if (d >= f.z0 && d <= f.z1 || profileR(prof, d) <= f.dia / 2 + 0.01) T.lowAllowed[i] = minor;
      }
    } else if (f.type === 'axialHole') {
      const R = f.dia / 2;
      const cone = R / Math.tan(59 * Math.PI / 180);
      for (let i = 0; i < T.nz; i++) {
        const d = T.dAt(i);
        const inHole = f.side === 'front' ? d >= 0 && d <= f.depth : d <= L && d >= L - f.depth;
        if (inHole) T.rin[i] = Math.max(T.rin[i], R);
        const fromEnd = f.side === 'front' ? d : L - d;
        if (fromEnd >= -0.1 && fromEnd <= 0.6) T.innerFree[i] = 1;                       // giriş pahı
        if (fromEnd > f.depth && fromEnd <= f.depth + cone + 0.1) T.innerFree[i] = 1;      // uç konisi
      }
    } else if (f.type === 'crossHole') {
      crossHoleCut(T, f, prof, project);
    } else if (f.type === 'flat') {
      const phi = -f.c * DEG;
      let Rl = 0;
      const e = Math.min(0.1, (f.z1 - f.z0) / 4);
      for (let z = f.z0 + e; z <= f.z1 - e + 1e-9; z += 0.05) Rl = Math.max(Rl, profileR(prof, z));
      const h = Rl - f.depth;
      for (let i = T.idx(f.z0); i <= T.idx(f.z1); i++) {
        const o = i * T.nth;
        for (let j = 0; j < T.nth; j++) {
          let D = j * 2 * Math.PI / T.nth - phi; D = Math.atan2(Math.sin(D), Math.cos(D));
          const cs = Math.cos(D);
          if (cs > 0.02 && T.r[o + j] * cs > h) T.r[o + j] = h / cs;
        }
      }
    } else if (f.type === 'pocket') {
      const phi = -f.c * DEG;
      const Rl = profileR(prof, f.z);
      T.applyRadial(phi, Rl - f.depth, 0, f.z, f.dia / 2, 0);
    } else if (f.type === 'polygon') {
      // çapta çokgen: her kenar bir düzlük (h = anahtar ağzı / 2)
      const h = f.af / 2;
      for (let k = 0; k < f.n; k++) {
        const phi = -((f.c || 0) + (360 * k) / f.n) * DEG;
        for (let i = Math.max(0, T.idx(f.z0)); i <= Math.min(T.nz - 1, T.idx(f.z1)); i++) {
          const o = i * T.nth;
          for (let j = 0; j < T.nth; j++) {
            let D = j * 2 * Math.PI / T.nth - phi; D = Math.atan2(Math.sin(D), Math.cos(D));
            const cs = Math.cos(D);
            if (cs > 0.02 && T.r[o + j] * cs > h) T.r[o + j] = h / cs;
          }
        }
      }
    } else if (f.type === 'odSlot') {
      // silindirik kanal: yüzey boyunca örnekle (programdaki gibi derinlik bölgedeki en büyük yarıçaptan)
      let Rl = 0;
      const zl = Math.min(f.z0, f.z1) - f.width / 2 + 0.01, zh = Math.max(f.z0, f.z1) + f.width / 2 - 0.01;
      for (let z = zl; z <= zh + 1e-9; z += 0.05) Rl = Math.max(Rl, profileR(prof, z));
      const len = Math.hypot(f.z1 - f.z0, (f.c1 - f.c0) * DEG * Rl);
      const n = Math.max(1, Math.ceil(len / 0.05));
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        T.applyRadial(-(f.c0 + (f.c1 - f.c0) * t) * DEG, Rl - f.depth, 0, f.z0 + (f.z1 - f.z0) * t, f.width / 2, 0);
      }
    } else if (f.type === 'engrave') {
      // çapa yazı: çizgiler boyunca takım izi (programdaki gibi G7.1: Z ve C doğrusal)
      // iz genişliği: bu özelliği işleyen gravür işleminin takım çapı
      const op = project.ops.find(o => o.enabled && o.type === 'engrave' && o.params.featureId === f.id);
      const tl = op && project.tools.find(t => t.id === op.toolId);
      if (!tl) continue;
      const Rl = profileR(prof, f.z), rt = tl.dia / 2;
      for (const st of engraveStrokes(f, Rl)) for (let k = 1; k < st.length; k++) {
        const a = st[k - 1], b = st[k];
        const len = Math.hypot(b.z - a.z, (b.c - a.c) * DEG * Rl), n = Math.max(1, Math.ceil(len / 0.05));
        for (let q = 0; q <= n; q++) { const t = q / n; T.applyRadial(-(a.c + (b.c - a.c) * t) * DEG, Rl - f.depth, 0, a.z + (b.z - a.z) * t, rt, 0); }
      }
    } else if (f.type === 'faceSlot' && f.side === 'back') {
      // arka alın kanalı: X2 doğrultusunda merkezden geçen kanal (C2 = c)
      const Rb = profileR(prof, L - 0.01), rt = f.width / 2;
      const th = Math.PI / 2 - (f.c || 0) * DEG;
      const q = Rb + rt + 1;
      T.applyAxialCapsule(T.idx(L - f.depth), T.idx(L + 0.5), q * Math.cos(th), q * Math.sin(th), -q * Math.cos(th), -q * Math.sin(th), rt);
    } else if (f.type === 'facePolygon' && f.side === 'back') {
      // arka alın çokgeni: parça (y_p, z_p) = hipotetik (y, x)
      const half = Math.PI / f.n, rot = (f.c || 0) * DEG;
      for (let i = Math.max(0, T.idx(L - f.depth)); i <= Math.min(T.nz - 1, T.idx(L)); i++) {
        const o = i * T.nth;
        for (let j = 0; j < T.nth; j++) {
          const th = j * 2 * Math.PI / T.nth;
          const psi = Math.atan2(Math.cos(th), Math.sin(th));
          let dl = (psi - rot + half) % (2 * half); if (dl < 0) dl += 2 * half; dl -= half; // kenar normaline açı [-π/n, π/n)
          const h = (f.af / 2) / Math.cos(dl);
          if (T.r[o + j] > h) T.r[o + j] = h;
        }
      }
    }
  }
  threadCrossLow(T, project, prof);
  // bölgesel frezeleme işlemleri hedef geometrinin parçasıdır (Mastercam'de çizilen bölge gibi): C yönünde düzlem, çokgen içinde
  for (const op of project.ops || []) {
    if (op.type !== 'areaMill' || !op.enabled) continue;
    const poly = (op.params.region || []).map(q => ({ z: +q.z, y: +q.y }));
    if (poly.length < 3 || !(op.params.depth > 0)) continue;
    const zs = poly.map(q => q.z), z0 = Math.min(...zs), z1 = Math.max(...zs);
    let Rl = 0;
    for (let z = z0; z <= z1 + 1e-9; z += 0.05) Rl = Math.max(Rl, profileR(prof, z));
    const h = Rl - op.params.depth, phi = -(+op.params.c || 0) * DEG;
    const inside = (z, y) => { let c = false; for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) { const A = poly[a], B = poly[b]; if ((A.z > z) !== (B.z > z) && y < (B.y - A.y) * (z - A.z) / (B.z - A.z) + A.y) c = !c; } return c; };
    for (let i = Math.max(0, T.idx(z0)); i <= Math.min(T.nz - 1, T.idx(z1)); i++) {
      const d = T.dAt(i), o = i * T.nth;
      for (let j = 0; j < T.nth; j++) {
        let D = j * 2 * Math.PI / T.nth - phi; D = Math.atan2(Math.sin(D), Math.cos(D));
        const cs = Math.cos(D);
        if (cs <= 0.02 || T.r[o + j] * cs <= h) continue;
        // düzlem üstündeki nokta bölgede mi (yanal konum = h·tanD)
        if (inside(d, h * Math.tan(D))) T.r[o + j] = h / cs;
      }
    }
  }
  // simültane frezeleme: seçili bölgede hedef = 3D modelin gerçek yüzeyi (+ üst ölçü)
  for (const op of project.ops || []) {
    if (op.type !== 'simMill' || op.enabled === false || !(op.params.faceIds || []).length) continue;
    const part = project.part;
    if (!part.mesh || !part.fixture) continue;
    const cl = surfaceCloud(part.mesh, (q) => toPart(part.fixture, q), op.params.faceIds);
    const reg = selRegion(cl);
    if (!reg) continue;
    const leave = Math.max(0, +op.params.stockLeave || 0);
    const best = new Float32Array(T.nz * T.nth).fill(-1);
    for (let k = 0; k < cl.n; k++) {
      const i = T.idx(cl.d[k]);
      if (i < 0 || i >= T.nz) continue;
      let th = Math.atan2(cl.b[k], cl.a[k]); if (th < 0) th += 2 * Math.PI;
      const j = Math.round(th / (2 * Math.PI) * T.nth) % T.nth;
      const r = Math.hypot(cl.a[k], cl.b[k]);
      if (r > best[i * T.nth + j]) best[i * T.nth + j] = r;
    }
    const inC = (j) => { if (reg.full) return true; const c = (((-j * 360 / T.nth) % 360) + 360) % 360; const c0 = reg.c0 % 360; const w = reg.c1 - reg.c0; return ((c - c0 + 360) % 360) <= w; };
    for (let i = Math.max(0, T.idx(reg.z0)); i <= Math.min(T.nz - 1, T.idx(reg.z1)); i++) {
      for (let j = 0; j < T.nth; j++) {
        if (!inC(j)) continue;
        const v = best[i * T.nth + j];
        if (v >= 0 && v + leave < T.r[i * T.nth + j]) T.r[i * T.nth + j] = v + leave;
      }
    }
  }
  return T;
}

/** Çapraz delik hedefi. Kör delikte derinlik (dip çapı / derinlik) matkabın tam çaplı kısmına göredir;
 *  tahrikli matkabın uç konisi (delen işlemin takımından) dibin altına iner — programdaki gibi. */
function crossHoleCut(G, f, prof, project) {
  const phi = -f.c * DEG, Rl = profileR(prof, f.z), R = f.dia / 2;
  if (f.through) { G.applyRadial(phi, -Rl, 0, f.z, R, 0); G.applyRadial(phi + Math.PI, -Rl, 0, f.z, R, 0); return; }
  const op = project.ops.find(o => o.enabled && o.type === 'crossDrill' && o.params.featureId === f.id);
  const tl = op && project.tools.find(t => t.id === op.toolId);
  const slope = tl && tl.type === 'ldrill' ? 1 / Math.tan(((tl.tipAngle || 118) / 2) * DEG) : 0;
  const hb = f.depthDia != null ? f.depthDia / 2 : Rl - f.depth;
  // konik dip: yanal konum yarıçapa bağlı (r·sinΔ) → sabit noktaya kadar yinele (simülasyondaki kademeli dalma gibi)
  for (let k = 0; k < (slope ? 12 : 1); k++) if (!G.applyRadial(phi, hb - R * slope, 0, f.z, R, slope)) break;
}

/** Dişli bölgeden geçen çapraz delik / cep: diş dibi yüzeyinde (alt sınır) delik ışın boyunca tümüyle boşaltabilir
 *  (yükseklik haritası dış yüzeyi tutar). Hücre başına alt sınır: aynı radyal kesim diş dibi yüzeyine uygulanır. */
function threadCrossLow(T, project, prof) {
  const radial = project.part.features.filter(f => f.type === 'crossHole' || f.type === 'pocket');
  if (!radial.length || !T.lowAllowed.some(v => !Number.isNaN(v))) return;
  const TL = T.clone();
  for (let i = 0; i < T.nz; i++) {
    const low = T.lowAllowed[i];
    if (Number.isNaN(low)) continue;
    const o = i * T.nth;
    for (let j = 0; j < T.nth; j++) if (TL.r[o + j] > low) TL.r[o + j] = low;
  }
  for (const f of radial) {
    if (f.type === 'pocket') { TL.applyRadial(-f.c * DEG, profileR(prof, f.z) - f.depth, 0, f.z, f.dia / 2, 0); continue; }
    crossHoleCut(TL, f, prof, project);
  }
  const n = T.nz * T.nth, lc = new Float32Array(n).fill(NaN);
  for (let i = 0; i < T.nz; i++) {
    const low = T.lowAllowed[i];
    if (Number.isNaN(low)) continue;
    for (let j = 0; j < T.nth; j++) {
      const k = i * T.nth + j;
      if (TL.r[k] < low - 1e-6) lc[k] = TL.r[k];
    }
  }
  T.lowCell = lc;
}

export function profileR(pts, d) {
  let r = 0;
  for (let k = 0; k < pts.length - 1; k++) {
    const a = pts[k], b = pts[k + 1];
    const lo = Math.min(a.z, b.z), hi = Math.max(a.z, b.z);
    if (d < lo - 1e-9 || d > hi + 1e-9) continue;
    const v = Math.abs(b.z - a.z) < 1e-12 ? Math.max(a.r, b.r) : a.r + (b.r - a.r) * (d - a.z) / (b.z - a.z);
    if (v > r) r = v;
  }
  return r;
}

/**
 * Simüle edilen stok ile hedefi karşılaştır. Dönüş: hücre başına durum (0 tamam, 1 fazla kesim, 2 kalan) ve özet
 */
export function compare(stock, target, L, tolOver = 0.02, tolUnder = 0.03, onCell = null) {
  const n = stock.nz * stock.nth;
  const status = new Uint8Array(n);
  status.fill(3); // ölçüm kapsamı dışında
  let over = 0, under = 0, overMax = 0, underMax = 0, cells = 0;
  const nb = (arr, i, j) => {
    // ±1 dilim komşulukta min/max (ızgara ayrıklaştırma toleransı)
    let mn = Infinity, mx = -Infinity;
    for (let di = -1; di <= 1; di++) {
      const ii = i + di;
      if (ii < 0 || ii >= stock.nz) continue;
      for (let dj = -1; dj <= 1; dj++) {
        const jj = (j + dj + stock.nth) % stock.nth;
        const v = arr[ii * stock.nth + jj];
        if (v < mn) mn = v; if (v > mx) mx = v;
      }
    }
    return [mn, mx];
  };
  const nbNaN = (arr, i, j) => {
    let mn = Infinity;
    for (let di = -1; di <= 1; di++) {
      const ii = i + di;
      if (ii < 0 || ii >= stock.nz) continue;
      for (let dj = -1; dj <= 1; dj++) { const v = arr[ii * stock.nth + (j + dj + stock.nth) % stock.nth]; if (v < mn) mn = v; }
    }
    return [mn];
  };
  for (let i = 0; i < stock.nz; i++) {
    const d = stock.dAt(i);
    if (d < 0.05 || d > L - 0.05) continue;
    for (let j = 0; j < stock.nth; j++) {
      const k = i * stock.nth + j;
      const s = stock.r[k], t = target.r[k];
      if (t < 0) continue;
      cells++;
      status[k] = 0;
      const [tmn0, tmx] = nb(target.r, i, j);
      let low = target.lowAllowed ? target.lowAllowed[i] : NaN;
      if (target.lowCell) { const [lmn] = nbNaN(target.lowCell, i, j); if (lmn < Infinity) low = Number.isNaN(low) ? lmn : Math.min(low, lmn); }
      const tmn = Number.isNaN(low) ? tmn0 : Math.min(tmn0, low);
      if (s < tmn - tolOver) { status[k] = 1; over++; overMax = Math.max(overMax, tmn - s); }
      else if (s > tmx + tolUnder) { status[k] = 2; under++; underMax = Math.max(underMax, s - tmx); }
      if (onCell) onCell(i, j, status[k] === 1 ? s - tmn : status[k] === 2 ? s - tmx : 0, s - t);
    }
  }
  // iç delik
  let innerOver = 0, innerUnder = 0;
  const innerStatus = new Uint8Array(stock.nz).fill(3);
  for (let i = 0; i < stock.nz; i++) {
    const d = stock.dAt(i);
    if (d < 0.1 || d > L - 0.1) continue;
    if (target.innerFree && target.innerFree[i]) continue;
    const s = stock.rin[i], t = target.rin[i];
    const tn = Math.min(target.rin[Math.max(0, i - 2)], target.rin[Math.min(stock.nz - 1, i + 2)], t);
    const tx = Math.max(target.rin[Math.max(0, i - 2)], target.rin[Math.min(stock.nz - 1, i + 2)], t);
    if (s > tx + tolOver) { innerOver++; innerStatus[i] = 1; }
    else if (s < tn - tolUnder && t > 0) { innerUnder++; innerStatus[i] = 2; }
    else if (s > 0 || t > 0) innerStatus[i] = 0;
    if (onCell) onCell(i, null, innerStatus[i] === 1 ? tx - s : innerStatus[i] === 2 ? tn - s : 0, t - s);
  }
  return { status, innerStatus, over, under, overMax, underMax, cells, innerOver, innerUnder };
}
