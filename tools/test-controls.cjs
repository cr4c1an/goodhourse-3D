/* 用已加载的展示页核对控制器、3D 节点和房屋状态是否一致。 */
const assert = require('node:assert/strict');

module.exports = async function testControls(page, capture = async () => {}) {
  const check = await page.evaluate(() => {
    const { sim, ui, themes, app } = HV;
    function verify(pass, msg) { if (!pass) throw Error(msg); }
    sim.seek(8 + 51 / 60);
    themes.toggle('rain');
    sim.seek(8.75);
    document.getElementById('dockPlay').click();
    sim.step(.5);
    verify(!sim.state.devices.rainOn && !app.rain.lines.visible && app.skyUniforms.rain.value === 0 &&
      document.getElementById('dockWeather').value === '0', '普通播放跨过历史降雨时天气改变');
    document.getElementById('dockPlay').click();
    sim.seek(9);
    verify(app.rain.lines.visible && app.skyUniforms.rain.value === 1 &&
      document.getElementById('dockWeather').value === '1', '拖动时间轴未恢复历史天气');
    sim.reset();
    ui.setTheme('green');
    sim.seek(9);
    const full = sim.state.energy.gen;
    themes.toggle('pv');
    sim.seek(12);
    verify(sim.state.energy.gen === full && !app.flows.root.children[0].visible, '光伏停机后历史发电量或流线异常');
    themes.toggle('pv');
    themes.toggle('rain');
    themes.toggle('tank');
    sim.seek(12.5);
    verify(Math.abs(themes.green.tank - 2.46) < 1e-6 && !themes.green.shell.visible, '降雨收集量或水箱剖切异常');
    themes.toggle('rain');
    themes.toggle('irrigate');
    sim.seek(13);
    const { energy } = sim.state;
    verify(Math.abs(energy.water - .375) < 1e-6 && themes.green.sprinkler.visible, '灌溉状态与回用量不符');
    const snapshot = sim.snapshot();
    sim.seek(11);
    verify(!themes.green.irrigating && !themes.green.pvOn, '回拨后未恢复设备历史');
    sim.restore(snapshot);
    verify(energy.use === sim.state.energy.use && energy.water === sim.state.energy.water, '回放不一致');
    HV.goCam('storage');
    return app.flows.root.children.slice(0, -1).map(o => o.visible);
  });
  assert.equal(check[5], true);
  await page.waitForFunction(() => HV.app.camera.position.distanceTo(new THREE.Vector3(...HV.CAMS.storage.p)) < .001);
  await capture('green');
  await page.evaluate(() => {
    const { themes, sim, ui } = HV;
    ui.setTheme('comfort');
    themes.toggle('flow');
    const flow = HV.app.airflow.root;
    if (!flow.visible || !sim.state.devices.winOpen) throw Error('开窗与气流未联动');
    const [lines,particles] = flow.children.map(o => o.geometry);
    sim.dispatch({type:'device',patch:{opening:.55}});
    if (lines !== flow.children[0].geometry || particles !== flow.children[1].geometry) throw Error('开度变化重建了通风路径');
    if (!lines.attributes.position.count || !particles.attributes.position.count) throw Error('通风线或粒子缺失');
    const prev = JSON.stringify(sim.snapshot());
    ui.setTheme('smart');
    if (prev !== JSON.stringify(sim.snapshot())) throw Error('切换主题改写设备历史');
    sim.seek(19.5);
    if (!sim.state.lights.living) throw Error('夜间在室人员未触发客厅灯');
    themes.smart.set('kelvin', 5000);
  });
  await page.waitForFunction(() => HV.lighting.lampColor.value.equals(HV.house.lamps[0].light.color));
  await capture('smart');
  await page.evaluate(() => HV.hub.locate('bed1'));
  await page.waitForFunction(() => HV.pickAt(0, -.6)?.data?.name === '一层卧室 · 智能开关', null, { timeout: 7000 });
  await page.evaluate(() => {
    const { themes, sim, ui, spatial } = HV;
    themes.resetVisuals();
    ui.setTheme('safety');
    const drill = themes.safety;
    drill.startRoom = 'MASTER';
    drill.run('fire');
    if (drill.blocked || !drill.path.length || !HV.app.evac.root.visible) throw Error('主卧疏散路线不可用');
    const exit = spatial.doors.findIndex(d => d.id === 'HVC011');
    spatial.lockDoor(exit, true);
    if (!drill.blocked || HV.app.evac.root.visible) throw Error('出口封锁时仍然显示原路线');
    spatial.lockDoor(exit, false);
    if (drill.blocked || !HV.app.evac.root.visible) throw Error('出口恢复后没有重新寻路');
    drill.run(null);
    drill.startRoom = 'auto';
    drill.run('fire');
    const here = HV.residents.positions().find(p => p.room !== 'COURT');
    if (drill.path[0].some((n, i) => n !== here.position[i])) throw Error('疏散起点偏离住户');
    drill.run(null);
  });
  for (const [index, view] of ['call', 'callBath'].entries()) {
    await page.evaluate(key => HV.goCam(key), view);
    await page.waitForFunction(key => HV.app.camera.position.distanceTo(new THREE.Vector3(...HV.CAMS[key].p)) < .001, view, { timeout: 7000 });
    const point = await page.evaluate(i => {
      const c = HV.themes.safety.calls[i].obj;
      const p = c.getWorldPosition(new THREE.Vector3()).project(HV.app.camera);
      const hit = HV.pickAt(p.x, p.y);
      if (hit?.data?.callIndex !== i) throw Error('三维呼叫器被遮挡 ' + i + ' / ' + hit?.data?.name);
      return [(1 + p.x) * innerWidth / 2, (1 - p.y) * innerHeight / 2];
    }, index);
    await page.mouse.click(...point);
    await page.waitForFunction(i => {
      const s = HV.themes.safety;
      return s.scene === 'call' && s.callIndex === i && s.callDevice.status === 'warn';
    }, index, { timeout: 7000 });
    await capture(view);
    await page.evaluate(() => {
      const s = HV.themes.safety;
      HV.hub.showDesk();
      document.querySelector('dialog[open] button.on').click();
      if (s.callStatus !== '已应答' || s.callDevice.status !== 'ok') throw Error('呼叫应答异常');
      s.run(null);
      HV.hub.update(.01);
      if (document.querySelector('dialog[open]')) throw Error('演练结束后物业终端未关闭');
      if (s.callStatus !== '待机' || s.timers.length) throw Error('呼叫未复位');
    });
  }
  await page.evaluate(() => {
    HV.themes.safety.callIndex = 0;
    HV.ui.setTheme('overview');
    HV.goCam('overview');
  });
  console.log('通过 · 设备回放、用水、感应照明、疏散改道与双点三维呼叫');
};
