import { openSync, closeSync, unlinkSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { EngineError, openProject, saveProject } from './engine.mjs';
import { ProjectStore } from './store.mjs';

export function currentProjectPath() {
  return join(process.env.APPDATA || join(homedir(), 'AppData', 'Roaming'), 'com.kayarcam.desktop', 'current.kcam');
}

export class FileProjectStore extends ProjectStore {
  constructor(path) {
    super(null);
    this.path = path;
    this.stamp = null;
    this.refresh();
  }

  fileStamp() {
    try {
      const s = statSync(this.path, { bigint: true });
      return `${s.mtimeNs}:${s.ctimeNs}:${s.ino}:${s.size}`;
    } catch (e) {
      if (e.code === 'ENOENT') return null;
      throw new EngineError('DOSYA_OKUNAMADI', 'Proje dosyası denetlenemedi.');
    }
  }

  refresh() {
    const stamp = this.fileStamp();
    if (stamp === this.stamp) return;
    this.project = stamp ? openProject(this.path) : null;
    this.stamp = stamp;
    this.rev = this.project?.rev ?? 0;
    this.history = [];
    for (const proposal of Object.values(this.proposals)) {
      if (proposal.status === 'bekliyor') {
        proposal.status = 'eski';
        delete proposal.project;
      }
    }
    this._last = null;
  }

  commit(project, rev, label) {
    const lock = this.path + '.lock';
    let fd;
    try { fd = openSync(lock, 'wx'); }
    catch { throw new EngineError('DOSYA_MESGUL', 'Proje dosyası şu anda kaydedilemiyor. Yeniden deneyin.'); }
    try {
      if (this.fileStamp() !== this.stamp) {
        throw new EngineError('ESKI_ONERI', 'Proje dosyası değişti. get_project ile yenileyin.');
      }
      saveProject({ ...project, rev, aiChangeLabel: label }, this.path);
      this.stamp = this.fileStamp();
    } finally {
      closeSync(fd);
      unlinkSync(lock);
    }
  }
}
