// 3D görünümde işaretleme modu: STEP parçanın yüzey ve kenarlarını işaretle (tekrar tıklama kaldırır).
// İşaretler projede saklanır: project.part.marks = { faces: [yüz no], edges: ['a:b' köşe çiftleri] }.
// Görüntüleme ekranının sol üstündeki mini ikonla açılır.
import * as THREE from 'three';
import { faceBoundary } from '../ops/simMillSetup.js';

const ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';

export class MarkMode {
  constructor(app, host) {
    this.app = app; this.on = false; this.kind = 'face'; this.overlay = null; this._bounds = new Map();
    this.bar = document.createElement('div');
    this.bar.className = 'markbar';
    host.append(this.bar);
    this.render();
    const el = app.viewer.renderer.domElement;
    let d0 = null;
    el.addEventListener('pointerdown', (e) => { d0 = this.on && e.button === 0 ? [e.clientX, e.clientY] : null; });
    el.addEventListener('pointerup', (e) => {
      if (!this.on || !d0 || Math.hypot(e.clientX - d0[0], e.clientY - d0[1]) > 5) return;
      this.pick(e);
    });
  }
  marks() {
    const p = this.app.project.part;
    return p.marks || (p.marks = { faces: [], edges: [] });
  }
  btn(label, title, on, fn, html) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'mk' + (on ? ' on' : ''); b.title = title;
    if (html) b.innerHTML = html; else b.textContent = label;
    b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
    return b;
  }
  render() {
    const m = this.app.project?.part?.marks;
    const n = m ? m.faces.length + m.edges.length : 0;
    this.bar.replaceChildren(this.btn('', this.on ? 'İşaretleme modunu kapat' : 'İşaretleme modu: parçada yüzey veya kenar işaretle', this.on, () => this.toggle(), ICON));
    if (this.on) {
      this.bar.append(
        this.btn('Yüzey', 'Yüzeye tıklayın (tekrar tıklama kaldırır)', this.kind === 'face', () => { this.kind = 'face'; this.render(); }),
        this.btn('Kenar', 'Kenara yakın tıklayın (tekrar tıklama kaldırır)', this.kind === 'edge', () => { this.kind = 'edge'; this.render(); }),
        this.btn('Temizle', 'Tüm işaretleri kaldır', false, () => { const mm = this.marks(); mm.faces = []; mm.edges = []; this.redraw(); this.app.autosave?.(); }));
      const s = document.createElement('span'); s.className = 'mkn'; s.textContent = n ? `${m.faces.length} yüzey · ${m.edges.length} kenar` : 'işaret yok';
      this.bar.append(s);
    }
  }
  toggle(on = !this.on) {
    const part = this.app.project.part;
    if (on && !(part.mesh?.faceOf && this.app.ghost)) { this.app.toast('İşaretleme için STEP parça açın', 2500); return; }
    this.on = on;
    this.app.viewer.renderer.domElement.style.cursor = on ? 'crosshair' : '';
    if (on) this.app.toast(this.kind === 'face' ? 'Yüzeye tıklayın — tekrar tıklama kaldırır' : 'Kenara yakın tıklayın — tekrar tıklama kaldırır', 2500);
    this.render();
  }
  ghostMesh() { return this.app.ghost?.children.find(o => o.isMesh) || null; }
  pick(e) {
    const gm = this.ghostMesh(), mesh = this.app.project.part.mesh;
    if (mesh !== this._boundsMesh) {
      this._bounds.clear();
      this._boundsMesh = mesh;
    }
    if (!gm || !mesh?.faceOf) return;
    const v = this.app.viewer, r = v.renderer.domElement.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.layers.enableAll();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), v.camera);
    const hit = ray.intersectObject(gm, false)[0];
    if (!hit) return;
    const fid = mesh.faceOf[hit.faceIndex];
    if (fid == null) return;
    const m = this.marks();
    if (this.kind === 'face') {
      const k = m.faces.indexOf(fid);
      if (k >= 0) m.faces.splice(k, 1); else m.faces.push(fid);
    } else {
      // tıklanan yüzün sınır kenarlarından ekranda tıklamaya en yakın olanı (12 px içinde)
      if (!this._bounds.has(fid)) this._bounds.set(fid, faceBoundary(mesh, fid));
      const pos = gm.geometry.getAttribute('position');
      const scr = (i) => { const p = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(gm.matrixWorld).project(v.camera); return new THREE.Vector2((p.x + 1) * r.width / 2, (1 - p.y) * r.height / 2); };
      const mouse = new THREE.Vector2(e.clientX - r.left, e.clientY - r.top);
      let best = 12, key = null;
      for (const ed of this._bounds.get(fid)) {
        const a = scr(ed.vertices[0]), b = scr(ed.vertices[1]), d = b.clone().sub(a);
        const u = THREE.MathUtils.clamp(mouse.clone().sub(a).dot(d) / (d.lengthSq() || 1), 0, 1);
        const dist = a.addScaledVector(d, u).distanceTo(mouse);
        if (dist < best) { best = dist; key = ed.key; }
      }
      if (!key) { this.app.toast('Bir kenara daha yakın tıklayın', 1500); return; }
      // aynı geometrik kenarı paylaşan komşu yüzün kenarı da aynı anahtarla sayılsın (köşe sırası küçükten büyüğe)
      const k = m.edges.indexOf(key);
      if (k >= 0) m.edges.splice(k, 1); else m.edges.push(key);
    }
    this.redraw();
    this.app.autosave?.();
  }
  /** İşaretleri parça üstünde çiz (sahne yeniden kurulunca da çağrılır) */
  redraw() {
    if (this.overlay) { this.overlay.parent?.remove(this.overlay); this.overlay.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); this.overlay = null; }
    const gm = this.ghostMesh(), mesh = this.app.project?.part?.mesh, m = this.app.project?.part?.marks;
    this.render();
    if (!gm || !mesh?.faceOf || !m || !(m.faces.length + m.edges.length)) return;
    const grp = new THREE.Group(), pos = gm.geometry.getAttribute('position');
    if (m.faces.length) {
      const set = new Set(m.faces), I = gm.geometry.index.array, idx = [];
      for (let t = 0; t < I.length / 3; t++) if (set.has(mesh.faceOf[t])) idx.push(I[3 * t], I[3 * t + 1], I[3 * t + 2]);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', pos); g.setIndex(idx);
      const fm = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.6, depthTest: false, side: THREE.DoubleSide }));
      fm.renderOrder = 6; grp.add(fm);
    }
    if (m.edges.length) {
      const pts = [];
      for (const key of m.edges) for (const i of key.split(':').map(Number)) pts.push(new THREE.Vector3().fromBufferAttribute(pos, i));
      const lm = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x0ea5e9, depthTest: false }));
      lm.renderOrder = 7; grp.add(lm);
    }
    grp.traverse(o => o.layers.enableAll());
    gm.add(grp);
    this.overlay = grp;
  }
}
