// Takım geometrisi (saf hesap, three.js yok): 3D model (toolMeshes.js) ile çarpışma gövdeleri aynı ölçüleri kullanır.
// Takım çerçevesi: uç orijinde, gövde +Y yönünde. Dönen takımlar Y ekseni etrafında simetrik.

const DEG = Math.PI / 180;

/** Matkap sapı: toplam boy en az 38 mm (mikro matkaplar Ø3 saplı) — 3D model ile çarpışma gövdesi aynı */
export function drillShank(t, R, tipH, fluteLen) {
  return { len: Math.max(18, 38 - tipH - fluteLen), r: Math.max(R * 0.98, (t.dia || 3) < 3 ? 1.5 : 0) };
}

/** Ön kovan bloğunun ön yüzü: takım ucundan eksenel uzaklık (mm) — bodies.js ile aynı */
export const FRONT_BLOCK_X = 30;
/** Önden eksenel delmede ulaşılabilen en derin Z (uç dahil): matkabın kesici boyu ve ön kovan bloğu */
export function frontDrillReach(t) {
  const cut = rotaryProfile(t).segs.find(s => s.cut);
  return Math.min(cut ? cut.y1 : 0, FRONT_BLOCK_X) - 0.2;
}

/** Parmak freze modeli (3d çizimler/parmak_freze_3F_D6.obj, Ø6): ağız boyu Ø6'da 20.5 mm (çapla ölçeklenir), toplam boy 50 mm */
export const ENDMILL_MODEL = { flute: 20.5, total: 50 };

/** Parmak freze ağız boyu: küre uçlu (genel ölçü) t.fluteLen (≈3·D), düz uçlu model ölçeği */
export function endmillFluteLen(t) {
  if (t.shape === 'ball') return t.fluteLen || 3 * (t.dia || 6);
  return ENDMILL_MODEL.flute * (t.dia || 6) / 6;
}

/** Dönen takım (matkap, punta, kılavuz, parmak freze) eksenel profil: [{y0, y1, r, cut}] (cut = kesici bölge) */
export function rotaryProfile(t) {
  const R = Math.max(0.3, (t.dia || 3) / 2);
  const fluteLen = Math.max(8, Math.min(45, (t.dia || 3) * 4 + 6));
  const segs = [];
  let y = 0;
  if (t.type === 'drill' || t.type === 'ldrill' || t.type === 'center') {
    const tipH = R / Math.tan(((t.tipAngle || 118) / 2) * DEG);
    if (t.type === 'center') {
      segs.push({ y0: 0, y1: tipH + 6, r: R, cut: true }); y = tipH + 6;
      segs.push({ y0: y, y1: y + 20, r: Math.max(R, 3), cut: false }); y += 20;
    } else {
      segs.push({ y0: 0, y1: tipH + fluteLen, r: R, cut: true }); y = tipH + fluteLen;
      const sh = drillShank(t, R, tipH, fluteLen);
      segs.push({ y0: y, y1: y + sh.len, r: sh.r, cut: false }); y += sh.len;
    }
  } else if (t.type === 'tap' || t.type === 'ltap') {
    const p = t.pitch || 1;
    const thr = 1 + Math.ceil(12 / p) * p;
    segs.push({ y0: 0, y1: Math.max(13, thr), r: R, cut: true }); y = 13;
    segs.push({ y0: y, y1: y + 22, r: R * 0.75, cut: false }); y += 22;
    segs.push({ y0: y, y1: y + 6, r: R * 0.85, cut: false }); y += 6;     // kare uç (köşegen ≈ 0.85·R·√2·… sınır)
  } else {
    const fl = endmillFluteLen(t);
    segs.push({ y0: 0, y1: fl, r: R, cut: true, ball: t.shape === 'ball' }); y = fl;
    segs.push({ y0: y, y1: ENDMILL_MODEL.total, r: R, cut: false }); y = ENDMILL_MODEL.total;
  }
  const holder = holderType(t);
  if (holder === 'er') {
    const D = t.unit === 'cross' && (t.dia || 0) <= 5 ? 19 : 28;
    segs.push({ y0: y - 15, y1: y - 11, r: D / 2 - 3, cut: false });     // pens
    segs.push({ y0: y - 14, y1: y - 3, r: D / 2, cut: false });          // ER somunu
  } else if (holder === 'sleeve') {
    const sl = sleeveSpan(t);
    segs.push({ ...sl, cut: false, sleeve: true });
  }
  return { segs, length: Math.max(...segs.map(s => s.y1)), holder };
}

/** Kovan tutucu (ön kovan bloğu / arka ünite): blokta SABİT konumlu; takımın sapı kovanın içine girer.
 *  y0: kesici bölgenin hemen arkası (en az 14), y1: blok arka yüzü (ön 58, arka 62). */
export function sleeveSpan(t) {
  const R = Math.max(0.3, (t.dia || 3) / 2);
  const y1 = t.unit === 'front' ? 58 : 62;
  const fluteLen = Math.max(8, Math.min(45, (t.dia || 3) * 4 + 6));
  const tipH = R / Math.tan(((t.tipAngle || 118) / 2) * DEG);
  const cutEnd = t.type === 'center' ? tipH + 6 : t.type === 'tap' || t.type === 'ltap' ? 13 : t.type === 'endmill' ? endmillFluteLen(t) : tipH + fluteLen;
  return { y0: Math.min(y1 - 10, Math.max(14, cutEnd + 3)), y1, r: Math.max(7, R + 4) };
}

export function holderType(t) {
  return t.unit === 'cross' || (t.unit === 'back' && t.live) ? 'er' : 'sleeve';
}

export function isRotaryType(t) {
  return !['turn', 'groove', 'cutoff', 'thread'].includes(t.type);
}

/** Gang tornalama/kanal/diş takımı kutuları (takım çerçevesi): [{box:[x0,x1,y0,y1,z0,z1], cut}] */
export function gangToolBoxes(t) {
  if (t.type === 'groove' || t.type === 'cutoff') {
    const w = t.width || 2;
    return [
      { box: [-w, 0, 0, 24, -6, 6], cut: true },                                          // bıçak (merkeze kadar dalabilir)
      { box: [-w / 2 + 2 - (w * 0.85 + 8) / 2, -w / 2 + 2 + (w * 0.85 + 8) / 2, 22, 34, -7, 7], cut: false }, // bıçak bağlama
      { box: [-2, 10, 29, 99, -6, 6], cut: false },                                        // sap
    ];
  }
  if (t.type === 'thread') {
    return [
      { box: [-3, 3, 0, 5.2, -1.75, 1.75], cut: true },
      { box: [-2, 10, 5.5, 10, -3.5, 3.5], cut: false },                                   // uç yuvası (dar)
      { box: [-2, 12, 10, 15.5, -6, 6], cut: false },
      { box: [0, 12, 15, 95, -6, 6], cut: false },
    ];
  }
  // tornalama: kesici uç üçgeni (x 0…~11, y 0…~10; arka boşluk kesme simülasyonunda), tutucu başı, sap
  return [
    { box: [0, 11.5, 0, 10, -1.8, 1.8], cut: true },
    { box: [0.5, 14.5, 10, 15.5, -6, 6], cut: false },
    { box: [1, 13, 15, 95, -6, 6], cut: false },
  ];
}
