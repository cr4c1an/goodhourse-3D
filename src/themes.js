/* ============================================================
   themes.js  —  安全 / 舒适 / 绿色 / 智慧 四大系统
   ============================================================ */
(function () {
  const T = THREE;
  const HV = (window.HV = window.HV || {});
  const M = HV.mat;
  const TH = (HV.themes = {});
  const A = function () { return HV.app; };

  TH.active = 'overview';

  /* ============================================================
     舒适：日照 / 通风
     ============================================================ */
  const SKY_KEYS = [
    { h: 0, top: 0x080f1d, mid: 0x0f1826, bot: 0x18212f, fog: 0x121a26, sun: 0x7a8fc0, pw: 0.15, star: 1, amb: 0.10, hemi: 0.20 },
    { h: 5, top: 0x203354, mid: 0x5b5a72, bot: 0xc08a6a, fog: 0x8a7f7a, sun: 0xffb07a, pw: 0.8, star: 0.5, amb: 0.14, hemi: 0.34 },
    { h: 7.5, top: 0x5488bb, mid: 0xa3bfd4, bot: 0xeeddc2, fog: 0xd6cfc0, sun: 0xffd7a8, pw: 1.0, star: 0, amb: 0.06, hemi: 0.32 },
    { h: 12, top: 0x3f83c6, mid: 0x8fbcdd, bot: 0xd3e2ec, fog: 0xc3d5e0, sun: 0xfff8ea, pw: 1.0, star: 0, amb: 0.05, hemi: 0.30 },
    { h: 16.5, top: 0x3f74a4, mid: 0x9db8cb, bot: 0xd9dbd2, fog: 0xc6cfd2, sun: 0xffe2c0, pw: 1.0, star: 0, amb: 0.05, hemi: 0.30 },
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

  const LAT_DEG = 39.9, LAT = LAT_DEG * Math.PI / 180;
  const SEASONS = {
    winter: { name: '冬至', date: '12 月 22 日', day: 356, tMean: -3, tAmp: 5 },
    equinox: { name: '春秋分', date: '3 月 21 日', day: 80, tMean: 14, tAmp: 6 },
    summer: { name: '夏至', date: '6 月 21 日', day: 172, tMean: 27, tAmp: 5 }
  };
  TH.SEASONS = SEASONS;
  TH.LAT_DEG = LAT_DEG;
  const OVERHANG_D = 0.9, WIN_H = 2.7;

  const C = {
    season: 'equinox',
    hour: 15.2,
    winOpen: false,
    shade: false,
    flowOn: false,
    temp: 24.6,
    hum: 52,
    lux: 860,
    co2: 620,
    playing: false,
    tempSeries: [],
    outSeries: [],
    sunDir: new T.Vector3(0, 1, 0),
    dayFactor: 1,
    blinds: [],
    setHour: function (h) {
      C.hour = Math.max(5, Math.min(21, h));
      applySun(C.hour);
      refreshComfort();
      G.recompute();
      syncTimeInputs();
      UIsetVals();
      if (TH.active === 'map') HV.roomMap.update();
      if (!C.playing) TH.renderCharts();
    },
    setTempSeries: function () {
      C.tempSeries.length = 0;
      C.outSeries.length = 0;
      for (let i = 0; i < 24; i++) {
        C.outSeries.push(outTemp(i));
        C.tempSeries.push(indoorTemp(i, sunFactor(i)));
      }
    }
  };
  TH.comfort = C;

  function fmt(h) {
    const hh = Math.floor(h), mm = Math.round((h - hh) * 60);
    return ('0' + hh).slice(-2) + ':' + ('0' + mm).slice(-2);
  }
  function declination() {
    return 23.44 * Math.PI / 180 * Math.sin(2 * Math.PI * (284 + SEASONS[C.season].day) / 365);
  }
  // 太阳位置：高度角 alt、方位角 az（自正南起算，向西为正）、场景方向（+x 东，+z 南）
  function solar(h) {
    const d = declination();
    const H = (h - 12) * 15 * Math.PI / 180;
    const sinAlt = Math.sin(LAT) * Math.sin(d) + Math.cos(LAT) * Math.cos(d) * Math.cos(H);
    const alt = Math.asin(Math.max(-1, Math.min(1, sinAlt)));
    const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(LAT) - Math.tan(d) * Math.cos(LAT));
    return {
      alt: alt, az: az,
      dir: new T.Vector3(-Math.sin(az) * Math.cos(alt), Math.sin(alt), Math.cos(az) * Math.cos(alt))
    };
  }
  function dayInfo() {
    const d = declination();
    const c = Math.max(-1, Math.min(1, -Math.tan(LAT) * Math.tan(d)));
    const half = Math.acos(c) * 180 / Math.PI / 15;
    return { rise: 12 - half, set: 12 + half, len: half * 2, noonAlt: 90 - LAT_DEG + d * 180 / Math.PI };
  }
  TH.solar = solar;
  TH.dayInfo = dayInfo;
  function dayOf(alt) {
    return Math.max(0, Math.min(1, (Math.sin(alt) - 0.02) / 0.45));
  }
  function sunFactor(h) {
    return dayOf(solar(h).alt);
  }
  // 南向窗直射：入射余弦 × 挑檐 / 阳台未遮挡比例
  function southSun(h) {
    const s = solar(h);
    if (s.alt <= 0) return { cos: 0, open: 0 };
    const cosI = Math.cos(s.alt) * Math.cos(s.az);
    if (cosI <= 0) return { cos: 0, open: 0 };
    const tanProfile = Math.tan(s.alt) / Math.cos(s.az);
    const open = Math.max(0, Math.min(1, 1 - tanProfile * OVERHANG_D / WIN_H));
    return { cos: cosI, open: open };
  }
  TH.southSun = southSun;
  function outTemp(h) {
    const se = SEASONS[C.season];
    return se.tMean + Math.sin((h - 9) / 24 * Math.PI * 2) * se.tAmp;
  }
  function indoorTemp(h, day) {
    const out = outTemp(h);
    const ss = southSun(h);
    const direct = ss.cos * ss.open * (C.shade ? 0.58 : 1);
    let t = 22 + (out - 21) * 0.3 + day * 0.8 + direct * 3.5;
    if (C.winOpen) t += (out - t) * 0.35;
    if (S.ac && t > 26) t = 26 + (t - 26) * 0.25;
    if (S.ac && t < 20) t = 20 - (20 - t) * 0.25;
    return t;
  }
  TH.setSeason = function (key) {
    if (!SEASONS[key] || key === C.season) return;
    C.season = key;
    C.setTempSeries();
    if (TH._sunPaths) for (const k in TH._sunPaths) TH._sunPaths[k].material.opacity = k === key ? 0.55 : 0.12;
    C.setHour(C.hour);
    HV.ui.renderPanel(true);
    HV.ui.buildDock();
    const di = dayInfo(), se = SEASONS[key];
    HV.ui.toast(se.name + '（' + se.date + '）：正午高度角 ' + di.noonAlt.toFixed(1) + '°，日照 ' + di.len.toFixed(1) + ' h');
  };
  function refreshComfort() {
    C.temp = indoorTemp(C.hour, C.dayFactor);
    C.hum = 46 + (C.winOpen ? 6 : 0) - (S.ac ? 4 : 0);
    const sunLux = Math.max(0, C.dayFactor) * (C.shade ? 380 : 900);
    C.lux = 60 + sunLux + (1 - C.dayFactor) * 120;
  }
  function co2Target() {
    return C.winOpen ? 460 : (S.ac ? 640 : 980);
  }
  function syncTimeInputs() {
    ['timeSlider', 'dockTime'].forEach(function (id) {
      const el = document.getElementById(id);
      if (el && document.activeElement !== el) el.value = C.hour;
    });
    const tx = document.getElementById('dockTimeTxt');
    if (tx) tx.textContent = fmt(C.hour);
    const st = document.getElementById('sunText');
    if (st) st.textContent = fmt(C.hour) + ' · ' + dirName(C.hour);
  }
  TH.playDay = function () {
    C.playing = !C.playing;
    if (C.playing && C.hour >= 20.9) C.setHour(5);
    HV.ui.buildDock();
    HV.ui.toast(C.playing ? '开始播放一天（05:00–21:00）' : '已暂停');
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

    const day = dayOf(so.alt);
    C.dayFactor = day;

    app.sun.position.copy(dir).multiplyScalar(46);
    app.sun.position.y = Math.max(2, app.sun.position.y);
    app.sun.target.position.set(0, 0, 0);
    app.sun.intensity = 0.15 + day * 2.75;
    const sk = skyAt(skyHour(h));
    app.sun.color.copy(sk.sun);

    app.skyUniforms.topColor.value.copy(sk.top);
    app.skyUniforms.midColor.value.copy(sk.mid);
    app.skyUniforms.botColor.value.copy(sk.bot);
    app.skyUniforms.sunDir.value.copy(dir);
    app.skyUniforms.sunColor.value.copy(sk.sun);
    app.skyUniforms.sunPower.value = sk.pw;

    app.scene.fog.color.copy(sk.fog);
    app.hemi.intensity = sk.hemi;
    app.ambient.intensity = sk.amb;
    app.stars.material.opacity = sk.star * 0.9;
    app.renderer.setClearColor(sk.fog, 1);

    HV.lighting.update(day);
    HV.perf.invalidate();

    // 室内灯随日照强度自动开关
    const need = 1 - day;
    if (TH.active !== 'smart' || !TH.smartManual) {
      TH.setInterior(need);
    }
  }
  TH.applySun = applySun;

  TH.setInterior = function (k) {
    const hs = HV.house;
    for (let i = 0; i < hs.lamps.length; i++) {
      const L = hs.lamps[i];
      const target = Math.max(0, Math.min(1, k * 1.15)) * (L.room === 'bath1' || L.room === 'bath2' ? 0.8 : 1);
      L.level = target;
      L.light.intensity = L.base * target;
      L.disc.material.emissiveIntensity = 0.15 + target * 1.4;
    }
  };

  /* 遮阳帘 */
  function buildBlinds() {
    const mk = function (w, h, x, y, z) {
      const g = new T.Group();
      g.position.set(x, y, z);
      const mesh = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({
        color: 0xd9cdb6, roughness: 0.95, transparent: true, opacity: 0.92, side: T.DoubleSide
      }));
      mesh.castShadow = true;
      mesh.position.y = -h / 2;
      g.add(mesh);
      const bar = new T.Mesh(new T.BoxGeometry(w, 0.05, 0.05), M.metal);
      bar.position.y = -h;
      g.add(bar);
      g.scale.y = 0.001;
      g.visible = false;
      A().scene.add(g);
      return { g: g, k: 0 };
    };
    C.blinds.push(mk(3.42, 2.72, 3.9, 3.28, 4.42));
    C.blinds.push(mk(3.3, 3.1, 3.9, 6.9, 2.88));
    C.blinds.push(mk(0.9, 2.9, 0.71, 6.84, 4.30));
    C.blinds.push(mk(2.5, 2.15, -4.28, 6.70, 4.83));
  }

  /* 通风曲线 */
  const AIR = [
    [[4.9, 1.6, 5.6], [4.4, 1.55, 3.4], [2.6, 1.6, 1.2], [0.6, 1.5, -1.0], [-1.4, 1.4, -3.0], [-2.6, 1.35, -4.6]],
    [[0.2, 4.3, 5.4], [0.4, 4.2, 3.4], [0.2, 4.4, 1.2], [0.4, 4.2, -1.6], [0.6, 4.3, -4.6]],
    [[5.4, 1.4, -1.6], [4.0, 1.4, -2.6], [2.0, 1.4, -3.6], [-1.0, 1.4, -4.2]]
  ];

  function applyComfort() {
    // 窗扇：推拉门滑移 / 平开窗绕铰链内开
    const hs = HV.house;
    for (let i = 0; i < hs.windows.length; i++) {
      const w = hs.windows[i];
      const open = C.winOpen || w.forceOpen;
      if (w.kind === 'slide') w.target = open ? w.base + w.delta : w.base;
      else w.target = open ? w.sign * 0.88 : 0;
    }
    // 遮阳
    C.blinds.forEach(function (b) {
      b.g.visible = C.shade || b.k > 0.01;
    });
    A().airflow.set(C.flowOn && C.winOpen ? AIR : null);
  }

  /* ============================================================
     绿色
     ============================================================ */
  const PV_KWP = 8.25, PV_PR = 0.8, GRID_EF = 0.5703;
  const USE_BASE = [6.2, 1.8, 3.1, 2.2, 0.9];
  const LOAD_SHAPE = [0.45, 0.4, 0.38, 0.38, 0.4, 0.5, 0.75, 0.95, 0.7, 0.55, 0.55, 0.65,
    0.8, 0.7, 0.6, 0.6, 0.7, 0.95, 1.25, 1.35, 1.3, 1.1, 0.85, 0.6];
  const LOAD_SUM = LOAD_SHAPE.reduce(function (a, b) { return a + b; }, 0);
  const G = {
    pvOn: true,
    rainOn: false,
    eco: true,
    irrigating: false,
    rainFrom: Infinity,
    rainTo: Infinity,
    gen: 0,
    use: 0,
    pvNow: 0,
    water: 0.42,
    co2: 0,
    tankK: 0.62,
    breakdown: function () {
      return G.eco ? [6.2 * 0.82, 1.8 * 0.9, 3.1, 2.2, 0.9 * 0.5] : USE_BASE.slice();
    },
    dayUse: function () {
      return G.breakdown().reduce(function (a, b) { return a + b; }, 0);
    },
    pvPower: function (h) {
      if (!G.pvOn) return 0;
      const alt = solar(h).alt;
      if (alt <= 0.02) return 0;
      const sa = Math.sin(alt);
      const dni = 1.353 * Math.pow(0.7, Math.pow(1 / sa, 0.678));
      const ghi = dni * sa;
      const wet = h >= G.rainFrom && h < G.rainTo;
      return PV_KWP * PV_PR * ghi * (wet ? 0.25 : 1);
    },
    loadPower: function (h) {
      return G.dayUse() * LOAD_SHAPE[Math.floor(h) % 24] / LOAD_SUM;
    },
    series: function () {
      const pv = [], load = [];
      for (let i = 0; i < 24; i++) { pv.push(G.pvPower(i)); load.push(G.loadPower(i)); }
      return { pv: pv, load: load };
    },
    recompute: function () {
      let gen = 0, use = 0;
      for (let h = 0; h < C.hour; h += 0.05) {
        const st = Math.min(0.05, C.hour - h);
        gen += G.pvPower(h + st / 2) * st;
        use += G.loadPower(h + st / 2) * st;
      }
      G.gen = gen;
      G.use = use;
      G.pvNow = G.pvPower(C.hour);
      G.co2 = gen * GRID_EF;
    }
  };
  TH.green = G;

  function buildGreen() {
    const app = A();
    // 逆变器 & 储能
    const inv = new T.Group();
    inv.position.set(5.92, 1.9, 2.4);
    app.scene.add(inv);
    U_box(inv, 0.1, 0.62, 0.44, M.metalLight, 0, 0, 0);
    U_box(inv, 0.02, 0.16, 0.2, M.emissive(0x2fd6a0, 1.2), 0.06, 0.12, 0);
    G.inverter = inv;

    // 雨水箱（地面）
    const tank = new T.Group();
    tank.position.set(7.9, HV.house.size.GY, 3.4);
    app.scene.add(tank);
    const body = new T.Mesh(new T.CylinderGeometry(0.62, 0.62, 1.5, 18), new T.MeshStandardMaterial({ color: 0x8d8f8a, roughness: 0.55, metalness: 0.35 }));
    body.position.y = 0.75;
    body.castShadow = true;
    tank.add(body);
    const water = new T.Mesh(new T.CylinderGeometry(0.56, 0.56, 1.4, 18), new T.MeshStandardMaterial({ color: 0x4aa8c8, roughness: 0.25, transparent: true, opacity: 0.75 }));
    water.position.y = 0.78;
    tank.add(water);
    G.tankMesh = water;
    G.tank = tank;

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
    G.spray = new T.Points(dg, new T.PointsMaterial({ color: 0x8fd4ff, size: 0.07, transparent: true, opacity: 0.8, depthWrite: false }));
    G.sprinkler.add(G.spray);
    G.sprinkler.visible = false;
    app.scene.add(G.sprinkler);

    // 能量流
    G.flows = [
      { color: 0xffcc4d, points: [[4.2, 7.72, -1.2], [5.55, 7.66, 0.2], [6.16, 7.3, 1.2], [6.2, 4.4, 1.9], [6.18, 2.4, 2.4]] },
      { color: 0x39e6b4, points: [[6.18, 2.2, 2.4], [6.9, 2.0, 2.8], [7.5, 1.1, 3.1], [7.85, 0.55, 3.4]] }
    ];
    // 雨水管流
    G.rainFlow = { color: 0x6cc8ff, points: [[5.85, 7.0, 4.2], [5.85, 0.2, 4.2], [6.6, -0.2, 4.0], [7.4, -0.3, 3.8], [7.9, -0.1, 3.4]] };
  }
  function U_box(parent, w, h, d, mat, x, y, z) {
    return HV.util.box({ w: w, h: h, d: d, mat: mat, x: x, y: y, z: z, parent: parent });
  }

  function applyGreen() {
    const app = A();
    HV.perf.invalidate();
    HV.house.devices.pv.visible = G.pvOn && TH.active === 'green';
    app.rain.set(G.rainOn);
    if (G.pvOn && TH.active === 'green') app.flows.set(G.flows);
    else app.flows.hide();
    G.tank.visible = G.rainOn || (TH.active === 'green' && G.tankK > 0.02);
    G.inverter.visible = G.pvOn;
    G.sprinkler.visible = G.irrigating;
    G.recompute();
    UIsetVals();
  }

  /* ============================================================
     智慧
     ============================================================ */
  const S = {
    cur: 'home',
    sceneName: '回家',
    sceneNamesRaw: { home: '回家', away: '离家', movie: '影音', sleep: '睡眠', guest: '会客' },
    light: true,
    ac: true,
    curtain: true,
    arm: false,
    curtainOpen: true,
    manual: false,
    lightLevel: {},
    set: function (k, v) { S[k] = v; applySmart(); }
  };
  TH.smart = S;

  function applySmart() {
    const hs = HV.house;
    // 灯光
    const map = {
      home: { living: 0.85, dining: 0.7, kitchen: 0.6, bed1: 0.3, bath1: 0.4, hall: 0.6, study: 0.4, bed2: 0.3, bed3: 0.3, bath2: 0.3, void: 0.6, corridor: 0.5 },
      away: {},
      movie: { living: 0.18, void: 0.12, hall: 0.2 },
      sleep: { bed2: 0.1, bed3: 0.12, corridor: 0.15 },
      guest: { living: 1.0, dining: 0.9, kitchen: 0.7, hall: 0.8, void: 0.9, bed3: 0.2 }
    };
    S.lightLevel = map[S.cur] || map.home;
    if (!S.light) S.lightLevel = {};
    hs.lamps.forEach(function (L) {
      const k = S.lightLevel[L.room] || 0;
      L.target = k;
    });
    // 窗帘 / 遮阳
    C.shade = !S.curtain;
    C.blinds.forEach(function (b) { b.g.visible = C.shade || b.k > 0.01; });
    if (TH._armGroup) TH._armGroup.visible = S.arm && TH.active === 'smart';
    // 入户门
    const open = S.enter === true;
    hs.doors.forEach(function (d) {
      d.target = open ? d.sign * 1.05 : 0;
    });
    refreshComfort();
    C.setTempSeries();
    UIsetVals();
  }

  const SCENE_DEV = {
    home: { light: true, ac: true, curtain: true, arm: false },
    away: { light: false, ac: false, curtain: false, arm: true },
    movie: { light: true, ac: true, curtain: false, arm: false },
    sleep: { light: true, ac: true, curtain: false, arm: true },
    guest: { light: true, ac: true, curtain: true, arm: false }
  };

  function closeForArm() {
    if (!C.winOpen) return false;
    C.winOpen = false;
    C.flowOn = false;
    applyComfort();
    return true;
  }

  /* ============================================================
     安全
     ============================================================ */
  const SAFE = {
    scene: null,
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
      // GLB 精修模式没有构件语义表，find() 会返回空 → 直接跳过，不中断演练
      if (!data) return;
      data.status = st;
      if (data.dot && data.dot.material && data.dot.material.emissive) {
        data.dot.material.emissive.setHex(st === 'bad' ? 0xff3b30 : st === 'warn' ? 0xffb020 : 0x36ff9a);
      }
    },
    reset: function () {
      HV.house.comps.forEach(function (c) { SAFE.setStatus(c.data, 'ok'); });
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
      if (SAFE.powerCut) {
        SAFE.powerCut = false;
        HV.house.lamps.forEach(function (L) { L.target = undefined; });
        if (TH.active === 'smart') applySmart(); else applySun(C.hour);
      }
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
      SAFE.scene = kind;
      SAFE.log = [];
      const comps = HV.house.comps;
      const find = function (kw) {
        for (let i = 0; i < comps.length; i++) if (comps[i].data.name.indexOf(kw) >= 0) return comps[i].data;
        return null;
      };
      if (kind === 'fire') {
        SAFE.sceneName = '火灾疏散演练';
        const smoke = find('烟感');
        const gas = find('可燃气体');
        SAFE.setStatus(smoke, 'bad');
        SAFE.setStatus(gas, 'warn');
        A().fire.start(4.6, 0.9, -3.1, [6.35, 2.05, -3.0]);
        HV.layers.cut = true; HV.layers.roof = true; HV.layers.f2 = true;
        HV.applyLayers();
        HV.house.doors.forEach(function (d) { d.target = d.sign * 1.05; });
        HV.goCam('drill');
        SAFE.evacPerson = SAFE.evacPerson || makeEvacPerson();
        SAFE.evacPerson.root.visible = true;
        SAFE.evacPerson.stop();
        SAFE.evacPerson.place(4.4, 3.6, 1.0, -Math.PI / 2);
        SAFE.timers = [
          { t: 0.2, f: function () { SAFE.addLog('厨房烟感触发，烟雾浓度 3.2%obs/m', 'warn'); } },
          { t: 1.2, f: function () { SAFE.addLog('联动：燃气电磁阀关闭，排风开启', 'ok'); } },
          { t: 2.2, f: function () {
            SAFE.addLog('声光报警启动，应急照明点亮', 'bad');
            SAFE.emergencyOn();
            A().evac.show(EVAC_PATH);
            HV.layers.labels = true;
          } },
          { t: 3.2, f: function () {
            SAFE.addLog('疏散路径生成：二层主卧 → 楼梯 → 入户门 → 集合点', 'ok');
            const t0 = SAFE.t;
            SAFE.evacPerson.walkTo(EVAC_PATH, EVAC_SPEED, function () {
              SAFE.evacActual = SAFE.t;
              SAFE.addLog('人员已撤离至安全集合点，步行 ' + Math.round(SAFE.t - t0) + 's，自报警起 ' + Math.round(SAFE.t) + 's', 'ok');
            });
          } },
          { t: 8, f: function () {
            SAFE.cutPower();
            SAFE.addLog('切断厨房及照明回路，仅保留应急照明；乙级防火门 FM1021 保持关闭', 'warn');
          } },
          { t: 14, f: function () { SAFE.addLog('使用手提式干粉灭火器 MFZ/ABC4 扑救，火势减弱', 'ok'); } }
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
        if (valve && valve.extra) valve.extra.rotation.z = Math.PI / 2;
        const kitchenWins = HV.house.windows.filter(function (w) {
          const o = w.hinge || w.panel;
          if (!o) return false;
          const p = new T.Vector3();
          o.getWorldPosition(p);
          return p.x > 1.7 && p.z < -1.4 && p.y < 3.6;
        });
        SAFE.timers = [
          { t: 0.2, f: function () { SAFE.addLog('厨房可燃气体浓度 0.42%VOL，超过报警阈值', 'bad'); } },
          { t: 1.0, f: function () { SAFE.addLog('联动关闭燃气紧急切断阀（1.0s 内完成）', 'ok'); } },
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
        SAFE.elder = SAFE.elder || makeExtraPerson({ h: 1.6, shirt: 0x8c7f6e, pants: 0x4a4e57, hair: 0xd9d9d9, female: true });
        SAFE.helper = SAFE.helper || makeExtraPerson({ h: 1.74, shirt: 0x2f6fb0, pants: 0x2c333d });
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
        SAFE.timers = [
          { t: 0.2, f: function () { SAFE.addLog('住户按下玄关一键呼叫按钮', 'warn'); } },
          { t: 1.0, f: function () { SAFE.addLog('已接通社区服务中心，位置：A 区 12 号', 'ok'); } },
          { t: 2.0, f: function () { SAFE.addLog('同步推送至家属手机，开启双向语音', 'ok'); } }
        ];
        HV.ui.toast('已发起一键呼叫（模拟）');
      }
      HV.ui.renderPanel();
      HV.ui.buildDock();
    }
  };
  TH.safety = SAFE;

  const EVAC_SPEED = 1.35, EVAC_DELAY = 3.2;
  const EVAC_PATH = [
    [4.4, 3.6, 1.0], [2.2, 3.6, 1.3], [0.4, 3.6, 1.35], [-0.2, 3.6, 1.15],
    [-0.64, 3.55, 0.8], [-0.64, 1.85, -1.3], [-0.64, 1.80, -1.9],
    [0.3, 1.80, -1.85], [0.64, 1.75, -1.1], [0.64, 0.05, 0.85],
    [0.45, 0.0, 2.4], [0.05, 0.0, 3.9], [-0.2, -0.1, 4.9], [-0.2, -0.45, 6.2], [-0.2, -0.45, 9.6]
  ];

  const EVAC_EST = (function () {
    let L = 0;
    for (let i = 1; i < EVAC_PATH.length; i++) {
      const a = EVAC_PATH[i - 1], b = EVAC_PATH[i];
      L += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    }
    return EVAC_DELAY + L / EVAC_SPEED;
  })();

  // 跌倒演练：老人自床尾走向卧室门，在地毯边缘向前跌倒；救援人员自入户门进入
  const FALL_WALK = [[2.6, 0.02, 4.15], [2.55, 0.02, 3.3]];
  const HELP_PATH = [
    [-0.2, -0.45, 9.6], [-0.2, -0.45, 6.2], [-0.2, -0.1, 4.9], [0.05, 0.0, 3.9],
    [0.6, 0.0, 2.4], [1.2, 0.0, 1.45], [2.25, 0.0, 1.45], [2.1, 0.0, 2.2]
  ];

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
        HV.house.doors.forEach(function (d) { d.target = d.sign * 1.05; });
        const hp = SAFE.helper;
        hp.stop();
        hp.root.visible = true;
        hp.walkTo(HELP_PATH, 1.5, function () {
          const last = HELP_PATH[HELP_PATH.length - 1];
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

  function makeEvacPerson() {
    const p = HV.createPerson({ h: 1.7, shirt: 0xcfd3d6, pants: 0x37414d, female: false });
    p.isDrill = true;
    p.root.visible = false;
    A().scene.add(p.root);
    A().people.push(p);
    return p;
  }

  /* ============================================================
     通用
     ============================================================ */
  function UIsetVals() {
    const vals = {};
    if (TH.active === 'comfort' || TH.active === 'smart') {
      vals.temp = C.temp.toFixed(1) + '<i>°C</i>';
      vals.hum = Math.round(C.hum) + '<i>%</i>';
      vals.lux = Math.round(C.lux) + '<i>lx</i>';
      vals.sunText = fmt(C.hour) + ' · ' + dirName(C.hour);
      const di = dayInfo(), se = SEASONS[C.season];
      vals.seasonInfo = '北京 ' + LAT_DEG + '°N · ' + se.name + '（' + se.date + '） · 日出 ' + fmt(di.rise) + ' · 日落 ' + fmt(di.set) + ' · 日照 ' + di.len.toFixed(1) + ' h';
      const ss = southSun(C.hour);
      vals.southSun = ss.cos > 0 ? Math.round(ss.open * 100) + '%' : '—';
      vals.outT = outTemp(C.hour).toFixed(1);
      vals.temp2 = C.temp.toFixed(1);
      vals.hum2 = Math.round(C.hum);
      vals.co2v = Math.round(C.co2);
      if (TH.active === 'smart') vals.pm = HV.roomData.averagePM(C, S.ac);
    }
    if (TH.active === 'green') {
      vals.pv = G.gen.toFixed(1) + '<i>kWh</i>';
      vals.pv2 = G.gen.toFixed(1);
      vals.pvNow = G.pvNow.toFixed(2);
      vals.water = G.water.toFixed(2) + '<i>t</i>';
      vals.co2 = G.co2.toFixed(1) + '<i>kg</i>';
      vals.useDay = '今日 ' + G.dayUse().toFixed(1) + ' kWh';
      vals.tankPct = Math.round(G.tankK * 100);
    }
    if (TH.active === 'safety') {
      const bad = HV.house.comps.filter(function (c) { return c.data.status !== 'ok'; }).length;
      vals.risk = bad;
      vals.onl = HV.house.comps.length;
      vals.evac = Math.round(SAFE.evacActual !== null ? SAFE.evacActual : EVAC_EST) + '<i>s</i>';
    }
    HV.ui.setVals(vals);
  }
  TH.UIsetVals = UIsetVals;

  TH.renderCharts = function () {
    if (TH.active === 'comfort' || TH.active === 'green') HV.ui.drawCharts();
  };

  TH.toggle = function (key) {
    if (key === 'win') {
      C.winOpen = !C.winOpen;
      if (!C.winOpen) C.flowOn = false;
      applyComfort();
      if (C.winOpen && S.arm) HV.ui.toast('注意：安防布防中开窗，门窗磁将报警');
      refreshComfort(); C.setTempSeries();
      HV.ui.renderPanel(true); HV.ui.buildDock();
      HV.ui.toast(C.winOpen ? '窗扇已开启，观察穿堂气流' : '窗扇已关闭');
    } else if (key === 'shade') {
      C.shade = !C.shade;
      S.curtain = !C.shade;
      applyComfort();
      refreshComfort(); C.setTempSeries();
      HV.ui.renderPanel(true); HV.ui.buildDock();
      HV.ui.toast(C.shade ? '电动遮阳帘已放下' : '电动遮阳帘已收起');
    } else if (key === 'flow') {
      C.flowOn = !C.flowOn;
      if (C.flowOn && !C.winOpen) { C.winOpen = true; HV.ui.toast('已自动开窗以显示气流'); }
      applyComfort();
      refreshComfort(); C.setTempSeries();
      HV.ui.renderPanel(true); HV.ui.buildDock();
    } else if (key === 'pv') {
      G.pvOn = !G.pvOn; applyGreen();
      HV.ui.renderPanel(true); HV.ui.buildDock();
      HV.ui.toast(G.pvOn ? '光伏系统并网运行' : '光伏系统已停用');
    } else if (key === 'rain') {
      G.rainOn = !G.rainOn;
      if (G.rainOn) { G.irrigating = false; G.rainFrom = C.hour; G.rainTo = Infinity; }
      else G.rainTo = Math.max(C.hour, G.rainFrom);
      applyGreen();
      HV.ui.renderPanel(true); HV.ui.buildDock();
      HV.ui.toast(G.rainOn ? '降雨开始：屋面雨水收集中，光伏出力降至约 25%' : '雨停：水箱余水将用于花园灌溉');
    } else if (key === 'eco') {
      G.eco = !G.eco; applyGreen();
      HV.ui.renderPanel(true); HV.ui.buildDock();
      HV.ui.toast(G.eco ? '节能运行：空调 26℃、待机功耗降低，今日用电 ' + G.dayUse().toFixed(1) + ' kWh' : '节能运行已关闭，今日用电 ' + G.dayUse().toFixed(1) + ' kWh');
    } else if (key === 'light') {
      S.light = !S.light; applySmart(); HV.ui.renderPanel(true); HV.ui.buildDock();
    } else if (key === 'ac') {
      S.ac = !S.ac; refreshComfort(); C.setTempSeries();
      HV.ui.renderPanel(true); HV.ui.buildDock();
      HV.ui.toast(S.ac ? '空调新风已开启：26℃ · 新风 60m³/h' : '空调新风已关闭，CO₂ 将逐渐升高');
    } else if (key === 'curtain') {
      S.curtain = !S.curtain; applySmart(); applyComfort();
      HV.ui.renderPanel(true); HV.ui.buildDock();
    } else if (key === 'arm') {
      S.arm = !S.arm;
      const closed = S.arm && closeForArm();
      applySmart();
      HV.ui.renderPanel(true); HV.ui.buildDock();
      HV.ui.toast(S.arm ? (closed ? '安防已布防（已自动关闭外窗）' : '安防已布防：门窗磁 + 红外已启用') : '安防已撤防');
    }
  };

  TH.smart.scene = function (name) {
    S.cur = name;
    S.enter = (name === 'home' || name === 'guest');
    // 场景时段：影音 / 睡眠 切换至傍晚，增强氛围
    const hh = (name === 'movie' || name === 'sleep') ? Math.min(21, dayInfo().set + 1) : 15.2;
    if (Math.abs(C.hour - hh) > 0.01) C.setHour(hh);
    S.sceneName = S.sceneNamesRaw[name] || '日常';
    TH.smartManual = true;
    const dev = SCENE_DEV[name] || SCENE_DEV.home;
    S.light = dev.light; S.ac = dev.ac; S.curtain = dev.curtain; S.arm = dev.arm;
    if (S.arm) closeForArm();
    applySmart();
    refreshComfort(); C.setTempSeries();
    HV.ui.renderPanel(true);
    HV.ui.buildDock();
    HV.ui.toast('场景已切换：' + S.sceneName);
    if (name === 'movie') { HV.goCam('living'); HV.layers.f2 = true; HV.applyLayers(); }
    if (name === 'away') { HV.goCam('front'); }
  };

  TH.resetVisuals = function () {
    const app = A();
    SAFE.reset();
    SAFE.scene = null;
    SAFE.log = [];
    G.rainOn = false;
    G.rainFrom = G.rainTo = Infinity;
    app.rain.set(false);
    app.flows.hide();
    app.evac.hide();
    C.winOpen = false;
    C.shade = false;
    C.flowOn = false;
    app.airflow.hide();
    HV.house.doors.forEach(function (d) { d.target = 0; });
    HV.layers.cut = false;
    HV.layers.roof = true;
    HV.layers.f2 = true;
    HV.applyLayers();
    applyComfort();
    applyGreen();
  };

  TH.activate = function (name) {
    const last = TH.active;
    TH.active = name;
    const app = A();
    if (HV.select) HV.select(null);
    const sameEnvironment = (name === 'map' && last === 'comfort') || (last === 'map' && name === 'comfort');
    if (!sameEnvironment && (SAFE.scene || G.rainOn || C.winOpen || HV.layers.cut)) {
      TH.resetVisuals();
      if (HV.ui && HV.ui.buildDock) HV.ui.buildDock();
    }
    // 标签
    if (TH._compLabels) {
      TH._compLabels.forEach(function (l) { l.on = (name === 'safety'); });
    }
    if (TH._roomLabels) {
      TH._roomLabels.forEach(function (l) { l.on = true; });
    }
    if (name === 'comfort') {
      applySun(C.hour);
      applyComfort();
      if (TH._sunPath) TH._sunPath.visible = true;
      if (TH._sunBall) TH._sunBall.visible = true;
    } else {
      if (TH._sunPath) TH._sunPath.visible = false;
      if (TH._sunBall) TH._sunBall.visible = false;
      if (name !== 'smart') {
        C.flowOn = false;
        app.airflow.hide();
      }
    }
    if (name !== 'comfort' && name !== 'green' && name !== 'map') C.playing = false;
    if (name !== 'green') { G.irrigating = false; if (G.sprinkler) G.sprinkler.visible = false; }
    if (name === 'green') {
      applyGreen();
      if (G.pvOn) app.flows.set(G.flows); else app.flows.hide();
    } else {
      if (name !== 'smart') app.flows.hide();
    }
    if (name === 'smart') {
      TH.smartManual = true;
      applySmart();
    } else {
      if (TH._armGroup) TH._armGroup.visible = false;
      TH.smartManual = false;
      HV.house.lamps.forEach(function (L) { L.target = undefined; });
      HV.house.doors.forEach(function (d) { d.target = 0; });
      if (name === 'overview' || name === 'safety' || name === 'green') {
        // 恢复窗和门
        C.winOpen = false; applyComfort();
        HV.house.doors.forEach(function (d) { d.target = 0; });
      }
      applySun(C.hour);
    }
    if (name === 'safety' && SAFE.scene === 'fire') {
      app.evac.show(EVAC_PATH);
      if (SAFE.evacPerson) SAFE.evacPerson.root.visible = true;
    } else if (name !== 'safety') {
      app.evac.hide();
      if (SAFE.evacPerson && SAFE.scene !== 'fire') SAFE.evacPerson.root.visible = false;
    }
    refreshComfort();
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
      if (b.k > 0.005) { b.g.visible = true; b.g.scale.y = Math.max(0.001, b.k); }
      else b.g.visible = false;
    });
    // 室内灯平滑
    hs.lamps.forEach(function (L) {
      if (L.target === undefined) return;
      L.level = L.level === undefined ? L.target : L.level + (L.target - L.level) * Math.min(1, dt * 3.4);
      L.light.intensity = L.base * L.level;
      L.disc.material.emissiveIntensity = 0.1 + L.level * 1.5;
    });

    // 播放一天
    if (C.playing) {
      const nh = C.hour + dt * 0.5;
      if (nh >= 21) { C.playing = false; C.setHour(21); HV.ui.buildDock(); }
      else C.setHour(nh);
    }
    // CO2 随通风状态缓慢变化
    C.co2 += (co2Target() - C.co2) * Math.min(1, dt * 0.08);
    // 布防标记
    if (TH._armGroup && TH._armGroup.visible) {
      const k = 0.6 + Math.sin(t * 4) * 0.4;
      TH._armGroup.children.forEach(function (m) { m.material.opacity = k; });
    }

    // 跌倒姿态：绕世界 X 轴向前倒地 / 扶起
    if (SAFE.elder && SAFE.elder.root.visible) {
      SAFE.fallK += (SAFE.fallTarget - SAFE.fallK) * Math.min(1, dt * (SAFE.fallTarget ? 7 : 2.5));
      SAFE.elder.root.rotation.x = -Math.PI / 2 * SAFE.fallK;
      SAFE.elder.root.position.y = 0.02 + 0.12 * SAFE.fallK;
    }

    // 安全：计时与脉冲
    if (SAFE.scene) {
      SAFE.t += dt;
      if (SAFE.scene === 'fire' && !SAFE.fireOut) {
        const st = SAFE.t;
        const lvl = st < 8 ? 0.45 + 0.55 * st / 8 : st < 14 ? 1 : Math.max(0, 1 - (st - 14) / 6);
        A().fire.setLevel(lvl);
        if (lvl <= 0) {
          SAFE.fireOut = true;
          A().fire.stop();
          const sd = HV.house.comps.filter(function (c) { return c.data.name.indexOf('烟感') >= 0; })[0];
          if (sd) SAFE.setStatus(sd.data, 'warn');
          SAFE.addLog('明火熄灭，烟感待复位；请联系物业检查燃气与电气线路', 'ok');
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

    // 绿色：降雨蓄水 / 雨停后用水箱余水灌溉（保留 30% 应急水量）
    if (G.rainOn) {
      G.tankK = Math.min(1, G.tankK + dt * 0.02);
    } else if (TH.active === 'green' && G.tankK > 0.3) {
      if (!G.irrigating) { G.irrigating = true; G.sprinkler.visible = true; }
      const d = Math.min(G.tankK - 0.3, dt * 0.008);
      G.tankK -= d;
      G.water += d * 3;
    } else if (G.irrigating) {
      G.irrigating = false; G.sprinkler.visible = false;
    }
    if (G.tankMesh) {
      G.tankMesh.scale.y = 0.15 + G.tankK * 0.85;
      G.tankMesh.position.y = 0.08 + 0.7 * (0.15 + G.tankK * 0.85);
    }
    if (G.sprinkler && G.sprinkler.visible) {
      G.sprinkler.rotation.y += dt * 1.6;
    }

    // UI 数值节流刷新
    if (uiAcc > 0.7) {
      uiAcc = 0;
      if (TH.active === 'comfort' || TH.active === 'smart') {
        refreshComfort();
        UIsetVals();
        if (C.playing) TH.renderCharts();
      } else if (TH.active === 'green') {
        if (C.playing) TH.renderCharts();
        UIsetVals();
      } else if (TH.active === 'safety') {
        UIsetVals();
      }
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

    C.setTempSeries();
    buildBlinds();
    buildGreen();
    applySun(C.hour);
    applyComfort();
    applyGreen();
    applySmart();
    refreshComfort();
    C.co2 = co2Target();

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
      l.floor = (r[2] > 3.6) ? 2 : 1;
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

    const KEYLBL = ['SD-01', '可燃气体', '应急照明', '玻璃栏板', '智能门锁', '室外消火栓', '跌倒'];
    TH._compLabels = HV.house.comps.map(function (c) {
      const p = new T.Vector3();
      c.obj.getWorldPosition(p);
      p.y += 0.32;
      const l = app.addLabel(c.data.name.replace(/（.*?）/g, ''), p, 'ok');
      l.data = c.data;
      l.key = KEYLBL.some(function (k) { return c.data.name.indexOf(k) >= 0; });
      l.check = function () {
        return HV.themes.active === 'safety' && (l.key || c.data.status !== 'ok');
      };
      l.on = false;
      return l;
    });
    // 火警标记
    TH._fireLabel = app.addLabel('厨房火警 · 已联动报警', new T.Vector3(4.6, 7.9, -3.1), 'bad');
    TH._fireLabel.check = function () { return SAFE.scene === 'fire' && !SAFE.fireOut; };
    TH._fireLabel.on = true;
    TH._roomLabels.forEach(function (l) {
      l.check = function () {
        if (TH.active === 'map' || !HV.layers.labels) return false;
        if (!(HV.layers.cut || !HV.layers.f2)) return false;
        return l.floor === (HV.layers.f2 ? 2 : 1);
      };
    });
  };
})();
