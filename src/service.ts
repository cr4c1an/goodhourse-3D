import * as T from 'three';
import { mergeBufferGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// 与雨水模块共用水管、水位、流量和泵开关。状态变化写入可回放的设备时间线。
export function pump() {
  const root = new T.Group();
  root.name = 'IrrigationPump';
  root.position.set(7.9, -.1, 4.72);
  const led = new T.MeshBasicMaterial({ color: 0x4ecf87, toneMapped: false });
  const iron = new T.MeshStandardMaterial({ color: 0x116069, metalness: .25, roughness: .4 });
  const steel = new T.MeshStandardMaterial({ color: 0x94aaab, metalness: .53, roughness: .36 });
  const black = new T.MeshStandardMaterial({ color: 0x1e3036, roughness: .58 });
  const brass = new T.MeshStandardMaterial({ color: 0xc38c4c, metalness: .48, roughness: .4 });
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
    new T.BoxGeometry(w, h, d).translate(x, y, z);
  const shaft = (r: number, d: number, z: number, sides = 28) =>
    new T.CylinderGeometry(r, r, d, sides).rotateX(Math.PI / 2).translate(0, 0, z);
  function batch(material: T.Material, ...parts: T.BufferGeometry[]) {
    const o = new T.Mesh(mergeBufferGeometries(parts), material);
    o.castShadow = o.receiveShadow = true;
    root.add(o);
  }

  // 沿管道轴线布置电机散热片、泵壳、法兰和两端活接。静态件按材质合并。
  const bolts = [], fins = [];
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8;
    fins.push(box(.047, .013, .304, .159, 0, -.09).rotateZ(a));
    if (!(i % 2)) {
      for (const z of [.306, .106, -.314]) bolts.push(shaft(.015, .025, z, 6).translate(.177 * Math.cos(a), .177 * Math.sin(a), 0));
    }
  }
  for (const x of [-.23, .23]) {
    for (const z of [-.35, .35]) bolts.push(new T.CylinderGeometry(.023, .023, .022, 6).translate(x, -.244, z));
  }
  batch(steel, box(.66, .105, .96, 0, -.3475, 0), shaft(.175, .026, -.263),
    shaft(.17, .033, .074), shaft(.1, .065, .327), shaft(.1, .046, -.348), ...bolts);
  batch(iron, box(.27, .131, .52, 0, -.19, .005), shaft(.145, .36, -.1), shaft(.193, .16, .202),
    shaft(.21, .022, .281), shaft(.21, .022, .126), shaft(.188, .044, -.28), ...fins);
  batch(black, box(.55, .04, .79, 0, -.275, 0), box(.282, .132, .31, 0, .208, -.119),
    box(.294, .02, .33, 0, .282, -.119), shaft(.2, .014, .143),
    shaft(.084, .035, -.434), shaft(.084, .035, .434));
  batch(brass, shaft(.106, .064, -.392, 8), shaft(.106, .064, .392, 8),
    new T.CylinderGeometry(.032, .041, .111, 12).translate(0, .222, .203));
  root.add(new T.Mesh(new T.SphereGeometry(.033, 12, 8).translate(.089, .292, -.053), led));

  // 表盘只绘制一次，指针与运维面板共用同一温度读数。
  const dial = new T.Group();
  dial.position.set(0, .349, .204);
  dial.rotation.set(-.43, .9, 0, 'YXZ');
  root.add(dial);
  const bezel = new T.CylinderGeometry(.112, .112, .063, 36).rotateX(Math.PI / 2);
  dial.add(new T.Mesh(bezel, steel));
  const face = document.createElement('canvas');
  face.width = face.height = 256;
  const ctx = face.getContext('2d');
  ctx.translate(128, 128);
  ctx.fillStyle = '#f4efe0'; ctx.fillRect(-128, -128, 256, 256);
  const angle = (v: number) => (v * .015 - 1.25) * Math.PI;
  ctx.textAlign = 'center';
  ctx.font = 'bold 23px Arial';
  for (let i = 0; i <= 100; i += 5) {
    ctx.fillStyle = i >= 80 ? '#bf392a' : i >= 60 ? '#ba7415' : '#18323c';
    ctx.save();
    ctx.rotate(angle(i));
    ctx.fillRect(i % 20 ? 100 : 88, -3, i % 20 ? 13 : 25, 6);
    ctx.restore();
    if (!(i % 20)) ctx.fillText(String(i), Math.cos(angle(i)) * 65, Math.sin(angle(i)) * 65 + 8);
  }
  ctx.fillStyle = '#18323c'; ctx.fillText('°C', 0, 37); ctx.fillText('P-01', 0, 91);
  const map = new T.CanvasTexture(face);
  map.encoding = T.sRGBEncoding;
  dial.add(new T.Mesh(new T.CircleGeometry(.099, 36).translate(0, 0, .032),
    new T.MeshBasicMaterial({ map, toneMapped: false })));
  const hand = new T.Mesh(new T.BoxGeometry(.089, .006, .003).translate(.03, 0, .036),
    new T.MeshBasicMaterial({ color: 0xb1281f, toneMapped: false }));
  dial.add(hand);
  const data = { name: '庭院灌溉泵 P-01', loc: '东侧庭院', status: 'ok', type: 'pump',
    fn: '蓄水足够、停雨且控制器请求灌溉时供水。', maint: '在建筑工具的运维页查看流量、模拟异常与复位。' };
  root.traverse(o => { o.userData.comp = data; });
  data['onPress'] = () => HV.inspector.open('service');
  HV.house.root.add(root);
  HV.house.comps.push({ obj: root, data });

  // 镜头和楼层状态由建筑工具统一恢复。
  let hidden: T.Group[] = [];
  function isolate(on: boolean) {
    if (on && !hidden.length) {
      hidden = [...Object.values(HV.house.groups) as T.Group[], HV.interior].filter(g => g.visible);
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
    hand.rotation.z = -angle(temperature);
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
