/* ============================================================
   tools/export-glb.js  —  无头浏览器跑 export.html，落地 .glb
   用法： node tools/export-glb.js [输出路径] [site|building] [--apply]  语义表默认放在输出旁
   ============================================================ */
const fs = require('fs');
const path = require('path');
const { openPage, exportURL } = require('./browser');

const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2).filter(a => a !== '--apply');
const OUT = args[0] || path.join(ROOT, 'export', 'house.glb');
const MODE = args[1] || 'site';          // site | building（building 不含 EXT 场地）

(async () => {

  const { browser, page, errs } = await openPage();

  await page.goto(exportURL, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction('window.HVExport && window.HVExport.ready', null, { timeout: 120000 });

  const meta = await page.evaluate((mode) => {
    const o = HVExport.prepare({ bakeUV: true, name: true, includeSite: mode !== 'building' });
    return {
      stats: o.stats, bbox: o.bbox, buildingBBox: o.buildingBBox, siteBBox: o.siteBBox,
      baked: o.baked, named: o.named, materials: o.materials, ground: o.ground,
      siteDropped: !!o.siteDropped, semantics: o.semantics
    };
  }, MODE);

  const t0 = Date.now();
  const res = await page.evaluate(async () => await HVExport.exportGLB({ maxTextureSize: 2048 }));
  const ms = Date.now() - t0;

  if (errs.length) throw new Error(errs.join('\n'));
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, Buffer.from(res.b64, 'base64'));

  const stat = fs.statSync(OUT);

  // 交互语义表（门窗可动节点 / 构件文案 / 灯具参数），随 GLB 一起进项目
  if (meta.semantics) {
    const metaPath = process.argv.includes('--apply') ? path.join(ROOT, 'models', 'house_meta.json')
      : path.join(path.dirname(OUT), path.parse(OUT).name + '_meta.json');
    fs.mkdirSync(path.dirname(metaPath), { recursive: true });
    fs.writeFileSync(metaPath, JSON.stringify(meta.semantics, null, 1), 'utf8');
    console.log('meta -> ' + metaPath);
  }

  console.log(JSON.stringify({
    out: path.relative(ROOT, OUT).split(path.sep).join('/'),
    bytes: stat.size,
    exportMs: ms,
    errs,
    three: meta
  }, null, 1));

  await browser.close();
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
