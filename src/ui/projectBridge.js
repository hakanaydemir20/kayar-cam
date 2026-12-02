import { loadProject, saveProject } from '../project.js';

export function startProjectBridge(app) {
  const invoke = window.__TAURI__?.core?.invoke;
  if (!invoke) return null;
  let rev = 0, stamp = null, pending = null, saved = null, busy = false;
  const history = [];
  const serialize = (manual = app.manual) => {
    const { rev, aiChangeLabel, ...project } = app.project;
    if (project.part.source === 'gcode' && manual != null) project.manualGcode = manual;
    else delete project.manualGcode;
    return saveProject(project);
  };

  async function load(text) {
    const project = loadProject(text);
    const old = app.project.part;
    if (project.part.stepB64 && old.stepB64 === project.part.stepB64 &&
        old.meshFmt === project.part.meshFmt && old.flip === project.part.flip &&
        old.axisFaceId === project.part.axisFaceId) project.part.mesh = old.mesh;
    app.project = project;
    app.sel = { kind: 'part' };
    app.manual = project.manualGcode ?? null;
    if (app.manual != null) app.editor.setText(app.manual);
    await app.reviveStep();
    app.recalc();
    app.autosave();
    saved = serialize();
    pending = null;
  }

  async function sync() {
    if (busy) return;
    busy = true;
    try {
      const [nextStamp, text] = await invoke('bridge_read', { stamp });
      if (text != null) {
        const { rev: nextRev = 0, aiChangeLabel } = JSON.parse(text);
        if (stamp !== null && nextStamp !== stamp) {
          history.push(serialize());
          if (history.length > 50) history.shift();
        }
        await load(text);
        rev = nextRev;
        if (aiChangeLabel) app.toast(`Yapay zekâ değişikliği uygulandı: ${aiChangeLabel}`, 4500);
      }
      if (nextStamp === null && stamp !== null) {
        saved = null;
        pending = serialize();
        rev = 0;
      }
      stamp = nextStamp;
      if (pending != null && pending !== saved) {
        const projectText = pending;
        const result = await invoke('bridge_write', { expectedRev: rev, stamp, text: projectText });
        if (result) {
          [rev, stamp] = result;
          saved = projectText;
          history.length = 0;
        }
      }
    } catch (error) {
      app.toast(`Proje köprüsü: ${error}`, 3500);
    } finally {
      busy = false;
    }
  }

  const bridge = {
    save(manual) {
      pending = serialize(manual);
      if (!busy) void sync();
    },
    async undo() {
      if (busy) return;
      if (!history.length) { app.toast('Geri alınabilecek yapay zekâ değişikliği yok.'); return; }
      busy = true;
      try {
        const old = history.at(-1);
        const result = await invoke('bridge_write', { expectedRev: rev, stamp, text: old });
        if (!result) { app.toast('Proje değişti. Eşitlemeden sonra geri almayı tekrar deneyin.'); return; }
        [rev, stamp] = result;
        history.pop();
        await load(old);
        app.toast('Yapay zekâ değişikliği geri alındı.');
      } catch (error) { app.toast(`Geri alınamadı: ${error}`); }
      finally { busy = false; }
    },
  };
  bridge.save();
  window.setInterval(sync, 1000);
  return bridge;
}
