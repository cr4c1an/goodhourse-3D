// 从展示模型提取经过门洞、楼梯和坡道修正的建筑板件。保留 GLTFLoader 顶点顺序。
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { ROOT } = require('./project');
const { openPage } = require('./browser');

async function exportShell() {
  require('./bundle').bundle();
  const { browser, page, errs } = await openPage(720, 480);
  try {
    await page.goto(pathToFileURL(path.join(ROOT, 'index.html')).href + '?quality=low&bake=1');
    await page.evaluate(() => HV.ready);
    const shell = await page.evaluate(() => {
      const surfaces = [];
      const { groups, lamps, root, windows, doors, comps, devices } = HV.house;
      const dynamic = new Set(HV.spatial.dynamic);
      const materials = /^(stone|stucco|stuccoWarm|wallIn|white|slab|floorWood|floorBath|floorTile|concrete|roof|roofDeck|woodPlain|woodDark)(_WEB)?$/;
      function visit(o) {
        if (!o.visible || dynamic.has(o) || /^HV[WDCPL]/.test(o.name) || o.userData.staticBatch) return;
        o.children.forEach(visit);
        const name = o.userData.name;
        if (!o.isMesh || !name || !(name.startsWith('V28_') || materials.test(o.material.name))) return;
        const { attributes: a, index } = o.geometry;
        if (![24, 36].includes(a.position.count)) return;
        const points = [], normals = [], v = new THREE.Vector3();
        const normal = new THREE.Matrix3().getNormalMatrix(o.matrixWorld);
        for (let i = 0; i < a.position.count; i++) {
          points.push(v.fromBufferAttribute(a.position, i).applyMatrix4(o.matrixWorld).toArray());
          normals.push(v.fromBufferAttribute(a.normal, i).applyNormalMatrix(normal).toArray());
        }
        const faces = [];
        for (let i = 0; i < (index ? index.count : points.length); i += 3) {
          const tri = index ? Array.from(index.array.slice(i, i + 3)) : [i, i + 1, i + 2];
          faces.push(o.matrixWorld.determinant() < 0 ? tri.reverse() : tri);
        }
        surfaces.push({ name, points, normals, faces });
      }
      HV.house.root.updateMatrixWorld(true);
      [groups.g1, groups.g2, groups.gFacade, groups.gRoof, groups.gStair, groups.gExt, groups.gFix].forEach(visit);
      // 完整光照还需要家具遮挡。活动门扇、窗扇、设备和玻璃不能固定进阴影。
      const fixed = [], accents = [], shellNames = new Set(surfaces.map(o => o.name));
      for (const w of windows) dynamic.add(w.hinge || w.panel);
      for (const d of doors) dynamic.add(d.hinge);
      for (const c of comps) dynamic.add(c.obj);
      for (const l of lamps) dynamic.add(l.group);
      dynamic.add(devices.pv);
      const avg = new Map(), ctx = document.createElement('canvas').getContext('2d');
      function diffuse(m) {
        if (avg.has(m)) return avg.get(m);
        const color = m.color.clone();
        if (m.map) {
          ctx.drawImage(m.map.image, 0, 0, 16, 16);
          const { data } = ctx.getImageData(0,0,16,16);
          const mean = new THREE.Color(0), sample = new THREE.Color();
          for (let i = 0; i < data.length; i += 4) {
            mean.add(sample.setRGB(data[i]/255,data[i+1]/255,data[i+2]/255).convertSRGBToLinear());
          }
          color.multiply(mean.multiplyScalar(1/256));
        }
        const value = color.multiplyScalar(.8 * (1 - (m.metalness || 0))).toArray();
        avg.set(m, value);
        return value;
      }
      function add(o) {
        if (!o.visible || dynamic.has(o)) return;
        o.children.forEach(add);
        if (!o.isMesh || o.isInstancedMesh) return;
        const { material: m, matrixWorld } = o, name = o.userData.name;
        if (/^lamp_bulb/.test(m.name)) {
          accents.push(new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()).toArray());
        }
        if (!name || m.transparent || m.transmission || /^(glass|mat_111111|lamp_|leaf_|stem_|plant[A-C]|pv)/.test(m.name)) return;
        const g = shellNames.has(name) ? HV.lighting.panels(o) : o.geometry;
        const { position, normal } = g.attributes;
        const pts = [], norms = [], v = new THREE.Vector3();
        const transform = new THREE.Matrix3().getNormalMatrix(matrixWorld);
        for (let i = 0; i < position.count; i++) {
          pts.push(...v.fromBufferAttribute(position,i).applyMatrix4(matrixWorld).toArray());
          norms.push(...v.fromBufferAttribute(normal,i).applyNormalMatrix(transform).toArray());
        }
        const index = g.index ? Array.from(g.index.array) : Array.from({length:position.count}, (_,i) => i);
        fixed.push({ name, mirrored:matrixWorld.determinant()<0, grid:g!==o.geometry, material:m.name, shell:shellNames.has(name), color:diffuse(m), pts, norms, index });
      }
      add(root);
      return { surfaces, fixed, accents, powers: lamps.map(l => l.base), lamps: lamps.map(l => {
        const p = l.light.getWorldPosition(new THREE.Vector3());
        p.y -= .19;
        return p.toArray();
      }) };
    });
    if (errs.length) throw Error(errs.join('\n'));
    if (new Set(shell.surfaces.map(s => s.name)).size !== shell.surfaces.length) throw Error('烘焙构件重名');
    fs.mkdirSync(path.join(ROOT, 'export'), { recursive: true });
    const { fixed, lamps, accents, powers, surfaces } = shell;
    if (new Set(fixed.map(s => s.name)).size !== fixed.length) throw Error('静态家具重名');
    if (fixed.filter(m => m.shell).length !== surfaces.length) throw Error('缺少剖切板件');
    fs.writeFileSync(path.join(ROOT, 'export/shell.json'), JSON.stringify({surfaces, lamps}));
    fs.writeFileSync(path.join(ROOT, 'export/scene.json'), JSON.stringify({fixed, lamps, powers, accents}));
    console.log('export/scene.json', fixed.length, '个表面', accents.length, '个辅助光源');
    console.log('export/shell.json', shell.surfaces.length, '个板件', shell.lamps.length, '盏灯');
  } finally { await browser.close(); }
}
exportShell().catch(e => { console.error(e); process.exitCode = 1; });
