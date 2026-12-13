/* 可拾取家居终端。常规灯控读写同一套模拟回路，演练消息只在本机传递。 */
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const mint = 0x4ff0b6, amber = 0xffb345, red = 0xff4536;
const sites = {
  hub: [2.24, 2.38, -Math.PI / 2], living: [-5.91, 2.98, Math.PI / 2],
  dining: [-1.20, -4.41, 0], bed1: [2.36, 2.6, Math.PI / 2]
};

// 终端开机画面随住宅准备，静态屏幕只在回执变化时重绘。
function serviceDesk(safe) {
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-label', '物业值班终端');
  dialog.style.cssText = 'position:fixed;inset:0;z-index:32;width:min(710px,90vw,92vh);padding:0;border:0;background:transparent;color:white;margin:auto';
  document.body.appendChild(dialog);
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
  renderer.outputEncoding = T.sRGBEncoding;
  renderer.setSize(1200, 810);
  renderer.domElement.style.cssText = 'display:block;width:100%;height:auto';
  dialog.appendChild(renderer.domElement);
  const camera = new T.OrthographicCamera(-4, 4, 2.7, -2.7, .1, 20);
  camera.position.set(0, 0, 10);
  const scene = new T.Scene(), light = new T.DirectionalLight(0xfffaf5, 1.45);
  light.position.set(-3, 6, 4);
  scene.add(light, new T.HemisphereLight(0xffffff, 0x354358, 1.3));
  const frame = new T.MeshStandardMaterial({color: 0x37414e, roughness: .45, metalness: .25});
  function box(w, h, d, y, z) {
    const part = new T.Mesh(new RoundedBoxGeometry(w, h, d, 3, .07), frame);
    part.position.set(0, y, z);
    scene.add(part);
  }
  box(7.72, 4.5, .31, .32, 0);
  box(.82, 1.05, .19, -1.95, -.26);
  box(2.9, .19, .85, -2.48, -.2);
  const canvas = document.createElement('canvas');
  canvas.width = 1184; canvas.height = 640;
  const screen = new T.CanvasTexture(canvas);
  screen.encoding = T.sRGBEncoding;
  const panel = new T.Mesh(new T.PlaneGeometry(7.4, 4), new T.MeshBasicMaterial({map: screen}));
  panel.position.set(0, .36, .16);
  scene.add(panel);
  const controls = document.createElement('div');
  controls.style.cssText = 'position:absolute;left:9%;right:9%;top:68%;display:flex;justify-content:space-between;align-items:center';
  controls.innerHTML = '<button class="btn">返回住宅</button><button class="btn on">应答呼叫</button>';
  dialog.appendChild(controls);
  const [close, ack] = controls.querySelectorAll('button');
  close.onclick = () => dialog.close();
  ack.onclick = () => { safe.acknowledge(); draw(); };
  dialog.addEventListener('keydown', e => e.stopPropagation());
  const c = canvas.getContext('2d');
  function draw() {
    const active = safe.scene === 'call', confirmed = safe.callStatus === '已应答';
    const color = confirmed ? '#65e7b6' : '#ffb657';
    const call = safe.calls[safe.callDevice.callIndex];
    const [x, , z] = call.person;
    c.fillStyle = '#0f1c27'; c.fillRect(0, 0, canvas.width, canvas.height);
    function text(s, x, y, size, color = '#e8f0f6') {
      c.fillStyle = color; c.font = '600 ' + size + 'px "Microsoft YaHei",sans-serif';
      c.fillText(s, x, y);
    }
    text('物业值班终端', 60, 76, 36);
    text('本机模拟  /  GW-01', 880, 76, 24, '#9aacba');
    text(active ? call.data.loc + ' · 紧急呼叫' : '暂无呼叫', 60, 196, 41);
    text(safe.callStatus, 60, 260, 30, active ? color : '#9aacba');
    if (active) {
      text('墙面按钮  ' + call.data.id + '     随身设备  WB-01', 60, 360, 22);
      text('楼层坐标    X ' + x.toFixed(2) + ' m     Z ' + z.toFixed(2) + ' m', 60, 407, 22);
    }
    const target = safe.callDevice.callIndex ? 'BATH1' : 'BEDROOM1';
    for (const { id, x0, x1, z0, z1, name, floor } of HV.roomData.zones) {
      if (floor !== 1) continue;
      c.fillStyle = active && id === target ? color : '#274051';
      c.fillRect(848 + x0 * 43, 302 + z0 * 40, (x1 - x0) * 43 - 4, (z1 - z0) * 40 - 4);
      text(name, 844 + (x0 + x1) * 21.5 - name.length * 10, 304 + (z0 + z1) * 20, 20,
        active && id === target ? '#142537' : '#cbdde8');
    }
    if (active) {
      c.beginPath(); c.arc(848 + x * 43, 302 + z * 40, 10, 0, Math.PI * 2);
      c.fillStyle = '#152539'; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 4; c.stroke();
    }
    screen.needsUpdate = true;
    renderer.render(scene, camera);
    ack.disabled = !active || confirmed;
    ack.textContent = confirmed ? '已应答' : '应答呼叫';
  }
  return { dialog, draw };
}

export function smartHome() {
  const safe = HV.themes.safety;
  const base = new T.MeshStandardMaterial({color: 0xedece5, roughness: .43});
  const slate = new T.MeshStandardMaterial({color: 0x273749, roughness: .36});
  const indicators = new T.InstancedMesh(new T.SphereGeometry(.013, 10, 8), new T.MeshBasicMaterial({toneMapped: false}), 7);
  const pose = new T.Object3D(), color = new T.Color();
  let opener = '', drill, signal = '', sound = false, audio: AudioContext;
  function chime(ok: boolean) {
    if (!sound) return;
    const note = audio.createOscillator(), gain = audio.createGain(), t = audio.currentTime;
    note.type = 'sine';
    note.frequency.setValueAtTime(ok ? 660 : 880, t);
    note.frequency.setValueAtTime(ok ? 880 : 659, t + .14);
    gain.gain.setValueAtTime(.001, t);
    gain.gain.exponentialRampToValueAtTime(.055, t + .016);
    gain.gain.exponentialRampToValueAtTime(.001, t + .38);
    note.connect(gain).connect(audio.destination);
    note.start(t); note.stop(t + .4);
  }
  function toggleSound() {
    sound = !sound;
    if (sound) {
      audio ??= new AudioContext();
      audio.resume();
      chime(true);
    }
    return sound;
  }
  function showDesk() {
    opener = HV.themes.active;
    drill = safe.before;
    if (document.body.classList.contains('presenting')) desk.dialog.show();
    else desk.dialog.showModal();
    desk.draw();
  }
  function locate(key: keyof typeof sites = 'hub') {
    const [x,z,a] = sites[key], y = key === 'hub' ? 1.41 : 1.67;
    const along = d => [x + Math.sin(a) * d, y, z + Math.cos(a) * d];
    HV.flyTo(along(1.32), along(-2.1), .82, key === 'hub' ? 30 : 50);
    HV.ui.toast(key === 'hub' ? '点击网关查看物业终端' : '上方为存在传感器，下方为房间灯光开关');
  }
  // 外壳按材质合批。指示灯共享一次实例化绘制，并从真实回路输出读亮度。
  let n = 0;
  const leds: (() => number)[] = [];
  for (const [key, [x,z,a]] of Object.entries(sites)) {
    const group = new T.Group();
    group.rotation.y = a;
    group.position.set(x, 0, z);
    group.updateMatrixWorld(true);
    function part(geo: T.BufferGeometry, material, y, depth, name, onPress) {
      const mesh = new T.Mesh(geo, material);
      mesh.name = name;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.position.set(0, y, depth);
      mesh.userData.comp = {name, type: 'sensor', status: 'ok', onPress};
      group.add(mesh);
      return mesh;
    }
    function led(y, depth, read) {
      pose.position.set(0, y, depth).applyMatrix4(group.matrixWorld);
      pose.updateMatrix();
      indicators.setMatrixAt(n++, pose.matrix);
      leds.push(read);
    }
    if (key === 'hub') {
      const name = '家庭网关 GW-01 · 查看物业终端';
      part(new T.BoxGeometry(.38, .25, .05), base, 1.41, .026, name, showDesk);
      part(new T.BoxGeometry(.34, .196, .012), slate, 1.41, .057, name, showDesk);
      for (const size of [.038, .066, .094]) {
        part(new T.TorusGeometry(size, .005, 5, 22, Math.PI / 2).rotateZ(Math.PI / 4), base, 1.36, .065, name, showDesk);
      }
      led(1.36, .069, () => safe.scene === 'call' && safe.callStatus !== '已应答' ? red : mint);
    } else {
      const room = HV.sim.circuits[key], title = HV.ROOMS[room].label;
      const toggle = () => {
        const on = !HV.sim.state.lights[key];
        HV.themes.smart.setCircuit(key, on ? 1 : 0);
        HV.ui.toast(title + (on ? '灯已开启' : '灯已关闭'));
      };
      const auto = () => {
        HV.themes.smart.setCircuit(key, null);
        if (!HV.themes.smart.autoLight) HV.themes.toggle('auto');
        HV.ui.toast(title + '已恢复感应照明');
      };
      const sw = title + ' · 智能开关', sensor = title + ' · 存在传感器';
      part(new T.BoxGeometry(.18, .19, .024), slate, 1.31, .014, sw, toggle);
      part(new T.BoxGeometry(.16, .166, .018), base, 1.31, .033, sw, toggle);
      part(new T.CylinderGeometry(.105, .105, .055, 24).rotateX(Math.PI / 2), base, 2.06, .029, sensor, auto);
      part(new T.SphereGeometry(.07, 16, 12).scale(1, 1, .6), slate, 2.06, .054, sensor, auto);
      led(1.34, .046, () => HV.sim.state.lights[key] ? amber : 0x465368);
      led(2.06, .098, () => HV.sim.state.occupancy[room] ? mint : 0x68727c);
    }
    HV.house.groups.g1.attach(group);
  }
  HV.house.groups.g1.attach(indicators);

  // 两层的嵌地灯各一次绘制。按居民至各灯的距离依次点亮，颜色、亮度和总控随走廊回路。
  function strips(parent, circuit: string, y: number, path: number[][]) {
    const mesh = new T.InstancedMesh(new T.BoxGeometry(.26, .008, .048), new T.MeshBasicMaterial(), path.length);
    const locations = path.map(([x,z], i) => {
      const point = new T.Vector3(x, y + .026, z);
      mesh.setMatrixAt(i, new T.Matrix4().makeTranslation(...point.toArray()));
      return point;
    });
    parent.attach(mesh);
    return () => {
      const level = HV.sim.state.lights[circuit];
      mesh.visible = !safe.powerCut && level > 0;
      if (!mesh.visible) return;
      for (let i = 0; i < locations.length; i++) {
        let near = 0;
        for (let j = 0; j < 3; j++) {
          const d = HV.app.people[j].root.position.distanceTo(locations[i]);
          near = Math.max(near, Math.min(1, 2.4 - d));
        }
        const gain = HV.themes.smart.autoLight ? near : 1;
        color.copy(HV.house.lamps[0].light.color).multiplyScalar(.045 + 2 * level * gain);
        mesh.setColorAt(i, color);
      }
      mesh.instanceColor.needsUpdate = true;
    };
  }
  const lower = strips(HV.house.groups.g1, 'hall', 0, [[0,3.65],[0,3.05],[0,2.45],[0,1.85],[.65,1.34],[1.6,1.34],[1.83,.66]]);
  const upper = strips(HV.house.groups.g2, 'corridor', 3.6, [[-1.83,3.4],[-1.83,2.7],[-1.83,2],[-1.83,1.35],[-1,1.35],[-.25,1.35],[.5,1.35],[1.28,1.2]]);

  const room = new T.Mesh(new T.PlaneGeometry(1,1), new T.MeshBasicMaterial({transparent:true, opacity:.24, depthWrite:false}));
  const pin = new T.Mesh(new T.RingGeometry(.22, .25, 48), new T.MeshBasicMaterial({toneMapped:false}));
  pin.rotation.x = room.rotation.x = -Math.PI / 2;
  pin.visible = room.visible = false;
  HV.app.scene.add(room, pin);
  const wrist = new T.Group();
  const strap = new T.Mesh(new T.CylinderGeometry(3.35, 3.35, 3.8, 20).rotateZ(Math.PI / 2), slate);
  const button = new T.Mesh(new T.SphereGeometry(2.15, 12, 8), new T.MeshBasicMaterial({color: mint, toneMapped:false}));
  button.position.set(0, 0, 3);
  wrist.add(strap, button);
  wrist.name = '随身呼叫器 WB-01';
  wrist.position.x = -2.5;
  const beacon = new T.Mesh(new T.RingGeometry(.062,.07,36), new T.MeshBasicMaterial({
    transparent:true, depthTest:true, depthWrite:false, toneMapped:false
  }));
  beacon.renderOrder = 10;
  beacon.visible = false;
  HV.app.scene.add(beacon);

  let elapsed = 0;
  function update(dt: number) {
    const active = safe.scene === 'call';
    if (desk.dialog.open && (opener !== HV.themes.active || drill !== safe.before)) desk.dialog.close();
    if (safe.elder && !wrist.parent) safe.elder.root.getObjectByName('Bip01_R_Hand').add(wrist);
    const status = safe.callStatus;
    if (signal !== status) {
      signal = status;
      if (active && status !== '已发送') chime(status === '已应答');
      if (desk.dialog.open) desk.draw();
    }
    for (let i = 0; i < leds.length; i++) indicators.setColorAt(i, color.setHex(leds[i]()));
    indicators.instanceColor.needsUpdate = true;
    lower(); upper();
    beacon.visible = pin.visible = room.visible = active;
    if (!active) return;
    elapsed += dt;
    const {x0, x1, z0, z1} = HV.ROOMS[safe.callDevice.callIndex ? 'BATH1' : 'BEDROOM1'];
    room.scale.set(x1-x0,z1-z0,1);
    room.position.set((x0+x1)/2,.032,(z0+z1)/2);
    pin.position.copy(safe.elder.root.position);
    pin.position.y = .04;
    pin.scale.setScalar(1.18 + .18 * Math.sin(5 * elapsed));
    button.getWorldPosition(beacon.position);
    beacon.quaternion.copy(HV.app.camera.quaternion);
    beacon.scale.copy(pin.scale);
    const tint = status === '已应答' ? mint : status === '已发送' ? red : amber;
    for (const obj of [room, pin, button, beacon]) obj.material.color.setHex(tint);
  }
  // 加载遮罩撤下之前完成首次分配和材质编译，避免导览中途创建上下文。
  const desk = serviceDesk(safe);
  desk.draw();
  return {update, showDesk, locate, toggleSound, get sound() { return sound; }};
}
