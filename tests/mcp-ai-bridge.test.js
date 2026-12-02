import { afterEach, expect, test } from 'vitest';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer, storeFromArgs } from '../mcp/server.mjs';
import { newFromExample, saveProject } from '../mcp/engine.mjs';

import occtFactory from 'occt-import-js';
import { loadOcct, readStep } from '../src/cad/stepImport.js';
import { partFromModel } from '../src/cad/featureRecog.js';
import { faceBoundary } from '../src/ops/simMillSetup.js';
import { newProject } from '../src/project.js';

const cleanups = [];
afterEach(async () => { while (cleanups.length) await cleanups.pop()(); });

async function connect(project) {
  const dir = mkdtempSync(join(tmpdir(), 'kcam-'));
  cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'current.kcam');
  saveProject(project, path);
  const server = createServer(storeFromArgs(['--project', path]));
  const client = new Client({ name: 'test', version: '1' });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await server.connect(st);
  await client.connect(ct);
  cleanups.push(() => server.close(), () => client.close());
  return { path, call: async (name, args = {}) => {
    const r = await client.callTool({ name, arguments: args });
    return JSON.parse(r.content[0].text);
  } };
}

test('öneri, atomik kayıt, dış revizyon ve geri alma', async () => {
  const project = newFromExample();
  project.rev = 7;
  const { path, call } = await connect(project);
  const id = project.ops[0].id;
  const p = await call('propose_update_op', { baseRev: 7, id, name: 'Yeni ad' });
  expect(JSON.parse(readFileSync(path)).rev).toBe(7);
  expect(await call('apply_change', { proposalId: p.proposalId })).toEqual({ rev: 8 });
  expect(JSON.parse(readFileSync(path)).ops[0].name).toBe('Yeni ad');
  const q = await call('propose_remove_op', { baseRev: 8, id });
  expect(await call('undo')).toEqual({ rev: 9 });
  expect(JSON.parse(readFileSync(path)).ops[0].name).toBe(project.ops[0].name);
  saveProject({ ...project, rev: 10 }, path);
  expect((await call('apply_change', { proposalId: q.proposalId })).code).toBe('ESKI_ONERI');
});

test('örnek proje NC, simülasyon ve hedef ölçümü', async () => {
  const { call } = await connect(newFromExample());
  expect((await call('get_nc')).p1).toContain('M99P99');
  expect((await call('simulate')).cycleTime).toBeGreaterThan(0);
  const c = await call('compare_to_part');
  expect(c.worst).toBeInstanceOf(Array);
  expect(c.underVolume).toBeGreaterThanOrEqual(0);
}, 60000);

test('STEP faceOf kimliği, çap ve kenar uzunluğu', async () => {
  const project = await stepProject('pim_x_ekseni');
  const { mesh } = project.part;
  const faceId = 4;
  const triangle = mesh.faces[faceId].tri0;
  expect(mesh.faceOf[triangle]).toBe(faceId);
  const edge = faceBoundary(mesh, faceId)[0];
  project.part.marks = { faces: [faceId, 1], edges: [edge.key] };
  const { call } = await connect(project);
  const marks = await call('get_marks');
  expect(marks.faces[0]).toMatchObject({ id: faceId, type: 'silindir' });
  expect(marks.faces[0].diameter).toBeCloseTo(10, 2);
  expect(marks.faces[1].type).toBe('koni');
  expect(marks.edges[0].id).toBe(edge.key);
  expect(marks.edges[0].length).toBeGreaterThan(0);
});

test('işaretli yüzeye simMill eklenir ve STEP fazla kesimi sıfırdır', async () => {
  const project = await stepProject('altigen_pim');
  project.ops = project.ops.filter(o => o.type === 'cutoff');
  project.part.marks = { faces: [4], edges: [] };
  const toolId = project.tools.find(t => t.num === 33).id;
  const { call } = await connect(project);
  const before = await call('compare_to_part');
  const p = await call('propose_add_op', { baseRev: 0, type: 'simMill', toolId, params: { ap: 2 } });
  expect(p.preview?.errors, JSON.stringify(p.preview?.errors ?? p)).toEqual([]);
  expect(p.preview.cycleTime).toBeGreaterThan(0);
  expect(await call('apply_change', { proposalId: p.proposalId })).toEqual({ rev: 1 });
  expect((await call('get_project')).ops.find(o => o.type === 'simMill').params.faceIds).toEqual([4]);
  expect((await call('get_nc')).p1).toContain('SIMULTANE FREZELEME X-Y-Z-C');
  const c = await call('compare_to_part');
  expect(c.underVolume).toBeLessThan(before.underVolume);
  expect(c.markedFaces?.[0].samples, JSON.stringify(c)).toBeGreaterThan(0);
  expect(c.over, JSON.stringify(c)).toBe(0);
}, 60000);

async function stepProject(name) {
  const bytes = readFileSync(new URL(`./fixtures/${name}.step`, import.meta.url));
  const mesh = readStep(await loadOcct(occtFactory), bytes);
  const { part } = partFromModel(mesh);
  return newProject({ ...part, mesh, stepB64: bytes.toString('base64') });
}
