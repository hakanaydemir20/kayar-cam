// stdio MCP sunucusu "kayar-cam" (masaüstü köprüsü ve bağımsız proje modu).
// Başlatma: node --import ./mcp/register.mjs mcp/server.mjs [--project <yol.kcam>]
// --project verilmezse masaüstünün current.kcam dosyası izlenir.
import { pathToFileURL } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { resolve } from 'node:path';
import { EngineError } from './engine.mjs';
import { FileProjectStore, currentProjectPath } from './projectFile.mjs';
import { reviveProject } from './step.mjs';
import { marksTool } from './tools/marks.mjs';
import { editTools } from './tools/edit.mjs';
import { verifyTools } from './tools/verify.mjs';
import { readTools } from './tools/read.mjs';

const fail = (code, msg) => ({ isError: true, content: [{ type: 'text', text: JSON.stringify({ ok: false, code, msg }) }] });

const instructions = `Yalnız STAR SB-20R Type G Var.04 ve FANUC 0i-TD için çalış. Türkçe yanıt ver.
Masaüstü iş akışında get_project, get_marks, get_machine ve list_tools ile güncel bağlamı oku.
Yüzeyi, stratejiyi ve takımı kullanıcıyla değerlendir. Doğrulanmamış makine verilerini BİLİNMİYOR olarak bildir.
Değişikliği propose_* ile önizle. İşlem, takım, parametre ve NC farkını göster ve bu öneri için açık onay bekle.
apply_change ve undo yalnız kullanıcının açık onayıyla çağrılır. Eski öneriyi yenile ve yeniden onay al.
P1/P2 metnini get_nc ile motor çıktısından al. set_manual_gcode yalnız kullanıcı belirli bir elle düzenleme istediğinde kullanılır.
Uygulamadan sonra simulate ve compare_to_part ile çarpışma, çevrim, fazla kesim ve kalan talaşı raporla.
Ayarlama gerekiyorsa her yeni öneri için yeniden onay iste.`;

export function createServer(store) {
  const server = new McpServer({ name: 'kayar-cam', version: '0.2.0' }, { instructions });
  const ctx = { store };
  const read = readTools();
  const nc = read.find(t => t.name === 'generate_nc');
  const independent = new Set(['list_tools', 'list_op_types', 'get_machine', 'reject_change', 'apply_change', 'undo']);
  let queue = Promise.resolve();
  for (const t of [...read, { ...nc, name: 'get_nc' }, marksTool, ...editTools(), ...verifyTools()]) {
    server.registerTool(t.name, { description: t.description, inputSchema: t.inputSchema }, args => {
      const task = queue.then(async () => {
        try {
          store.refresh?.();
          if (!store.project && !independent.has(t.name)) {
            throw new EngineError('PROJE_YOK', 'Kayar CAM masaüstünde bir proje açıp kaydedin.');
          }
          if (['get_marks', 'generate_nc', 'get_nc', 'explain_line', 'simulate', 'compare_to_part', 'measure_part', 'set_manual_gcode'].includes(t.name) || t.name.startsWith('propose_')) {
            const faces = await reviveProject(store.project);
            if (faces) { ctx.faceMesh = store.project.part.mesh; ctx.faces = faces; }
          }
          const out = await t.handler(args || {}, ctx);
          return { content: [{ type: 'text', text: JSON.stringify(out) }] };
        } catch (e) {
          return fail(e instanceof EngineError ? e.code : 'IC_HATA', e instanceof EngineError ? e.message : `İç hata: ${e.message}`);
        }
      });
      queue = task;
      return task;
    });
  }
  return server;
}

export function storeFromArgs(argv) {
  const i = argv.indexOf('--project');
  if (i >= 0 && !argv[i + 1]) throw new EngineError('BAD_PARAM', '--project için bir .kcam yolu gerekli.');
  return new FileProjectStore(i >= 0 ? resolve(argv[i + 1]) : currentProjectPath());
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = createServer(storeFromArgs(process.argv.slice(2)));
  await server.connect(new StdioServerTransport());
}
