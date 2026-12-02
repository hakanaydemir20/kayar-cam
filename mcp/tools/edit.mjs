import { z } from 'zod';
import { makeOp } from '../../src/ops/program.js';
import { OP_TYPES, defaultParams } from '../../src/ops/generators.js';
import { makeTool, STATIONS, TOOL_TYPES, toolNo } from '../../src/tools/toolLibrary.js';
import { fitStations } from '../../src/project.js';
import { joinChannelTexts } from '../../src/ui/gcodeEditor.js';
import { EngineError } from '../engine.mjs';

const baseRev = z.number().int().nonnegative();
const id = z.string().min(1);
const fields = {
  toolId: id.optional(),
  params: z.record(z.string(), z.unknown()).optional(),
  name: z.string().optional(),
};
const fail = (code, msg) => { throw new EngineError(code, msg); };
const findOp = (p, id) => p.ops.find(o => o.id === id) || fail('ISLEM_YOK', `İşlem bulunamadı: ${id}`);

function checkOp(project, type, toolId, params) {
  if (!Object.hasOwn(OP_TYPES, type)) fail('BAD_PARAM', `Bilinmeyen işlem türü: ${type}`);
  for (const key of Object.keys(params ?? {})) {
    if (!Object.hasOwn(defaultParams(type), key)) fail('BAD_PARAM', `Bilinmeyen işlem parametresi: ${key}`);
  }
  if (toolId) {
    const tool = project.tools.find(t => t.id === toolId);
    if (!tool || tool.channel !== OP_TYPES[type].channel || !OP_TYPES[type].tools.includes(tool.type)) fail('TAKIM_UYUMSUZ', `İşlem için uygun takım bulunamadı: ${toolId}`);
  }
  if (type === 'simMill' && params?.faceIds !== undefined) {
    if (!Array.isArray(params.faceIds) || params.faceIds.some(i => !Number.isInteger(i) || !project.part.mesh?.faces[i])) {
      fail('BAD_PARAM', 'faceIds geçerli STEP yüzey numaralarından oluşmalı.');
    }
  }
}

function proposal(name, description, inputSchema, mutate) {
  return { name, description: description + ' Kullanıcı onayına sunulacak öneriyi döndürür.', inputSchema: { baseRev, ...inputSchema },
    handler: ({ baseRev, ...args }, { store }) => {
      let details;
      const result = store.propose(baseRev, description, p => { details = mutate(p, args); });
      return { ...result, ...details };
    } };
}

export function editTools() {
  return [
    proposal('propose_add_op', 'İşlem ekle', { type: id, ...fields, after: id.optional() }, (p, a) => {
      const params = { ...a.params };
      if (a.type === 'simMill' && !Object.hasOwn(params, 'faceIds')) params.faceIds = p.part.marks?.faces ?? [];
      checkOp(p, a.type, a.toolId, params);
      const op = makeOp(a.type, a.toolId, params, a.name);
      const index = a.after ? p.ops.indexOf(findOp(p, a.after)) + 1 : p.ops.length;
      p.ops.splice(index, 0, op);
      delete p.manualGcode;
    }),
    proposal('propose_update_op', 'İşlemi güncelle', { id, ...fields, enabled: z.boolean().optional() }, (p, a) => {
      const op = findOp(p, a.id);
      checkOp(p, op.type, a.toolId ?? op.toolId, a.params);
      for (const key of ['toolId', 'name', 'enabled']) if (a[key] !== undefined) op[key] = a[key];
      Object.assign(op.params, a.params);
    }),
    proposal('propose_remove_op', 'İşlemi kaldır', { id }, (p, a) => {
      p.ops.splice(p.ops.indexOf(findOp(p, a.id)), 1);
    }),
    proposal('propose_reorder_ops', 'İşlem sırasını değiştir', { order: z.array(id) }, (p, { order }) => {
      if (order.length !== p.ops.length || new Set(order).size !== order.length) fail('BAD_PARAM', 'Sırada her işlem tam bir kez bulunmalı.');
      p.ops = order.map(id => findOp(p, id));
    }),
    proposal('propose_set_tool', 'Takımı ayarla', {
      id: id.optional(),
      spec: z.object({ type: id.optional(), unit: z.enum(['gang', 'cross', 'front', 'back', 'rear']).optional(),
        num: z.number().int().optional(), dia: z.number().positive().optional(),
        yPos: z.number().optional(), xPos: z.number().optional() }).passthrough(),
    }, (p, { id, spec }) => {
      const old = id ? p.tools.find(t => t.id === id) : null;
      if (id && !old) fail('TAKIM_YOK', `Takım bulunamadı: ${id}`);
      const { type, unit, num } = { ...old, ...spec };
      if (!type || !unit || !num) fail('STATION_UNKNOWN', 'Takım türü, ünite ve istasyon numarası gerekli.');
      const valid = { gang: [1, 2, 3, 4, 5, 6], cross: [31, 32, 33, 34], front: [], back: [21, 22, 23, 24], rear: [] };
      if (!STATIONS[unit] || !valid[unit].includes(num)) fail('STATION_UNKNOWN', `İstasyon BİLİNMİYOR veya desteklenmiyor: ${unit} T${num}.`);
      if (!Object.hasOwn(TOOL_TYPES, type)) fail('BAD_PARAM', `Bilinmeyen takım türü: ${type}`);
      const values = { ...old, ...spec };
      if (!old || old.unit !== unit || old.num !== num) {
        if (spec.xPos === undefined || spec.yPos === undefined) fail('STATION_UNKNOWN', 'Yeni istasyonun X/Y takım konumu BİLİNMİYOR. Doğrulanmış konumları girin.');
      }
      if (!old) delete values.id;
      else values.id = old.id;
      const tool = makeTool(values);
      if (p.tools.some(t => t !== old && (t.unit === unit && t.num === num || toolNo(t) === toolNo(tool)))) {
        fail('ISTASYON_DOLU', `İstasyon veya takım/ofset kodu kullanımda: T${num}.`);
      }
      for (const op of p.ops.filter(o => o.toolId === id && id)) {
        if (OP_TYPES[op.type]?.channel !== tool.channel || !OP_TYPES[op.type]?.tools.includes(tool.type)) fail('TAKIM_UYUMSUZ', `Takım şu işlemle uyumsuz: ${op.name}.`);
      }
      if (old) p.tools[p.tools.indexOf(old)] = tool;
      else p.tools.push(tool);
      const layout = p.tools.map(t => [t.id, t.num, t.offset, t.xPos, t.yPos]);
      const fitted = fitStations(p);
      const after = p.tools.map(t => [t.id, t.num, t.offset, t.xPos, t.yPos]);
      if (fitted.length || p._overflow?.length || JSON.stringify(layout) !== JSON.stringify(after)) {
        fail('STATION_UNKNOWN', 'Mevcut istasyon yerleşimi değişmeden takım eklenemedi.');
      }
      return { tool, stationCheck: 'CAM yerleşimine uyuyor. Fiziksel istasyon ve eksen verileri BİLİNMİYOR.' };
    }),
    proposal('set_manual_gcode', 'Elle G-kod moduna geç', { p1: z.string(), p2: z.string(), reason: z.string().optional() }, (p, a) => {
      p.manualGcode = joinChannelTexts(a.p1, a.p2);
      p.part = { ...p.part, source: 'gcode' };
      p.ops = [];
      return { reason: a.reason, notice: 'CAM işlemleriyle bağ kopar.' };
    }),
    { name: 'apply_change', description: 'Yalnız kullanıcı bu öneriyi açıkça onayladıktan sonra projeye uygula.',
      inputSchema: { proposalId: id }, handler: ({ proposalId }, { store }) => store.apply(proposalId) },
    { name: 'reject_change', description: 'Bekleyen öneriyi reddet.',
      inputSchema: { proposalId: id }, handler: ({ proposalId }, { store }) => store.reject(proposalId) },
    { name: 'undo', description: 'Kullanıcı onayıyla uygulanan değişikliği geri al.',
      inputSchema: { steps: z.number().int().positive().optional() }, handler: ({ steps }, { store }) => store.undo(steps) },
  ];
}
