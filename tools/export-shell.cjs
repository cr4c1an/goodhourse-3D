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
      const { groups, lamps } = HV.house;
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
      return { surfaces, lamps: lamps.map(l => {
        const p = l.light.getWorldPosition(new THREE.Vector3());
        p.y -= .19;
        return p.toArray();
      }) };
    });
    if (errs.length) throw Error(errs.join('\n'));
    if (new Set(shell.surfaces.map(s => s.name)).size !== shell.surfaces.length) throw Error('烘焙构件重名');
    fs.mkdirSync(path.join(ROOT, 'export'), { recursive: true });
    fs.writeFileSync(path.join(ROOT, 'export/shell.json'), JSON.stringify(shell));
    console.log('export/shell.json', shell.surfaces.length, '个板件', shell.lamps.length, '盏灯');
  } finally { await browser.close(); }
}
exportShell().catch(e => { console.error(e); process.exitCode = 1; });
