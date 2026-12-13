/* ============================================================
   tools/render-glb.js  —  把导出的 GLB 重新渲染一张图，肉眼校验
   用法： node tools/render-glb.js [glb] [输出png]
   ============================================================ */
const fs = require('fs');
const path = require('path');
const { openPage } = require('./browser');

const ROOT = path.resolve(__dirname, '..');
const GLB = process.argv[2] || path.join(ROOT, 'export', 'house.glb');
const OUT = process.argv[3] || path.join(ROOT, 'docs', 'glb-verify.png');

(async () => {
  const b64 = fs.readFileSync(GLB).toString('base64');
  const { browser, page, errs } = await openPage(1100, 720);

  await page.goto('about:blank');
  await page.addScriptTag({ path: path.join(ROOT, 'lib', 'three.min.js') });
  await page.addScriptTag({ path: path.join(ROOT, 'lib', 'RoomEnvironment.js') });
  await page.addScriptTag({ path: path.join(ROOT, 'lib', 'GLTFLoader.js') });

  const info = await page.evaluate(async (b64) => {
    const bin = atob(b64), buf = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    const gltf = await new Promise((ok, no) => new THREE.GLTFLoader().parse(buf.buffer, '', ok, no));

    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(1100, 720);
    renderer.setPixelRatio(1);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = false;
    renderer.domElement.style.display = 'block';
    document.body.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xdfe6ee);
    scene.add(new THREE.HemisphereLight(0xf2f6ff, 0x9a9186, 1.15));
    const sun = new THREE.DirectionalLight(0xfff6e8, 2.1);
    sun.position.set(12, 18, 14);
    scene.add(sun);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new THREE.RoomEnvironment(), 0.04).texture;

    scene.add(gltf.scene);

    const cam = new THREE.PerspectiveCamera(37, 1100 / 720, 0.1, 400);
    cam.position.set(19.4, 12.2, 22.6);
    cam.lookAt(1.6, 3.0, 0.1);

    renderer.render(scene, cam);
    return { ok: true };
  }, b64);

  await new Promise(r => setTimeout(r, 400));
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  await page.screenshot({ path: OUT });
  console.log(JSON.stringify({ out: path.relative(ROOT, OUT).split(path.sep).join('/'), info, errs }));
  await browser.close();
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
