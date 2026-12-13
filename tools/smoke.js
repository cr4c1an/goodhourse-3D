/* 在成品上验证双击和 HTTP 两个入口，覆盖四个主题与首张图集资源。 */
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const { ROOT } = require('./project');
const { openPage } = require('./browser');
const serve = require('./serve');

async function run() {
  const root = path.join(ROOT, 'dist');
  const { browser, page, errs } = await openPage();
  const { server, url } = await serve({ root });
  try {
    const local = pathToFileURL(path.join(root, 'index.html')).href;
    for (const entry of [local, url]) {
      await page.goto(entry + '?quality=preview');
      await page.waitForFunction(() => window.HV?.house?.loaded && HV.siteLoaded && HV.themes._roomLabels,
        null, { timeout: 60000 });
      const state = await page.evaluate(() => ({
        site: HV.siteMeshes, house: HV.house.stats, inline: !!(window.HV_GLB_B64 && window.HVSiteData)
      }));
      assert.equal(state.inline, entry === local);
      assert.ok(state.site && state.house.furniture);
      assert.ok(Object.values(state.house.missing).every(n => n === 0));
      assert.deepEqual(errs, []);
      console.log('通过', entry === local ? 'file' : 'http', state.house.meshes, '住宅网格，', state.site, '场地网格');
    }
    async function trigger(theme, name) {
      await page.locator('[data-theme="' + theme + '"]').click();
      await page.locator('#dock').getByRole('button', { name, exact: true }).click();
    }
    await trigger('safety', '呼叫');
    assert.equal(await page.evaluate(() => HV.themes.safety.scene), 'call');
    await trigger('comfort', '开窗');
    assert.equal(await page.evaluate(() => HV.themes.comfort.winOpen), true);
    await trigger('green', '雨水');
    assert.equal(await page.evaluate(() => HV.themes.green.rainOn), true);
    await trigger('smart', '影音');
    assert.equal(await page.evaluate(() => HV.themes.smart.cur), 'movie');
    await page.locator('#btnGalleryTop').click();
    await page.locator('#gGrid img').first().evaluate(img => img.decode());
    assert.deepEqual(errs, []);
    console.log('通过 · 呼叫、开窗、雨水、影音、图集');
  } finally {
    await browser.close();
    server.close();
  }
}
run().catch(e => { console.error(e); process.exitCode = 1; });
