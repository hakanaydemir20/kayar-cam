// Geçici hata ayıklama: masaüstü current.kcam elle G-kodunu simüle et, T31 kesimlerinin stoktaki izini ölç.
import fs from 'fs';
import { loadProject, simulateText } from '../../src/project.js';
import { StockSim } from '../../src/sim/stockSim.js';
const P = loadProject(fs.readFileSync(process.env.APPDATA + '/com.kayarcam.desktop/current.kcam', 'utf8'));
const sim = simulateText(P, P.manualGcode);
console.log('err', sim.errors.length, sim.errors.slice(0, 3).map(e => e.msg || e.message), 'warn', sim.warnings.length);
const ss = new StockSim(P, sim).runAll();
const S = ss.stock;
const moves = sim.paths[0].moves.filter(m => m.state?.tool?.unit === 'cross' && m.kind !== 'wait');
console.log('cross moves', moves.length, 'tool', moves[0]?.state.tool?.num, moves[0]?.state.tool?.dia, 'front', ss.state.frontWorld, 'barOffset', ss.state.barOffset);
for (const m of moves.slice(0, 12)) console.log(m.kind, 'from', JSON.stringify(m.from), 'to', JSON.stringify(m.to), 'mTo', JSON.stringify(m.mTo));
// stokta Z (d) = 0..8 arası, θ çevresinde r profili
for (const d of [0.5, 2, 4]) {
  const i = S.idx(d), o = i * S.nth, row = [];
  for (let j = 0; j < S.nth; j += S.nth / 24) row.push((j * 360 / S.nth).toFixed(0) + ':' + S.cellInner(i, j).toFixed(2) + '-' + S.r[o + j].toFixed(2));
  console.log('d', d, row.join(' '));
}
