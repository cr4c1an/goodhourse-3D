/* ============================================================
   props.js  —  几何工具 & 家具构件库
   ============================================================ */
(function () {
  const T = THREE;
  const HV = (window.HV = window.HV || {});
  const rnd = HV.randomStream(20261202);
  const M = HV.mat;

  const geoCache = new Map();
  function boxGeo(w, h, d) {
    const k = w.toFixed(3) + '|' + h.toFixed(3) + '|' + d.toFixed(3);
    let g = geoCache.get(k);
    if (!g) { g = new T.BoxGeometry(w, h, d); geoCache.set(k, g); }
    return g;
  }
  function box(o) {
    const m = new T.Mesh(boxGeo(o.w, o.h, o.d), o.mat || M.white);
    m.position.set(o.x || 0, o.y || 0, o.z || 0);
    if (o.rx) m.rotation.x = o.rx;
    if (o.ry) m.rotation.y = o.ry;
    if (o.rz) m.rotation.z = o.rz;
    m.castShadow = o.shadow !== false;
    m.receiveShadow = o.receive !== false;
    if (o.parent) o.parent.add(m);
    if (o.name) m.name = o.name;
    return m;
  }
  function cyl(o) {
    const g = new T.CylinderGeometry(o.rt === undefined ? o.r : o.rt, o.rb === undefined ? o.r : o.rb, o.h, o.seg || 12, 1, !!o.open);
    const m = new T.Mesh(g, o.mat || M.white);
    m.position.set(o.x || 0, o.y || 0, o.z || 0);
    if (o.rx) m.rotation.x = o.rx;
    if (o.ry) m.rotation.y = o.ry;
    if (o.rz) m.rotation.z = o.rz;
    m.castShadow = o.shadow !== false;
    m.receiveShadow = o.receive !== false;
    if (o.parent) o.parent.add(m);
    return m;
  }
  function sph(o) {
    const g = new T.SphereGeometry(o.r, o.seg || 12, o.seg2 || 10);
    const m = new T.Mesh(g, o.mat || M.white);
    m.position.set(o.x || 0, o.y || 0, o.z || 0);
    if (o.sx || o.sy || o.sz) m.scale.set(o.sx || 1, o.sy || 1, o.sz || 1);
    m.castShadow = o.shadow !== false;
    m.receiveShadow = o.receive !== false;
    if (o.parent) o.parent.add(m);
    return m;
  }
  function grp(parent, x, y, z, ry) {
    const g = new T.Group();
    g.position.set(x || 0, y || 0, z || 0);
    if (ry) g.rotation.y = ry;
    if (parent) parent.add(g);
    return g;
  }
  function plane(w, d, mat, x, y, z, parent) {
    const m = new T.Mesh(new T.PlaneGeometry(w, d), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    m.receiveShadow = true;
    if (parent) parent.add(m);
    return m;
  }

  /* ============ 家具 ============ */
  const F: Record<string, Function> = {};

  F.rug = function (w, d, mat, parent, x, z, y) {
    const m = plane(w, d, mat || M.rug, x || 0, (y || 0) + 0.006, z || 0, parent);
    m.receiveShadow = true;
    return m;
  };

  F.sofa = function (w, d, col) {
    const g = new T.Group();
    const mat = col || M.fabric;
    const baseH = 0.34;
    box({ w: w, h: baseH, d: d, mat: mat, y: baseH / 2, parent: g });
    // 座垫
    const n = Math.max(2, Math.round(w / 0.72));
    const cw = (w - 0.14) / n;
    for (let i = 0; i < n; i++) {
      box({ w: cw - 0.04, h: 0.15, d: d - 0.28, mat: mat, y: baseH + 0.075, z: 0.03, x: -w / 2 + 0.07 + cw * (i + 0.5), parent: g });
    }
    // 靠背
    box({ w: w, h: 0.52, d: 0.19, mat: mat, y: baseH + 0.26, z: -d / 2 + 0.095, parent: g });
    // 扶手
    box({ w: 0.17, h: 0.24, d: d, mat: mat, x: -w / 2 + 0.085, y: baseH + 0.12, parent: g });
    box({ w: 0.17, h: 0.24, d: d, mat: mat, x: w / 2 - 0.085, y: baseH + 0.12, parent: g });
    // 抱枕
    box({ w: 0.36, h: 0.3, d: 0.12, mat: M.fabric2, x: -w / 2 + 0.42, y: baseH + 0.33, z: -d / 2 + 0.26, ry: 0.18, rz: 0.1, parent: g });
    box({ w: 0.34, h: 0.28, d: 0.12, mat: M.fabric3, x: w / 2 - 0.44, y: baseH + 0.32, z: -d / 2 + 0.26, ry: -0.2, rz: -0.08, parent: g });
    // 支脚
    [-1, 1].forEach(function (sx) {
      [-1, 1].forEach(function (sz) {
        box({ w: 0.05, h: 0.07, d: 0.05, mat: M.woodDark, x: sx * (w / 2 - 0.1), y: 0.035, z: sz * (d / 2 - 0.1), parent: g });
      });
    });
    return g;
  };

  F.armchair = function (col) {
    const g = new T.Group();
    const mat = col || M.fabric2;
    box({ w: 0.78, h: 0.32, d: 0.8, mat: mat, y: 0.16, parent: g });
    box({ w: 0.66, h: 0.12, d: 0.64, mat: mat, y: 0.38, z: 0.04, parent: g });
    box({ w: 0.78, h: 0.46, d: 0.16, mat: mat, y: 0.53, z: -0.32, parent: g });
    box({ w: 0.12, h: 0.2, d: 0.8, mat: mat, x: -0.33, y: 0.42, parent: g });
    box({ w: 0.12, h: 0.2, d: 0.8, mat: mat, x: 0.33, y: 0.42, parent: g });
    [-1, 1].forEach(function (sx) {
      [-1, 1].forEach(function (sz) {
        box({ w: 0.045, h: 0.14, d: 0.045, mat: M.woodDark, x: sx * 0.32, y: 0.07, z: sz * 0.33, parent: g });
      });
    });
    return g;
  };

  F.coffeeTable = function (w, d) {
    const g = new T.Group();
    box({ w: w, h: 0.06, d: d, mat: M.woodPlain, y: 0.4, parent: g });
    box({ w: w - 0.1, h: 0.03, d: d - 0.1, mat: M.woodDark, y: 0.16, parent: g });
    [-1, 1].forEach(function (sx) {
      [-1, 1].forEach(function (sz) {
        box({ w: 0.05, h: 0.4, d: 0.05, mat: M.metal, x: sx * (w / 2 - 0.08), y: 0.2, z: sz * (d / 2 - 0.08), parent: g });
      });
    });
    // 摆件
    box({ w: 0.24, h: 0.03, d: 0.18, mat: M.leather, y: 0.445, x: -0.18, z: 0.02, parent: g });
    cyl({ r: 0.05, h: 0.1, mat: M.ceramic, y: 0.5, x: 0.3, z: -0.03, parent: g });
    return g;
  };

  F.console = function (w, h) {
    const g = new T.Group();
    box({ w: w, h: h, d: 0.42, mat: M.woodPlain, y: h / 2, parent: g });
    box({ w: w - 0.06, h: 0.02, d: 0.38, mat: M.woodDark, y: h + 0.01, parent: g });
    return g;
  };

  F.chair = function (col) {
    const g = new T.Group();
    const mat = col || M.fabric3;
    box({ w: 0.44, h: 0.05, d: 0.44, mat: mat, y: 0.45, parent: g });
    box({ w: 0.44, h: 0.46, d: 0.05, mat: mat, y: 0.71, z: -0.2, parent: g });
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (p) {
      box({ w: 0.035, h: 0.45, d: 0.035, mat: M.woodDark, x: p[0] * 0.19, y: 0.225, z: p[1] * 0.19, parent: g });
    });
    return g;
  };

  F.diningTable = function (w, d) {
    const g = new T.Group();
    box({ w: w, h: 0.05, d: d, mat: M.woodPlain, y: 0.73, parent: g });
    box({ w: 0.06, h: 0.72, d: d - 0.14, mat: M.woodDark, x: -w / 2 + 0.12, y: 0.36, parent: g });
    box({ w: 0.06, h: 0.72, d: d - 0.14, mat: M.woodDark, x: w / 2 - 0.12, y: 0.36, parent: g });
    // 摆盘
    for (let i = 0; i < 3; i++) cyl({ r: 0.11, h: 0.02, mat: M.ceramic, y: 0.765, x: -w / 2 + 0.42 + i * (w - 0.84) / 2, z: 0.02, parent: g, shadow: false });
    cyl({ r: 0.06, h: 0.2, mat: M.plantB, y: 0.85, parent: g });
    return g;
  };

  F.bed = function (w, l, col) {
    const g = new T.Group();
    const mat = col || M.fabric2;
    box({ w: w, h: 0.28, d: l, mat: M.woodDark, y: 0.2, parent: g });
    box({ w: w - 0.06, h: 0.22, d: l - 0.06, mat: M.white, y: 0.45, parent: g });
    box({ w: w - 0.06, h: 0.06, d: l * 0.62, mat: mat, y: 0.57, z: l * 0.16, parent: g }); // 盖毯
    box({ w: w, h: 0.9, d: 0.1, mat: M.fabric, y: 0.62, z: -l / 2 + 0.05, parent: g }); // 床头板
    // 枕头
    box({ w: w * 0.4, h: 0.13, d: 0.34, mat: M.white, x: -w * 0.22, y: 0.62, z: -l / 2 + 0.34, parent: g, rz: 0.04 });
    box({ w: w * 0.4, h: 0.13, d: 0.34, mat: M.white, x: w * 0.22, y: 0.62, z: -l / 2 + 0.34, parent: g, rz: -0.04 });
    return g;
  };

  F.nightstand = function () {
    const g = new T.Group();
    box({ w: 0.44, h: 0.48, d: 0.38, mat: M.woodPlain, y: 0.24, parent: g });
    box({ w: 0.38, h: 0.02, d: 0.02, mat: M.metalLight, y: 0.34, z: 0.2, parent: g });
    cyl({ r: 0.035, h: 0.02, mat: M.metal, y: 0.49, parent: g });
    cyl({ rt: 0.09, rb: 0.12, h: 0.16, mat: M.ceramic, y: 0.58, parent: g, open: true });
    return g;
  };

  F.wardrobe = function (w, h, d) {
    const g = new T.Group();
    box({ w: w, h: h, d: d, mat: M.woodPlain, y: h / 2, parent: g });
    const n = Math.max(2, Math.round(w / 0.6));
    for (let i = 1; i < n; i++) {
      box({ w: 0.012, h: h - 0.05, d: 0.012, mat: M.woodDark, x: -w / 2 + (w / n) * i, y: h / 2, z: d / 2 + 0.002, parent: g });
    }
    for (let i = 0; i < n; i++) {
      box({ w: 0.015, h: 0.22, d: 0.02, mat: M.metalLight, x: -w / 2 + (w / n) * (i + 0.5) + 0.08, y: h * 0.55, z: d / 2 + 0.012, parent: g });
    }
    return g;
  };

  F.tvUnit = function (w) {
    const g = new T.Group();
    box({ w: w, h: 0.42, d: 0.4, mat: M.woodPlain, y: 0.21, parent: g });
    box({ w: w - 0.04, h: 0.02, d: 0.36, mat: M.woodDark, y: 0.43, parent: g });
    // 电视
    box({ w: w * 0.62, h: 0.66, d: 0.04, mat: M.screen, y: 1.05, parent: g });
    box({ w: w * 0.62 - 0.04, h: 0.62, d: 0.01, mat: M.emissive(0x0a1420, 0.4), y: 1.05, z: 0.025, parent: g, shadow: false });
    box({ w: 0.3, h: 0.05, d: 0.12, mat: M.metal, y: 0.47, parent: g });
    return g;
  };

  F.kitchen = function (w, d, ry) {
    const g = new T.Group();
    const dh = 0.86;
    // L 型台面
    box({ w: w, h: dh, d: 0.62, mat: M.white, y: dh / 2, z: -d / 2 + 0.31, parent: g });
    box({ w: w, h: 0.04, d: 0.66, mat: M.stone, y: dh + 0.02, z: -d / 2 + 0.31, parent: g });
    box({ w: 0.62, h: dh, d: d - 0.62, mat: M.white, y: dh / 2, x: w / 2 - 0.31, z: 0, parent: g });
    box({ w: 0.66, h: 0.04, d: d - 0.62, mat: M.stone, y: dh + 0.02, x: w / 2 - 0.31, z: 0, parent: g });
    // 水槽
    box({ w: 0.62, h: 0.02, d: 0.42, mat: M.metalLight, y: dh + 0.045, x: -w / 2 + 0.9, z: -d / 2 + 0.31, parent: g });
    cyl({ r: 0.02, h: 0.32, mat: M.metalLight, y: dh + 0.2, x: -w / 2 + 0.9, z: -d / 2 + 0.12, parent: g });
    // 灶台 + 油烟机
    box({ w: 0.6, h: 0.02, d: 0.44, mat: M.screen, y: dh + 0.045, x: w / 2 - 1.0, z: -d / 2 + 0.31, parent: g });
    box({ w: 0.66, h: 0.3, d: 0.44, mat: M.metalLight, y: dh + 1.15, x: w / 2 - 1.0, z: -d / 2 + 0.26, parent: g });
    // 吊柜
    box({ w: w * 0.4, h: 0.72, d: 0.34, mat: M.woodPlain, y: dh + 1.28, x: w / 2 - w * 0.2, z: -d / 2 + 0.17, parent: g });
    box({ w: 0.34, h: 1.0, d: d - 1.4, mat: M.woodPlain, y: dh + 0.95, x: w / 2 - 0.17, z: 0.2, parent: g });
    // 冰箱
    box({ w: 0.7, h: 1.85, d: 0.68, mat: M.metalLight, y: 0.925, x: w / 2 - 0.42, z: d / 2 - 0.36, parent: g });
    box({ w: 0.02, h: 1.6, d: 0.02, mat: M.metal, y: 1.0, x: w / 2 - 0.76, z: d / 2 - 0.36, parent: g });
    if (ry) g.rotation.y = ry;
    return g;
  };

  F.toilet = function () {
    const g = new T.Group();
    box({ w: 0.38, h: 0.4, d: 0.62, mat: M.ceramic, y: 0.2, z: 0.1, parent: g });
    cyl({ r: 0.19, h: 0.14, mat: M.ceramic, y: 0.44, z: 0.14, parent: g, seg: 14 });
    box({ w: 0.36, h: 0.05, d: 0.5, mat: M.ceramic, y: 0.5, z: 0.14, parent: g });
    box({ w: 0.42, h: 0.38, d: 0.18, mat: M.ceramic, y: 0.5, z: -0.18, parent: g });
    return g;
  };

  F.basin = function (w) {
    const g = new T.Group();
    box({ w: w, h: 0.1, d: 0.48, mat: M.stone, y: 0.82, parent: g });
    box({ w: w - 0.1, h: 0.62, d: 0.44, mat: M.woodPlain, y: 0.5, parent: g });
    cyl({ rt: 0.16, rb: 0.12, h: 0.12, mat: M.ceramic, y: 0.9, x: -w / 4, parent: g, open: true });
    cyl({ rt: 0.16, rb: 0.12, h: 0.12, mat: M.ceramic, y: 0.9, x: w / 4, parent: g, open: true });
    // 镜子
    box({ w: w - 0.14, h: 0.78, d: 0.03, mat: M.metalLight, y: 1.55, z: -0.22, parent: g });
    return g;
  };

  F.shower = function (w, d) {
    const g = new T.Group();
    box({ w: w, h: 0.04, d: d, mat: M.floorBath, y: 0.02, parent: g });
    // 玻璃隔断
    const gm = M.glassRail;
    box({ w: 0.02, h: 2.0, d: d, mat: gm, x: w / 2 - 0.01, y: 1.0, parent: g, shadow: false });
    box({ w: 0.02, h: 2.0, d: d, mat: gm, x: -w / 2 + 0.01, y: 1.0, parent: g, shadow: false });
    cyl({ r: 0.05, h: 0.06, mat: M.metalLight, y: 2.05, x: 0, z: -d / 2 + 0.3, parent: g });
    cyl({ r: 0.012, h: 0.8, mat: M.metalLight, y: 1.9, x: 0, z: -d / 2 + 0.08, rz: 0.4, parent: g });
    return g;
  };

  F.tub = function (w, d) {
    const g = new T.Group();
    box({ w: w, h: 0.56, d: d, mat: M.ceramic, y: 0.28, parent: g });
    box({ w: w - 0.14, h: 0.09, d: d - 0.14, mat: M.glassTint, y: 0.55, parent: g, shadow: false });
    cyl({ r: 0.02, h: 0.22, mat: M.metalLight, y: 0.66, x: -w / 2 + 0.12, z: -d / 2 + 0.1, parent: g });
    return g;
  };

  F.desk = function (w, d) {
    const g = new T.Group();
    box({ w: w, h: 0.05, d: d, mat: M.woodPlain, y: 0.74, parent: g });
    box({ w: 0.05, h: 0.74, d: d - 0.1, mat: M.metal, x: -w / 2 + 0.06, y: 0.37, parent: g });
    box({ w: 0.05, h: 0.74, d: d - 0.1, mat: M.metal, x: w / 2 - 0.06, y: 0.37, parent: g });
    box({ w: 0.5, h: 0.04, d: 0.16, mat: M.screen, y: 0.95, z: -d / 2 + 0.14, parent: g });
    box({ w: 0.16, h: 0.22, d: 0.02, mat: M.metal, y: 0.87, z: -d / 2 + 0.14, parent: g });
    box({ w: 0.3, h: 0.02, d: 0.12, mat: M.metalLight, y: 0.77, z: 0.1, parent: g });
    return g;
  };

  F.bookshelf = function (h, w, d) {
    const g = new T.Group();
    box({ w: w, h: h, d: d, mat: M.woodPlain, y: h / 2, parent: g });
    const rows = Math.floor(h / 0.42);
    for (let i = 1; i < rows; i++) {
      box({ w: w - 0.06, h: 0.02, d: d - 0.04, mat: M.woodDark, y: (h / rows) * i, parent: g });
    }
    // 书
    for (let i = 0; i < rows; i++) {
      let x = -w / 2 + 0.08;
      while (x < w / 2 - 0.12) {
        const bw = 0.03 + rnd() * 0.04;
        const bh = 0.2 + rnd() * 0.1;
        const cm = [M.fabric2, M.fabric3, M.leather, M.white][(rnd() * 4) | 0];
        box({ w: bw, h: bh, d: 0.18, mat: cm, x: x, y: (h / rows) * i + bh / 2 + 0.02, z: 0.02, parent: g, shadow: false });
        x += bw + 0.006;
        if (rnd() < 0.12) x += 0.1;
      }
    }
    return g;
  };

  F.floorLamp = function () {
    const g = new T.Group();
    cyl({ r: 0.17, h: 0.03, mat: M.metal, y: 0.015, parent: g });
    cyl({ r: 0.018, h: 1.5, mat: M.metal, y: 0.76, parent: g });
    cyl({ rt: 0.16, rb: 0.22, h: 0.28, mat: M.emissive(0xffdca8, 0.5), y: 1.58, parent: g, open: true, shadow: false });
    return g;
  };

  F.pendant = function () {
    const g = new T.Group();
    cyl({ r: 0.007, h: 0.7, mat: M.metal, y: 0.65, parent: g });
    cyl({ rt: 0.13, rb: 0.2, h: 0.22, mat: M.metal, y: 0.22, parent: g, open: true });
    cyl({ r: 0.09, h: 0.02, mat: M.emissive(0xffe3b8, 1.2), y: 0.13, parent: g, shadow: false });
    return g;
  };

  F.tv = function (w, h) {
    const g = new T.Group();
    box({ w: w, h: h, d: 0.05, mat: M.screen, y: h / 2 + 0.9, parent: g });
    box({ w: w - 0.05, h: h - 0.05, d: 0.012, mat: M.emissive(0x0c1622, 0.5), y: h / 2 + 0.9, z: 0.032, parent: g, shadow: false });
    return g;
  };

  F.plant = function (scale, kind) {
    const g = new T.Group();
    const s = scale || 1;
    const potMat = kind === 1 ? M.concrete : M.ceramic;
    cyl({ rt: 0.13 * s, rb: 0.1 * s, h: 0.26 * s, mat: potMat, y: 0.13 * s, parent: g, seg: 12 });
    cyl({ r: 0.12 * s, h: 0.02, mat: M.trunk, y: 0.26 * s, parent: g });
    const n = 5 + Math.floor(rnd() * 3);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd();
      const rr = (0.1 + rnd() * 0.09) * s;
      sph({
        r: (0.16 + rnd() * 0.1) * s, mat: [M.plantA, M.plantB, M.plantC][(rnd() * 3) | 0],
        x: Math.cos(a) * rr, y: (0.36 + rnd() * 0.26) * s, z: Math.sin(a) * rr,
        sy: 0.8, parent: g
      });
    }
    return g;
  };

  F.tree = function (h, r, kind) {
    const g = new T.Group();
    const th = h * 0.55;
    cyl({ rt: 0.09, rb: 0.17, h: th, mat: M.trunk, y: th / 2, seg: 8, parent: g });
    // 分枝
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * Math.PI * 2 + rnd();
      cyl({
        r: 0.045, h: r * 0.8, mat: M.trunk, x: Math.cos(a) * 0.18, y: th * 0.95,
        z: Math.sin(a) * 0.18, rz: Math.cos(a) * 0.5, rx: -Math.sin(a) * 0.5, parent: g, seg: 6
      });
    }
    const layers = 3;
    for (let i = 0; i < layers; i++) {
      const rr = r * (1 - i * 0.26);
      sph({
        r: rr, mat: i % 2 ? M.plantB : M.plantC,
        y: th + rr * 0.55 + i * r * 0.42, sx: 1, sy: 0.78, sz: 1,
        x: (rnd() - 0.5) * r * 0.2, z: (rnd() - 0.5) * r * 0.2,
        parent: g, seg: 10, seg2: 8
      });
    }
    // 侧枝团
    for (let i = 0; i < 2; i++) {
      const a = rnd() * Math.PI * 2;
      sph({ r: r * 0.42, mat: M.plantA, x: Math.cos(a) * r * 0.62, y: th + r * 0.3, z: Math.sin(a) * r * 0.62, sy: 0.8, parent: g, seg: 8, seg2: 6 });
    }
    return g;
  };

  F.shrub = function (r) {
    const g = new T.Group();
    for (let i = 0; i < 4; i++) {
      sph({
        r: r * (0.7 + rnd() * 0.4), mat: i % 2 ? M.plantA : M.plantC,
        x: (rnd() - 0.5) * r * 1.1, y: r * 0.6, z: (rnd() - 0.5) * r * 1.1,
        sy: 0.75, parent: g, seg: 9, seg2: 7
      });
    }
    return g;
  };

  F.shoeCabinet = function (w) {
    const g = new T.Group();
    box({ w: w, h: 1.0, d: 0.36, mat: M.woodPlain, y: 0.5, parent: g });
    box({ w: w - 0.04, h: 0.02, d: 0.32, mat: M.woodDark, y: 1.01, parent: g });
    box({ w: 0.02, h: 0.5, d: 0.02, mat: M.metalLight, x: 0, y: 0.6, z: 0.19, parent: g });
    return g;
  };

  HV.util = { box: box, cyl: cyl, sph: sph, grp: grp, plane: plane, boxGeo: boxGeo, F: F };
})();
