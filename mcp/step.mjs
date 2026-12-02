import occtFactory from 'occt-import-js';
import { loadOcct, readStep } from '../src/cad/stepImport.js';
import { partFromModel } from '../src/cad/featureRecog.js';
import { EngineError } from './engine.mjs';

export async function reviveProject(project) {
  const p = project?.part;
  if (!p || (p.source !== 'step' && p.source !== 'gcode') || p.mesh || !p.stepB64 || p.meshFmt === 'obj') return;
  try {
    const model = readStep(await loadOcct(occtFactory), Buffer.from(p.stepB64, 'base64'));
    const { faces, fixture } = partFromModel(model, { flip: !!p.flip, axisFaceId: p.axisFaceId });
    p.mesh = model;
    p.fixture = fixture;
    return faces;
  } catch (error) {
    throw new EngineError('STEP_OKUNAMADI', `STEP yeniden yüklenemedi: ${error.message}`);
  }
}
