/* 从解压目录验证断网入口、自测按钮、报告下载和状态恢复。 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { openPage } = require('./browser');

async function verify() {
  const studio = process.argv.includes('--studio');
  const dir = process.argv.slice(2).find(a=>!a.startsWith('--')) || 'dist';
  const entry = path.resolve(dir, studio ? '超精细.html' : 'index.html');
  fs.accessSync(entry);
  const { page, browser, errs } = await openPage(1920, 1080);
  const remote = [];
  const shot = name => page.screenshot({ path: 'export/' + name + '.jpg', quality: 91 });
  try {
    await page.context().setOffline(true);
    page.on('request', req => { if (/^https?:/.test(req.url())) remote.push(req.url()); });
    await page.goto(pathToFileURL(entry).href + (studio ? '' : '?quality=high'));
    if (studio) {
      await page.waitForURL('**/index.html?quality=studio');
      await page.waitForFunction(()=>!!window.HV?.ready);
    }
    await page.evaluate(() => HV.ready);
    await page.waitForSelector('#loading', { state: 'hidden' });
    assert.equal(await page.evaluate(()=>HV.perf.mode),studio ? 'studio' : 'high');
    assert.equal(await page.evaluate(()=>!!window.HVBounce),studio);
    console.log('冷启动至加载层关闭', await page.evaluate(() => Math.round(performance.now())), 'ms');
    const state = () => page.evaluate(() => [HV.sim.snapshot(), HV.spatial.snapshot(), HV.layers, HV.themes.active]);
    const before = await state();
    await shot('offline');
    await page.locator('#guideButton').click();
    await page.locator('#demoBench').click();
    console.log('断网自测已开始', await page.evaluate(() => HV.quality.name));
    await page.waitForFunction(() => !document.body.classList.contains('testing'), null, { timeout: 370000 });
    assert.deepEqual(errs, []);
    assert.ok(await page.locator('#benchReport').isVisible(), await page.locator('#toast').innerText());
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#benchSave').click()]);
    const file = studio ? 'export/bench-studio-release.json' : 'export/bench-release.json';
    await download.saveAs(file);
    const { report, lighting, rtxBudget } = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.deepEqual(lighting,await page.evaluate(()=>({
      backend:HVLightmap.backend, atlas:HVLightmap.size, bounces:HVLightmap.passes
    })));
    assert.equal(rtxBudget,await page.evaluate(()=>HV.perf.fastRTX));
    await shot('bench-report');
    console.log(await page.locator('#benchReport').innerText());
    await page.locator('#benchClose').click();
    assert.deepEqual(await state(), before);
    const ids = await page.evaluate(() => HV.guide.scenes.map(s => s.id));
    assert.equal(ids.length, 8);
    assert.equal(ids.reduce((n, id) => n + report[id].n, 0), report.full.n);
    assert.ok(report.full.seconds >= 175);
    await page.locator('#btnGalleryTop').click();
    await page.locator('#gGrid img').evaluateAll(imgs => Promise.all(imgs.map(img => {
      img.loading = 'eager';
      return img.decode();
    })));
    assert.equal(await page.evaluate(()=>HV.app.renderer.getContext().getError()),0);
    assert.deepEqual(remote, []);
    assert.deepEqual(errs, []);
    console.log('通过 · 断网全程、八段帧数、JSON、状态恢复、图集解码，未请求网络资源');
    assert.ok(report.full.fps >= 25, '整轮平均帧率低于 25 FPS');
  } finally { await browser.close(); }
}
verify().catch(e => { console.error(e); process.exitCode = 1; });
