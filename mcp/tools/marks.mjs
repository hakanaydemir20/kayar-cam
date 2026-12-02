import { analyzeFaces, eigSym3, toPart } from '../../src/cad/featureRecog.js';
import { EngineError } from '../engine.mjs';

const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
const xyz = ([d, a, b]) => [a, b, d];

function cRange(points) {
  const angles = points.filter(([, a, b]) => Math.hypot(a, b) > 0.001)
    .map(([, a, b]) => (360 - Math.atan2(b, a) * 180 / Math.PI) % 360).sort((a, b) => a - b);
  if (!angles.length) return null;
  let gap = -1, end = 0;
  for (let i = 0; i < angles.length; i++) {
    const d = (angles[i + 1] ?? angles[0] + 360) - angles[i];
    if (d > gap) { gap = d; end = i; }
  }
  if (gap <= 8) return [0, 360];
  const start = angles[(end + 1) % angles.length];
  return [start, start + 360 - gap];
}

function coneAxis(face) {
  if (face.nrm.length < 6) return null;
  const mean = [0, 1, 2].map(i => face.nrm.reduce((s, n) => s + n[i], 0) / face.nrm.length);
  const cov = mean.map((a, i) => mean.map((b, j) =>
    face.nrm.reduce((s, n) => s + (n[i] - a) * (n[j] - b), 0)));
  const [lo, mid, hi] = eigSym3(cov);
  const tilt = Math.abs(dot(lo.vec, mean));
  return mid.val > hi.val * 0.01 && lo.val < mid.val * 0.0001 && tilt > 0.005 && tilt < 0.999 ? lo.vec : null;
}

export function getMarks(part, faces) {
  const marks = part.marks ?? { faces: [], edges: [] };
  if (!marks.faces.length && !marks.edges.length) return { faces: [], edges: [] };
  const { mesh, fixture } = part;
  if (!mesh || !fixture || part.meshFmt === 'obj') throw new EngineError('STEP_YOK', 'İşaretleri ölçmek için STEP modeli gerekli.');
  const point = p => toPart(fixture, p);
  const direction = v => xyz([dot(v, fixture.A), dot(v, fixture.ea), dot(v, fixture.eb)]);
  const vertex = i => xyz(point(mesh.positions.subarray(3 * i, 3 * i + 3)));
  return {
    faces: marks.faces.map(id => {
      const f = faces[id];
      if (!f) throw new EngineError('YUZ_YOK', `STEP yüzeyi bulunamadı: ${id}`);
      const pts = f.pts.map(point);
      let z0 = Infinity, z1 = -Infinity;
      for (const [z] of pts) { z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      const axis = f.axis ?? (f.type === 'other' ? coneAxis(f) : null);
      return {
        id, type: f.type === 'plane' ? 'düzlem' : f.type === 'cyl' ? 'silindir' : axis ? 'koni' : 'serbest',
        normal: f.n ? direction(f.n) : null, axis: axis ? direction(axis) : null,
        zRange: [z0, z1], radius: f.r == null ? null : Math.abs(f.r),
        diameter: f.r == null ? null : 2 * Math.abs(f.r),
        area: f.area, cRange: cRange(pts),
        position: z1 < 0.02 ? 'ön' : z0 > part.length - 0.02 ? 'arka' : 'çevre',
      };
    }),
    edges: marks.edges.map(id => {
      const indices = id.split(':').map(Number);
      if (!/^\d+:\d+$/.test(id) || indices.some(i => 3 * i >= mesh.positions.length)) {
        throw new EngineError('KENAR_YOK', `STEP kenarı bulunamadı: ${id}`);
      }
      const [a, b] = indices.map(vertex);
      return { id, endpoints: [a, b], length: Math.hypot(...a.map((x, i) => x - b[i])) };
    }),
  };
}

export const marksTool = {
  name: 'get_marks', description: 'İşaretli STEP yüzeyleri ve kenarları. Koordinatlar [X,Y,Z], Z ön alından pozitif. C = −atan2(Y,X).',
  inputSchema: {},
  handler: (_, ctx) => {
    const { store } = ctx;
    const p = store.project.part;
    if (p.mesh && p.mesh !== ctx.faceMesh) {
      ctx.faceMesh = p.mesh;
      ctx.faces = analyzeFaces(p.mesh);
    }
    return { rev: store.rev, ...getMarks(p, ctx.faces ?? []) };
  },
};
