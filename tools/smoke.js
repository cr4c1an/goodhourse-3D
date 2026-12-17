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

async function checkWalk(page) {
  const pose = () => page.evaluate(() => {
    const { camera, controls } = HV.app;
    return { p: camera.position.toArray(), dir: camera.getWorldDirection(new THREE.Vector3()).toArray(),
      walk: document.body.classList.contains('walking'), auto: controls.autoRotate, shadows: HV.perf.shadowPasses };
  });
  const near = (v, w) => v.every((n, i) => Math.abs(n - w[i]) < 1e-5);
  await page.locator('#dockRoom').selectOption('living');
  await page.waitForFunction(() => HV.app.camera.fov === HV.CAMS.living.fov);
  const a = await pose();
  await page.locator('#btnTour').click();
  await page.keyboard.down('w');
  await page.waitForFunction(x => HV.app.camera.position.x < x - .12, a.p[0]);
  await page.keyboard.up('w');
  const b = await pose();
  assert.ok(b.walk && !b.auto && b.p[2] < a.p[2] && Math.abs(a.p[1] - b.p[1]) < 1e-5);
  await page.mouse.move(460, 410);
  await page.mouse.down();
  await page.mouse.move(630, 220, { steps: 3 });
  await page.mouse.up();
  const c = await pose();
  assert.ok(near(b.p, c.p) && c.dir[1] > 0 && c.dir[0] > b.dir[0]);
  await page.keyboard.down('d');
  await page.waitForFunction(x => HV.app.camera.position.x > x + .08, c.p[0]);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  const d = await pose();
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  assert.ok(near(d.p, (await pose()).p));
  await page.keyboard.up('d');
  await page.keyboard.press('Escape');
  const end = await pose();
  assert.ok(!end.walk && near(d.dir, end.dir) && near(d.p, end.p));
  assert.equal(end.shadows, a.shadows);
  console.log('通过 · WASD 接管环绕、水平移动、原地转头、失焦停步与退出');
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
      await page.evaluate(() => {
        // 两个模型并行加载。栓旁最高的可见地面必须是正式草坪，不能被旧草地圆盘盖住。
        const meshes = [];
        HV.app.scene.traverseVisible(o => {
          if (o.isMesh && !o.material.transparent) meshes.push(o);
        });
        const ray = new THREE.Raycaster(new THREE.Vector3(-6.45, 0, 5.4), new THREE.Vector3(0, -1, 0));
        const ground = ray.intersectObjects(meshes, false)[0];
        const base = new THREE.Box3().setFromObject(HV.house.root.getObjectByName('HydrantBody'));
        if (ground.object.name !== 'SITE_lawn_right' || Math.abs(ground.point.y - base.min.y) > .0001) {
          throw Error('栓旁草坪高度错误 ' + ground.object.name + ' ' + ground.point.y);
        }
      });
      assert.equal(state.inline, entry === local);
      assert.ok(state.site && state.house.furniture);
      assert.ok(Object.values(state.house.missing).every(n => n === 0));
      assert.deepEqual(errs, []);
      console.log('通过', entry === local ? 'file' : 'http', state.house.meshes, '住宅网格，', state.site, '场地网格');
    }
    await page.evaluate(require('./test-residents.cjs'));
    // 空间回归会切换门锁和长凳。等门扇复位、连续阴影回到静止档。
    await page.waitForFunction(() => !HV.app.renderer.shadowMap.needsUpdate && HV.perf.shadowSize === HV.quality.shadow);
    await page.waitForTimeout(380);
    console.log('通过 · 全天居民动线、动态避障、人数、观影坐姿、脚底高度、步态和远近景切换');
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
          if (['uv2','roomLamp','sunTransfer'].some(k => o.geometry.attributes[k]?.count !== o.geometry.attributes.position.count)) throw Error('合批丢失光照坐标');
          lit++;
        }
      });
      if (count !== HV.quality.lights || !lit) throw Error('灯光预算或光照图异常');
      if (HV.trees.some(t => t.lod.levels.filter(o => o.visible).length > 1)) throw Error('树冠重复绘制');
      let paintings = 0;
      HV.house.root.traverse(o => {
        if (!/^DEC_.*_(ART|GALLERY)_/.test(o.name)) return;
        const front = name => {
          const part = o.children.find(m => m.material.name.startsWith(name));
          part.geometry.computeBoundingBox();
          return part.position.z + part.geometry.boundingBox.max.z;
        };
        const paper = front('paper_');
        if (paper - front('frame_') < .0015 || front('art_') - paper < .0015) throw Error('画框共面 ' + o.name);
        paintings++;
      });
      if (paintings !== 7) throw Error('未找到全部装饰画');
      const bottom = name => new THREE.Box3().setFromObject(HV.house.root.getObjectByName(name)).min.y;
      if (bottom('stone_0259') - bottom('mesh_0265') < .0005) throw Error('一层窗套与金属压条共面');
      for (const { lod } of HV.trees) {
        const { caster, proxy } = lod;
        if (!caster.castShadow || !proxy.castShadow || !proxy.material.alphaTest ||
            proxy.material.map !== caster.material.map || proxy.instanceMatrix !== caster.instanceMatrix) {
          throw Error('树影未使用固定层的叶片轮廓');
        }
      }
      HV.themes.comfort.setHour(19);
      return start;
    });
    await page.waitForFunction(n => HV.perf.shadowPasses > n, shadow);
    await page.evaluate(require('./test-visibility.cjs'));
    console.log('通过 · 昼夜阴影、俯视与客厅剔除前后逐像素对照、剖开楼层与图层恢复');
    await page.keyboard.press('p');
    await page.waitForFunction(() => !document.getElementById('perf').hidden &&
      document.getElementById('perf').textContent.includes('P95'));
    await page.keyboard.press('p');
    console.log('通过 · 阴影缓存与失效、像素与灯光预算、UV2、画框和窗套间距、叶片投影、独立帧时间面板');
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
      // 命中不同子网格时，选中圈都应落在同一件设备的底部。
      for (const [id, from, height] of [
        ['HVC009', [-5.38, .52, 7.14], .92], ['HVC009', [-5.38, .52, 7.14], .28],
        ['HVC007', [.32, .7, 2.42], .32], ['HVC008', [2.35, .82, -2.75], .32]
      ]) {
        const c = HV.house.comps.find(c => c.obj.name.startsWith(id));
        camera.position.fromArray(from);
        camera.lookAt(c.obj.position.clone().add(new THREE.Vector3(0, height, 0)));
        camera.updateMatrixWorld();
        const hit = HV.pickAt(0, 0);
        if (hit?.data !== c.data) throw Error(id + ' 拾取错误 ' + hit?.obj.name);
        HV.select(hit.obj, hit.data);
        if (HV._hi.position.distanceTo(c.obj.position) > .0001) throw Error(id + ' 选中圈偏移');
      }
      HV.select(null);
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
    console.log('通过 · 人物接地、设备拾取与选中圈、剖切拾取、昼夜补光');
    async function trigger(theme, name) {
      await page.locator('[data-theme="' + theme + '"]').click();
      await page.locator('#dock').getByRole('button', { name, exact: true }).click();
    }
    await checkWalk(page);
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
    await page.keyboard.press('w');
    assert.ok(await page.locator('#btnWalk').isDisabled() && !(await page.evaluate(() => document.body.classList.contains('walking'))));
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
    await page.keyboard.press('w');
    assert.equal(await page.locator('#btnWalk').getAttribute('aria-pressed'), 'false');
    await page.locator('#gTabs [data-cat=live]').click();
    assert.equal(await page.locator('#gGrid img').count(), 7);
    await page.locator('#gGrid button').first().click();
    await page.locator('#gImage').evaluate(img => img.decode());
    await page.waitForFunction(() => document.getElementById('gMeta').textContent.includes('1600 × 900'));
    assert.deepEqual(errs, []);
    console.log('通过 · 呼叫、开窗、雨水、影音、图集');

    await page.goto(local + '?quality=preview');
    await page.evaluate(() => HV.ready);
    await page.waitForSelector('#loading', { state: 'hidden' });
    await require('./test-controls.cjs')(page);
    await require('./test-tour.cjs')(page);
    assert.deepEqual(errs, []);
    await page.setViewportSize({width:768,height:432});
    await page.goto(local+'?quality=ultra&adaptive=0');
    await page.evaluate(() => HV.ready);
    const light = await page.evaluate(require('./test-lighting.cjs'));
    assert.deepEqual(errs, []);
    console.log('通过 · 极致档反射、透射绘制、阴影深度、单灯开关与剖面恢复像素对照', light);
    await page.setViewportSize({width:1280,height:800});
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
