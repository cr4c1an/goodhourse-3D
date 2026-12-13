/* ============================================================
   tools/verify-glb.js  —  把导出的 GLB 重新读回 three.js 校验
   对比项：包围盒、网格数、材质数、三角面、层级名
   用法： node tools/verify-glb.js [glb路径] [导出元数据json]
   ============================================================ */
const fs = require('fs');
const path = require('path');
const { openPage } = require('./browser');

const ROOT = path.resolve(__dirname, '..');
const GLB = process.argv[2] || path.join(ROOT, 'export', 'house.glb');
const META = process.argv[3] || path.join(ROOT, 'exp-meta.json');

(async () => {
  const b64 = fs.readFileSync(GLB).toString('base64');
  const meta = fs.existsSync(META) ? JSON.parse(fs.readFileSync(META, 'utf8')) : null;

  const { browser, page, errs } = await openPage();

  await page.goto('about:blank');
  await page.addScriptTag({ path: path.join(ROOT, 'lib', 'three.min.js') });
  await page.addScriptTag({ path: path.join(ROOT, 'lib', 'GLTFLoader.js') });

  const res = await page.evaluate(async (b64) => {
    const bin = atob(b64);
    const buf = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);

    const gltf = await new Promise((ok, no) => {
      new THREE.GLTFLoader().parse(buf.buffer, '', ok, no);
    });

    const scene = gltf.scene;
    scene.updateMatrixWorld(true);

    let meshes = 0, tris = 0, verts = 0;
    const mats = new Set(), groups = [];
    scene.traverse(o => {
      if (o.isGroup || (o.isObject3D && o.children.length && !o.isMesh)) {
        if (o.name) groups.push(o.name);
      }
      if (!o.isMesh) return;
      meshes++;
      const g = o.geometry;
      tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
      verts += g.attributes.position.count;
      (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m && mats.add(m.name || '(unnamed)'));
    });

    const b = new THREE.Box3().setFromObject(scene);
    return {
      meshes, triangles: Math.round(tris), vertices: verts,
      materials: mats.size,
      materialSamples: [...mats].slice(0, 12),
      unnamedMaterials: [...mats].filter(n => n === '(unnamed)').length,
      groups: groups.length,
      groupNames: groups.slice(0, 20),
      bbox: {
        min: [+b.min.x.toFixed(4), +b.min.y.toFixed(4), +b.min.z.toFixed(4)],
        max: [+b.max.x.toFixed(4), +b.max.y.toFixed(4), +b.max.z.toFixed(4)],
        size: [+(b.max.x - b.min.x).toFixed(4), +(b.max.y - b.min.y).toFixed(4), +(b.max.z - b.min.z).toFixed(4)]
      },
      animations: (gltf.animations || []).length,
      lights: (() => { let n = 0; scene.traverse(o => { if (o.isLight) n++; }); return n; })()
    };
  }, b64);

  const out = { glb: path.relative(ROOT, GLB).split(path.sep).join('/'), bytes: fs.statSync(GLB).size, errs, gltf: res };
  if (meta && meta.three) {
    const src = meta.three;
    const d = (a, b) => +(a - b).toFixed(4);
    out.compare = {
      bboxSize: { three: src.bbox.size, gltf: res.bbox.size, delta: src.bbox.size.map((v, i) => d(res.bbox.size[i], v)) },
      meshes: { three: src.stats.meshes, gltf: res.meshes, delta: res.meshes - src.stats.meshes },
      materials: { three: src.stats.materials, gltf: res.materials, delta: res.materials - src.stats.materials },
      triangles: { three: src.stats.triangles, gltf: res.triangles }
    };
  }
  console.log(JSON.stringify(out, null, 1));
  await browser.close();
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
