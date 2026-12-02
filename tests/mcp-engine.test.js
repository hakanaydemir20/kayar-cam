import { describe, it, expect } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newFromExample, pipeline, summarize, openProject, saveProject } from '../mcp/engine.mjs';
import { ProjectStore } from '../mcp/store.mjs';

describe('mcp motor çekirdeği', () => {
  const base = newFromExample();

  it('örnek proje pipeline hatasız, P1/P2 üretir', () => {
    const r = pipeline(base);
    expect(r.errors).toEqual([]);
    expect(r.p1).toMatch(/M99P99/);
    expect(r.p2.length).toBeGreaterThan(10);
  });

  it('summarize JSON < 50 kB', () => {
    const s = JSON.stringify(summarize(base));
    expect(s.length).toBeLessThan(50_000);
    expect(JSON.parse(s).ops.length).toBe(base.ops.length);
  });

  it('kaydet / aç', () => {
    const f = join(mkdtempSync(join(tmpdir(), 'kcam-')), 'a.kcam');
    saveProject(base, f);
    expect(openProject(f).ops.length).toBe(base.ops.length);
  });

  it('propose değiştirmez, apply rev+1, undo geri döner, eski baseRev reddedilir', () => {
    const st = new ProjectStore(newFromExample());
    const before = JSON.stringify(st.project);
    const n0 = st.project.ops.length;
    const pr = st.propose(0, 'son işlemi kapat', (p) => { p.ops.find(o => o.type === 'thread').enabled = false; });
    expect(JSON.stringify(st.project)).toBe(before);
    expect(pr.diff.nc.p1.length).toBeGreaterThan(0);
    expect(pr.preview.errors).toEqual([]);
    const pr2 = st.propose(0, 'diğer', (p) => { p.stock.faceStock = 0.5; });
    expect(st.apply(pr.proposalId).rev).toBe(1);
    expect(st.project.ops.find(o => o.type === 'thread').enabled).toBe(false);
    expect(() => st.apply(pr2.proposalId)).toThrow(expect.objectContaining({ code: 'ESKI_ONERI' }));
    expect(() => st.propose(0, 'x', () => {})).toThrow(expect.objectContaining({ code: 'ESKI_ONERI' }));
    st.undo(1);
    expect(JSON.stringify(st.project)).toBe(before);
    expect(st.project.ops.length).toBe(n0);
  });
});
