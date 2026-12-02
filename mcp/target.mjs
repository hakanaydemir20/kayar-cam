import { toPart } from '../src/cad/featureRecog.js';

/** Parçada STEP hedefi var mı (STEP projesi ya da STEP'i korunmuş elle G-kod projesi) */
export const hasStep = (part) => !!part && (part.source === 'step' || (part.source === 'gcode' && !!(part.stepB64 || part.mesh)));

// STEP üçgenlerini Z dilimlerinde kes, her θ ışınındaki en dış kesişimi kaydet.
export function stepEnvelope(part, target) {
  const { mesh, fixture } = part;
  if (!mesh || !fixture || !hasStep(part)) return null;
  const { positions, indices, faceOf } = mesh;
  const points = [];
  for (let k = 0; k < positions.length; k += 3) points.push(toPart(fixture, positions.subarray(k, k + 3)));
  const rays = Array.from({ length: target.nth }, (_, j) => {
    const a = 2 * Math.PI * j / target.nth;
    return [Math.cos(a), Math.sin(a)];
  });
  const radius = new Float32Array(target.r.length).fill(-1);
  const faces = new Int32Array(radius.length).fill(-1);
  for (let t = 0; t < indices.length; t += 3) {
    const tri = [points[indices[t]], points[indices[t + 1]], points[indices[t + 2]]];
    const z = tri.map(v => v[0]);
    const first = Math.max(0, Math.ceil((Math.min(...z) - target.dMin) / target.dz));
    const last = Math.min(target.nz - 1, Math.floor((Math.max(...z) - target.dMin) / target.dz));
    for (let i = first; i <= last; i++) {
      const d = target.dAt(i);
      const hits = [];
      for (let e = 0; e < 3; e++) {
        const a = tri[e], b = tri[(e + 1) % 3];
        if ((a[0] > d) === (b[0] > d)) continue;
        const u = (d - a[0]) / (b[0] - a[0]);
        hits.push([a[1] + u * (b[1] - a[1]), a[2] + u * (b[2] - a[2])]);
      }
      if (hits.length !== 2) continue;
      const [[x, y], [bx, by]] = hits;
      const dx = bx - x, dy = by - y;
      for (let j = 0; j < rays.length; j++) {
        const [a, b] = rays[j];
        const det = a * dy - b * dx;
        if (Math.abs(det) < 1e-10) continue;
        const u = (x * b - y * a) / det;
        if (u < -1e-8 || u > 1 + 1e-8) continue;
        const r = (x * dy - y * dx) / det;
        const k = i * target.nth + j;
        if (r >= 0 && r > radius[k]) { radius[k] = r; faces[k] = faceOf[t / 3]; }
      }
    }
  }
  for (let k = 0; k < radius.length; k++) if (radius[k] >= 0 && target.r[k] >= 0) target.r[k] = radius[k];
  return faces;
}
