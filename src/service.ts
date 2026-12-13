import * as T from 'three';

// 与雨水模块共用水管、水位、流量和泵开关。状态变化写入可回放的设备时间线。
export function pump() {
  const root = new T.Group();
  root.name = 'IrrigationPump';
  root.position.set(7.9, -.1, 4.72);
  const led = new T.MeshBasicMaterial({ color: 0x4ecf87, toneMapped: false });
  const iron = new T.MeshStandardMaterial({ color: 0x1c535c, metalness: .43, roughness: .36 });
  const steel = new T.MeshStandardMaterial({ color: 0x789399, metalness: .65, roughness: .25 });
  function part(geo: T.BufferGeometry, material: T.Material, x: number, y: number, z: number) {
    const o = new T.Mesh(geo, material);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    root.add(o);
  }
  part(new T.BoxGeometry(.66, .12, .96), steel, 0, -.28, 0);
  part(new T.BoxGeometry(.26, .21, .45), iron, 0, -.15, 0);
  part(new T.CylinderGeometry(.18, .18, .62, 28).rotateX(Math.PI / 2), iron, 0, 0, 0);
  for (let i = -3; i <= 3; i++) part(new T.CylinderGeometry(.20, .20, .018, 28).rotateX(Math.PI / 2), steel, 0, 0, .083 * i);
  part(new T.BoxGeometry(.24, .12, .23), steel, 0, .21, 0);
  part(new T.SphereGeometry(.038, 12, 8), led, .08, .273, .05);
  const data = { name: '庭院灌溉泵 P-01', loc: '东侧庭院', status: 'ok', type: 'pump',
    fn: '蓄水足够、停雨且控制器请求灌溉时供水。', maint: '在建筑工具的运维页查看流量、模拟异常与复位。' };
  root.traverse(o => { o.userData.comp = data; });
  data['onPress'] = () => HV.inspector.open('service');
  HV.house.root.add(root);
  HV.house.comps.push({ obj: root, data });

  // 仅隔离住宅分组，镜头和楼层状态由建筑工具统一恢复。
  let hidden: T.Group[] = [];
  function isolate(on: boolean) {
    if (on && !hidden.length) {
      hidden = (Object.values(HV.house.groups) as T.Group[]).filter(g => g.visible);
      for (const g of hidden) g.visible = false;
    } else if (!on && hidden.length) {
      for (const g of hidden) g.visible = true;
      hidden = [];
    }
    HV.perf.invalidate();
  }

  function set(level: number) {
    const { events, hour } = HV.sim.state;
    if (events.at(-1)?.hour === hour && hour < 21) HV.sim.seek(hour + 1 / 60);
    HV.sim.dispatch({ type: 'device', patch: { pumpFault: level, pumpOn: level !== 2 } });
    update();
    isolate(level === 2);
    focus();
  }
  function focus() {
    HV.select(root, data);
    HV.flyTo([10.4, 1.13, 6.6], [8.4, .03, 4.65], .9, 35);
  }
  const names = ['正常', '预警', '故障停机'];
  function update() {
    const { devices, energy, events, hour } = HV.sim.state;
    const level = devices.pumpFault || 0;
    data.status = ['ok', 'warn', 'bad'][level];
    led.color.setHex([0x4ecf87, 0xffb547, 0xff3935][level]);
    const el = document.getElementById('pumpReadout');
    const temperature = level === 2 ? 86 : level ? 72 : energy.irrigating ? 46 : 25;
    const history = [];
    let previous = 0;
    for (const event of events) {
      const next = event.devices.pumpFault || 0;
      if (event.hour > hour || next === previous) continue;
      history.push(HV.ui.fmtHour(event.hour) + ' ' + (next ? names[next] : '已检修复位'));
      previous = next;
    }
    const status = names[level] + ' · ' + temperature + ' °C · ' + energy.waterNow.toFixed(2) + ' m³/h · ' + energy.pumpNow.toFixed(2) + ' kW';
    data.maint = history.slice(-4).join(' → ') || '等待巡检';
    if (el) el.textContent = status + '\n' + data.maint;
    const b = document.getElementById('isolate');
    if (b) b.textContent = hidden.length ? '恢复建筑' : '隔离设备';
    return status;
  }
  return { set, focus, update, root, isolate, get isolated() { return hidden.length > 0; } };
}
