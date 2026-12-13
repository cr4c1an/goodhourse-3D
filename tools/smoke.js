/* 用 Edge 检查双击和 HTTP 两个成品入口，再核对建模页的空间与布局。 */
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const { ROOT } = require('./project');
const { openPage, exportURL } = require('./browser');
const serve = require('./serve');

async function checkLayout(page) {
  await page.goto(exportURL);
  return page.evaluate(() => {
    const report = HV.Spatial.run(HV.house, { fix: false });
    if (report.before.counts.ACTIONABLE) throw Error('建模页存在空间冲突，请运行 node tools/qa-spatial.js');
    const boxes = [];
    HV.house.root.traverse(o => {
      if (!o.isMesh) return;
      const box = new THREE.Box3().setFromObject(o);
      boxes.push([...box.min.toArray(), ...box.max.toArray()]);
    });
    return boxes;
  });
}

async function run() {
  const root = path.join(ROOT, 'dist');
  const { browser, page, errs } = await openPage();
  const { server, url } = await serve({ root });
  try {
    const local = pathToFileURL(path.join(root, 'index.html')).href;
    for (const entry of [local, url]) {
      await page.goto(entry + '?quality=preview');
      await page.evaluate(() => window.HV.ready);
      const state = await page.evaluate(() => ({
        site: HV.siteMeshes, house: HV.house.stats, inline: !!(window.HV_GLB_B64 && window.HVSiteData)
      }));
      assert.equal(state.inline, entry === local);
      assert.ok(state.site && state.house.furniture);
      assert.ok(Object.values(state.house.missing).every(n => n === 0));
      assert.deepEqual(errs, []);
      console.log('通过', entry === local ? 'file' : 'http', state.house.meshes, '住宅网格，', state.site, '场地网格');
    }
    const shadow = await page.evaluate(async () => {
      const { renderer, camera, controls, scene } = HV.app;
      const next = () => new Promise(requestAnimationFrame);
      const start = HV.perf.shadowPasses;
      controls.autoRotate = true;
      for (let i = 0; i < 7; i++) await next();
      controls.autoRotate = false;
      if (HV.perf.shadowPasses !== start) throw Error('旋转相机导致阴影重绘');
      if (renderer.domElement.width * renderer.domElement.height > HV.quality.pixels) throw Error('超出像素预算');
      let count = 0, lit = 0;
      scene.traverseVisible(o => {
        if (!o.layers.test(camera.layers)) return;
        if (o.isPointLight) count++;
        if (o.isMesh && o.material.lightMap) {
          if (!o.geometry.attributes.uv2 || !o.geometry.attributes.roomLamp) throw Error('合批丢失光照坐标');
          lit++;
        }
      });
      if (count !== HV.quality.lights || !lit) throw Error('灯光预算或光照图异常');
      if (HV.trees.some(t => t.lod.levels.filter(o => o.visible).length > 1)) throw Error('树冠重复绘制');
      HV.themes.comfort.setHour(19);
      return start;
    });
    await page.waitForFunction(n => HV.perf.shadowPasses > n, shadow);
    await page.keyboard.press('p');
    await page.waitForFunction(() => !document.getElementById('perf').hidden &&
      document.getElementById('perf').textContent.includes('P95'));
    await page.keyboard.press('p');
    console.log('通过 · 阴影缓存与失效、像素与灯光预算、UV2、树冠层级、独立帧时间面板');
    const draws = await page.evaluate(() => {
      const { scene, camera, renderer } = HV.app;
      function render(on) {
        HV.batches.enable(on);
        renderer.render(scene, camera);
        const { calls, triangles } = renderer.info.render;
        return { calls, triangles };
      }
      return [render(false), render(true)];
    });
    assert.ok(draws[1].calls < draws[0].calls);
    assert.equal(draws[0].triangles, draws[1].triangles);
    console.log('概览绘制次数', draws[0].calls, '→', draws[1].calls);
    await page.evaluate(() => {
      const { camera, controls, people } = HV.app;
      const p = people[0];
      const box = new THREE.Box3().setFromObject(p.root);
      if (Math.abs(box.min.y) > 0.01 || Math.abs(box.max.y - p.height) > 0.03) throw Error('人物站姿离地');
      const top = HV.CAMS.top;
      camera.position.fromArray(top.p);
      controls.target.fromArray(top.t);
      camera.fov = top.fov;
      camera.updateProjectionMatrix();
      controls.update();
      camera.updateMatrixWorld();
      const roof = HV.pickAt(0, 0);
      HV.select(roof.obj, roof.data);
      HV.ui.toggleLayer('cut');
      if (HV._hi.visible) throw Error('剖切后保留隐藏构件的高亮');
      for (const [x, y] of [[0, 0], [-0.15, -0.12], [0.14, -0.1]]) {
        const hit = HV.pickAt(x, y);
        if (!hit) throw Error('未选中室内构件');
        for (let o = hit.obj; o; o = o.parent) if (!o.visible) throw Error('选中隐藏构件');
      }
      HV.ui.toggleLayer('cut');
      const { comfort } = HV.themes;
      const fill = HV.lighting.sky;
      if (!HV.lighting.bound) throw Error('未绑定烘焙贴图');
      comfort.setHour(21);
      const night = fill.value;
      comfort.setHour(12);
      if (fill.value <= night) throw Error('室内补光未随时间更新');
    });
    console.log('通过 · 人物接地、剖切拾取、昼夜补光');
    async function trigger(theme, name) {
      await page.locator('[data-theme="' + theme + '"]').click();
      await page.locator('#dock').getByRole('button', { name, exact: true }).click();
    }
    await trigger('safety', '呼叫');
    assert.equal(await page.evaluate(() => HV.themes.safety.scene), 'call');
    await trigger('comfort', '开窗');
    assert.equal(await page.evaluate(() => HV.themes.comfort.winOpen), true);
    const beforeOpening = await page.evaluate(() => HV.perf.shadowPasses);
    await page.waitForFunction(n => HV.perf.shadowPasses > n &&
      HV.house.windows.some(w => w.hinge && Math.abs(w.hinge.rotation.y) > .25), beforeOpening);
    await trigger('green', '雨水');
    assert.equal(await page.evaluate(() => HV.themes.green.rainOn), true);
    await trigger('smart', '影音');
    assert.equal(await page.evaluate(() => HV.themes.smart.cur), 'movie');
    await page.waitForFunction(() => HV.lighting.levels.value.every((v, i) =>
      Math.abs(v - HV.house.lamps[i].target) < .08));
    await page.evaluate(() => HV.themes.toggle('light'));
    await page.waitForFunction(() => HV.lighting.levels.value.every(v => v < .03));
    assert.ok(await page.evaluate(() => {
      const lamps = HV.house.lamps.flatMap(l => l.accents);
      return lamps.length && lamps.every(m => m.emissiveIntensity < .03);
    }));
    await page.evaluate(() => HV.themes.toggle('light'));
    const layers = await page.evaluate(() => ({ ...HV.layers }));
    await page.keyboard.press('6');
    const mapButton = key => page.locator('[data-map="' + key + '"]').click();
    const rows = page.locator('#mapValues .map-row');
    assert.equal(await rows.count(), 5);
    await mapButton('activity');
    await page.evaluate(() => HV.themes.comfort.setHour(7.5));
    assert.match(await rows.filter({ hasText: '厨房' }).innerText(), /30 人·分/);
    await mapButton('reset');
    assert.match(await rows.filter({ hasText: '厨房' }).innerText(), /\b0 人·分/);
    await mapButton('2');
    await mapButton('humidity');
    assert.equal(await rows.count(), 4);
    assert.match(await rows.first().innerText(), /%/);
    await mapButton('pm');
    const before = await rows.first().innerText();
    await mapButton('win');
    assert.notEqual(await rows.first().innerText(), before);
    await page.keyboard.press('1');
    assert.deepEqual(await page.evaluate(() => HV.layers), layers);
    console.log('通过 · 两层分布、活动累计与清零、开窗联动、图层恢复');
    await page.locator('#btnGalleryTop').click();
    await page.locator('#gGrid img').first().evaluate(img => img.decode());
    assert.deepEqual(errs, []);
    console.log('通过 · 呼叫、开窗、雨水、影音、图集');

    const first = await checkLayout(page);
    const second = await checkLayout(page);
    assert.deepEqual(errs, []);
    assert.equal(second.length, first.length);
    first.forEach((box, i) => assert.deepEqual(second[i], box, '重复建模时第 ' + i + ' 个网格的包围盒变化'));
    console.log('通过 · 空间校验，连续建模两次的', first.length, '个网格包围盒一致');
  } finally {
    await browser.close();
    server.close();
  }
}
run().catch(e => { console.error(e); process.exitCode = 1; });
