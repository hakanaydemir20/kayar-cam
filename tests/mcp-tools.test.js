import { describe, it, expect, beforeAll } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../mcp/server.mjs';
import { ProjectStore } from '../mcp/store.mjs';
import { newFromExample } from '../mcp/engine.mjs';

let client;
const call = async (name, args = {}) => {
  const r = await client.callTool({ name, arguments: args });
  return { isError: !!r.isError, data: JSON.parse(r.content[0].text) };
};

beforeAll(async () => {
  const server = createServer(new ProjectStore(newFromExample()));
  const [a, b] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'test', version: '0' });
  await Promise.all([server.connect(a), client.connect(b)]);
});

describe('mcp okuma araçları', () => {
  it('tools/list tüm şemaları döner', async () => {
    const { tools } = await client.listTools();
    const names = tools.map(t => t.name).sort();
    expect(names).toEqual([
      'apply_change', 'compare_to_part', 'explain_line', 'generate_nc', 'get_machine', 'get_marks', 'get_nc',
      'get_project', 'list_op_types', 'list_tools', 'measure_part', 'propose_add_op', 'propose_remove_op',
      'propose_reorder_ops', 'propose_set_tool', 'propose_update_op', 'reject_change', 'set_manual_gcode', 'simulate', 'undo',
    ]);
    for (const t of tools) expect(t.inputSchema.type).toBe('object');
  });

  it('get_machine doğrulama durumu', async () => {
    const { data } = await call('get_machine');
    expect(data.status.verified.join(' ')).toMatch(/0i-TD/);
    expect(data.stations).toBeTruthy();
  });

  it('get_project / list_op_types / list_tools', async () => {
    expect((await call('get_project')).data.rev).toBe(0);
    expect((await call('list_op_types')).data.types.some(t => t.type === 'face')).toBe(true);
    const lt = (await call('list_tools', { unit: 'cross' })).data;
    expect(lt.tools.every(t => t.unit === 'cross')).toBe(true);
    expect(lt.catalog.length).toBeGreaterThan(0);
  });

  it('generate_nc kayar: P1 M99P99, pickoff\'lu P2 G131', async () => {
    const { data } = await call('generate_nc');
    expect(data.errors).toEqual([]);
    expect(data.p1).toMatch(/M99P99/);
    expect(data.p2).toMatch(/G131/);
    expect(data.files.length).toBe(2);
  });

  it('explain_line hareket ve gözlenen etiketi; olmayan satır NO_LINE', async () => {
    const nc = (await call('generate_nc')).data;
    const lines = nc.p1.split('\n');
    const k = lines.findIndex(l => /^G1(?![0-9])/.test(l));
    const r = await call('explain_line', { path: 1, line: k + 1 });
    expect(r.data.text).toBe(lines[k]);
    expect(r.data.moves.some(m => m.kind === 'feed')).toBe(true);
    expect(r.data.note).toMatch(/gözlenen/);
    const bad = await call('explain_line', { path: 1, line: 99999 });
    expect(bad.isError).toBe(true);
    expect(bad.data).toMatchObject({ ok: false, code: 'NO_LINE' });
  });
});
