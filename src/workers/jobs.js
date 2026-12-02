// Hesap işleri (worker ve senkron yedek ortak). Saf fonksiyonlar: DOM / THREE yok, Node testlerinde de çalışır.
// Dönüş: { result, transfer } — transfer: worker'dan kopyasız aktarılacak ArrayBuffer'lar.
import { StockSim, buildTarget, compare } from '../sim/stockSim.js';
import { surfaceCloud, selRegion, simMillGeomKey, simMillCacheGet } from '../ops/simMill.js';
import { toPart } from '../cad/featureRecog.js';
import { GEN } from '../ops/generators.js';
import { buildContext } from '../ops/context.js';
import { Prog } from '../toolpath/ir.js';
import { report } from '../util/progress.js';

/** Stok ızgarasının typed array tamponları (aktarım listesi) */
function stockBuffers(S, out) {
  if (!S) return;
  for (const v of Object.values(S)) if (ArrayBuffer.isView(v) && !out.includes(v.buffer)) out.push(v.buffer);
}

export const JOBS = {
  /** Simültane freze ön hesabı (sihirbaz "Hesapla"): bölge + takım yolu; geometri aşaması önbellek için döner */
  simMillAnalyze({ project, params, tool, name = 'Simültane ön analiz' }) {
    const part = project.part;
    report(0, 'Seçili yüzey bölgesi');
    const region = selRegion(surfaceCloud(part.mesh, q => toPart(part.fixture, q), params.faceIds, 0.3, 8000));
    if (!region) return { result: { region: null, moves: 0 } };
    const prog = new Prog(1);
    GEN.simMill(prog, buildContext(project), { name, params }, tool);
    const moves = prog.items.filter(item => item.k === 'line').length;
    const geom = simMillCacheGet(simMillGeomKey(part, params, tool));
    report(1, 'Takım yolu');
    return { result: { region, moves, items: prog.items, geom } };
  },
  /** Talaş kaldırma simülasyonu sonuna kadar (Ölçüm, Koddan parça, Verify). verify: hedef + karşılaştırma da */
  stockRunAll({ project, sim, opts = {}, verify = false }) {
    const ss = new StockSim(project, sim, opts).runAll();
    let c = null;
    if (verify) {
      if (project.part.source === 'gcode' && !project.part.stepB64) c = { over: 0, under: 0, overMax: 0, underMax: 0, cells: 0, innerOver: 0, innerUnder: 0, status: null, skipped: true };
      else c = compare(ss.resultStock(), buildTarget(project, ss.opts), project.part.length);
    }
    const transfer = [];
    stockBuffers(ss.stock, transfer);
    if (ss.overlap) stockBuffers(ss.prev, transfer);
    return {
      result: { stock: ss.stock, prev: ss.overlap ? ss.prev : null, overlap: !!ss.overlap, opts: ss.opts,
        collisions: ss.collisions, events: ss.events, state: ss.state, totalTime: ss.totalTime, c },
      transfer,
    };
  },
};

export function runJobSync(kind, payload) {
  // İstemci aynı stok hesabının farklı kullanım yerlerini ayrı ayrı iptal edebilir.
  const fn = JOBS[kind.startsWith('stockRunAll:') ? 'stockRunAll' : kind];
  if (!fn) throw new Error('Bilinmeyen hesap işi: ' + kind);
  return fn(payload);
}
