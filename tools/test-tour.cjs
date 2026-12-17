// 使用生产帧推进函数加速重放，另用真实帧检查着色器编译、暂停和界面。
const assert = require('node:assert/strict');

module.exports = async function testTour(page) {
  const result = await page.evaluate(() => {
    const { spatial, inspector, sim, guide, themes } = HV;
    const check = (ok, msg) => { if (!ok) throw Error(guide.id + ' ' + guide.time.toFixed(2) + 's · ' + msg); };
    const snapshots = () => JSON.stringify([sim.snapshot(), spatial.snapshot(), HV.layers, themes.active]);
    check(HV.pv.count === 20 && HV.pv.incidence(12,'equinox').projection > .6, '光伏板法线');
    check(HV.pv.incidence(16,'equinox').clear < 1, '屋面遮挡');
    sim.seek(13);
    spatial.toggleDoor(1);
    const baseline = snapshots();
    const reports = [];
    for (let loop = 0; loop < 2; loop++) {
      guide.load('access', true);
      const passed = [];
      let before, actual;
      for (let i = 0; !guide.frozen && i < 4200; i++) {
        HV.advance(.05);
        const { id, time } = guide;
        if (passed.at(-1) !== id) passed.push(id);
        const { devices, environment, energy } = sim.state;
        const safety = themes.safety;
        if (id === 'access') {
          if (time < 6) check(inspector.access.length > 10, '未生成坡道路线');
          if (time > 7.1 && time < 9.9) check(!inspector.access.length, '长凳未挡住轮椅');
          if (time > 26.8 && time < 27 || time > 34.5) check(!inspector.access.running, '轮椅尚未抵达');
        }
        if (id === 'call' && time > 2.5 && time < 7) check(document.querySelector('dialog[open]'), '物业终端未打开');
        if (id === 'call' && time > 7.1) check(!document.querySelector('dialog[open]') && safety.callDevice.id === 'CA-02', '切换呼叫设备后物业终端未重置');
        if (id === 'call' && time > 11.1) check(safety.callStatus === '已应答' && safety.callIndex === 1, '第二次呼叫未应答');
        if (id === 'daylight' && time > 12.1 && time < 17) check(devices.winOpen && environment.ach > 5, '气流开关');
        if (id === 'energy' && time > 6.1 && time < 9.9) check(devices.rainOn && sim.state.hour === 12.5, '正午降雨');
        if (id === 'energy' && time > 16.1) check(!devices.batteryOn && energy.gridNow > 0, '储能断开');
        if (id === 'water' && time > 5 && time < 8) check(themes.green.tankCut && themes.green.tankGroup.position.y < -1.5, '地下剖面');
        if (id === 'water' && time > 10) check(energy.water > 0 && energy.collected > 0, '灌溉水量');
        if (id === 'service' && time > 8.1 && time < 11.9) check(HV.pump.isolated && !energy.waterNow && !energy.pumpNow, '停机后仍在运转');
        if (id === 'service' && time > 12.1) check(!HV.pump.isolated && energy.waterNow > 0 && energy.pumpNow > 0, '水泵未恢复');
        if (id === 'lights' && time > 12.1 && time < 16) check(devices.cur === 'movie' && devices.kelvin === 2700, '影音模式');
        if (id === 'fire') {
          if (time < 1) before = safety.evacEstimate;
          if (time > 2.1 && time < 3) check(safety.evacEstimate > before && safety.path.some(p => p[0] < -6), '封堵未改道');
          if (time > 32) {
            check(!spatial.doors.find(d => d.id === 'HVC011').open, '防火门没有回闭');
            actual = safety.evacActual;
            check(actual && Math.abs(actual - safety.evacEstimate) < .15, '演练时间与路径长度不符');
          }
        }
      }
      check(passed.length === 8 && guide.frozen, '导览未播完');
      guide.exit();
      check(snapshots() === baseline, '退出后设备、图层、门窗未恢复');
      reports.push({ passed, before, actual });
    }
    const field = name => document.getElementById(name);
    field('sunFloor').value = '2';
    field('period').value = 'day';
    guide.load('daylight');
    guide.pause();
    guide.frame();
    check(HV.app.camera.position.y > 10 && !HV.layers.f2 && field('period').value === 'now', '首帧采光机位或时间范围');
    const chart = field('sunChart');
    check(chart.querySelector('canvas').clientWidth === chart.clientWidth && chart.clientWidth > 0, '采光曲线未按面板尺寸排版');
    guide.exit();
    check(field('sunFloor').value === '2' && field('period').value === 'day', '未还原手动采光条件');
    guide.load('fire');
    guide.takeover();
    for (let i = 0; i < 425; i++) HV.advance(.05);
    guide.pause();
    check(guide.time === 0 && !themes.safety.evacActual, '接管后未重新开始演练');
    guide.exit();
    const initialLayers = { ...HV.layers };
    HV.ui.setTheme('map');
    const origin = HV.roomMap.origin;
    guide.load('water');
    guide.exit();
    check(HV.roomMap.origin === origin, '导览覆盖了进分布图之前的机位');
    HV.ui.setTheme('overview');
    inspector.open('sun');
    guide.load('service');
    guide.exit();
    check(JSON.stringify(HV.layers) === JSON.stringify(initialLayers), '从建筑工具进入导览后楼层错误');
    spatial.reset();
    sim.reset();
    const sun = inspector.sun;
    const value = (season, shade = false) => sun.mean(sun.exposed(10, season, shade));
    check(value('winter') > value('summer') && value('winter', true) < value('winter'), '季节与遮阳');
    check(sun.mean(sun.exposed(21, 'winter', false)) === 0, '夜间出现直射');
    return reports;
  });
  assert.deepEqual(result[0], result[1]);
  console.log('通过 · 双轮八场景与状态恢复，主卧疏散', result[0].before.toFixed(1), '秒，改道后', result[0].actual.toFixed(1), '秒');
  await page.locator('#guideButton').click();
  await page.locator('[data-chapter=energy]').click();
  await page.locator('#playChapter').click();
  const frozen = await page.evaluate(() => HV.sim.state.hour);
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  assert.equal(await page.evaluate(() => HV.sim.state.hour), frozen);
  await page.locator('#playChapter').click();
  await page.waitForFunction(h => HV.sim.state.hour > h, frozen);
  await page.locator('#chapterMode').click();
  assert.equal(await page.evaluate(() => document.body.classList.contains('presenting')), false);
  await page.locator('#playChapter').click();
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.evaluate(() => HV.guide.id), 'water');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.evaluate(() => HV.guide.id), 'energy');
  await page.locator('#endGuide').click();
  await page.locator('#guideButton').click();
  await page.locator('#demoBench').click();
  await page.waitForFunction(() => HV.guide.id === 'access');
  await page.keyboard.press('f');
  await page.keyboard.down('6');
  await page.keyboard.down('6');
  await page.keyboard.up('6');
  assert.deepEqual(await page.evaluate(() => [HV.walk.active, HV.themes.active]), [false, 'comfort']);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.body.classList.contains('testing'));
  assert.equal(await page.locator('#benchReport').isVisible(), false);
  await page.locator('#toolsButton').click();
  await page.locator('#slice1').click();
  await page.evaluate(() => {
    const { house, inspector, layers, app } = HV;
    const seats = house.root.getObjectByName('LampMounts');
    const pools = app.scene.getObjectByName('GardenLightPools');
    const pendant = house.root.getObjectByName('DEC_DINING_PENDANT_01');
    function verify(count, hanging, porch) {
      if (seats.count !== count || house.lamps.filter(l => l.group.visible).length !== count ||
          pendant.visible !== hanging || pools.count !== porch + 5 ||
          house.porchLights.filter(o => o.visible).length !== porch) throw Error('顶灯、安装座、吊灯或门廊光斑残留');
    }
    verify(0, false, 0);
    inspector.slice('y', 2.6);
    verify(0, false, 0);
    inspector.slice('y', 5.2);
    verify(5, true, 3);
    inspector.slice('x', -.5);
    verify(4, true, 1);
    inspector.slice('x', -.5, -1);
    verify(8, false, 2);
    inspector.slice(null);
    verify(12, true, 3);
    // 吊线与筒灯环不能被合入其他家具，否则隐藏原组后仍会绘制副本。
    for (const group of [pendant, ...house.porchLights]) group.traverse(o => {
      if (o.isMesh && !o.layers.test(app.camera.layers)) throw Error('剖切件错误合批 ' + o.name);
    });
    layers.roof = false;
    HV.applyLayers();
    verify(5, true, 3);
    layers.cut = true;
    HV.applyLayers();
    verify(5, true, 0);
    HV.select(pendant.children[0], pendant.userData.comp);
    layers.f2 = false;
    HV.applyLayers();
    verify(0, false, 0);
    if (HV._hi.visible) throw Error('吊灯已隐藏但选中圈残留');
    Object.assign(layers, { cut: false, roof: true, f2: true });
    HV.applyLayers();
    verify(12, true, 3);
    inspector.slice('y', 1.6);
  });
  console.log('通过 · 剖面吊点、顶灯安装座、吊线、门廊筒灯与光斑、反向剖切和图层恢复');
  for (const pass of ['normal','wire','uv','ao','sky','lamp','pbr']) {
    await page.evaluate(async value => {
      document.querySelector('[data-view="' + value + '"]').click();
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      if (HV.app.renderer.getContext().getError()) throw Error('渲染通道 ' + value);
    }, pass);
  }
  await page.evaluate(() => {
    const p = new THREE.Vector3();
    for (const axis of ['x', 'y', 'z']) {
      HV.inspector.slice(axis, .5);
      if (!HV.inspector.clipped(p.set(1, 1, 1)) || HV.inspector.clipped(p.set(0, 0, 0))) throw Error('裁剪方向');
    }
  });
  await page.locator('#labClose').click();
  assert.equal(await page.evaluate(() => HV.app.renderer.localClippingEnabled), false);
  await page.keyboard.press('f');
  assert.equal(await page.evaluate(() => HV.walk.active && !HV.walk.grounded), true);
  await page.keyboard.press('f');
  assert.equal(await page.evaluate(() => HV.walk.grounded), true);
  await page.keyboard.press('Escape');
  console.log('通过 · 导览暂停与接管、自测隔离和取消、剖切、七个渲染通道与步行飞行切换');
};
