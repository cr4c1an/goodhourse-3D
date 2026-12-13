/* 与 smoke.js 共用同一页，也可在构建后独立检查。 */
function checkResidents() {
  const { positions, occupancy, wheelchair } = HV.residents;
  function check(ok, message) { if (!ok) throw Error(message); }
  check(occupancy(456).DINING === 3, '早餐时三人应在餐厅');
  check(occupancy(912).LIVING === 1, '默认客厅人数有误');
  check(wheelchair.getObjectByName('Bip01_Pelvis'), '轮椅缺少乘员');

  // 每 7.5 个模拟秒检查一次。只在这次同步计算内将通行门视为打开。
  const doors = HV.spatial.doors, before = doors.map(d => d.open);
  try {
    for (const d of doors) d.open = true;
    for (let t = 300; t <= 1260; t += .125) {
      const people = positions(t);
      for (const [i, p] of people.entries()) {
        check(!HV.spatial.blocked(p.position), p.name + ' 路径穿过障碍，分钟 ' + t);
        for (let k = 0; k < i; k++) {
          const distance = Math.hypot(...p.position.map((v, a) => v - people[k].position[a]));
          check(distance >= .42, p.name + ' 与其他居民重叠，分钟 ' + t);
        }
      }
    }
  } finally {
    doors.forEach((d, i) => { d.open = before[i]; });
  }

  // 计算蒙皮后的实际鞋底高度，避免只测到绑定姿态的包围盒。
  for (const p of HV.app.people.slice(0, 3)) {
    const point = new THREE.Vector3();
    let sole = Infinity;
    p.root.updateMatrixWorld(true);
    p.root.traverse(mesh => {
      if (!mesh.isSkinnedMesh) return;
      const pos = mesh.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        mesh.boneTransform(i, point.fromBufferAttribute(pos, i)).applyMatrix4(mesh.matrixWorld);
        sole = Math.min(sole, point.y);
      }
    });
    check(Math.abs(sole - p.root.position.y) < .015, p.root.name + ' 鞋底离地');
  }
  const person = HV.createPerson({avatar: 'helper'});
  let done = 0;
  person.walkTo([[0, 0], [.05, 0], [.05, .15]], 2, () => done++);
  person.update(.04, 20);
  check(person.state.style === 'run' && person.root.getObjectByName('Low').visible, '跑步或远景网格未生效');
  person.update(.1, 1);
  check(done === 1 && person.state.style === 'idle' && person.root.getObjectByName('High').visible, '未停步或切回近景网格');
  check(Math.abs(person.root.position.z - .15) < 1e-6, '短折线路径终点错误');
}

module.exports = checkResidents;
if (require.main === module) {
  const path = require('node:path');
  const { pathToFileURL } = require('node:url');
  const { openPage } = require('./browser');
  (async () => {
    const { page, browser, errs } = await openPage();
    try {
      await page.goto(pathToFileURL(path.resolve('index.html')).href);
      await page.evaluate(() => HV.ready.then(() => true));
      await page.evaluate(checkResidents);
      if (errs.length) throw Error(errs.join('\n'));
      console.log('通过 · 全天居民动线、人数、脚底高度、步态和远近景切换');
    } finally { await browser.close(); }
  })();
}
