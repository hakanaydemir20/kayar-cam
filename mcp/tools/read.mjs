// Okuma araçları (projeyi değiştirmez). Bkz. docs/YAPAY_ZEKA_ASISTANI.md §3.1, §3.4.
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { OP_TYPES, defaultParams } from '../../src/ops/generators.js';
import { STATIONS, TOOL_CATALOG, toolNo } from '../../src/tools/toolLibrary.js';
import { summarize, EngineError } from '../engine.mjs';

const loadJson = (name) => JSON.parse(readFileSync(new URL('../' + name, import.meta.url), 'utf8'));
const machineStatus = loadJson('machineStatus.json');
const glossary = loadJson('codeGlossary.json');

const r3 = (v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v);
const pos = (p) => p && Object.fromEntries(Object.entries(p).filter(([, v]) => typeof v === 'number').map(([k, v]) => [k, r3(v)]));

/** Satırdaki G/M/T kodları için sözlük açıklaması (hepsi "gözlenen") */
export function explainWords(src) {
  const notes = [];
  const clean = src.replace(/\([^)]*\)/g, ' ');
  for (const m of clean.matchAll(/([GMT])(\d+(?:\.\d+)?)/g)) {
    const raw = m[1] + m[2];
    const code = m[1] + m[2].replace(/^0+(?=\d)/, '');
    let text = glossary.codes[code];
    if (!text) text = glossary.patterns.find(p => new RegExp(p.re).test(raw))?.text;
    if (!text && m[1] === 'T') text = 'Takım/ofset seçimi';
    notes.push(`${raw}: ${text || 'sözlükte yok'} [${text ? glossary.kaynakEtiketi : 'bilinmiyor'}]`);
  }
  for (const m of clean.matchAll(/#(\d+)/g)) {
    const p = glossary.patterns.find(x => new RegExp(x.re).test('#' + m[1]));
    if (p) notes.push(`#${m[1]}: ${p.text} [${glossary.kaynakEtiketi}]`);
  }
  const cm = src.match(/\(([^)]*)\)/);
  if (cm) notes.push(`Açıklama: ${cm[1]}`);
  return notes;
}

/** Araç tanımları: { name, description, inputSchema (zod shape), handler(args, ctx) } */
export function readTools() {
  return [
    {
      name: 'get_machine',
      description: 'Makine tanımı (sb20r-g.json kopyası), istasyon yerleşimi ve doğrulama durumu. "unverified_or_wrong" değerler kesin bilgi değildir.',
      inputSchema: {},
      handler: (_a, { store }) => ({ machine: store.project?.machine ?? null, stations: STATIONS, status: machineStatus }),
    },
    {
      name: 'get_project',
      description: 'Projenin özeti (rev, stok, parça, takımlar, işlemler). detail="full" profil noktalarını da verir.',
      inputSchema: { detail: z.enum(['summary', 'full']).optional() },
      handler: ({ detail = 'summary' }, { store }) => summarize(store.project, { rev: store.rev, pendingProposals: store.pendingIds(), detail }),
    },
    {
      name: 'list_op_types',
      description: 'Kullanılabilir işlem türleri, kanal, uygun takım türleri ve varsayılan parametreler.',
      inputSchema: {},
      handler: () => ({ types: Object.entries(OP_TYPES).map(([type, d]) => ({ type, label: d.label, channel: d.channel, toolTypes: d.tools, defaultParams: defaultParams(type) })) }),
    },
    {
      name: 'list_tools',
      description: 'Projedeki takımlar (isteğe bağlı ünite süzgeci) ve takım kataloğu başlıkları.',
      inputSchema: { unit: z.enum(['gang', 'cross', 'front', 'rear', 'back']).optional() },
      handler: ({ unit }, { store }) => ({
        tools: (store.project?.tools ?? []).filter(t => !unit || t.unit === unit).map(t => ({ id: t.id, num: t.num, toolNo: toolNo(t), name: t.name, unit: t.unit, type: t.type, dia: t.dia || undefined, live: !!t.live, station: t.num })),
        catalog: TOOL_CATALOG.flatMap((g, gi) => g.items.map((it, ii) => ({ key: `${gi}.${ii}`, group: g.group, label: it.label }))),
      }),
    },
    {
      name: 'generate_nc',
      description: 'Projeden G-kod üretir (salt okunur). split=true (varsayılan): P1/P2 ayrı dosyalar.',
      inputSchema: { split: z.boolean().optional() },
      handler: ({ split = true }, { store }) => {
        const r = store.current();
        const out = { rev: store.rev, p1: r.p1, p2: r.p2, errors: r.errors, warnings: r.warnings };
        if (split) out.files = r.files.map(f => ({ name: f.name.replace(/\.txt$/, ''), text: f.text }));
        else out.text = r.text;
        return out;
      },
    },
    {
      name: 'explain_line',
      description: 'generate_nc dosyasındaki bir satırı açıklar. line = P1/P2 dosyasında 1 tabanlı satır no ("%" satırı 1). Kod açıklamaları "gözlenen" etiketlidir (makine kılavuzuyla doğrulanmadı).',
      inputSchema: { path: z.union([z.literal(1), z.literal(2)]), line: z.number().int().min(1) },
      handler: ({ path, line }, { store }) => {
        const r = store.current();
        const P = r.sim?.paths?.[path - 1];
        const idx = line - 2;               // dosya: 1. satır '%', 2. satır = kanal satırı 0
        if (!P || idx < 0 || idx >= P.lines.length) throw new EngineError('NO_LINE', `Kanal ${path} dosyasında ${line}. satır yok veya açıklanabilir değil.`);
        const L = P.lines[idx];
        const moves = P.moves.filter(m => m.line === idx).map(m => ({
          kind: m.kind, from: pos(m.from), to: pos(m.to), tool: m.state?.toolCode ?? undefined, feed: m.feed ?? undefined, rpm: m.rpm ?? undefined, dur: r3(m.dur),
        }));
        const st = P.moves.filter(m => m.line <= idx).at(-1)?.state;
        const modal = st ? { tool: st.toolCode, plane: st.plane, wo: st.wo, cAxis: st.cAxis, coolant: st.coolant, main: st.main, sub: st.sub } : null;
        const mv = moves.length ? moves.map(m => `${m.kind} → ${JSON.stringify(m.to)}`).join('; ') : 'hareket yok';
        return {
          text: L.src, moves, modal,
          errors: L.errors || [], warnings: L.warnings || [],
          note: [...explainWords(L.src), `Hareket: ${mv}`].join('\n'),
        };
      },
    },
  ];
}
