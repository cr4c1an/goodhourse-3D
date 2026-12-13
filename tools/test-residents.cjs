/* 与 smoke.js 共用同一页，也可在构建后独立检查。 */
function checkResidents() {
  const { positions, occupancy, wheelchair } = HV.residents;
  function check(ok, message) { if (!ok) throw Error(message); }
  check(occupancy(456).DINING === 3, '早餐时三人应在餐厅');
  check(occupancy(912).LIVING === 1, '默认客厅人数有误');
  check(wheelchair.getObjectByName('Bip01_Pelvis'), '轮椅缺少乘员');

  const space = HV.spatial, sim = HV.sim, residents = HV.residents;
  // 每 7.5 个模拟秒核对一次。普通门可开启，锁门和家具不能穿过。
  function validate(from = 300, to = 1260) {
    for (let t = from; t <= to; t += .125) {
      const people = positions(t);
      for (const [i, p] of people.entries()) {
        check(p.position.every(Number.isFinite), p.name + ' 坐标异常，分钟 ' + t);
        check(!space.blocked(p.position, false, true), p.name + ' 路径穿过障碍，分钟 ' + t);
        for (let k = 0; k < i; k++) {
          const distance = Math.hypot(...p.position.map((v, a) => v - people[k].position[a]));
          check(distance >= .42, p.name + ' 与其他居民重叠，分钟 ' + t);
        }
      }
    }
  }
  validate();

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

  const before = space.snapshot(), timeline = sim.snapshot(), initial = residents.days.slice();
  const actor = HV.app.people[0];
  const pose = () => [...actor.root.position.toArray(), actor.root.rotation.y,
    ...actor.root.getObjectByName('Bip01_L_Calf').quaternion.toArray()];
  const equal = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-6);
  function seek(minute) {
    sim.seek(minute / 60);
    residents.update(0);
    return pose();
  }
  try {
    const stride = seek(477);
    check(actor.state.style === 'walk', '跨房间行程未应用步态');
    residents.update(.3);
    check(equal(stride, pose()), '暂停时人物仍继续移动或踏步');
    seek(815);
    check(equal(stride, seek(477)), '回拨未恢复人物位置、朝向和姿态');
    const morning = initial[0].find(s => s.from === 475);
    const t = morning.from + morning.lengths[1] / morning.length * (morning.to - morning.from);
    const turn = seek(t + .002)[3] - seek(t - .002)[3];
    check(Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) < .13, '经过路径拐点时朝向突变');

    seek(800);
    const use = sim.state.energy.use;
    check(sim.state.occupancy.COURT === 2, '正常作息外出人数有误');
    space.toggleObstacle();
    const detour = residents.days.slice();
    check(detour[0].find(s => s.from === 475).path.some(p => p[0] < -6), '长凳封路后未改走侧门');
    check(detour[1] === initial[1], '重算了无关住户行程');
    validate(470, 480);
    const side = space.doors.findIndex(d => d.id === 'HVD002');
    space.lockDoor(side, true);
    check(occupancy(800).DINING === 2 && sim.state.occupancy.DINING === 2, '无路时原地等候与分区人数不符');
    const minutes = HV.roomData.visits('DINING', 600, 660).reduce((s, p) => s + p.minutes, 0);
    check(minutes === 120, '锁门后热图未统计新增停留');
    check(sim.state.energy.use > use, '人员未外出时能耗历史未刷新');
    validate(470, 1000);
    space.lockDoor(side, false);
    check(detour.every((d, i) => d === residents.days[i]), '解锁未复用原绕行方案');
    space.toggleObstacle();
    check(Math.abs(sim.state.energy.use - use) < 1e-8, '清障后历史能耗未复原');
    space.setImported(new THREE.Box3(new THREE.Vector3(-3, 0, 2.4), new THREE.Vector3(-2.6, 1, 2.8)));
    validate(760, 1260);
    space.setImported();
    check(initial.every((d, i) => d === residents.days[i]), '移除模型后作息未复原');

    // 仅已在客厅的人落座。用真实蒙皮顶点检查鞋底、茶几、沙发底座和相邻人物间隙。
    const standing = seek(1197);
    sim.dispatch({type: 'device', patch: {cur: 'movie'}});
    residents.update(0);
    const bounds = HV.app.people.slice(0, 3).map(p => {
      check(p.state.style === 'sit', '影音模式未落座');
      const box = new THREE.Box3(), v = new THREE.Vector3();
      p.root.updateMatrixWorld(true);
      p.root.traverseVisible(n => {
        if (!n.isSkinnedMesh) return;
        const a = n.geometry.attributes.position;
        for (let i = 0; i < a.count; i++) {
          n.boneTransform(i, v.fromBufferAttribute(a, i)).applyMatrix4(n.matrixWorld);
          box.expandByPoint(v);
          check(v.y >= .38 || v.x > -4.873, '坐姿小腿穿入沙发底座');
          check(v.x < -4.54 || v.z < 1.94 || v.z > 2.58, '坐姿脚尖穿入茶几');
        }
      });
      check(Math.abs(box.min.y - .02) < .012, '坐姿鞋底未接触地面');
      return box;
    }).sort((a, b) => a.min.z - b.min.z);
    check(bounds[0].max.z < bounds[1].min.z && bounds[1].max.z < bounds[2].min.z, '观影座位重叠');
    seek(1200);
    const points = HV.roomData.visits('LIVING', 1197, 1200);
    check(points.length === 3 && points.every(p => p.x < .22 && p.minutes === 3), '沙发停留未计入热图');
    seek(1212);
    check(HV.app.people[2].state.style === 'walk', '离开客厅时未恢复行走');
    seek(1197);
    sim.dispatch({type: 'device', patch: {cur: 'home'}});
    residents.update(0);
    check(equal(standing, pose()), '退出影音模式后站姿未复原');
  } finally {
    space.setImported();
    space.restore(before);
    sim.restore(timeline);
    residents.update(0);
  }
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
      console.log('通过 · 居民动线、动态绕行、热图及能耗同步、暂停回拨、步态和远近景切换');
    } finally { await browser.close(); }
  })();
}
