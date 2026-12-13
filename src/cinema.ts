import * as T from 'three';

// 机位在同一空间内平滑推移。跨墙、楼层或室内外时切镜，避免镜头穿过结构。
type View = { p: number[], t: number[], fov: number };
type Shot = [number, View, View?];
const frame = (p: number[], t: number[], fov: number): View => ({ p, t, fov });

export function cinema() {
  const { camera, controls } = HV.app;
  const { call, callBath, living } = HV.CAMS;
  const pump = frame([10.4,1.13,6.6],[7.9,-.08,4.72],32);
  const plan = frame([],[],34);
  function fitPlan() {
    const width = Math.max(420, innerWidth - 455);
    const scale = Math.max(14.8 / width, 11.7 / Math.max(innerHeight - 196,320));
    const x = scale * 193, d = innerHeight * scale / (2 * Math.tan(17 * Math.PI / 180));
    plan.p = [x, d*.96, .28*d]; plan.t = [x,0,0];
  }
  fitPlan();
  window.addEventListener('resize', fitPlan);
  const tracks: Record<string, Shot[]> = {
    access: [
      [0, frame([4.8,3.2,15.6],[-1.45,1.1,9.5],40), frame([2.2,2.2,12],[-1.5,1.06,6.8],43)],
      [5.6, frame([.9,13.4,9.1],[.35,.1,3.4],45)],
      [10, frame([4.6,5.8,15.4],[-1.35,.8,8.7],46),frame([1.7,3.6,12.4],[-1.4,.9,6.3],44)],
      [16, frame([.5,12.2,8.9],[.4,0,3.6],44),frame([1.7,10.1,6],[1.45,0,2.8],40)],
      [27, frame([4,10,3.5],[3.85,.4,1.1],42),frame([3.8,8.5,1.7],[3.8,.5,.9],42)]
    ],
    call: [[0,call],[7,callBath]],
    daylight: [[0,plan],[18,living,frame([-2.55,1.49,3.87],[-5.6,1.15,1.45],59)]],
    energy: [
      [0,frame([13.4,15.5,14.2],[0,6,0],44),frame([6,16.5,14.1],[0,6.4,0],44)],
      [10,frame([16.4,7.4,7],[5.95,3.7,1],52),frame([15.5,6.7,5],[6.2,3.3,1.4],49)],
      [16,frame([12.45,2.8,4.6],[6.5,1.75,1.85],44)]
    ],
    water: [
      [0,frame([17.7,8.7,8.4],[6.7,3.7,2.1],53),frame([16,6.4,5.9],[6.8,3.6,2.5],57)],
      [4,frame([12.52,3.45,4.52],[9.05,-1.42,3.18],41),frame([12.5,3.1,3.25],[9,-1.38,3.19],41)],
      [9.7,frame([13.3,3.42,9.08],[7.63,.35,5.1],42),frame([11.8,2.2,9.47],[7.4,.24,5.46],44)]
    ],
    service: [[0,frame([11.7,1.9,7.4],[7.9,0,4.72],34),pump],[4,pump]],
    lights: [
      [0,frame([.1,16,6.2],[0,0,.6],43)],
      [7,frame([-2.28,1.49,3.94],[-5.32,1.12,1.34],67)]
    ],
    fire: [
      [0,frame([1,21,12],[0,1.4,2],46)],
      [7,frame([-1.2,19,12],[-1.2,0,1.6],47),frame([-2.75,16.2,8.2],[-2.75,.4,2.4],48)],
      [18,frame([-12.3,8.65,12.3],[-5,.65,5.9],48),frame([-10.2,6.5,13.5],[-4.45,.65,7.5],51)],
      [26,frame([-5.6,2.9,15.5],[-.8,1.35,9.35],50),frame([-4.1,2.55,15.6],[-.35,1.25,9.05],45)]
    ]
  };
  const p = new T.Vector3(), t = new T.Vector3();
  let last: Shot;
  function direct(id: string, time: number, duration: number) {
    const shots = tracks[id];
    let i = shots.length - 1;
    while (i >= 0 && shots[i][0] > time) i--;
    if (i < 0) return;
    const shot = shots[i];
    const [at, a, b] = shot;
    const end = shots[i+1]?.[0] ?? duration;
    const k = b ? T.MathUtils.smootherstep(time, at, end) : 0;
    if (last !== shot) {
      // 消耗环绕拖拽的剩余惯性，再定位到第一帧。
      controls.enableDamping = false;
      controls.update();
      controls.enableDamping = true;
      last = shot;
    }
    HV.cancelFlight();
    camera.position.fromArray(a.p);
    controls.target.fromArray(a.t);
    if (b) {
      camera.position.lerp(p.fromArray(b.p), k);
      controls.target.lerp(t.fromArray(b.t), k);
    }
    const fov = b ? T.MathUtils.lerp(a.fov, b.fov, k) : a.fov;
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    controls.update();
  }
  return { direct };
}

// 各镜头的量值来自同一份模拟快照，不在字幕中硬编码结果。
export function readings(id: string) {
  const { energy: e, environment: air, devices, lights } = HV.sim.state;
  const { safety } = HV.themes;
  const access = HV.inspector.access;
  const kW = (v: number) => v.toFixed(2) + ' kW';
  const seconds = (v: number) => v == null ? '—' : v.toFixed(1) + ' s';
  switch (id) {
    case 'access': return [['入户坡道','1∶12'], ['路线', access.length ? access.length.toFixed(1) + ' m' : '已阻断'],
      ['终点转向', access.length ? access.clearance.toFixed(2) + ' m' : '不可达']];
    case 'call': return [['房间',safety.callDevice.loc],['呼叫器',safety.callDevice.id],['物业服务',safety.callStatus]];
    case 'daylight': return [['窗扇',devices.winOpen ? Math.round(devices.opening * 100) + '%' : '关闭'],
      ['换气次数',air.ach.toFixed(1) + ' 次/h'],['室温',air.temp.toFixed(1) + ' ℃']];
    case 'energy': return [['光伏发电',kW(e.pvNow)],['家庭负载',kW(e.loadNow)],
      [Math.abs(e.batteryNow) < .005 ? '储能余量' : e.batteryNow < 0 ? '储能放电' : '储能充电',
        !devices.batteryOn ? '断开' : Math.abs(e.batteryNow) < .005 ? e.battery.toFixed(1) + ' kWh' : kW(Math.abs(e.batteryNow))],
      [e.gridNow < 0 ? '电网售电' : '电网购电', kW(Math.abs(e.gridNow))]];
    case 'water': return [['累计收集',e.collected.toFixed(2) + ' m³'],['余量',e.tank.toFixed(2) + ' m³'],
      ['溢流',e.overflow.toFixed(2) + ' m³'],['灌溉回用',e.water.toFixed(2) + ' m³']];
    case 'service': return [['灌溉泵 P-01',['运行','温升预警','故障停机'][devices.pumpFault]],
      ['流量',e.waterNow.toFixed(2) + ' m³/h'],['泵功率',Math.round(e.pumpNow * 1000) + ' W']];
    case 'lights': return [['家庭模式', HV.themes.smart.sceneName],['客厅亮度', Math.round(lights.living * 100) + '%'],
      ['色温',devices.kelvin + ' K'],['窗帘',devices.shade ? '合上' : '打开']];
    case 'fire': return [['演练路线',safety.blocked ? '不可达' : safety.sideExit ? '经侧门' : '经前门'],
      ['预计用时',seconds(safety.evacEstimate)],['已用时间',seconds(safety.evacActual ?? safety.t)]];
  }
}
