// Küre uçlu parmak freze: kütüphane, tam drop-cutter (analitik), simültane frezeleme, stok kesimi, eski proje uyumu.
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'fs';
import { createRequire } from 'module';
import { TOOL_CATALOG, makeTool, isBallMill } from '../src/tools/toolLibrary.js';
import { triBallMax } from '../src/ops/simMill.js';
import { Stock, StockSim, buildTarget, compare } from '../src/sim/stockSim.js';
import { readStep } from '../src/cad/stepImport.js';
import { partFromModel } from '../src/cad/featureRecog.js';
import { newProject, runPipeline, saveProject, loadProject } from '../src/project.js';
import { makeOp } from '../src/ops/program.js';
import { suggestBar } from '../src/part/part.js';

/** Üçgen listesi [[d,a,b]×3] → düz dizi; C=0 (cp=1, sp=0): u = a, yanal = b, eksenel = d */
const flat = (tris) => Float64Array.from(tris.flat(2));
const dropAll = (v, Y, Z, R) => { let h = -Infinity; for (let t = 0; t < v.length / 9; t++) h = Math.max(h, triBallMax(v, t, 1, 0, Y, Z, R)); return h; };

describe('Küre uçlu freze — kütüphane', () => {
  it('Ø2…Ø6 küre parmak freze çapraz tahrikli grupta', () => {
    const items = TOOL_CATALOG.flatMap(g => g.items).filter(i => i.p.shape === 'ball');
    expect(items.map(i => i.p.dia)).toEqual([2, 3, 4, 5, 6]);
    for (const i of items) {
      const t = makeTool(i.p);
      expect(isBallMill(t)).toBe(true);
      expect(t.unit).toBe('cross'); expect(t.channel).toBe(1); expect(t.live).toBe(true);
      expect(t.cornerR).toBe(t.dia / 2);
      expect(t.fluteLen).toBe(3 * t.dia);
    }
    expect(makeTool({ type: 'endmill', unit: 'cross', dia: 4 }).shape).toBe('flat');
  });
});

describe('Küre drop-cutter (analitik)', () => {
  it('yatay düzlem: uç = düzlem yüksekliği', () => {
    const v = flat([[[-10, 5, -10], [10, 5, -10], [0, 5, 10]]]);
    expect(triBallMax(v, 0, 1, 0, 0.3, 0.2, 2)).toBeCloseTo(5, 9);
  });
  it('eğik düzlem: uç = h0 + R(√(1+g²) − 1)', () => {
    const g = 0.5, pl = (b) => 5 + g * b;
    const v = flat([[[-10, pl(-10), -10], [10, pl(-10), -10], [0, pl(10), 10]]]);
    expect(triBallMax(v, 0, 1, 0, 0, 0, 2)).toBeCloseTo(5 + 2 * (Math.sqrt(1 + g * g) - 1), 9);
  });
  it('sırt (kenar teması): uç = u + √(R² − e²) − R', () => {
    // b=0.3'te tepe çizgisi (u=5), iki yana keskin iniş
    const v = flat([[[-10, 5, 0.3], [10, 5, 0.3], [0, -20, 10]], [[-10, 5, 0.3], [10, 5, 0.3], [0, -20, -10]]]);
    expect(dropAll(v, 0, 0, 2)).toBeCloseTo(5 + Math.sqrt(4 - 0.09) - 2, 9);
  });
  it('silindir (Rc=6, eksen Z): uç = √((Rc+R)² − Y²) − R', () => {
    const Rc = 6, R = 1.5, Y = 1.2, n = 1440, tris = [];
    for (let k = 0; k < n; k++) {
      const a0 = 2 * Math.PI * k / n, a1 = 2 * Math.PI * (k + 1) / n;
      const P = (d, a) => [d, Rc * Math.cos(a), Rc * Math.sin(a)];
      tris.push([P(-5, a0), P(5, a0), P(5, a1)], [P(-5, a0), P(5, a1), P(-5, a1)]);
    }
    const h = dropAll(flat(tris), Y, 0, R);
    const exact = Math.sqrt((Rc + R) ** 2 - Y * Y) - R;
    expect(h).toBeLessThanOrEqual(exact + 1e-9);          // çokyüzlü ⊂ silindir
    expect(exact - h).toBeLessThan(Rc * (1 - Math.cos(Math.PI / n)) + 1e-9);
  });
});

describe('Stok kesimi — küre uç', () => {
  it('dalma izi tabanı R yarıçaplı', () => {
    const S = new Stock({ dMin: 0, dMax: 10, dz: 0.05, nth: 360, R: 10 });
    const R = 2, h = 8;
    S.applyRadial(0, h, 0, 5, R, 0, true);
    for (const e of [0, 0.5, 1, 1.5, 1.9]) expect(S.r[S.idx(5 + e) * S.nth]).toBeCloseTo(h + R - Math.sqrt(R * R - e * e), 4);
    // düz uç aynı yerde düz taban bırakır
    const F = new Stock({ dMin: 0, dMax: 10, dz: 0.05, nth: 360, R: 10 });
    F.applyRadial(0, h, 0, 5, R, 0);
    expect(F.r[F.idx(6.5) * F.nth]).toBeCloseTo(h, 4);
  });
});

describe('Eski proje', () => {
  it('shape alanı olmayan parmak freze düz uçlu yüklenir', () => {
    const p = newProject();
    for (const t of p.tools) { delete t.shape; delete t.cornerR; }
    const q = loadProject(saveProject(p));
    const em = q.tools.filter(t => t.type === 'endmill');
    expect(em.length).toBeGreaterThan(0);
    for (const t of em) expect(t.shape).toBe('flat');
  });
});

const require = createRequire(import.meta.url);
let model;
beforeAll(async () => {
  const occt = await require('occt-import-js')();
  model = readStep(occt, new Uint8Array(fs.readFileSync('tests/fixtures/altigen_pim.step')));
}, 60000);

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

describe('Simültane frezeleme — küre uç', () => {
  it('altıgen pim düzlükleri: hatasız, çarpışmasız, fazla kesim yok', () => {
    const { part } = partFromModel(model);
    part.mesh = model;
    const p = newProject(part);
    p.stock.barDia = suggestBar(part.maxDia) || 20;
    for (const o of p.ops) if (o.type === 'polygonMill') o.enabled = false;
    const em = p.tools.find(t => t.type === 'endmill' && t.unit === 'cross' && t.dia === 4);
    em.shape = 'ball'; em.cornerR = 2; em.fluteLen = 12;
    const op = makeOp('simMill', em.id, { faceIds: flatFaces(part), strategy: 'parallelZ', ap: 1, stockLeave: 0.02, finishAllow: 0.1, stepover: 0.15 });
    p.ops.splice(p.ops.findIndex(o => o.type === 'cutoff'), 0, op);
    const r = runPipeline(p);
    expect(r.errors).toEqual([]);
    const ss = new StockSim(p, r.sim).runAll();
    expect(ss.collisions).toEqual([]);
    const c = compare(ss.stock, buildTarget(p, ss.opts), p.part.length);
    const S = ss.stock, i = S.idx(16);
    let rmin = Infinity; for (let j = 0; j < S.nth; j++) rmin = Math.min(rmin, S.r[i * S.nth + j]);
    console.log('küre', { over: c.over, overMax: c.overMax, rmin });
    expect(c.over).toBe(0);
    expect(rmin).toBeGreaterThan(5 + 0.02 - 0.03);
    expect(rmin).toBeLessThan(5 + 0.02 + 0.1);
  }, 240000);
});
