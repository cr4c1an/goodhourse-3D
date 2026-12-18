import { rainTank } from './underground';

/* ============================================================
   themes.ts  —  安全 / 舒适 / 绿色 / 智慧 四大系统
   ============================================================ */
(function () {
  const T = THREE;
  const HV = (window.HV = window.HV || {});
  const M = HV.mat;
  const TH: Record<string, any> = (HV.themes = {});
  const A = function () { return HV.app; };

  TH.active = 'overview';

  /* ============================================================
     舒适：日照 / 通风
     ============================================================ */
  const SKY_KEYS = [
    { h: 0, top: 0x080f1d, mid: 0x0f1826, bot: 0x18212f, fog: 0x121a26, sun: 0x7a8fc0, pw: 0.15, star: 1, amb: 0.10, hemi: 0.20 },
    { h: 5, top: 0x203354, mid: 0x5b5a72, bot: 0xc08a6a, fog: 0x8a7f7a, sun: 0xffb07a, pw: 0.8, star: 0.5, amb: 0.14, hemi: 0.34 },
    { h: 7.5, top: 0x5488bb, mid: 0xa3bfd4, bot: 0xeeddc2, fog: 0xd6cfc0, sun: 0xffd7a8, pw: 1.0, star: 0, amb: 0.06, hemi: 0.32 },
    { h: 12, top: 0x3376c3, mid: 0x78b2df, bot: 0xc3daed, fog: 0xb4cde1, sun: 0xfff8ea, pw: 1.0, star: 0, amb: 0.05, hemi: 0.30 },
    { h: 16.5, top: 0x336da7, mid: 0x87adce, bot: 0xdad7cc, fog: 0xc4ced6, sun: 0xffe2c0, pw: 1.0, star: 0, amb: 0.05, hemi: 0.30 },
    { h: 18.5, top: 0x2c3956, mid: 0x6a5a6c, bot: 0xc07a5e, fog: 0x7a6a6a, sun: 0xff9c6a, pw: 0.8, star: 0.4, amb: 0.13, hemi: 0.32 },
    { h: 20.5, top: 0x0a1120, mid: 0x121b2a, bot: 0x1b2434, fog: 0x141c28, sun: 0x7a8fc0, pw: 0.15, star: 1, amb: 0.10, hemi: 0.20 },
    { h: 24, top: 0x080f1d, mid: 0x0f1826, bot: 0x18212f, fog: 0x121a26, sun: 0x7a8fc0, pw: 0.15, star: 1, amb: 0.10, hemi: 0.20 }
  ];
  const cA = new T.Color(), cB = new T.Color(), cOut = new T.Color();

  function skyAt(h) {
    let i = 0;
    while (i < SKY_KEYS.length - 2 && SKY_KEYS[i + 1].h < h) i++;
    const a = SKY_KEYS[i], b = SKY_KEYS[i + 1];
    const k = Math.max(0, Math.min(1, (h - a.h) / (b.h - a.h)));
    const mix = function (ka, kb) {
      cA.setHex(ka); cB.setHex(kb);
      return cOut.copy(cA).lerp(cB, k).clone();
    };
    return {
      top: mix(a.top, b.top), mid: mix(a.mid, b.mid), bot: mix(a.bot, b.bot),
      fog: mix(a.fog, b.fog), sun: mix(a.sun, b.sun),
      pw: a.pw + (b.pw - a.pw) * k, star: a.star + (b.star - a.star) * k,
      amb: a.amb + (b.amb - a.amb) * k, hemi: a.hemi + (b.hemi - a.hemi) * k
    };
  }

  const sim = HV.sim, LAT_DEG = sim.latitude, SEASONS = sim.seasons;
  TH.SEASONS = SEASONS;
  TH.LAT_DEG = LAT_DEG;
  const C: Record<string, any> = TH.comfort = {
    season: 'equinox', hour: 15.2, blinds: [], sunDir: new T.Vector3(0, 1, 0),
    tempSeries: [], outSeries: [],
    get playing() { return !!sim.state?.playing; },
    set playing(playing) { sim.dispatch({ type: 'play', playing }); },
    get speed() { return sim.state?.speed ?? 1; },
    set speed(speed) { sim.dispatch({ type: 'speed', speed }); },
    setHour: sim.seek,
    setTempSeries() {
      C.tempSeries.length = C.outSeries.length = 0;
      for (let i = 0; i < 24; i++) {
        const e = sim.sample(i).environment;
        C.outSeries.push(e.out);
        C.tempSeries.push(e.temp);
      }
    }
  };

  function fmt(h) { return HV.ui.fmtHour(h); }
  function solar(h) {
    const { alt, az } = sim.solar(h, C.season);
    return { alt, az, dir: new T.Vector3(-Math.sin(az) * Math.cos(alt), Math.sin(alt), Math.cos(az) * Math.cos(alt)) };
  }
  function dayInfo() { return sim.dayInfo(C.season); }
  function southSun(h) { return sim.southSun(sim.solar(h, C.season)); }
  TH.solar = solar;
  TH.dayInfo = dayInfo;
  TH.southSun = southSun;
  function device(patch) { sim.dispatch({ type: 'device', patch }); }
  TH.setSeason = function (key) {
    if (!SEASONS[key] || key === C.season) return;
    device({ season: key });
    const di = dayInfo(), se = SEASONS[key];
    HV.ui.toast(se.name + '（' + se.date + '）正午高度角 ' + di.noonAlt.toFixed(1) + '°，日照 ' + di.len.toFixed(1) + ' h');
  };
  function syncTimeInputs() {
    ['timeSlider', 'dockTime'].forEach(function (id) {
      const el = document.getElementById(id) as HTMLInputElement;
      if (el && document.activeElement !== el) el.value = C.hour;
    });
    const play = document.getElementById('dockPlay');
    if (play) {
      play.classList.toggle('on', C.playing);
      const icon = C.playing ? '❚❚' : '▶';
      if (play.textContent !== icon) play.textContent = icon;
    }
    const speed = document.getElementById('dockSpeed') as HTMLSelectElement;
    if (speed && Number(speed.value) !== C.speed) speed.value = String(C.speed);
    const tx = document.getElementById('dockTimeTxt');
    if (tx) tx.textContent = fmt(C.hour);
    const st = document.getElementById('sunText');
    if (st) st.textContent = fmt(C.hour) + ' · ' + dirName(C.hour);
  }
  TH.playDay = function (morning = false) {
    if (C.playing && !morning) C.playing = false;
    else sim.playDay(morning ? 5 : undefined);
    HV.ui.buildDock();
    HV.ui.toast(C.playing ? '按当前天气播放，可随时切换晴雨' : '已暂停');
  };

  function dirName(h) {
    const s = solar(h);
    if (s.alt <= 0) return '日落后';
    const bearing = (180 + s.az * 180 / Math.PI + 360) % 360;
    const names = ['正北', '东北', '正东', '东南', '正南', '西南', '正西', '西北'];
    return names[Math.round(bearing / 45) % 8] + ' · 高度角 ' + Math.round(s.alt * 180 / Math.PI) + '°';
  }
  // 天空配色按「等效时刻」取：日出映射到 6 点、日落映射到 18 点
  function skyHour(h) {
    const di = dayInfo();
    const e = h < 12 ? 12 - (12 - h) * 6 / (12 - di.rise) : 12 + (h - 12) * 6 / (di.set - 12);
    return Math.max(0, Math.min(24, e));
  }

  function applySun(h) {
    const app = A();
    const so = solar(h);
    C.sunAlt = so.alt;
    const lit = Math.max(0.02, so.alt);
    const dir = new T.Vector3(-Math.sin(so.az) * Math.cos(lit), Math.sin(lit), Math.cos(so.az) * Math.cos(lit)).normalize();
    C.sunDir.copy(so.dir);

    // 雨天削弱直射，天空散射仍可照亮室内。夜间只保留柔和的环境光。
    const elevation = T.MathUtils.smoothstep(so.alt, -.085, .37);
    const day = elevation * (G.rainOn ? .59 : 1);
    app.sun.position.copy(dir).multiplyScalar(46);
    app.sun.position.y = Math.max(2, app.sun.position.y);
    app.sun.target.position.set(0, 0, 0);
    app.sun.intensity = T.MathUtils.smoothstep(so.alt, 0, .48) * (G.rainOn ? .23 : 1.72);
    const sk = skyAt(skyHour(h));
    if (G.rainOn) {
      const grey = new T.Color(0x8d9ca9).multiplyScalar(.075 + elevation * 1.2);
      for (const c of [sk.top, sk.mid, sk.bot, sk.sun, sk.fog]) c.lerp(grey, .7);
      sk.pw *= .18;
      sk.star = 0;
    }
    app.sun.color.copy(sk.sun);

    app.skyUniforms.topColor.value.copy(sk.top);
    app.skyUniforms.midColor.value.copy(sk.mid);
    app.skyUniforms.botColor.value.copy(sk.bot);
    app.skyUniforms.sunColor.value.copy(sk.sun);
    app.skyUniforms.sunPower.value = sk.pw * T.MathUtils.smoothstep(so.alt,-.03,.05);
    app.skyUniforms.sunDir.value.copy(so.dir);
    app.skyUniforms.hour.value = h;
    app.skyUniforms.rain.value = G.rainOn ? 1 : 0;
    app.skyUniforms.daylight.value = elevation;

    app.scene.fog.color.copy(sk.fog);
    app.scene.fog.density = G.rainOn ? .021 : HV.perf.studio ? .008 : .0095;
    app.hemi.color.copy(sk.mid).lerp(new T.Color(0xc6dcff), .61);
    app.hemi.intensity = sk.hemi * (G.rainOn ? 1.2 : 1);
    app.ambient.intensity = sk.amb;
    app.stars.visible = sk.star > .005;
    app.stars.material.opacity = sk.star * .79;
    app.renderer.setClearColor(sk.fog, 1);

    HV.lighting.update(day);
    HV.perf.invalidate();

  }
  TH.applySun = applySun;

  /* 遮阳帘 */
  function buildBlinds() {
    const linen = new T.MeshStandardMaterial({
      color: 0xe5dac5, roughness: .95, transparent: true, opacity: .94, side: T.DoubleSide
    });
    const mk = function (w, h, x, y, z, west = false) {
      const g = new T.Group();
      g.position.set(x, y, z);
      if (west) g.rotation.y = Math.PI / 2;
      const cloth = new T.PlaneGeometry(w, h, Math.ceil(w * 32), 1);
      const p = cloth.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, .014 * Math.cos(p.getX(i) * 42));
      cloth.computeVertexNormals();
      const mesh = new T.Mesh(cloth, linen);
      mesh.castShadow = true;
      mesh.position.y = -h / 2;
      g.add(mesh);
      const bar = new T.Mesh(new T.BoxGeometry(w, 0.05, 0.05), M.metal);
      bar.position.y = -h;
      g.add(bar);
      g.scale.y = 0.001;
      g.visible = false;
      A().scene.add(g);
      return { g, k: 0, west };
    };
    C.blinds.push(mk(1.87, 1.94, -3.88, 2.66, 4.34));
    C.blinds.push(mk(3.98, 2.64, -5.87, 2.98, -1.365, true));
    C.blinds.push(mk(2.28, 1.77, -4.18, 2.66, -4.34));
    C.blinds.push(mk(3.42, 2.72, 3.9, 3.28, 4.32));
    C.blinds.push(mk(3.3, 3.1, 3.9, 6.9, 2.88));
    C.blinds.push(mk(0.9, 2.9, 0.71, 6.84, 4.30));
    C.blinds.push(mk(2.5, 2.15, -4.28, 6.70, 4.83));
  }

  // 相邻开口的示意流线。前后窗位于开敞的客餐厅，卧室的跨室支路受内门约束。
  const firstFloor = [
    [[-3.56, 1.58, 5.6], [-3.56, 1.62, 4.5], [-3.1, 1.8, 2.2], [-3.6, 1.55, .2], [-4.05, 1.6, -2.5], [-3.72, 1.7, -4.5], [-3.72, 1.7, -5.5]],
    [[6.85, 1.65, -3.02], [6.1, 1.65, -3.02], [4.1, 1.56, -2.9], [3.3, 1.67, -4.5], [3.3, 1.75, -5.5]]
  ];
  const secondFloor = [
    [[-6.95, 5.4, -1.5], [-6.06, 5.4, -1.5], [-4.1, 5.2, -1.46], [-3.7, 5.33, -4.5], [-3.7, 5.44, -5.5]],
    [[6.8, 5.4, -3.2], [6.05, 5.4, -3.2], [4, 5.25, -2.85], [3.5, 5.22, -4.5], [3.5, 5.25, -5.5]]
  ];
  const bedroom = [[5.15, 1.65, 5.6], [5.15, 1.65, 4.5], [4.3, 1.6, 2.4], [2.3, 1.55, 1.5],
    [1, 1.68, 1.6], [-1.4, 1.65, 1.5], [-2.7, 1.7, -.8], [-3.7, 1.7, -4.5], [-3.7, 1.8, -5.5]];
  let airKey = '';
  function updateAir() {
    const on = C.flowOn && C.winOpen && (TH.active === 'comfort' || TH.active === 'smart');
    const bedroomOpen = on && !C.shade && HV.spatial.doors.find(d => d.id === 'Pocket_419').open;
    const key = on ? [HV.layers.f2, bedroomOpen, C.opening].join('/') : '';
    if (airKey === key) return;
    airKey = key;
    const routes = firstFloor.slice();
    if (HV.layers.f2) routes.push(...secondFloor);
    if (bedroomOpen) routes.push(bedroom);
    A().airflow.set(on ? routes : null, C.opening);
  }

  function applyComfort() {
    // 窗扇：推拉门滑移 / 平开窗绕铰链内开
    const hs = HV.house;
    for (let i = 0; i < hs.windows.length; i++) {
      const w = hs.windows[i];
      const open = w.forceOpen ? 1 : C.winOpen ? C.opening : 0;
      if (w.kind === 'slide') w.target = w.base + w.delta * open;
      else w.target = w.sign * .88 * open;
    }
    // 遮阳
    C.blinds.forEach(function (b) {
      b.g.visible = C.shade || b.k > 0.01;
    });
    updateAir();
  }

  /* ============================================================
     绿色
     ============================================================ */
  const G: Record<string, any> = TH.green = {
    tankCut: false,
    breakdown: () => sim.state.energy.loads,
    dayUse: () => sim.state.energy.use,
    pvPower: h => sim.sample(h).pvNow,
    loadPower: h => sim.sample(h).loadNow,
    series() {
      const pv = [], load = [];
      for (let h = 0; h < 24; h += .25) {
        const p = sim.sample(h);
        pv.push(p.pvNow);
        load.push(p.loadNow);
      }
      return { pv, load };
    },
    recompute: () => sim.seek(C.hour)
  };

  function buildGreen() {
    const app = A();
    // 逆变器 & 储能
    const inv = new T.Group();
    // 电气箱位于东墙两扇窗之间。
    const equipmentZ = 1.125;
    inv.position.set(6.17, 1.9, equipmentZ);
    app.scene.add(inv);
    U_box(inv, 0.1, 0.62, 0.44, M.metalLight, 0, 0, 0);
    G.pvLamp = U_box(inv, .02, .16, .2, M.emissive(0x2fd6a0, 1.2), .06, .12, 0);
    const storage = new T.Group();
    storage.position.set(6.38, HV.house.size.GY + .62, equipmentZ);
    app.scene.add(storage);
    U_box(storage, .46, 1.24, .56, M.metalLight, 0, 0, 0);
    U_box(storage, .02, .83, .16, M.metal, .24, 0, 0);
    G.socBar = U_box(storage, .025, .8, .13, M.emissive(0x69dfba, 1.2), .25, 0, 0);
    G.inverter = inv;

    G.underground = rainTank();
    G.shell = G.underground.shell;
    G.tankMesh = G.underground.water;
    G.tankGroup = G.underground.tank;

    // 灌溉喷头（花园）
    G.sprinkler = new T.Group();
    G.sprinkler.position.set(7.2, HV.house.size.GY + 0.1, 5.6);
    U_box(G.sprinkler, 0.06, 0.22, 0.06, M.metalLight, 0, 0.11, 0);
    const drops = [];
    for (let a = 0; a < 3; a++) {
      const ang = a / 3 * Math.PI * 2;
      for (let i = 1; i <= 24; i++) {
        const r = i / 24 * 2.2;
        drops.push(Math.cos(ang) * r, 0.24 + r * 0.9 - r * r * 0.42, Math.sin(ang) * r);
      }
    }
    const dg = new T.BufferGeometry();
    dg.setAttribute('position', new T.Float32BufferAttribute(drops, 3));
    G.spray = new T.Points(dg, new T.PointsMaterial({ color: 0x8fd4ff, map: HV.fxSys.TEX_SOFT, size: 0.085, transparent: true, opacity: 0.8, depthWrite: false }));
    G.sprinkler.add(G.spray);
    G.sprinkler.visible = false;
    app.scene.add(G.sprinkler);

    // 能量管线以逆变器为中心，正向分别为发电、供电、充电、购电。
    const bus = [6.32, 1.9, equipmentZ];
    const { inlet, outlet } = G.underground;
    G.flows = [
      { key: 'pvNow', color: 0xffcc4d, points: [[3.35, 8, -1.5], [6.32, 8, -1.5], [6.32, 8, equipmentZ], bus] },
      { key: 'loadNow', color: 0x39e6b4, points: [bus, [2.22, 1.9, 2.4], [2.22, 1.4, 2.4]] },
      { key: 'batteryNow', color: 0xcc8aff, points: [bus, [6.63, 1.9, equipmentZ], [6.63, .6, equipmentZ]] },
      { key: 'gridNow', color: 0xff855c, points: [[6.8, .03, 12], [6.8, .03, equipmentZ], [6.8, 1.9, equipmentZ], bus] },
      { key: 'rainNow', color: 0x60bcff, points: inlet },
      { key: 'waterNow', color: 0x60bcff, points: outlet }
    ];
    for (const route of [inlet, outlet]) {
      for (let i = 1; i < route.length; i++) {
        const a = new T.Vector3(...route[i - 1]), b = new T.Vector3(...route[i]);
        const pipe = new T.Mesh(new T.CylinderGeometry(.06, .06, a.distanceTo(b) + .06, 10), M.metalLight);
        pipe.position.lerpVectors(a, b, .5);
        pipe.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), b.sub(a).normalize());
        if (route === inlet && i < 3) HV.house.groups.gRoof.attach(pipe);
        else app.scene.add(pipe);
      }
    }
    // 下水管内的滤芯和滤壳。
    const filter = new T.Mesh(new T.CylinderGeometry(.14, .10, .5, 20), M.metal);
    filter.position.set(6.3, 1.97, 3.4);
    app.scene.add(filter);
    for (const [name, pos] of [
      ['光伏逆变器', [6.3, 2.45, equipmentZ]], ['储能', [6.45, 1.04, equipmentZ]], ['电网', [6.8, .46, 12]],
      ['雨水过滤', [6.3, 2.35, 3.4]], ['地下雨水池', [9.05, -.12, 3.2]], ['灌溉', [7.2, .28, 5.6]]
    ]) {
      const label = app.addLabel(name, pos, 'room');
      label.on = true;
      label.check = () => TH.active === 'green' && HV.layers.labels && !(name === '地下雨水池' && G.tankCut);
    }
  }
  function U_box(parent, w, h, d, mat, x, y, z) {
    return HV.util.box({ w: w, h: h, d: d, mat: mat, x: x, y: y, z: z, parent: parent });
  }

  function applyGreen() {
    const app = A();
    app.rain.set(G.rainOn, G.rainRate);
    G.underground.update(G.tankCut && TH.active === 'green', G.tank);
    G.pvLamp.material.emissiveIntensity = G.pvNow > 0 ? 1.2 : 0;
    const soc = G.battery / G.capacity;
    G.socBar.scale.y = Math.max(.001, soc);
    G.socBar.position.y = (soc - 1) * .4;
    G.sprinkler.visible = G.irrigating;
    if (TH.active === 'green') app.flows.set(G.flows, G);
    else app.flows.hide();
  }

  const S: Record<string, any> = TH.smart = {
    sceneNamesRaw: { home: '回家', away: '离家', movie: '影音', sleep: '睡眠', guest: '会客' },
    set(key, value) { device(key === 'curtain' ? { shade: !value } : { [key]: value }); },
    setCircuit(key: string, value: number | null) {
      const overrides = { ...sim.state.devices.overrides };
      if (value === null) delete overrides[key];
      else overrides[key] = value;
      device({ overrides, light: value > 0 || S.light });
    }
  };
  const SCENE_DEV = {
    home: { light: true, ac: true, shade: false, arm: false, kelvin: 3500, autoLight: true },
    away: { light: false, ac: false, shade: true, arm: true, kelvin: 3500, autoLight: false },
    movie: { light: true, ac: true, shade: true, arm: false, kelvin: 2700, autoLight: false },
    sleep: { light: true, ac: true, shade: true, arm: true, kelvin: 2700, autoLight: false },
    guest: { light: true, ac: true, shade: false, arm: false, kelvin: 4200, autoLight: false }
  };
  const warm = new T.Color(0xffbd73), cool = new T.Color(0xfff5ec);

  function applySmart() {
    if (TH._armGroup) TH._armGroup.visible = S.arm && TH.active === 'smart';
    if (SAFE.powerCut) return;
    for (const lamp of HV.house.lamps) {
      lamp.target = S.lightLevel[lamp.room] || 0;
      lamp.light.color.copy(warm).lerp(cool, (S.kelvin - 2700) / 2300);
      lamp.disc.material.emissive?.copy(lamp.light.color);
    }
  }

  /* ============================================================
     安全
     ============================================================ */
  const SAFE: Record<string, any> = {
    scene: null,
    before: null,
    startRoom: 'auto',
    source: 'KITCHEN',
    path: [],
    blocked: false,
    evacEstimate: null,
    callIndex: 0,
    calls: [],
    callStatus: '待机',
    acknowledge() {
      if (SAFE.scene !== 'call' || SAFE.callStatus === '已应答') return;
      SAFE.callStatus = '已应答';
      SAFE.setStatus(SAFE.callDevice, 'ok');
      SAFE.addLog('模拟服务台已应答，呼叫器绿灯常亮', 'ok');
      UIsetVals();
    },
    sceneName: '未启动',
    log: [],
    timers: [],
    t: 0,
    evacPerson: null,
    fireOut: false,
    evacActual: null,
    emLight: null,
    powerCut: false,
    elder: null,
    helper: null,
    fallK: 0,
    fallTarget: 0,
    setStatus: function (data, st) {
      if (!data) return;
      if (SAFE.before && !SAFE.before.statuses.has(data)) SAFE.before.statuses.set(data, data.status);
      data.status = st;
      const label = TH._compLabels.find(l => l.data === data);
      if (label) label.el.className = 'lbl ' + st;
      if (data.dot && data.dot.material && data.dot.material.emissive) {
        data.dot.material.emissiveIntensity = 1.2;
        data.dot.material.emissive.setHex(st === 'bad' ? 0xff3b30 : st === 'warn' ? 0xffb020 : 0x36ff9a);
      }
    },
    reset: function () {
      if (!SAFE.scene) return;
      const before = SAFE.before;
      for (const [data, st] of before.statuses) {
        SAFE.setStatus(data, st);
      }
      HV.residents.hide(null);
      if (SAFE.scene === 'fire' || SAFE.scene === 'fall') HV.spatial.restore(before.spatial);
      SAFE.path = [];
      SAFE.blocked = false;
      SAFE.evacEstimate = null;
      SAFE.callStatus = '待机';
      SAFE.log = [];
      SAFE.t = 0;
      if (SAFE.valve) SAFE.valve.rotation.z = 0;
      A().fire.stop();
      A().evac.hide();
      if (SAFE.evacPerson) {
        SAFE.evacPerson.root.visible = false;
        SAFE.evacPerson.stop();
      }
      SAFE.timers = [];
      SAFE.scene = null;
      SAFE.sceneName = '未启动';
      SAFE.fireOut = false;
      SAFE.doorClosed = false;
      SAFE.evacActual = null;
      SAFE.fallTarget = 0;
      SAFE.fallK = 0;
      [SAFE.elder, SAFE.helper].forEach(function (p) {
        if (!p) return;
        p.stop();
        p.root.visible = false;
        p.root.rotation.x = 0;
      });
      HV.house.windows.forEach(function (w) { w.forceOpen = false; });
      applyComfort();
      if (SAFE.emLight) SAFE.emLight.visible = false;
      SAFE.powerCut = false;
      applySmart();
      Object.assign(HV.layers, before.layers);
      HV.applyLayers();
      if (before.playing) C.playing = true;
      SAFE.before = null;
    },
    emergencyOn: function () {
      const em = HV.house.comps.filter(function (c) { return c.data.name.indexOf('应急照明') >= 0; })[0];
      if (!em) return;
      if (!SAFE.emLight) {
        SAFE.emLight = new T.PointLight(0xe8fff0, 0, 9, 1.6);
        SAFE.emLight.layers.set(2);
        A().scene.add(SAFE.emLight);
      }
      em.obj.getWorldPosition(SAFE.emLight.position);
      SAFE.emLight.position.y -= 0.15;
      SAFE.emLight.intensity = 2.4;
      SAFE.emLight.visible = true;
    },
    cutPower: function () {
      SAFE.powerCut = true;
      HV.house.lamps.forEach(function (L) { L.target = 0; });
    },
    roomLamp: function (room, k) {
      SAFE.powerCut = true;
      HV.house.lamps.forEach(function (L) { if (L.room === room) L.target = k; });
    },
    addLog: function (m, k) {
      const sec = Math.floor(SAFE.t);
      const ts = ('0' + Math.floor(sec / 60)).slice(-2) + ':' + ('0' + (sec % 60)).slice(-2);
      SAFE.log.unshift({ t: ts, m: m, k: k || '' });
      if (SAFE.log.length > 40) SAFE.log.pop();
      const box = document.getElementById('logBox');
      if (box) {
        box.innerHTML = SAFE.log.map(function (l) {
          return '<div class="log-item ' + l.k + '"><span class="t">' + l.t + '</span><span class="m">' + l.m + '</span></div>';
        }).join('');
      }
    },
    run: function (kind) {
      SAFE.reset();
      SAFE.t = 0;
      if (!kind) {
        HV.ui.renderPanel();
        HV.ui.buildDock();
        HV.ui.toast('演练已结束，系统复位');
        return;
      }
      SAFE.before = { layers: { ...HV.layers }, spatial: HV.spatial.snapshot(), playing: C.playing,
        statuses: new Map() };
      if (C.playing) C.playing = false;
      SAFE.scene = kind;
      SAFE.log = [];
      const comps = HV.house.comps;
      const find = function (kw) {
        for (let i = 0; i < comps.length; i++) if (comps[i].data.name.indexOf(kw) >= 0) return comps[i].data;
        return null;
      };
      if (kind === 'fire') {
        SAFE.sceneName = '火灾疏散演练';
        const source = SAFE.ignition = ignition[SAFE.source];
        SAFE.detector = find(source.sensor);
        SAFE.setStatus(SAFE.detector, 'bad');
        A().fire.start(...source.p, source.vent);
        TH._fireLabel.pos.set(source.p[0], 7.9, source.p[2]);
        TH._fireLabel.el.querySelector('span').textContent = source.name + ' · 模拟火警';
        HV.layers.cut = true; HV.layers.roof = true; HV.layers.f2 = true;
        HV.applyLayers();
        HV.goCam('drill');
        const resident = HV.residents.positions().find(p => p.room !== 'COURT');
        const useResident = SAFE.startRoom === 'auto' && resident;
        const room = useResident ? resident.room : SAFE.startRoom === 'auto' ? 'ENTRY' : SAFE.startRoom;
        const start = useResident ? resident.position : HV.spatial.points[room];
        if (useResident) HV.residents.hide(resident.index);
        const avatar = useResident ? resident.avatar : 'male';
        SAFE.evacPerson = makeEvacPerson(avatar);
        SAFE.evacPerson.root.visible = true;
        SAFE.evacPerson.stop();
        SAFE.evacPerson.place(...start, -Math.PI / 2);
        SAFE.addLog(source.name + '模拟火警 · ' + source.sensor, 'bad');
        SAFE.addLog((useResident ? resident.name : '演练人员') + '位于' + (HV.ROOMS[room]?.label || '过道'));
        planEvac(start);
        SAFE.timers = [
          { t: 1, f: function () {
            SAFE.addLog('模拟应急照明启动', 'warn');
            SAFE.emergencyOn();
          } },
          { t: EVAC_DELAY, f: function () { followRoute(); } },
          { t: 8, f: function () {
            SAFE.cutPower();
            SAFE.addLog('模拟停电，保留应急照明', 'warn');
          } },
          { t: 14, f: function () { SAFE.addLog('模拟火势开始减弱'); } }
        ];
        HV.ui.toast('火灾疏散演练已启动');
      } else if (kind === 'gas') {
        SAFE.sceneName = '燃气泄漏处置';
        const gas = find('可燃气体');
        const valve = find('燃气紧急');
        SAFE.setStatus(gas, 'bad');
        A().fire.stop();
        A().evac.hide();
        if (SAFE.evacPerson) SAFE.evacPerson.root.visible = false;
        HV.goCam('living');
        const valveGroup = comps.find(c => c.data === valve)?.obj;
        SAFE.valve = valveGroup?.children.find(o => o.geometry?.type === 'BoxGeometry') || valveGroup?.children[1];
        const kitchenWins = HV.house.windows.filter(function (w) {
          const o = w.hinge || w.panel;
          if (!o) return false;
          const p = new T.Vector3();
          o.getWorldPosition(p);
          return p.x > 1.7 && p.z < -1.4 && p.y < 3.6;
        });
        SAFE.timers = [
          { t: 0.2, f: function () { SAFE.addLog('厨房可燃气体浓度 0.42%VOL，超过报警阈值', 'bad'); } },
          { t: 1.0, f: function () { if (SAFE.valve) SAFE.valve.rotation.z = Math.PI / 2;
            SAFE.setStatus(valve, 'warn');
            SAFE.addLog('模拟切断阀已关闭', 'ok'); } },
          { t: 1.8, f: function () {
            if (kitchenWins.length) {
              kitchenWins.forEach(function (w) { w.forceOpen = true; });
              SAFE.addLog('开启厨房外窗（' + kitchenWins.length + ' 扇）与排风扇，形成机械排风', 'ok');
            } else {
              SAFE.addLog('开启厨房排风扇，形成机械排风', 'ok');
            }
            applyComfort();
          } },
          { t: 3.0, f: function () { SAFE.addLog('推送告警至住户手机与物业平台', 'warn'); } },
          { t: 9.0, f: function () { SAFE.addLog('浓度降至 0.02%VOL，风险解除，阀门保持关闭待检修', 'ok'); SAFE.setStatus(gas, 'warn'); } }
        ];
        HV.ui.toast('燃气泄漏演练已启动');
      } else if (kind === 'fault') {
        SAFE.sceneName = '设备故障处置';
        const guard = find('阳台玻璃栏板');
        const light = find('应急照明');
        const power = find('配电箱');
        SAFE.setStatus(guard, 'bad');
        SAFE.setStatus(light, 'warn');
        SAFE.timers = [
          { t: 0.2, f: function () { SAFE.addLog('阳台栏板驳接爪松动，倾角传感器报警', 'bad'); } },
          { t: 2.2, f: function () { SAFE.addLog('生成维修工单 #W-2317，推送物业', 'warn'); } },
          { t: 5.0, f: function () { SAFE.setStatus(light, 'bad'); SAFE.addLog('应急照明蓄电池内阻异常，需更换', 'bad'); } },
          { t: 7.0, f: function () { SAFE.setStatus(power, 'warn'); SAFE.addLog('配电箱 A 相温升偏高（62℃），建议检查端子', 'warn'); } }
        ];
        HV.ui.toast('设备故障演练已启动');
      } else if (kind === 'fall') {
        SAFE.sceneName = '老人跌倒监测';
        const radar = find('跌倒');
        if (SAFE.evacPerson) SAFE.evacPerson.root.visible = false;
        HV.layers.cut = true; HV.layers.roof = true; HV.layers.f2 = false;
        HV.applyLayers();
        HV.goCam('fall');
        SAFE.helper = SAFE.helper || makeExtraPerson({ avatar: 'helper', h: 1.74, shirt: 0x2f6fb0, pants: 0x2c333d });
        const el = SAFE.elder;
        el.stop();
        el.root.rotation.x = 0;
        el.place(FALL_WALK[0][0], FALL_WALK[0][1], FALL_WALK[0][2], Math.PI);
        el.root.visible = true;
        SAFE.helper.root.visible = false;
        SAFE.timers = [
          { t: 0.2, f: function () {
            SAFE.addLog('夜间老人起身如厕，人体感应夜灯点亮 30%', 'ok');
            SAFE.roomLamp('bed1', 0.3);
          } },
          { t: 1.2, f: function () {
            el.walkTo(FALL_WALK, 0.5, function () {
              SAFE.fallTarget = 1;
              SAFE.timers.push.apply(SAFE.timers, afterFall(radar));
            });
          } }
        ];
        HV.ui.toast('跌倒监测演练已启动');
      } else if (kind === 'call') {
        SAFE.sceneName = '一键紧急呼叫';
        const i = SAFE.callIndex;
        const call = SAFE.calls[i];
        SAFE.callDevice = call.data;
        SAFE.callButton = call.obj;
        SAFE.callStatus = '已发送';
        SAFE.setStatus(call.data, 'bad');
        HV.layers.f2 = false;
        HV.applyLayers();
        HV.goCam(i ? 'callBath' : 'call');
        SAFE.elder.place(...call.person);
        SAFE.elder.root.visible = true;
        SAFE.addLog('模拟长者 · ' + call.data.loc + ' · 呼叫器 ' + call.data.id, 'warn');
        SAFE.timers = [
          { t: 1.2, f: function () {
            if (SAFE.callStatus === '已应答') return;
            SAFE.callStatus = '已接收，等待应答';
            SAFE.setStatus(call.data, 'warn');
            SAFE.addLog('模拟服务台收到房间和设备编号，指示灯转为黄色', 'warn');
            UIsetVals();
          } }
        ];
        HV.ui.toast('一键呼叫演练 · 无外部联系');
      }
      HV.ui.renderPanel();
      HV.ui.buildDock();
    }
  };
  TH.safety = SAFE;

  const EVAC_SPEED = 1.35, EVAC_DELAY = 3.2;
  const ignition = {
    KITCHEN: { name: '厨房', sensor: 'SD-02', p: [4.6, .9, -3.1], vent: [6.35, 2.05, -3] },
    LIVING: { name: '客厅', sensor: 'SD-01', p: [-4.6, .6, 2.65], vent: [-4.6, 2.05, 4.9] }
  };
  function planEvac(start) {
    const p = SAFE.ignition.p;
    const avoid = [[p[0], 0, p[2], 1.05]];
    const path = HV.spatial.route(start, HV.spatial.points.EXIT, false, avoid);
    SAFE.path = path;
    SAFE.sideExit = path.some(p => p[0] < -6);
    SAFE.blocked = path.length < 2;
    SAFE.evacPerson.stop();
    if (SAFE.blocked) {
      A().evac.hide();
      SAFE.evacEstimate = null;
      SAFE.addLog('当前门锁和障碍条件下未找到通路，演练人员停留原地', 'bad');
      return;
    }
    HV.spatial.openPath(path);
    A().evac.show(path);
    let distance = 0;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i];
      distance += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    }
    SAFE.evacEstimate = Math.max(EVAC_DELAY, SAFE.t) + distance / EVAC_SPEED;
    SAFE.addLog('规划至院内集合点 · ' + distance.toFixed(1) + ' m，预计总用时 ' + SAFE.evacEstimate.toFixed(1) + ' s', 'ok');
  }
  function followRoute() {
    if (SAFE.blocked) return;
    SAFE.evacPerson.walkTo(SAFE.path, EVAC_SPEED, function () {
      SAFE.evacActual = SAFE.t;
      SAFE.addLog('抵达集合点，演练用时 ' + SAFE.t.toFixed(1) + ' s', 'ok');
    });
  }
  SAFE.replan = function () {
    if (SAFE.scene !== 'fire' || SAFE.evacActual !== null) return;
    planEvac(SAFE.evacPerson.root.position.toArray());
    if (SAFE.t >= EVAC_DELAY) followRoute();
    UIsetVals();
  };

  function buildCallButton(id, loc, position, person, angle) {
    const obj = new T.Group();
    obj.position.set(...position);
    obj.rotation.y = angle;
    U_box(obj, .24, .28, .055, M.white, 0, 0, 0);
    const dot = HV.util.cyl({ r: .075, h: .042, mat: M.emissive(0x36ff9a, 1.2), z: .04, rx: Math.PI / 2, parent: obj });
    U_box(obj, .074, .019, .01, M.white, 0, 0, .064);
    U_box(obj, .019, .074, .01, M.white, 0, 0, .064);
    const data = {
      callButton: true, callIndex: SAFE.calls.length, id, type: 'sensor', name: '一键呼叫器 ' + id, loc, status: 'ok', dot,
      fn: '点击发起模拟呼叫，查看服务台回执。', maint: '演练结束后点击复位，恢复绿色待机灯。'
    };
    obj.traverse(o => { o.userData.comp = data; o.userData.callButton = true; });
    HV.house.groups.g1.attach(obj);
    SAFE.calls.push({ obj, data, person });
    HV.house.comps.push({ obj, data });
  }
  TH.call = function (index = SAFE.callIndex) {
    if (TH.active !== 'safety') HV.ui.setTheme('safety');
    SAFE.callIndex = typeof index === 'number' ? index : index.callIndex;
    SAFE.run('call');
  };

  // 跌倒演练：老人自床尾走向卧室门，在地毯边缘向前跌倒；救援人员自入户门进入
  const FALL_WALK = [[2.6, 0.02, 4.15], [2.55, 0.02, 3.3]];

  function afterFall(radar) {
    const t0 = SAFE.t;
    return [
      { t: t0 + 0.8, f: function () {
        if (radar) SAFE.setStatus(radar, 'bad');
        SAFE.addLog('毫米波雷达 FD-01 检测到跌倒：头部高度 1.5 m → 0.2 m，随后静止', 'bad');
        SAFE.roomLamp('bed1', 1);
      } },
      { t: t0 + 2.6, f: function () { SAFE.addLog('语音询问「您还好吗？需要帮助吗？」—— 无应答', 'warn'); } },
      { t: t0 + 4.2, f: function () {
        SAFE.addLog('自动呼叫家属与社区医生，推送位置：一层卧室；智能门锁远程开锁', 'ok');
        const path = HV.spatial.route(HV.spatial.points.EXIT, HV.spatial.points.BEDROOM1);
        if (path.length < 2) { SAFE.addLog('模拟服务人员未找到可用通路', 'bad'); return; }
        HV.spatial.openPath(path);
        const hp = SAFE.helper;
        hp.stop();
        hp.root.visible = true;
        hp.walkTo(path, 1.5, function () {
          const last = path[path.length - 1];
          hp.place(last[0], last[1], last[2], Math.PI / 2);
          SAFE.addLog('家属 / 社区医生到场（演示已压缩路程时间），扶起老人并检查', 'ok');
          SAFE.fallTarget = 0;
          if (radar) SAFE.setStatus(radar, 'warn');
          SAFE.timers.push({ t: SAFE.t + 1.5, f: function () { SAFE.addLog('生成健康随访记录，雷达继续 24 h 监测', 'ok'); } });
        });
      } },
      { t: t0 + 5.4, f: function () { SAFE.addLog('雷达非接触监测：心率 92 次/分，呼吸 18 次/分，已同步给医生', 'warn'); } }
    ];
  }

  function makeExtraPerson(opts) {
    const p = HV.createPerson(opts);
    p.isDrill = true;
    p.root.visible = false;
    A().scene.add(p.root);
    A().people.push(p);
    return p;
  }

  const evacModels = {};
  function makeEvacPerson(avatar) {
    if (!evacModels[avatar]) {
      evacModels[avatar] = makeExtraPerson({ avatar, h: 1.7, shirt: 0xcfd3d6, pants: 0x37414d });
    }
    return evacModels[avatar];
  }

  /* ============================================================
     通用
     ============================================================ */
  function UIsetVals() {
    const vals: Record<string, any> = {};
    if (TH.active === 'comfort' || TH.active === 'smart') {
      vals.temp = C.temp.toFixed(1) + '<i>°C</i>';
      vals.hum = Math.round(C.hum) + '<i>%</i>';
      vals.lux = Math.round(C.lux) + '<i>lx</i>';
      vals.sunText = fmt(C.hour) + ' · ' + dirName(C.hour);
      const di = dayInfo(), se = SEASONS[C.season];
      vals.seasonInfo = '北京 ' + LAT_DEG + '°N · ' + se.name + '（' + se.date + '） · 日出 ' + fmt(di.rise) + ' · 日落 ' + fmt(di.set) + ' · 日照 ' + di.len.toFixed(1) + ' h';
      const ss = southSun(C.hour);
      vals.southSun = ss.cos > 0 ? Math.round(ss.open * 100) + '%' : '—';
      vals.outT = C.out.toFixed(1);
      vals.ach = C.ach.toFixed(2);
      vals.people = C.people;
      vals.temp2 = C.temp.toFixed(1);
      vals.hum2 = Math.round(C.hum);
      vals.co2v = Math.round(C.co2);
      if (TH.active === 'smart') {
        vals.pm = HV.roomData.averagePM(C, S.ac);
        vals.dev = HV.house.comps.filter(c => c.data.status === 'ok').length + '<i>/' + HV.house.comps.length + '</i>';
        const names = { ...HV.ROOMS };
        vals.occupied = Object.keys(sim.state.occupancy).filter(k => sim.state.occupancy[k] && names[k])
          .map(k => names[k].label + ' ×' + sim.state.occupancy[k]).join(' · ') || '室内无人';
        vals.scene = S.sceneName;
        const active = Object.entries(S.lightLevel).filter(([, v]) => Number(v) > .001);
        vals.lit = active.length + '<i>/' + HV.house.lamps.length + '</i>';
        vals.lamps = active.map(([k, v]) => names[sim.circuits[k]].label + ' ' + Math.round(Number(v) * 100) + '%').join(' · ') || '所有回路关闭';
        vals.inverter = !G.pvOn ? '已停机' : G.pvNow > 0 ? '发电中' : '待机';
        vals.airState = S.ac ? '运行中' : '已关闭';
      }
    }
    if (TH.active === 'green') {
      vals.savedUse = '少用 ' + (G.reference - G.use).toFixed(2) + ' kWh';
      vals.ordinary = G.reference.toFixed(2);
      vals.actualUse = G.use.toFixed(2);
      vals.purchased = G.bought.toFixed(2);
      vals.refPower = G.referenceNow.toFixed(2);
      vals.loadPower = G.loadNow.toFixed(2);
      vals.pv = G.gen.toFixed(1) + '<i>kWh</i>';
      vals.pv2 = G.gen.toFixed(1);
      vals.pvNow = G.pvNow.toFixed(2);
      vals.pvClear = Math.round(G.pvClear * 100) + '%';
      vals.water = G.water.toFixed(2) + '<i>m³</i>';
      vals.load = G.loadNow.toFixed(2) + ' kW';
      vals.soc = G.battery.toFixed(2) + ' / ' + G.capacity + ' kWh';
      const flow = (n, pos, neg) => Math.abs(n) < .005 ? '待机' : (n > 0 ? pos : neg) + ' ' + Math.abs(n).toFixed(2) + ' kW';
      vals.battery = flow(G.batteryNow, '充电', '放电');
      vals.grid = flow(G.gridNow, '购电', '售电');
      vals.trade = G.bought.toFixed(2) + ' / ' + G.sold.toFixed(2) + ' kWh';
      vals.tank = G.tank.toFixed(2) + ' / 3 m³';
      vals.harvest = G.collected.toFixed(2) + ' / ' + G.overflow.toFixed(2) + ' m³';
      vals.pump = G.pumpFault === 2 ? '水泵故障' : !G.pumpOn ? '水泵停机' : G.rainOn ? '收集中 · 灌溉暂停' : G.irrigating ? '灌溉中' : G.irrigation ? '保留 30% 底水' : '待机';
      vals.co2 = G.co2.toFixed(1) + '<i>kg</i>';
      vals.useDay = '今日 ' + G.dayUse().toFixed(1) + ' kWh';
      vals.tankPct = Math.round(G.tankK * 100);
    }
    if (TH.active === 'safety') {
      const bad = HV.house.comps.filter(function (c) { return c.data.status !== 'ok'; }).length;
      vals.risk = bad;
      vals.onl = HV.house.comps.length;
      vals.evac = SAFE.blocked ? '无路' : SAFE.evacEstimate === null ? '—' :
        (SAFE.evacActual ?? SAFE.evacEstimate).toFixed(1) + '<i>s</i>';
      vals.evacLabel = SAFE.evacActual !== null ? '演练用时' : '预计用时';
      vals.callStatus = SAFE.callStatus;
      vals.drill = SAFE.scene ? SAFE.sceneName + ' · ' + Math.floor(SAFE.t) + ' s' : '未启动';
      HV.house.comps.forEach((c, i) => {
        const el = document.getElementById('compState' + i);
        if (!el) return;
        el.className = 'st ' + c.data.status;
        el.textContent = ({ ok: '正常', warn: '预警', bad: '异常' })[c.data.status];
      });
    }
    HV.ui.setVals(vals);
  }
  TH.UIsetVals = UIsetVals;

  TH.renderCharts = function () {
    if (TH.active === 'comfort' || TH.active === 'green') HV.ui.drawCharts();
  };

  function syncSimulation(state, changed) {
    const d = state.devices;
    const sunChanged = C.hour !== state.hour || G.rainOn !== d.rainOn || C.season !== d.season;
    Object.assign(C, state.environment, {
      hour: state.hour, season: d.season, winOpen: d.winOpen, flowOn: d.flowOn, shade: d.shade, opening: d.opening
    });
    Object.assign(G, state.energy, {
      pvOn: d.pvOn, batteryOn: d.batteryOn, rainOn: d.rainOn, irrigation: d.irrigation, eco: d.eco, rainRate: d.rainRate, pumpOn: d.pumpOn, pumpFault: d.pumpFault
    });
    Object.assign(S, {
      arm: d.arm, light: d.light, autoLight: d.autoLight, ac: d.ac, kelvin: d.kelvin,
      brightness: d.brightness, cur: d.cur, curtain: !d.shade, overrides: d.overrides,
      sceneName: S.sceneNamesRaw[d.cur], lightLevel: state.lights
    });
    if (changed) {
      C.setTempSeries();
      for (const k in TH._sunPaths) TH._sunPaths[k].material.opacity = k === d.season ? .55 : .12;
      applyComfort();
    }
    if (sunChanged) applySun(C.hour);
    applySmart();
    applyGreen();
    syncTimeInputs();
    if (TH.active === 'map') HV.roomMap.update();
    if (changed && TH._sunPath) {
      // 回放跨过开关节点时只改按钮状态，拖动时间轴期间不可替换整个 DOM。
      HV.ui.syncControls();
    }
    if (changed || !C.playing) {
      UIsetVals();
      TH.renderCharts();
    }
  }

  const aliases = { win: 'winOpen', flow: 'flowOn', pv: 'pvOn', rain: 'rainOn', battery: 'batteryOn',
    auto: 'autoLight', curtain: 'shade', irrigate: 'irrigation' };
  TH.toggle = function (key) {
    if (key === 'tank') {
      G.tankCut = !G.tankCut;
      applyGreen();
      if (TH.active === 'green') HV.goCam(G.tankCut ? 'underground' : 'harvest');
      HV.perf.invalidate();
      HV.ui.syncControls();
      return;
    }
    const k = aliases[key] || key;
    const patch: Record<string, any> = { [k]: !sim.state.devices[k] };
    if (key === 'light' && patch.light) {
      patch.autoLight = false;
      if (S.cur === 'away') Object.assign(patch, { cur: 'home' });
    }
    if (key === 'auto' && patch.autoLight) Object.assign(patch, { light: true, cur: 'home', overrides: {} });
    device(patch);
    if (key === 'rain' || key === 'irrigate') HV.ui.toast(C.playing ? '雨水系统已更新' : '播放或拖动时间轴，观察水量变化');
    if (S.arm && C.winOpen) HV.ui.toast('已布防，外窗开启');
  };
  TH.checked = key => key === 'tank' ? G.tankCut : key === 'curtain' ? !C.shade : sim.state.devices[aliases[key] || key];

  TH.smart.scene = function (name) {
    device({ cur: name, brightness: 1, overrides: {}, ...SCENE_DEV[name] });
    HV.ui.toast('场景已切换至' + S.sceneName);
  };

  TH.resetVisuals = function () {
    SAFE.reset();
    G.tankCut = false;
    sim.reset();
    HV.ui.renderPanel(true);
    HV.ui.buildDock();
  };

  TH.activate = function (name) {
    if (SAFE.scene && name !== 'safety') SAFE.reset();
    TH.active = name;
    HV.select(null);
    TH._compLabels.forEach(l => { l.on = name === 'safety'; });
    TH._sunPath.visible = TH._sunBall.visible = name === 'comfort';
    applyComfort();
    applyGreen();
    applySmart();
    UIsetVals();
  };

  /* ============================================================
     每帧
     ============================================================ */
  let t = 0, uiAcc = 0;
  TH.update = function (dt) {
    t += dt;
    uiAcc += dt;
    HV.ui.pulse(t);

    // 窗扇 / 门 / 遮阳 平滑
    const hs = HV.house;
    for (let i = 0; i < hs.windows.length; i++) {
      const w = hs.windows[i];
      if (w.target === undefined) continue;
      const value = w.kind === 'slide' ? w.panel.position.x : w.hinge.rotation.y;
      if (Math.abs(w.target - value) > .001) HV.perf.invalidate();
      if (w.kind === 'slide') {
        w.panel.position.x += (w.target - w.panel.position.x) * Math.min(1, dt * 4.5);
      } else {
        w.hinge.rotation.y += (w.target - w.hinge.rotation.y) * Math.min(1, dt * 4.5);
      }
    }
    for (let i = 0; i < hs.doors.length; i++) {
      const d = hs.doors[i];
      if (d.target === undefined) continue;
      if (Math.abs(d.target - d.hinge.rotation.y) > .001) HV.perf.invalidate();
      d.hinge.rotation.y += (d.target - d.hinge.rotation.y) * Math.min(1, dt * 4);
    }
    C.blinds.forEach(function (b) {
      const tg = C.shade ? 1 : 0;
      if (Math.abs(tg - b.k) > .001) HV.perf.invalidate();
      b.k += (tg - b.k) * Math.min(1, dt * 2.6);
      const shown = b.g.position.y > 3.6 ? HV.layers.f2 : b.g.position.z < 0 || !HV.layers.cut;
      if (shown && b.k > 0.005) { b.g.visible = true; b.g.scale.y = Math.max(0.001, b.k); }
      else b.g.visible = false;
    });
    // 室内灯平滑
    hs.lamps.forEach(function (L) {
      if (L.target === undefined) return;
      L.level = L.level === undefined ? L.target : L.level + (L.target - L.level) * Math.min(1, dt * 3.4);
      L.light.intensity = L.base * L.level;
      L.disc.material.emissiveIntensity = L.level * 1.6;
    });

    if (C.playing) sim.step(dt);
    if (C.flowOn) updateAir();
    // 布防标记
    if (TH._armGroup && TH._armGroup.visible) {
      const k = 0.6 + Math.sin(t * 4) * 0.4;
      TH._armGroup.children.forEach(function (m) { m.material.opacity = k; });
    }

    // 跌倒姿态：绕世界 X 轴向前倒地 / 扶起
    if (SAFE.scene === 'fall' && SAFE.elder?.root.visible) {
      SAFE.fallK += (SAFE.fallTarget - SAFE.fallK) * Math.min(1, dt * (SAFE.fallTarget ? 7 : 2.5));
      SAFE.elder.root.rotation.x = -Math.PI / 2 * SAFE.fallK;
      SAFE.elder.root.position.y = 0.02 + 0.12 * SAFE.fallK;
    }

    // 安全：计时与脉冲
    if (SAFE.scene) {
      SAFE.t += dt;
      if (SAFE.scene === 'fire' && !SAFE.doorClosed && SAFE.evacPerson.root.position.y < 3.15) {
        const i = HV.spatial.doors.findIndex(d => d.id === 'HVC011');
        if (HV.spatial.doors[i].open) {
          HV.spatial.toggleDoor(i);
          SAFE.addLog('演练人员已通过，楼梯间防火门自动回闭', 'ok');
        }
        SAFE.doorClosed = true;
      }
      if (SAFE.scene === 'fire' && !SAFE.fireOut) {
        const st = SAFE.t;
        const lvl = st < 8 ? 0.45 + 0.55 * st / 8 : st < 14 ? 1 : Math.max(0, 1 - (st - 14) / 6);
        A().fire.setLevel(lvl);
        if (lvl <= 0) {
          SAFE.fireOut = true;
          A().fire.stop();
          SAFE.setStatus(SAFE.detector, 'warn');
          SAFE.addLog('模拟火势结束，探测器待复位', 'ok');
        }
      }
      for (let i = SAFE.timers.length - 1; i >= 0; i--) {
        if (SAFE.t >= SAFE.timers[i].t) { SAFE.timers[i].f(); SAFE.timers.splice(i, 1); }
      }
      hs.comps.forEach(function (c) {
        if (c.data.status !== 'ok' && c.data.dot) {
          c.data.dot.material.emissiveIntensity = 1.2 + Math.sin(t * 6) * 1.0;
        }
      });
    }

    // 水量只在模拟时钟推进时积分，暂停时仍能观察流向。
    if (G.sprinkler && G.sprinkler.visible) {
      G.sprinkler.rotation.y += dt * 1.6;
    }

    // UI 数值节流刷新
    if (uiAcc > 0.7) {
      uiAcc = 0;
      if (TH.active !== 'overview' && TH.active !== 'map') UIsetVals();
      if (C.playing) TH.renderCharts();
      // 太阳球位置
      if (TH._sunBall) {
        TH._sunBall.position.copy(C.sunDir).multiplyScalar(46);
        TH._sunBall.material.opacity = C.sunAlt > 0 ? 1 : 0;
      }
    }
  };

  /* ============================================================
     初始化
     ============================================================ */
  TH.init = function () {
    const app = A();

    SAFE.elder = makeExtraPerson({ avatar: 'elder', h: 1.6, shirt: 0x8c7f6e, pants: 0x4a4e57, hair: 0xd9d9d9, female: true });
    buildBlinds();
    buildGreen();
    app.flows.set(G.flows,G);
    app.flows.hide();
    sim.subscribe(syncSimulation);

    // 布防标记：每樘门窗一个红色呼吸点
    TH._armGroup = new T.Group();
    TH._armGroup.visible = false;
    const armGeo = new T.SphereGeometry(0.09, 12, 8);
    HV.house.windows.concat(HV.house.doors).forEach(function (w) {
      const o = w.hinge || w.panel;
      if (!o) return;
      const m = new T.Mesh(armGeo, new T.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.9, depthTest: false }));
      o.getWorldPosition(m.position);
      m.renderOrder = 10;
      TH._armGroup.add(m);
    });
    app.scene.add(TH._armGroup);

    // 太阳轨迹：冬至 / 春秋分 / 夏至三条，当前季节高亮
    TH._sunPath = new T.Group();
    TH._sunPaths = {};
    const keep = C.season;
    Object.keys(SEASONS).forEach(function (k) {
      C.season = k;
      const di = dayInfo(), pts = [];
      for (let i = 0; i <= 48; i++) {
        const h = di.rise - 0.15 + i / 48 * (di.len + 0.3);
        pts.push(solar(h).dir.multiplyScalar(46));
      }
      const ln = new T.Line(new T.BufferGeometry().setFromPoints(pts),
        new T.LineDashedMaterial({ color: k === 'summer' ? 0xffc27a : k === 'winter' ? 0x9cc7ff : 0xffffff, dashSize: 1.2, gapSize: 1.2, transparent: true, opacity: k === keep ? 0.55 : 0.12 }));
      ln.computeLineDistances();
      TH._sunPaths[k] = ln;
      TH._sunPath.add(ln);
    });
    C.season = keep;
    TH._sunPath.visible = false;
    app.scene.add(TH._sunPath);
    TH._sunBall = new T.Mesh(new T.SphereGeometry(0.9, 16, 12), new T.MeshBasicMaterial({ color: 0xffe9b0, transparent: true, opacity: 0.95 }));
    TH._sunBall.visible = false;
    app.scene.add(TH._sunBall);

    // 标签：房间
    TH._roomLabels = [];
    const rooms = [
      ['客厅', -4.2, 1.2, 3.0], ['餐厅', -4.2, 1.2, -2.6], ['厨房', 3.9, 1.2, -3.2],
      ['卫生间', 4.3, 1.2, -0.5], ['卧室', 4.2, 1.2, 2.4], ['玄关', 0.2, 1.2, 4.0],
      ['书房', -3.9, 4.8, -2.0], ['次卧', -4.2, 4.8, 2.4], ['主卧', 4.2, 4.8, 1.6],
      ['主卫', 3.8, 4.8, -2.0], ['客厅上空', 0.4, 5.6, 3.2], ['阳台', 3.6, 4.9, 4.0]
    ];
    rooms.forEach(function (r) {
      const l = app.addLabel(r[0], new T.Vector3(r[1], r[2], r[3]), 'room');
      l.floor = (Number(r[2]) > 3.6) ? 2 : 1;
      TH._roomLabels.push(l);
    });
    // 适老化：一层卧室吸顶毫米波跌倒监测雷达（运行时补充的构件）
    (function () {
      const g = new T.Group();
      g.position.set(3.0, 3.36, 2.6);
      const body = new T.Mesh(new T.CylinderGeometry(0.09, 0.09, 0.04, 20), new T.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.5 }));
      g.add(body);
      const dot = new T.Mesh(new T.SphereGeometry(0.02, 10, 8), new T.MeshStandardMaterial({ color: 0x111111, emissive: 0x36ff9a, emissiveIntensity: 1.2 }));
      dot.position.y = -0.025;
      g.add(dot);
      const data = {
        type: 'sensor', name: '毫米波跌倒监测雷达 FD-01', status: 'ok', loc: '一层卧室',
        fn: '60GHz 毫米波非接触监测人体姿态、呼吸与心率；检测到跌倒且持续静止时自动语音询问，无应答即呼叫家属与社区医生。不使用摄像头，保护隐私。',
        maint: '每季度检查安装角度与供电；每年校准一次呼吸 / 心率测量。',
        dot: dot
      };
      g.userData.comp = data;
      g.traverse(function (o) { if (o.isMesh) o.userData.comp = data; });
      if (HV.house.groups && HV.house.groups.g1) HV.house.groups.g1.attach(g); else app.scene.add(g);
      HV.house.comps.push({ obj: g, data: data });
    })();
    HV.CAMS.fall = { p: [3.4, 6.6, 5.2], t: [2.5, 0.2, 2.4], fov: 52 };

    buildCallButton('CA-01', '一层卧室', [2.82, 1.14, .7], [2.48, 0, 1.16, 2.5], 0);
    buildCallButton('CA-02', '一层卫生间', [2.9, 1.14, .50], [3.26, 0, -.01, -.65], Math.PI);
    SAFE.callDevice = SAFE.calls[0].data;
    SAFE.callButton = SAFE.calls[0].obj;
    // 目标点沿视线延长到 3m 以外，以免环绕控制器把近景机位推到墙后。
    HV.CAMS.call = { p: [3.07, 1.49, 2.34], t: [2.27, .82, -.98], fov: 48 };
    HV.CAMS.callBath = { p: [2.59, 1.54, -1.38], t: [3.42, .87, 1.86], fov: 48 };
    HV.CAMS.storage = { p: [14, 3.72, 4.1], t: [6.5, 1.08, 1.5], fov: 48 };
    HV.CAMS.harvest = { p: [15.4, 7.4, 5.42], t: [7.5, 3.08, 1.5], fov: 66 };
    HV.CAMS.underground = { p: [12.48, 3.5, 3.74], t: [9.03, -1.46, 2.67], fov: 44 };

    const KEYLBL = ['SD-01', '可燃气体', '应急照明', '玻璃栏板', '智能门锁', '室外消火栓', '跌倒'];
    TH._compLabels = HV.house.comps.map(function (c) {
      const p = new T.Vector3();
      c.obj.getWorldPosition(p);
      p.y += c.data.type === 'hydrant' ? 1.12 : c.data.type === 'extinguisher' ? .74 :
        c.data.name.includes('烟感') ? -.2 : .32;
      const l = app.addLabel(c.data.name.replace(/（.*?）/g, ''), p, 'ok');
      l.data = c.data;
      l.key = KEYLBL.some(function (k) { return c.data.name.indexOf(k) >= 0; });
      l.check = function () {
        if (!c.obj.visible) return false;
        if (SAFE.scene === 'call') return c.data === SAFE.callDevice;
        if (SAFE.scene === 'fire') return c.data === SAFE.detector || c.data.type === 'light';
        return HV.themes.active === 'safety' && (l.key || c.data.status !== 'ok');
      };
      l.on = false;
      return l;
    });
    // 出口标签随候选路径切换。无通路时撤掉原出口提示。
    const exit = app.addLabel('集合点', [0, .85, 9.6], 'ok');
    exit.check = () => SAFE.scene === 'fire' && !SAFE.blocked && !!SAFE.emLight?.visible;
    for (const [text, point, side] of [['侧门出口', [-6.15, 1.7, 4], true], ['前门出口', [0, 1.7, 4.6], false]] as const) {
      const label = app.addLabel(text, point, 'ok');
      label.check = () => exit.check() && side === SAFE.sideExit;
    }
    // 火警标记
    TH._fireLabel = app.addLabel('厨房火警 · 已联动报警', new T.Vector3(4.6, 7.9, -3.1), 'bad');
    TH._fireLabel.check = function () { return SAFE.scene === 'fire' && !SAFE.fireOut; };
    TH._fireLabel.on = true;
    TH._roomLabels.forEach(function (l) {
      l.check = function () {
        if (TH.active === 'map' || SAFE.scene === 'fire' || SAFE.scene === 'call' || !HV.layers.labels) return false;
        if (!(HV.layers.cut || !HV.layers.f2)) return false;
        return l.floor === (HV.layers.f2 ? 2 : 1);
      };
    });
  };
})();
