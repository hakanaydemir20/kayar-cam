import { z } from 'zod';
import { StockSim, buildTarget, compare, stockNth } from '../../src/sim/stockSim.js';
import { profileElements, probeAt, sectionAt, volumes } from '../../src/sim/inspect.js';
import { EngineError } from '../engine.mjs';
import { stepEnvelope, hasStep } from '../target.mjs';

function simulation(ctx, fine = false) {
  const { store } = ctx;
  const r = store.current();
  if (!r.sim) throw new EngineError('SIM_YOK', 'NC yorumlanamadığı için stok simülasyonu yok.');
  if (ctx.simulation?.rev !== store.rev || ctx.simulation.project !== store.project || ctx.simulation.fine !== fine) {
    const grid = fine ? { dz: 0.025, nth: 2 * stockNth(store.project.stock.barDia) } : undefined;
    const ss = new StockSim(store.project, r.sim, { grid }).runAll();
    ctx.simulation = { rev: store.rev, project: store.project, fine, ss, target: null };
  }
  return ctx.simulation;
}

function comparison(state, tolOver, tolUnder) {
  const { project, ss } = state;
  // elle G-kod projesi STEP hedefini korur (set_manual_gcode part'ı silmez): STEP varsa karşılaştır
  if (project.part.source === 'gcode' && !hasStep(project.part)) throw new EngineError('HEDEF_YOK', 'Elle G-kod projesinde karşılaştırma hedefi yok.');
  if ((project.part.source === 'step' || hasStep(project.part)) && !project.part.mesh) throw new EngineError('STEP_YOK', 'STEP karşılaştırması için model gerekli.');
  const stock = ss.resultStock();
  if (!state.target) {
    const ops = project.ops.filter(op => op.type !== 'simMill');
    const target = buildTarget({ ...project, ops }, ss.opts);
    const faces = stepEnvelope(project.part, target);
    state.target = { target, faces };
  }
  const { target, faces } = state.target;
  const worst = {};
  let overVolume = 0, underVolume = 0;
  const marked = new Map((project.part.marks?.faces ?? []).map(id => [id, { id, samples: 0, overMax: 0, underMax: 0 }]));
  const c = compare(stock, target, project.part.length, tolOver, tolUnder, (i, j, dev, raw) => {
    const outer = j !== null;
    const k = outer ? i * stock.nth + j : i;
    const s = outer ? stock.r[k] : stock.rin[k];
    const t = outer ? target.r[k] : target.rin[k];
    const volume = Math.PI * Math.abs(s * s - t * t) * stock.dz / (outer ? stock.nth : 1);
    const face = outer ? marked.get(faces?.[k]) : null;
    if (face) {
      face.samples++;
      face.overMax = Math.max(face.overMax, -dev);
      face.underMax = Math.max(face.underMax, dev);
    }
    if (!dev) return;
    const kind = dev < 0 ? 'over' : 'under';
    if (dev < 0) overVolume += volume;
    else underVolume += volume;
    if (!worst[kind] || Math.abs(dev) > Math.abs(worst[kind].dev)) {
      worst[kind] = { z: stock.dAt(i), theta: outer ? j * 360 / stock.nth : null, dev, raw, surface: outer ? 'dış' : 'iç' };
    }
  });
  const { status, innerStatus, ...summary } = c;
  const toleranceChecks = (Array.isArray(project.part.tolerances) ? project.part.tolerances : []).flatMap(t => {
    if (!Number.isFinite(t.z) || !Number.isFinite(t.nominal) || !Number.isFinite(t.tol)) return [];
    const measured = probeAt(stock, ss.opts.R, t.z)?.dMax ?? null;
    return [{ ref: t.ref, measured, ok: measured !== null && Math.abs(measured - t.nominal) <= t.tol }];
  });
  return { ...summary, overVolume, underVolume, worst: Object.values(worst), markedFaces: [...marked.values()].map(face =>
      face.samples ? face : { ...face, overMax: null, underMax: null }),
    toleranceChecks, resolution: { dz: stock.dz, dtheta: 360 / stock.nth } };
}

export function verifyTools() {
  return [
    { name: 'simulate', description: 'Üretilen NC ile stok, çarpışma ve çevrim simülasyonu.',
      inputSchema: { verify: z.boolean().optional(), fine: z.boolean().optional() },
      handler: ({ verify = true, fine = false }, ctx) => {
        const { ss, project } = simulation(ctx, fine);
        const { errors, warnings } = ctx.store.current();
        const c = verify && (project.part.source !== 'gcode' || hasStep(project.part)) ? comparison(ctx.simulation, 0.02, 0.03) : null;
        return { errors, warnings, collisions: ss.collisions, events: ss.events, cycleTime: ss.totalTime, compare: c };
      } },
    { name: 'compare_to_part', description: 'Stok ile hedefi karşılaştırır. Sapmalar mm, hacimler mm³. STEP dış zarfı, iç profil ve tanınan delikler ızgarada değerlendirilir.',
      inputSchema: { tolOver: z.number().nonnegative().optional(), tolUnder: z.number().nonnegative().optional() },
      handler: ({ tolOver = 0.02, tolUnder = 0.03 }, ctx) => comparison(simulation(ctx, ctx.simulation?.project === ctx.store.project && ctx.simulation.fine), tolOver, tolUnder) },
    { name: 'measure_part', description: 'Simüle stoktan profil, çap, kesit veya hacim ölç.',
      inputSchema: { what: z.enum(['profile', 'probe', 'section', 'volumes']).optional(), z: z.number().optional(), tol: z.number().positive().optional() },
      handler: ({ what = 'profile', z, tol }, ctx) => {
        if ((what === 'probe' || what === 'section') && z === undefined) throw new EngineError('BAD_PARAM', 'Bu ölçüm için Z gerekli.');
        const { ss } = simulation(ctx, ctx.simulation?.project === ctx.store.project && ctx.simulation.fine);
        const S = ss.resultStock(), R = ss.opts.R;
        switch (what) {
          case 'profile': return { profile: profileElements(S, R, { tol }).elements };
          case 'probe': return { probe: probeAt(S, R, z) };
          case 'section': {
            const s = sectionAt(S, R, z);
            return { section: { z: s.z, rin: s.rin, points: s.pts.filter((_, i) => i % Math.ceil(S.nth / 180) === 0)
              .map(({ th, r }) => [r * Math.cos(th * Math.PI / 180), r * Math.sin(th * Math.PI / 180)]) } };
          }
          case 'volumes': return { volumes: volumes(S, R) };
        }
      } },
  ];
}
