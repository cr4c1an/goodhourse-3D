// 以浏览器原生 File、图片解码器及正式 Three 加载器验证，无需创建 WebGL 上下文。
const path = require('node:path');
const assert = require('node:assert/strict');
const { buildSync } = require('esbuild');
const { openPage } = require('./browser');
const { ROOT } = require('./project');

(async () => {
  const { browser, page, errs } = await openPage(640, 480);
  try {
    const bundle = buildSync({
      absWorkingDir: ROOT, entryPoints: ['src/importer.ts'], bundle: true,
      format: 'iife', globalName: 'importer', write: false
    }).outputFiles[0].text;
    const requests = [];
    await page.route(/^https?:/, route => {
      requests.push(route.request().url());
      return route.abort();
    });
    await page.setContent('<input type="file" multiple>');
    await page.addScriptTag({ content: bundle });
    const files = ['courtyard-lamp.obj', 'courtyard-lamp.mtl', 'lattice.bmp', 'courtyard-tree.fbx'];
    await page.locator('input').setInputFiles(files.map(name => path.join(ROOT, 'assets/samples', name)));
    const models = await page.evaluate(async () => {
      const [obj, mtl, image, fbx] = document.querySelector('input').files;
      const fake = new File([(await mtl.text()).replace('lattice.bmp', 'https://invalid.example/missing.png')], mtl.name);
      const results = [];
      for (const selected of [[obj, mtl, image], [fbx], [obj, fake]]) {
        const model = await importer.parseLocalModel(selected);
        let width = 0;
        model.root.traverse(o => { if (o.material?.map) width = o.material.map.image.width; });
        results.push({ ...model.stats, width, missing: model.missing, extent: model.extent });
        model.dispose();
      }
      return results;
    });
    for (const m of models) {
      assert.equal(m.meshes, 6);
      assert.equal(m.normals, m.vertices);
      assert.equal(m.uvs, m.vertices);
      assert.ok(m.extent > 1 && m.extent < 3 && m.triangles > 50);
    }
    assert.equal(models[0].textures, 1);
    assert.equal(models[0].width, 64);
    assert.equal(models[0].materials, 3);
    assert.equal(models[1].materials, 6);
    assert.equal(models[2].missing, 1);
    // 走一遍面板导入、自动定位、变换和移除。只替代宿主相机与渲染调用。
    await page.evaluate(() => {
      window.HV = {
        app: { controls: {}, scene: { add(root) { HV.preview = root; } } },
        perf: { invalidate() {} }, spatial: { setImported(box) { HV.box = box; } },
        flyTo(eye, target) { HV.focus = { eye, target }; }
      };
      importer.setupImporter(document.body);
    });
    await page.locator('section input[type=file]').setInputFiles(path.join(ROOT, 'assets/samples', files[3]));
    await page.waitForFunction(() => !!HV.focus, null, { timeout: 4000 });
    const transform = await page.evaluate(() => {
      const scale = document.querySelector('[data-scale]'), rotate = document.querySelector('[data-rotate]');
      scale.value = '150';
      scale.dispatchEvent(new Event('input'));
      rotate.value = '90';
      rotate.dispatchEvent(new Event('input'));
      return { angle: HV.preview.rotation.y, h: HV.box.max.y - HV.box.min.y, target: HV.focus.target };
    });
    assert.equal(transform.angle, Math.PI / 2);
    assert.ok(Math.abs(transform.h - 1.5 * 1.65) < .001);
    assert.ok(transform.target[2] > 6);
    await page.locator('[data-remove]').click();
    assert.equal(await page.evaluate(() => HV.box), undefined);
    assert.deepEqual(requests, []);
    assert.deepEqual(errs, []);
    console.log('通过 · OBJ + MTL + BMP、FBX、外部贴图拦截', models.slice(0, 2));
  } finally {
    await browser.close();
  }
})();
