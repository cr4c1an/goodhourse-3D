/* tools/export-furniture.js — 只导出家具资产包（FURN1 + FURN2）
 * 用法： node tools/export-furniture.js
 * 产出： models/furniture.glb + models/furniture_meta.json
 */
const fs = require('fs');
const path = require('path');
const { openPage, exportURL } = require('./browser');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'models', 'furniture.glb');
const META = path.join(ROOT, 'models', 'furniture_meta.json');

(async () => {
  const { browser, page, errs } = await openPage();
  await page.goto(exportURL, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction('window.HVExport && window.HVExport.ready', null, { timeout: 120000 });

  const meta = await page.evaluate(() => {
    const h = window.HV.house;
    window.HVExport.prepare({ bakeUV: false, name: false });
    return {
      report: h.furniture.report,
      items: h.furniture.items.map(i => ({
        id: i.id, name: i.name, room: i.roomLabel, collection: i.collection,
        w: i.w, h: i.h, d: i.d, pos: i.pos, meshes: i.meshes, note: i.note
      }))
    };
  });

  const t0 = Date.now();
  const res = await page.evaluate(async () => await HVExport.exportSubset(['FURN1', 'FURN2'], { maxTextureSize: 1024 }));
  const ms = Date.now() - t0;
  if (errs.length) throw new Error(errs.join("\n"));
  fs.writeFileSync(OUT, Buffer.from(res.b64, 'base64'));
  fs.writeFileSync(META, JSON.stringify(meta, null, 1), 'utf8');
  console.log(JSON.stringify({
    out: path.relative(ROOT, OUT).split(path.sep).join('/'), bytes: fs.statSync(OUT).size, exportMs: ms,
    items: meta.items.length, meshes: meta.report.meshes,
    collections: meta.report.collections, violations: meta.report.violations.length, errs
  }, null, 1));
  await browser.close();
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
