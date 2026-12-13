/* tools/qa-furniture.js — 家具布置自检 + 室内机位快照
 * 用法： node tools/qa-furniture.js [outdir]
 * 产出： console 输出自检 JSON；outdir 下若干室内 PNG（如需要）
 */
const fs = require('fs');
const path = require('path');
const { openPage, exportURL } = require('./browser');

const ROOT = path.resolve(__dirname, '..');
const OUT = process.argv[2] || path.join(ROOT, 'docs', 'furn-int');
const SHOTS = [
  ['living', [-2.18, 1.56, 3.80], [-5.35, 0.95, 1.55], 63],
  ['dining', [-1.95, 1.58, -0.35], [-4.45, 0.95, -3.45], 62],
  ['kitchen', [3.02, 1.56, -1.74], [4.75, 1.18, -4.28], 68],
  ['bath1', [2.62, 1.45, -1.15], [5.30, 1.05, 0.30], 70],
  ['bed1', [2.06, 1.55, 4.22], [5.15, 0.95, 2.15], 63],
  ['study', [-2.72, 5.14, -0.35], [-4.95, 4.75, -3.20], 66],
  ['master', [1.98, 5.16, 2.68], [5.15, 4.55, 1.05], 63],
  ['bath2', [2.56, 5.14, -0.52], [4.95, 4.55, -3.55], 72],
  ['terrace', [2.38, 5.38, 3.04], [4.50, 4.42, 3.95], 72]
];

(async () => {
  const { browser, page, errs } = await openPage();

  await page.goto(exportURL, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction('window.HVExport && window.HVExport.ready', null, { timeout: 120000 });

  const rep = await page.evaluate(() => {
    const h = window.HV.house;
    return { report: h.furniture && h.furniture.report, err: h.furnitureError || null };
  });
  // 审计数据落盘（含世界坐标 OBB 角点，供布局报告复算净距）
  const audit = await page.evaluate(() => {
    const h = window.HV.house;
    return {
      items: h.furniture.items.map(i => ({
        id: i.id, name: i.name, room: i.roomLabel, collection: i.collection,
        w: i.w, h: i.h, d: i.d, pos: i.pos, ry: i.ry, y0: i.y0, y1: i.y1,
        corners: i.corners, soft: i.soft, note: i.note
      })),
      violations: h.furniture.violations
    };
  });
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'furniture-audit.json'), JSON.stringify(audit, null, 1), 'utf8');

  // 渲染
  await page.addScriptTag({ path: path.join(ROOT, 'lib', 'RoomEnvironment.js') });
  fs.mkdirSync(OUT, { recursive: true });
  await page.evaluate((SHOTS) => {
    const T = window.THREE;
    const root = window.HV.house.root;
    const scene = new T.Scene();
    scene.background = new T.Color(0xdce4ea);
    scene.add(root);
    const r = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    r.setSize(1280, 800); r.setPixelRatio(1);
    r.outputEncoding = T.sRGBEncoding;
    r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap;
    document.body.innerHTML = ''; document.body.appendChild(r.domElement);
    window.__r = r; window.__s = scene;
    const hemi = new T.HemisphereLight(0xdfeaf4, 0x6b6459, 0.55); scene.add(hemi);
    const sun = new T.DirectionalLight(0xfff3e0, 2.6);
    sun.position.set(9, 14, 12); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -14; sun.shadow.camera.right = 14;
    sun.shadow.camera.top = 14; sun.shadow.camera.bottom = -14;
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
    scene.add(sun);
    const fill = new T.DirectionalLight(0xcfe0ee, 0.6); fill.position.set(-10, 8, -9); scene.add(fill);
    const pm = new T.PMREMGenerator(r);
    scene.environment = pm.fromScene(new T.RoomEnvironment(), 0.04).texture;
    window.__cam = new T.PerspectiveCamera(60, 1280 / 800, 0.05, 200);
    window.__shots = SHOTS;
  }, SHOTS);

  for (const [name, p, t, fov] of SHOTS) {
    await page.evaluate(([p, t, fov]) => {
      const c = window.__cam;
      c.fov = fov; c.position.set(p[0], p[1], p[2]); c.lookAt(t[0], t[1], t[2]);
      c.updateProjectionMatrix();
      window.__r.render(window.__s, c);
    }, [p, t, fov]);
    await new Promise(r => setTimeout(r, 120));
    await page.screenshot({ path: path.join(OUT, name + '.png') });
  }

  const perf = await page.evaluate(() => {
    const r = window.__r, s = window.__s, c = window.__cam;
    let meshes = 0, tris = 0;
    s.traverse(o => { if (o.isMesh) { meshes++; const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3; } });
    const t0 = performance.now();
    for (let i = 0; i < 30; i++) r.render(s, c);
    const ms = (performance.now() - t0) / 30;
    return { meshes, tris: Math.round(tris), msPerFrame: +ms.toFixed(1) };
  });

  console.log(JSON.stringify({ rep, perf, errs }, null, 1));
  await browser.close();
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
