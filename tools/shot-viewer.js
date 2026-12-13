/* tools/shot-viewer.js — 用真实 index.html 验证（http），出图 + 数据
 * 用法： node tools/shot-viewer.js [outdir]
 */
const fs = require('fs');
const path = require('path');
const serve = require('./serve');
const { openPage } = require('./browser');

const ROOT = path.resolve(__dirname, '..');
const OUT = process.argv[2] || path.join(ROOT, 'docs', 'viewer');
const VIEWS = ['overview','living','dining','kitchen','bed1','bath1','study','master','bath2','terrace','top'];

(async () => {
  const { server, url } = await serve();
  const { browser, page, errs } = await openPage();

  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction('window.HV && HV.house && HV.house.loaded && HV.siteLoaded', null, { timeout: 180000 });
  const loadMs = Date.now() - t0;
  await new Promise(r => setTimeout(r, 1200));

  const stats = await page.evaluate(() => ({
    stats: HV.house.stats,
    furniture: HV.house.furnitureCount,
    furnitureError: HV.house.furnitureError || null,
    lamps: HV.house.lamps.length,
    name: HV.house.root.name
  }));

  fs.mkdirSync(OUT, { recursive: true });
  // 关掉 UI 遮罩层出干净图
  await page.evaluate(() => {
    ['#panel', '.rail', '.dock', '.brand', '.topbar', '.hint', '#labels'].forEach(s => {
      const el = document.querySelector(s); if (el) el.style.display = 'none';
    });
  });

  for (const name of VIEWS) {
    await page.evaluate((n) => { const c = HV.CAMS[n]; HV.flyTo(c.p, c.t, 0.02, c.fov); }, name);
    await new Promise(r => setTimeout(r, 420));
    await page.screenshot({ path: path.join(OUT, name + '.png') });
  }

  // FPS 采样
  const fps = await page.evaluate(() => new Promise(res => {
    let n = 0; const t0 = performance.now();
    function loop() { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(loop); else res(+(n / ((performance.now() - t0) / 1000)).toFixed(1)); }
    requestAnimationFrame(loop);
  }));

  console.log(JSON.stringify({ loadMs, fps, stats, errs: errs.slice(0, 8) }, null, 1));
  await browser.close();
  server.close();
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
