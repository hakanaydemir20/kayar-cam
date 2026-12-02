// Delik görüntüsü kontrolü: dist/index.html, örnek proje sonuna kadar, çapraz delik yakın görünüm ekran görüntüsü + shader hataları
import { chromium } from 'playwright';
import path from 'path';
import { pathToFileURL } from 'url';
const out = process.argv[2] || 'test-results/hole.png';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1100, height: 800 } });
const errs = [];
page.on('console', m => { if (m.type() === 'error' || /shader|THREE\.WebGL/i.test(m.text())) errs.push(m.text().slice(0, 300)); });
page.on('pageerror', e => errs.push('PAGE: ' + e.message));
await page.goto(pathToFileURL(path.resolve('dist/index.html')).href);
await page.waitForFunction(() => window.app && window.app.stockSim, null, { timeout: 60000 });
const info = await page.evaluate(async () => {
  const a = window.app;
  a.closeModal?.();
  document.body.classList.add('no-dro');
  const mv = a.result.sim.paths[0].moves.filter(m => m.state?.tool?.type === 'ldrill' && m.state.tool.unit === 'cross');
  const tEnd = mv.length ? mv[mv.length - 1].t1 + 0.01 : a.totalTime;
  a.simStarted = true; a.seek(tEnd); a.applyPristine?.();
  const S = a.stockSim.stock, H = S.holes || [];
  const h = H[0];
  if (h) {
    // deliğe dışarıdan bak: dünya konumu parça ağından
    const m = a.machine.partMesh.mesh; m.updateWorldMatrix(true, false);
    const THREE = window.THREE;
    const c = new THREE.Vector3(-h.d, (S.R) * Math.cos(h.phi), (S.R) * Math.sin(h.phi)).applyMatrix4(m.matrixWorld);
    const dir = new THREE.Vector3(0, Math.cos(h.phi), Math.sin(h.phi)).transformDirection(m.matrixWorld);
    const p = c.clone().add(dir.multiplyScalar(9)).add(new THREE.Vector3(3, 2, 0));
    a.viewer.pose(p, c, true);
  }
  await new Promise(r => setTimeout(r, 800));
  return { holes: H.length, hole: h, ops: a.project.ops.map(o => o.type).join(',') };
});
await page.waitForTimeout(1500);
const bb = await page.locator('#viewport canvas').first().boundingBox();
await page.screenshot({ path: out, clip: bb, timeout: 60000 });
console.log(JSON.stringify(info));
console.log('HATALAR', errs.length, errs.slice(0, 5).join(' || '));
await browser.close();
