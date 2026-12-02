// Elle G-kod modu regresyonları (SD.MFR56.OB.100.50.4 rev 17 deseni, sentetik proje):
//  1) aktif takımın kesici bölgesi kesimde çarpışma sayılmamalı (MCP: sim proje kopyasında yorumlanır → takım nesnesi farklı)
//  2) çapraz Ø3 parmak frezenin Y kaçıklıklı, eksenden geçen (X−7.2) yan kesmesi düz kiriş bırakmalı: r = c / cos(θ)
//  3) elle G-kod projesinde STEP korunduysa compare_to_part HEDEF_YOK dönmemeli
import { describe, it, expect } from 'vitest';
import { newProject } from '../src/project.js';
import { makePart, profileFromTable } from '../src/part/part.js';
import { Stock, StockSim } from '../src/sim/stockSim.js';
import { sameTool } from '../src/sim/collision.js';
import { pipeline } from '../mcp/engine.mjs';
import { verifyTools } from '../mcp/tools/verify.mjs';
import { hasStep } from '../mcp/target.mjs';

const P1 = `%
$1
G28U0
T200
G99
M3S50
G18
M11
G4X0.5
G0Z-0.3T0
G125Z-0.3
G4X0.5
M10
G0W-12.
M5
T0600
G0X10.T6
G96S180M3
G0X8.6Z-0.5
Z0.
G1X-0.4F0.05
G0X8.6Z-0.5
X7.1
G1Z21.6F0.12
G0X8.6
Z-0.5
X6.452
G1Z21.6F0.12
G0X8.6
Z-0.5
X5.852
G1X6.252Z-0.3F0.05
Z21.6F0.06
G0X10.
G97S1000
M5
T3100
M36S5305
M7
G0G98C90.T31
M6
G0Z-3.
Y3.569
X-7.2
G1Z4.796F200.
G1Z-3.F2000.
G0Y6.5
X10.
M7
M38
G99
M200
$2
M200
%
`;

function manualProject() {
  const rows = [{ dia: 6.252, len: 21.428 }];
  const p = newProject(makePart({ name: 'Yan kesme', profile: profileFromTable(rows), rows, features: [] }));
  const t31 = p.tools.find(t => t.num === 31);
  Object.assign(t31, { type: 'endmill', name: 'Parmak Freze Ø3', dia: 3, shape: 'flat' });
  p.ops = [];
  p.manualGcode = P1;
  p.part = { ...p.part, source: 'gcode' };
  return p;
}

describe('elle G-kod: çapraz freze yan kesme', () => {
  const p = manualProject();
  const res = pipeline(p);                       // MCP yolu: yorum proje kopyasında
  const ss = new StockSim(p, res.sim).runAll();  // stok asıl projeyle (verify.mjs ile aynı)

  it('takım nesneleri farklı olsa da aktif kesici çarpışma sayılmaz', () => {
    expect(res.errors).toEqual([]);
    const m = res.sim.paths[0].moves.find(x => x.state?.tool?.num === 6);
    const own = p.tools.find(t => t.num === 6);
    expect(m.state.tool).not.toBe(own);          // kök neden: kimlik tutmaz
    expect(sameTool(m.state.tool, own)).toBe(true);
    expect(ss.collisions).toEqual([]);
  });

  it('Y3.569 kaçıklıklı X−7.2 yan kesme düz kiriş bırakır (r = 2.069/cosθ), dairesel oyuk yok', () => {
    const S = ss.resultStock();
    const c = 3.569 - 1.5;
    for (const z of [1, 3, 4]) {
      const i = S.idx(z);
      for (const deg of [0, 15, 30, 40]) {
        const j = Math.round(deg / 360 * S.nth) % S.nth;
        const th = j * 2 * Math.PI / S.nth;
        expect(Math.abs(S.r[i * S.nth + j] - c / Math.cos(th))).toBeLessThan(0.01);
      }
      // karşı taraf (θ=180°) ve dik yönler kesilmez
      for (const deg of [90, 180, 270]) expect(S.r[i * S.nth + Math.round(deg / 360 * S.nth) % S.nth]).toBeGreaterThan(3.1);
    }
  });

  it('elle G-kod: STEP korunduysa hedef var, yoksa HEDEF_YOK', () => {
    expect(hasStep(p.part)).toBe(false);
    expect(hasStep({ source: 'gcode', stepB64: 'AA==' })).toBe(true);
    const T = Object.fromEntries(verifyTools().map(t => [t.name, t.handler]));
    const ctx = (proj) => ({ store: { project: proj, rev: 1, current: () => pipeline(proj) } });
    expect(() => T.compare_to_part({}, ctx(p))).toThrow(/hedefi yok/);
    const withStep = { ...p, part: { ...p.part, stepB64: 'AA==', mesh: null } };
    let err = null;
    try { T.compare_to_part({}, ctx(withStep)); } catch (e) { err = e; }
    expect(err?.code ?? err?.message).not.toMatch(/HEDEF_YOK|hedefi yok/);
    expect(err?.message).toMatch(/STEP/);           // mesh yüklenmemiş: STEP_YOK (hedef aranıyor)
  });
});

describe('radyal freze: iç boşluk birleşimi', () => {
  it('önce içte açılan boşluk, sonraki dış kesimle birleşir (yükseklik haritası iç boşluğu unutmaz)', () => {
    const S = new Stock({ dMin: -1, dMax: 5, dz: 0.05, nth: 360, R: 3 });
    // θ=180° ışını (phi=90°, D=90° → s = r): 1. paso s∈[0.4, 2.4] (dış yüzey 3'e ulaşmaz), 2. paso s∈[1.5, 4.5]
    S.applyRadial(Math.PI / 2, -3.6, 1.4, 2, 1.0, 0, false);
    const k = S.idx(2) * S.nth + 180;
    expect(S.r[k]).toBeCloseTo(3, 3);
    S.applyRadial(Math.PI / 2, -3.6, 3.0, 2, 1.5, 0, false);
    expect(S.r[k]).toBeCloseTo(0.4, 3);
  });
});

describe('elle G-kod: örtüşen çevrim algısı (atölye P2: arka işlemler → N100 G131 yakalama)', async () => {
  const { gcodeOverlap } = await import('../src/sim/stockSim.js');
  const mv = (wo, kind, tool = { num: 21 }) => ({ kind, state: { wo, tool } });
  const sim = (ms) => ({ paths: [{ moves: [] }, { moves: ms }] });
  const gp = { part: { source: 'gcode' } };
  it('G131 öncesi G130 çerçevesinde kesme varsa örtüşen çevrim', () => {
    expect(gcodeOverlap(gp, sim([mv('G55', 'rapid'), mv('G55', 'feed'), mv('G131', 'feed', null)]))).toBe(true);
  });
  it('yakalama yoksa, kesme yakalamadan sonraysa ya da CAM projesiyse değil', () => {
    expect(gcodeOverlap(gp, sim([mv('G55', 'feed')]))).toBe(false);
    expect(gcodeOverlap(gp, sim([mv('G131', 'feed', null), mv('G55', 'feed')]))).toBe(false);
    expect(gcodeOverlap({ part: { source: 'step' } }, sim([mv('G55', 'feed'), mv('G131', 'feed', null)]))).toBe(false);
  });
});
