/* ============================================================
   house.js  —  按图纸建模（12.0 × 9.0m，两层，层高 3.6m）
   轴网：X  3600 | 4200 | 4200      Z  4500 | 4500
   ============================================================ */
(function () {
  const T = THREE;
  const HV = (window.HV = window.HV || {});
  const rnd = HV.randomStream(20261203);
  const U = HV.util, M = HV.mat, F = U.F;

  /* ---------------- 基本尺寸 ---------------- */
  const H = {
    X0: -6, X1: 6,
    ZB: -4.5, ZF: 4.5,
    F1: 0, CEIL1: 3.4, F2: 3.6, CEIL2: 7.0, ROOF: 7.2,
    TE: 0.18, TI: 0.12,
    GY: -0.45
  };
  const V = function (x, y, z) { return new T.Vector3(x, y, z); };

  /* ---------------- 墙体（带洞口） ---------------- */
  function wallSeg(parent, mat, w, h, d, x, y, z) {
    if (w <= 0.002 || h <= 0.002 || d <= 0.002) return null;
    return U.box({ w: w, h: h, d: d, mat: mat, x: x, y: y, z: z, parent: parent });
  }

  // 沿 X 方向延伸的墙（法线朝 Z）
  function wallZ(z, x1, x2, y0, y1, t, mat, ops, parent) {
    const list = (ops || []).slice().sort(function (a, b) { return a.a0 - b.a0; });
    let cur = x1;
    for (let i = 0; i < list.length; i++) {
      const o = list[i];
      if (o.a0 > cur + 0.001) wallSeg(parent, mat, o.a0 - cur, y1 - y0, t, (cur + o.a0) / 2, (y0 + y1) / 2, z);
      if (o.b0 > y0 + 0.001) wallSeg(parent, mat, o.a1 - o.a0, o.b0 - y0, t, (o.a0 + o.a1) / 2, (y0 + o.b0) / 2, z);
      if (o.b1 < y1 - 0.001) wallSeg(parent, mat, o.a1 - o.a0, y1 - o.b1, t, (o.a0 + o.a1) / 2, (o.b1 + y1) / 2, z);
      cur = o.a1;
    }
    if (cur < x2 - 0.001) wallSeg(parent, mat, x2 - cur, y1 - y0, t, (cur + x2) / 2, (y0 + y1) / 2, z);
  }
  // 沿 Z 方向延伸的墙（法线朝 X）
  function wallX(x, z1, z2, y0, y1, t, mat, ops, parent) {
    const list = (ops || []).slice().sort(function (a, b) { return a.a0 - b.a0; });
    let cur = z1;
    for (let i = 0; i < list.length; i++) {
      const o = list[i];
      if (o.a0 > cur + 0.001) wallSeg(parent, mat, t, y1 - y0, o.a0 - cur, x, (y0 + y1) / 2, (cur + o.a0) / 2);
      if (o.b0 > y0 + 0.001) wallSeg(parent, mat, t, o.b0 - y0, o.a1 - o.a0, x, (y0 + o.b0) / 2, (o.a0 + o.a1) / 2);
      if (o.b1 < y1 - 0.001) wallSeg(parent, mat, t, y1 - o.b1, o.a1 - o.a0, x, (o.b1 + y1) / 2, (o.a0 + o.a1) / 2);
      cur = o.a1;
    }
    if (cur < z2 - 0.001) wallSeg(parent, mat, t, y1 - y0, z2 - cur, x, (y0 + y1) / 2, (cur + z2) / 2);
  }

  /* ---------------- 窗户 / 门 ---------------- */
  const winReg = [];
  // 洞口总登记：所有窗 / 玻璃门 / 平开门，含不可开启的固定窗。
  // winReg 只登记可动扇，不能作为"墙面有效区域"的依据，故单独维护。
  const openReg = [];
  function frameBar(parent, mat, w, h, d, x, y, z) {
    return U.box({ w: w, h: h, d: d, mat: mat, x: x, y: y, z: z, parent: parent });
  }

  /**
   * 窗 / 玻璃门
   * o = {axis:'z'|'x', at, a0, a1, y0, y1, type:'door'(推拉玻璃门), mullions, operable, sill}
   * 平开窗：固定半扇 + 平开半扇，开启时绕竖铰链向内推开，不越出洞口
   */
  function addWindow(o) {
    const parent = o.parent;
    const along = o.a1 - o.a0, hh = o.y1 - o.y0;
    const out = o.at >= 0 ? 1 : -1;
    const g = new T.Group();
    const cx = o.axis === 'z' ? (o.a0 + o.a1) / 2 : o.at;
    const cz = o.axis === 'z' ? o.at : (o.a0 + o.a1) / 2;
    g.position.set(cx, (o.y0 + o.y1) / 2, cz);
    if (o.axis === 'x') g.rotation.y = Math.PI / 2;
    parent.add(g);
    openReg.push({ axis: o.axis, at: o.at, a0: o.a0, a1: o.a1, y0: o.y0, y1: o.y1,
      kind: o.type === 'door' ? 'glass_door' : 'window', operable: !!o.operable, g: g });

    const fw = 0.06, fd = 0.15;
    frameBar(g, M.metal, along, fw, fd, 0, hh / 2 - fw / 2, 0);
    frameBar(g, M.metal, along, fw, fd, 0, -hh / 2 + fw / 2, 0);
    frameBar(g, M.metal, fw, hh, fd, -along / 2 + fw / 2, 0, 0);
    frameBar(g, M.metal, fw, hh, fd, along / 2 - fw / 2, 0, 0);
    if (o.sill !== false) {
      // 窗台板：出挑 90mm，前缘做 12mm 滴水线；方向随洞口朝向（原来固定取正，背窗台朝室内）
      frameBar(g, M.stone, along + 0.20, 0.045, 0.22, 0, -hh / 2 - 0.024, out * 0.055);
      frameBar(g, M.metal, along + 0.20, 0.014, 0.012, 0, -hh / 2 - 0.053, out * 0.155);
    }

    const gm = o.frost ? M.glassFrost : M.glass;
    const iw = along - fw * 2, ih = hh - fw * 2;

    if (o.type === 'door') {
      // 两扇推拉玻璃门：一扇固定，另一扇沿轨道滑到固定扇内侧（始终不越出洞口）
      const pw = iw / 2;
      for (let i = 0; i < 2; i++) {
        const panel = new T.Group();
        panel.position.set(-iw / 2 + pw * (i + 0.5), 0, i === 1 ? 0.048 : -0.012);
        g.add(panel);
        frameBar(panel, M.metal, pw - 0.02, 0.055, 0.05, 0, ih / 2 - 0.03, 0);
        frameBar(panel, M.metal, pw - 0.02, 0.1, 0.05, 0, -ih / 2 + 0.05, 0);
        frameBar(panel, M.metal, 0.05, ih, 0.05, -pw / 2 + 0.03, 0, 0);
        frameBar(panel, M.metal, 0.05, ih, 0.05, pw / 2 - 0.03, 0, 0);
        const glass = new T.Mesh(new T.PlaneGeometry(pw - 0.1, ih - 0.16), gm);
        glass.renderOrder = 3;
        panel.add(glass);
        if (i === 1) frameBar(panel, M.metalLight, 0.025, 0.42, 0.04, -pw / 2 + 0.1, -0.02, 0.05);
        winReg.push({
          kind: 'slide', panel: panel, base: panel.position.x,
          delta: i === 1 ? -pw * 0.92 : 0,
          g: g, along: along, hh: hh, out: out
        });
      }
      return g;
    }

    const n = o.operable ? 2 : (o.mullions || Math.max(1, Math.round(along / 1.2)));
    const pw = iw / n;
    const fixedW = o.operable ? iw - pw : iw;

    if (fixedW > 0.04) {
      const glass = new T.Mesh(new T.PlaneGeometry(fixedW - 0.02, ih - 0.02), gm);
      glass.position.x = -iw / 2 + fixedW / 2;
      glass.renderOrder = 3;
      g.add(glass);
    }
    for (let i = 1; i < n; i++) {
      frameBar(g, M.metal, 0.05, ih, 0.085, -iw / 2 + pw * i, 0, 0);
    }
    if (!o.operable && ih > 2.25 && o.transom !== false) {
      frameBar(g, M.metal, iw, 0.05, 0.085, 0, ih * 0.16, 0);
    }
    if (o.cross) {
      const cw = o.operable && fixedW > 0.04 ? fixedW : iw;
      frameBar(g, M.metal, cw, 0.045, 0.088, -iw / 2 + cw / 2, ih * 0.26, 0);
    }

    if (o.operable) {
      const hinge = new T.Group();
      hinge.position.x = iw / 2;
      g.add(hinge);
      const sash = new T.Group();
      sash.position.x = -pw / 2;
      hinge.add(sash);
      const sw = pw - 0.02, sh = ih - 0.02;
      frameBar(sash, M.metal, sw, 0.055, 0.055, 0, sh / 2 - 0.028, 0);
      frameBar(sash, M.metal, sw, 0.055, 0.055, 0, -sh / 2 + 0.028, 0);
      frameBar(sash, M.metal, 0.055, sh, 0.055, -sw / 2 + 0.028, 0, 0);
      frameBar(sash, M.metal, 0.055, sh, 0.055, sw / 2 - 0.028, 0, 0);
      const gl = new T.Mesh(new T.PlaneGeometry(sw - 0.1, sh - 0.1), gm);
      gl.renderOrder = 3;
      sash.add(gl);
      frameBar(sash, M.metalLight, 0.028, 0.16, 0.05, -sw / 2 + 0.085, -0.02, 0.05);
      winReg.push({
        kind: 'swing', hinge: hinge, sign: -out, target: 0, w: pw,
        g: g, along: along, hh: hh, out: out
      });
    }
    return g;
  }

  /**
   * 平开门：双扇各自绕外侧竖框向同一侧（室内）开启
   */
  function addDoor(o) {
    const parent = o.parent, along = o.a1 - o.a0, hh = o.y1 - o.y0;
    const out = o.at >= 0 ? 1 : -1;
    const g = new T.Group();
    const cx = o.axis === 'z' ? (o.a0 + o.a1) / 2 : o.at;
    const cz = o.axis === 'z' ? o.at : (o.a0 + o.a1) / 2;
    g.position.set(cx, (o.y0 + o.y1) / 2, cz);
    if (o.axis === 'x') g.rotation.y = Math.PI / 2;
    parent.add(g);
    openReg.push({ axis: o.axis, at: o.at, a0: o.a0, a1: o.a1, y0: o.y0, y1: o.y1,
      kind: 'door', operable: true, g: g });

    frameBar(g, M.metal, along + 0.1, 0.07, 0.17, 0, hh / 2 + 0.004, 0);
    frameBar(g, M.metal, 0.05, hh, 0.17, -along / 2 - 0.012, 0, 0);
    frameBar(g, M.metal, 0.05, hh, 0.17, along / 2 + 0.012, 0, 0);

    const leaves = o.leaves || 1;
    const lw = along / leaves;
    const doors = [];
    for (let i = 0; i < leaves; i++) {
      const isLeft = i < leaves / 2;
      const hinge = new T.Group();
      hinge.position.x = isLeft ? -along / 2 : along / 2;
      g.add(hinge);
      const leaf = new T.Group();
      leaf.position.x = isLeft ? lw / 2 : -lw / 2;
      hinge.add(leaf);
      // 门扇
      U.box({ w: lw - 0.02, h: hh - 0.02, d: 0.07, mat: M.woodDark, x: 0, y: 0, z: 0, parent: leaf });
      U.box({ w: lw - 0.18, h: hh - 0.46, d: 0.012, mat: M.woodPlain, x: 0, y: 0.02, z: 0.038, parent: leaf });
      U.box({ w: lw - 0.3, h: hh - 0.86, d: 0.012, mat: M.wood, x: 0, y: 0.02, z: 0.04, parent: leaf });
      // 执手
      U.box({ w: 0.022, h: 0.3, d: 0.035, mat: M.metalLight, x: (isLeft ? 1 : -1) * (lw / 2 - 0.14), y: -0.05, z: 0.05, parent: leaf });
      doors.push({
        hinge: hinge, sign: (isLeft ? 1 : -1) * out, target: 0,
        g: g, along: along, hh: hh, out: out
      });
    }
    if (o.registerDoors) o.registerDoors(doors);
    return g;
  }

  /* ---------------- 玻璃栏板 ---------------- */
  function railing(parent, x1, z1, x2, z2, y0, h, opts?) {
    opts = opts || {};
    const dx = x2 - x1, dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const ang = Math.atan2(dx, dz);
    const g = new T.Group();
    g.position.set((x1 + x2) / 2, y0, (z1 + z2) / 2);
    g.rotation.y = ang;
    parent.add(g);
    const hh = h || 1.1;
    // 底部 U 型槽（玻璃坐进去 20mm，形成真实收口而不是玻璃直接落地）
    U.box({ w: 0.082, h: 0.095, d: len, mat: M.metal, x: 0, y: 0.0475, z: 0, parent: g });
    // 玻璃
    const gh = hh - 0.095 - 0.05;
    const glass = new T.Mesh(new T.PlaneGeometry(len - 0.02, gh), M.glassRail);
    glass.rotation.y = Math.PI / 2;
    glass.position.y = 0.075 + gh / 2;
    glass.renderOrder = 4;
    g.add(glass);
    // 方形扶手（40×50），端头略出头
    U.box({ w: 0.052, h: 0.042, d: len + 0.03, mat: M.metal, x: 0, y: hh - 0.021, z: 0, parent: g });
    // 立柱：无框栏杆每 2.4m 一根细柱，有框每 1.8m
    const n = Math.max(1, Math.round(len / (opts.frameless ? 2.4 : 1.8)));
    for (let i = 0; i <= n; i++) {
      const zz = -len / 2 + (len / n) * i;
      U.box({
        w: opts.frameless ? 0.026 : 0.032, h: hh - 0.042,
        d: opts.frameless ? 0.026 : 0.032, mat: M.metal,
        x: 0, y: (hh - 0.042) / 2, z: zz, parent: g
      });
    }
    return g;
  }

  /* ============================================================
     主构建
     ============================================================ */
  HV.buildHouse = function (scene) {
    const doorsReg = [];
    const root = new T.Group();
    scene.add(root);

    const g1 = new T.Group(); g1.name = 'F1'; root.add(g1);
    const g2 = new T.Group(); g2.name = 'F2'; root.add(g2);
    const gRoof = new T.Group(); gRoof.name = 'ROOF'; root.add(gRoof);
    const gFacade = new T.Group(); gFacade.name = 'FACADE'; root.add(gFacade);
    const gStair = new T.Group(); gStair.name = 'STAIR'; root.add(gStair);
    const gF1 = new T.Group(); gF1.name = 'FURN1'; root.add(gF1);
    const gF2 = new T.Group(); gF2.name = 'FURN2'; root.add(gF2);
    const gExt = new T.Group(); gExt.name = 'EXT'; root.add(gExt);
    const gFix = new T.Group(); gFix.name = 'FIX'; root.add(gFix);

    const lamps = [];
    function addLamp(x, y, z, room, color, intensity) {
      const g = new T.Group();
      g.position.set(x, y, z);
      const disc = new T.Mesh(new T.CircleGeometry(0.16, 20), M.emissive(color || 0xffe6c2, 1.1));
      disc.rotation.x = Math.PI / 2;
      disc.position.y = -0.03;
      g.add(disc);
      const ring = new T.Mesh(new T.TorusGeometry(0.17, 0.012, 6, 20), M.metal);
      ring.rotation.x = Math.PI / 2;
      g.add(ring);
      const light = new T.PointLight(color || 0xffe0b8, 0, 7, 2);
      light.position.y = -0.25;
      g.add(light);
      (y > 5 ? gF2 : gF1).add(g);
      lamps.push({ group: g, light: light, disc: disc, room: room, on: false, base: intensity || 5.2 });
      return g;
    }

    /* ==================== 楼板 ==================== */
    function slab(x1, z1, x2, z2, y0, y1, mat) {
      return U.box({
        w: x2 - x1, h: y1 - y0, d: z2 - z1, mat: mat || M.slab,
        x: (x1 + x2) / 2, y: (y0 + y1) / 2, z: (z1 + z2) / 2, parent: g1, shadow: true
      });
    }
    // 一层地坪
    slab(H.X0 - 0.15, H.ZB - 0.15, H.X1 + 0.15, H.ZF + 0.15, -0.35, 0, M.slab);
    // 勒脚（混凝土基座 + 石材压顶）
    U.box({ w: 12.42, h: 0.45, d: 9.42, mat: M.concrete, x: 0, y: -0.225, z: 0, parent: g1 });
    // 压顶条贴在勒脚外皮之外（原来的 0.16 进深有一半压在勒脚上，12.5m 长共面会闪）
    // 正面的压顶条在入口开口（x -1.65~1.65）处断开，否则会横在门前形成 2.5cm 门槛；
    // 顶面压到 ±0.00，与室外地坪齐平
    U.box({ w: 4.35, h: 0.05, d: 0.07, mat: M.stone, x: -3.825, y: -0.0285, z: 4.725, parent: g1 });
    U.box({ w: 4.35, h: 0.05, d: 0.07, mat: M.stone, x: 3.825, y: -0.0285, z: 4.725, parent: g1 });
    U.box({ w: 12.5, h: 0.05, d: 0.07, mat: M.stone, x: 0, y: 0.0, z: -4.725, parent: g1 });
    U.box({ w: 0.07, h: 0.05, d: 9.5, mat: M.stone, x: -6.24, y: 0.0, z: 0, parent: g1 });
    U.box({ w: 0.07, h: 0.05, d: 9.5, mat: M.stone, x: 6.24, y: 0.0, z: 0, parent: g1 });
    // 室内地面面层
    function floorPatch(x1, z1, x2, z2, mat) {
      U.box({ w: x2 - x1, h: 0.02, d: z2 - z1, mat: mat, x: (x1 + x2) / 2, y: 0.01, z: (z1 + z2) / 2, parent: g1, shadow: false });
    }
    // 客厅木地板按玄关石材区（3.0×0.9）做三块裁切，避免与玄关面层同高重叠
    floorPatch(-6, 0.6, 1.8, 3.6, M.floorWood);      // 客厅（玄关以北）
    floorPatch(-6, 3.6, -1.5, 4.5, M.floorWood);     // 客厅（玄关西侧）
    floorPatch(1.5, 3.6, 1.8, 4.5, M.floorWood);     // 客厅（玄关东侧）
    floorPatch(-6, -4.5, 1.8, 0.6, M.floorWood);     // 餐厅 / 楼梯厅
    floorPatch(1.8, 0.6, 6, 4.5, M.floorWood);       // 卧室
    floorPatch(1.8, -1.55, 6, 0.6, M.floorTile);     // 卫生间
    floorPatch(1.8, -4.5, 6, -1.55, M.floorTile);    // 厨房
    floorPatch(-1.5, 3.6, 1.5, 4.5, M.floorTile);    // 玄关

    // 二层楼板（含洞口）
    function slab2(x1, z1, x2, z2, mat?) {
      return U.box({ w: x2 - x1, h: 0.2, d: z2 - z1, mat: mat || M.slab, x: (x1 + x2) / 2, y: 3.5, z: (z1 + z2) / 2, parent: g2, shadow: true });
    }
    slab2(-6, -4.5, 6, -2.4);
    slab2(-6, -2.4, -1.3, 1.2);
    slab2(1.3, -2.4, 6, 1.2);
    slab2(-6, 1.2, 6, 2.0);
    slab2(-6, 2.0, -2.4, 4.85);        // 西段外挑 350
    slab2(1.8, 2.0, 6, 4.5);
    slab2(-2.4, 2.0, -1.42, 4.46);              // 客厅上空西侧回廊

    // 二层地面面层
    function floor2(x1, z1, x2, z2, mat) {
      U.box({ w: x2 - x1, h: 0.02, d: z2 - z1, mat: mat, x: (x1 + x2) / 2, y: 3.61, z: (z1 + z2) / 2, parent: g2, shadow: false });
    }
    floor2(-6, -4.5, -2.4, 0.2, M.floorWood);   // 书房
    floor2(-6, 0.2, -2.4, 4.85, M.floorWood);   // 卧室（含外挑 350）
    floor2(1.8, -0.4, 6, 2.9, M.floorWood);     // 主卧（止于露台隔墙中线）
    floor2(2.2, -4.5, 6, -0.4, M.floorTile);    // 卫生间
    floor2(-2.4, -2.4, -1.3, 1.2, M.floorWood); // 走廊（西）
    floor2(1.3, -2.4, 2.2, 1.2, M.floorWood);   // 走廊（东）
    floor2(-2.4, 1.2, 2.2, 2.0, M.floorWood);   // 走廊（南）
    floor2(-2.4, 2.0, -1.42, 4.46, M.floorWood);// 客厅上空西侧回廊
    floor2(-2.4, -4.5, 2.2, -2.4, M.floorWood); // 走廊（北）
    floor2(1.8, 2.9, 6, 4.5, M.floorTile);      // 露台


    /* ==================== 外墙（严格按立面图） ==================== */
    const WT = 7.00;                 // 二层外墙顶标高
    const RBX = 1.98;                // 西（单坡瓦屋面）/ 东（平屋面）体块分界
    const TZ = 2.90;                 // 二层露台内墙位置
    const YB = 7.42, YF = 8.45;      // 单坡屋面 后 / 前 檐口标高
    const SD = 5.05;                 // 屋面轮廓半深（含出檐）
    const RX0 = -6.46, RX1 = 2.04;   // 坡屋面轮廓 x 范围
    const SL = Math.atan((YF - YB) / (2 * SD));
    const FT = 7.14;                 // 东侧平屋面标高
    function ry(z) { return YB + (z + SD) / (2 * SD) * (YF - YB); }

    // 外饰面层（贴结构墙外侧，与结构墙同洞口）
    function skinZ(z, x0, x1, y0, y1, mat, ops) {
      wallZ(z + 0.115, x0, x1, y0, y1, 0.05, mat, ops || [], gFacade);
    }
    function skinX(x, z0, z1, y0, y1, mat, ops) {
      wallX(x + 0.115 * (x < 0 ? -1 : 1), z0, z1, y0, y1, 0.05, mat, ops || [], gFacade);
    }
    function slabX(x, z0, z1, y0, y1, mat, t) {
      return U.box({ w: t, h: y1 - y0, d: z1 - z0, mat: mat, x: x, y: (y0 + y1) / 2, z: (z0 + z1) / 2, parent: gFacade, shadow: true });
    }
    function slabZ(z, x0, x1, y0, y1, mat, t) {
      return U.box({ w: x1 - x0, h: y1 - y0, d: t, mat: mat, x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: z, parent: gFacade, shadow: true });
    }
    // 山墙斜面白墙（屋面板下的三角/梯形带）
    function rakeBand(x, z0, z1, y0, t, mat, dir) {
      const g = new T.BufferGeometry();
      const y1a = ry(z0) - 0.13, y1b = ry(z1) - 0.13;
      let v;
      if (dir < 0) {
        v = [x, y0, z0, x, y0, z1, x, y1b, z1, x, y0, z0, x, y1b, z1, x, y1a, z0];
      } else {
        v = [x, y0, z0, x, y1b, z1, x, y0, z1, x, y0, z0, x, y1a, z0, x, y1b, z1];
      }
      g.setAttribute('position', new T.BufferAttribute(new Float32Array(v), 3));
      g.computeVertexNormals();
      const m = new T.Mesh(g, mat);
      m.castShadow = true; m.receiveShadow = true;
      gFacade.add(m);
      return m;
    }

    /* ---------- 屋面 ---------- */
    (function roofs() {
      const CX = (RX0 + RX1) / 2, cs = Math.cos(SL);
      const PTS = [[RX0, -SD], [RX1, -SD], [RX1, SD], [RX0, SD]];
      function mkShape(sc) {
        const s = new T.Shape();
        PTS.forEach(function (p, i) {
          const X = CX + (p[0] - CX) * sc;
          const Z = p[1] * sc;
          const Y = -Z / cs;
          if (i === 0) s.moveTo(X, Y); else s.lineTo(X, Y);
        });
        s.closePath();
        return s;
      }
      function roofSlab(sc, depth, dy, mat) {
        const geo = new T.ExtrudeGeometry(mkShape(sc), { depth: depth, bevelEnabled: false, curveSegments: 2 });
        geo.rotateX(-Math.PI / 2);
        geo.translate(0, -depth, 0);
        geo.rotateX(-SL);
        geo.translate(0, dy + YB + SD * Math.sin(SL), 0);
        const m = new T.Mesh(geo, mat);
        m.castShadow = true; m.receiveShadow = true;
        gRoof.add(m);
        return m;
      }
      roofSlab(1.0, 0.34, -0.02, M.stuccoWarm);
      roofSlab(0.986, 0.16, 0.0, M.roof);
      // 檐口深灰金属滴水线
      const zA = new T.Vector3(0, 0, 1);
      for (let i = 0; i < PTS.length; i++) {
        const a = PTS[i], b = PTS[(i + 1) % PTS.length];
        const pa = new T.Vector3(a[0], ry(a[1]) + 0.075, a[1]);
        const pb = new T.Vector3(b[0], ry(b[1]) + 0.075, b[1]);
        const dir = new T.Vector3().subVectors(pb, pa);
        const len = dir.length();
        const mm = new T.Mesh(new T.BoxGeometry(0.06, 0.17, len + 0.06), M.metal);
        mm.position.set((pa.x + pb.x) / 2, (pa.y + pb.y) / 2, (pa.z + pb.z) / 2);
        mm.quaternion.setFromUnitVectors(zA, dir.clone().normalize());
        mm.castShadow = true;
        gRoof.add(mm);
      }
      // 西侧山墙白墙补齐至屋面板：实体（0.18 厚，外皮与西墙齐平），逐段跟随坡屋面
      (function westGable() {
        const zA = H.ZB - 0.09, zB = 4.90, n = 72;
        for (let i = 0; i < n; i++) {
          const za = zA + (zB - zA) * i / n, zb = zA + (zB - zA) * (i + 1) / n;
          const zc = (za + zb) / 2;
          const yTop = ry(zc) - 0.16;
          U.box({
            w: H.TE, h: yTop - WT, d: zb - za + 0.012, mat: M.stucco,
            x: -6.0, y: (yTop + WT) / 2, z: zc, parent: gFacade, shadow: true
          });
        }
      })();
      // 坡屋面与平屋面交界处的石材竖墙（右立面升起的石塔）：
      // 实体砌筑，从平屋面顶砌到屋面底，通长到正立面，盖住坡屋面板东侧切口面
      (function stoneUpstand() {
        const zA = H.ZB - 0.49, zB = H.ZF - 0.02, n = 46;
        for (let i = 0; i < n; i++) {
          const za = zA + (zB - zA) * i / n, zb = zA + (zB - zA) * (i + 1) / n;
          const zc = (za + zb) / 2;
          const yTop = ry(zc) + 0.03;
          const yb = FT - 0.06;
          U.box({
            w: 0.25, h: yTop - yb, d: zb - za + 0.012,
            mat: M.stone, x: 1.985, y: (yTop + yb) / 2, z: zc, parent: gRoof
          });
        }
      })();

      // 石墙以南（露台上方）坡屋面东端的封头墙：把吊顶与屋面之间的空腔整段封死，
      // 否则从东侧看会露出一个白色"洞口"（能直接看到吊顶板面）
      (function endFascia() {
        const zA = TZ + 0.53, zB = SD - 0.07, n = 26, yb = 6.96;
        for (let i = 0; i < n; i++) {
          const za = zA + (zB - zA) * i / n, zb = zA + (zB - zA) * (i + 1) / n;
          const zc = (za + zb) / 2;
          const yTop = ry(zc) - 0.08;
          U.box({
            w: 0.14, h: yTop - yb, d: zb - za + 0.012,
            mat: M.stuccoWarm, x: 1.98, y: (yTop + yb) / 2, z: zc, parent: gRoof
          });
        }
      })();

      /* 东侧平屋面 */
      const x0 = RX1 - 0.03, x1 = 6.45, z0 = -5.05, z1 = H.ZF - 0.02;
      U.box({ w: x1 - x0, h: 0.20, d: z1 - z0, mat: M.roofDeck, x: (x0 + x1) / 2, y: FT - 0.10, z: (z0 + z1) / 2, parent: gRoof });
      // 檐口：白色封檐带出挑 130mm + 底面 60mm 深色阴影槽 + 顶部金属压顶
      // 原来只出挑 30mm，白檐与白墙连成一片，从外面看就是一条细黑线，没有体量
      slabZ(z1 + 0.10, x0, x1, FT - 0.34, FT - 0.02, M.stuccoWarm, 0.14);
      slabX(x1 + 0.10, z0, z1, FT - 0.34, FT - 0.02, M.stuccoWarm, 0.14);
      slabZ(z0 - 0.10, x0, x1, FT - 0.34, FT - 0.02, M.stuccoWarm, 0.14);
      slabZ(z1 + 0.09, x0, x1, FT - 0.40, FT - 0.34, M.metal, 0.16);
      slabX(x1 + 0.09, z0, z1, FT - 0.40, FT - 0.34, M.metal, 0.16);
      slabZ(z1 + 0.02, x0, x1, FT - 0.02, FT + 0.10, M.metal, 0.15);
      slabX(x1 + 0.02, z0, z1, FT - 0.02, FT + 0.10, M.metal, 0.15);
      slabZ(z0 - 0.02, x0, x1, FT - 0.02, FT + 0.09, M.metal, 0.11);
      U.cyl({ r: 0.12, h: 0.1, mat: M.metal, x: 5.2, y: FT + 0.03, z: -3.4, parent: gRoof });
    })();

    // 二层顶板（室内吊顶基层，随屋顶图层显隐）
    U.box({ w: 12, h: 0.13, d: 9, mat: M.wallIn, x: 0, y: 7.02, z: 0, parent: gRoof, shadow: false });

    /* ---------- 一层 正面 ----------
       西段窗洞：原 0.92×1.90（被两幅窗帘完全盖住），现按"开大 1 倍"改为 1.84×1.90
       （面积 1.75 → 3.50 m²，正好翻倍）。洞口整体东移 0.40 m：
       · 西侧留给窗帘的墙面被"西侧门"平开扇开启区（x ≤ -5.16）占满，窗帘无法挂在窗洞西侧；
       · 东移后窗洞右缘 -2.96 与二层同立面窗洞右缘 -3.00 对齐，立面上下窗右缘齐平。 */
    wallZ(H.ZF, -6, -2.4, 0, H.F2, H.TE, M.stucco, [{ a0: -4.80, a1: -2.96, b0: 0.72, b1: 2.62 }], gFacade);
    // 正面石材饰面：西端延至西侧饰面内皮(6.09)，顶面提到楼板底(3.40)，转角连续
    skinZ(H.ZF, -6.09, -2.4, 0.03, 3.60, M.stone, [{ a0: -4.80, a1: -2.96, b0: 0.72, b1: 2.62 }]);
    slabZ(4.66, -6.03, -2.37, 3.52, 3.60, M.metal, 0.045);
    addWindow({ parent: gFacade, axis: 'z', at: 4.565, a0: -4.80, a1: -2.96, y0: 0.72, y1: 2.62, mullions: 2, operable: true });

    // ---- 一层 正面 中段（入口门斗） ----
    const EX0 = -1.65, EX1 = 1.65, EZ = 3.95, EH = 2.85;
    wallZ(H.ZF, -2.4, 1.8, 0, H.F2, H.TE, M.stucco, [{ a0: EX0, a1: EX1, b0: 0, b1: EH }], gFacade);
    wallX(EX0 + 0.06, EZ - 0.06, 4.59, 0, EH - 0.02, 0.12, M.woodDark, [], gFacade);
    wallX(EX1 - 0.06, EZ - 0.06, 4.59, 0, EH - 0.02, 0.12, M.woodDark, [], gFacade);
    wallZ(EZ, EX0, EX1, 0, EH, 0.12, M.woodDark, [
      { a0: -0.95, a1: 0.95, b0: 0, b1: 2.4 },
      { a0: -1.55, a1: -1.05, b0: 0.18, b1: 2.34 },
      { a0: 1.05, a1: 1.55, b0: 0.18, b1: 2.34 }
    ], gFacade);
    addDoor({
      parent: gFacade, axis: 'z', at: EZ, a0: -0.95, a1: 0.95, y0: 0, y1: 2.4, leaves: 2,
      registerDoors: function (d) { for (var i = 0; i < d.length; i++) doorsReg.push(d[i]); }
    });
    [[-1.55, -1.05], [1.05, 1.55]].forEach(function (r) {
      const w = r[1] - r[0];
      U.box({ w: w - 0.04, h: 2.12, d: 0.03, mat: M.glassTint, x: (r[0] + r[1]) / 2, y: 1.27, z: EZ, parent: gFacade, shadow: false });
      U.box({ w: w, h: 0.055, d: 0.13, mat: M.metal, x: (r[0] + r[1]) / 2, y: 2.335, z: EZ, parent: gFacade });
      U.box({ w: w, h: 0.055, d: 0.13, mat: M.metal, x: (r[0] + r[1]) / 2, y: 0.2, z: EZ, parent: gFacade });
      U.box({ w: 0.055, h: 2.16, d: 0.13, mat: M.metal, x: r[0] + 0.027, y: 1.27, z: EZ, parent: gFacade });
      U.box({ w: 0.055, h: 2.16, d: 0.13, mat: M.metal, x: r[1] - 0.027, y: 1.27, z: EZ, parent: gFacade });
    });
    U.box({ w: 3.7, h: 0.3, d: 0.78, mat: M.metal, x: -0.2, y: 3.03, z: 4.83, parent: gFacade });
    U.box({ w: 3.66, h: 0.05, d: 1.26, mat: M.metal, x: -0.2, y: 2.855, z: 4.57, parent: gFacade, shadow: false });
    [-1, 1].forEach(function (sg) {
      U.box({ w: 0.05, h: 0.62, d: 0.05, mat: M.metal, x: sg * 1.71, y: 1.72, z: 4.61, parent: gFacade });
      U.box({ w: 0.032, h: 0.56, d: 0.03, mat: M.emissive(0xffd9a0, 1.6), x: sg * 1.71, y: 1.72, z: 4.645, parent: gFacade, shadow: false });
    });
    // 门槛石：门洞宽度，顶面与室内地面(0.02)齐平，从玄关砖面接到室外平台
    U.box({
      w: EX1 - EX0, h: 0.06, d: 0.19, mat: M.stone,
      x: (EX0 + EX1) / 2, y: -0.01, z: 4.595, parent: gFacade, shadow: false
    });

    // ---- 一层 正面 右段（落地玻璃） ----
    wallZ(H.ZF, 1.8, 6, 0, H.F2, H.TE, M.stucco, [{ a0: 2.15, a1: 5.65, b0: 0.35, b1: 3.05 }], gFacade);
    addWindow({ parent: gFacade, axis: 'z', at: 4.5, a0: 2.15, a1: 5.65, y0: 0.35, y1: 3.05, type: 'door', operable: true });

    /* ---------- 二层 正面 ---------- */
    // 左段（外挑 350）
    wallZ(4.85, -6, -2.4, H.F2, WT, H.TE, M.stucco, [{ a0: -5.55, a1: -3.0, b0: 4.55, b1: 6.72 }], g2);
    addWindow({ parent: g2, axis: 'z', at: 4.85, a0: -5.55, a1: -3.0, y0: 4.55, y1: 6.72, mullions: 3, operable: true });
    wallX(-2.4, 4.5, 4.94, H.F2, WT, H.TE, M.stucco, [], g2);
    U.box({ w: 3.7, h: 0.22, d: 0.62, mat: M.stuccoWarm, x: -4.2, y: 3.49, z: 4.63, parent: gFacade });
    U.box({ w: 3.72, h: 0.1, d: 0.06, mat: M.metal, x: -4.2, y: 3.38, z: 4.93, parent: gFacade });
    // 中段（木格栅 + 竖向长窗）
    wallZ(H.ZF, -2.4, 1.8, H.F2, WT, H.TE, M.stucco, [{ a0: 0.28, a1: 1.14, b0: 3.95, b1: 6.86 }], g2);
    addWindow({ parent: g2, axis: 'z', at: 4.5, a0: 0.28, a1: 1.14, y0: 3.95, y1: 6.86, operable: true });
    (function () {
      // 木格栅做成三层：深灰背板（贴墙）→ 60mm 空气腔 → 40×70 竖条（外移）
      // 阳光斜射时腔体投影落在背板上，格栅才有厚度感；原来竖条直接贴墙，是一层贴片
      const x0 = -2.33, x1 = -0.47, n = 21;
      const pitch = (x1 - x0) / (n - 1);
      U.box({ w: x1 - x0 + 0.14, h: 3.34, d: 0.02, mat: M.metal, x: (x0 + x1) / 2, y: 5.35, z: 4.60, parent: gFacade });
      for (let i = 0; i < n; i++) {
        U.box({ w: 0.042, h: 3.30, d: 0.07, mat: M.wood, x: x0 + i * pitch, y: 5.35, z: 4.676, parent: gFacade, shadow: true });
      }
      // 上下金属收边（压住竖条端头）
      U.box({ w: x1 - x0 + 0.12, h: 0.05, d: 0.12, mat: M.metal, x: (x0 + x1) / 2, y: 3.72, z: 4.665, parent: gFacade });
      U.box({ w: x1 - x0 + 0.12, h: 0.05, d: 0.12, mat: M.metal, x: (x0 + x1) / 2, y: 6.98, z: 4.665, parent: gFacade });
    })();
    // 正面屋面板下白墙（升起的白色体块）
    slabZ(4.5, -2.4, RBX, WT - 0.03, ry(4.5) - 0.16, M.stucco, 0.20);
    slabZ(4.85, -6.09, -2.4, WT - 0.03, ry(4.85) - 0.16, M.stucco, 0.20);
    // 右段（露台内退）
    wallZ(TZ, 1.8, 6, H.F2, WT, H.TE, M.stucco, [{ a0: 2.3, a1: 5.5, b0: 3.72, b1: 6.9 }], g2);
    addWindow({ parent: g2, axis: 'z', at: TZ + 0.01, a0: 2.3, a1: 5.5, y0: 3.72, y1: 6.9, type: 'door', operable: true });
    wallX(1.8, TZ, 4.5, H.F2, WT, H.TE, M.stucco, [], g2);
    // 露台栏板（南 / 东）
    railing(g2, 1.85, 4.44, 5.95, 4.44, H.F2, 1.05, { frameless: true });
    railing(g2, 5.95, TZ + 0.02, 5.95, 4.44, H.F2, 1.05, { frameless: true });
    // 露台边梁 + 花池
    // 边梁退到楼板轮廓之外（顶面与板顶同高但不再与板顶面共面），边上另收 2cm 金属压条
    U.box({ w: 4.15, h: 0.3, d: 0.08, mat: M.stuccoWarm, x: 3.9, y: 3.45, z: 4.54, parent: g2 });
    U.box({ w: 0.08, h: 0.3, d: 1.58, mat: M.stuccoWarm, x: 6.04, y: 3.45, z: 3.69, parent: g2 });
    U.box({ w: 4.22, h: 0.02, d: 0.10, mat: M.metal, x: 3.90, y: 3.61, z: 4.55, parent: g2, shadow: false });
    U.box({ w: 0.10, h: 0.02, d: 1.62, mat: M.metal, x: 6.05, y: 3.61, z: 3.70, parent: g2, shadow: false });
    U.box({ w: 2.4, h: 0.34, d: 0.36, mat: M.metal, x: 3.1, y: 3.77, z: 4.28, parent: g2 });
    for (let i = 0; i < 5; i++) {
      const pl = F.plant(0.4, 1); pl.position.set(2.3 + i * 0.42, 3.9, 4.28); g2.add(pl);
    }

    /* ---------- 左山墙（西立面） ---------- */
    // 一层：石材 + 侧入口 + 大玻璃
    const WOP = [
      { a0: -3.35, a1: 0.62, b0: 0.35, b1: 2.95 },
      { a0: 3.55, a1: 4.35, b0: 0, b1: 2.20 }
    ];
    wallX(-6, H.ZB, H.ZF, 0, H.F2, H.TE, M.stucco, WOP, g1);
    // 西侧石材饰面：南北端各包到檐口/背墙外皮，顶面提到楼板底，四角不再缺角
    skinX(-6, H.ZB - 0.09, H.ZF + 0.14, 0.03, 3.60, M.stone, WOP);
    slabX(-6.16, H.ZB, H.ZF, 3.34, 3.42, M.metal, 0.045);
    addWindow({ parent: g1, axis: 'x', at: -6.065, a0: -3.35, a1: 0.62, y0: 0.35, y1: 2.95, mullions: 3 });
    addDoor({
      parent: g1, axis: 'x', at: -6.065, a0: 3.55, a1: 4.35, y0: 0, y1: 2.20, leaves: 1,
      registerDoors: function (d) { for (var i = 0; i < d.length; i++) doorsReg.push(d[i]); }
    });
    // 侧门雨棚 + 灯 + 台阶
    slabX(-6.62, 3.42, 4.48, 2.32, 2.46, M.metal, 0.98);
    U.box({ w: 0.9, h: 0.03, d: 0.9, mat: M.emissive(0xffd9a0, 0.8), x: -6.6, y: 2.31, z: 3.95, parent: gFacade, shadow: false });
    [0, 1, 2].forEach(function (i) {
      U.box({ w: 0.3, h: 0.145, d: 0.92, mat: M.stone, x: -6.30 - i * 0.3, y: -0.0725 - i * 0.145, z: 3.95, parent: gFacade });
    });
    // 二层：木饰面 + 大玻璃 + 前部小阳台
    const WOP2 = [
      { a0: 3.12, a1: 4.42, b0: H.F2, b1: 6.95 },
      { a0: -2.05, a1: -0.26, b0: 4.35, b1: 6.70 },   // 书房
      { a0: 0.44, a1: 1.55, b0: 4.35, b1: 6.70 }      // 次卧
    ];
    wallX(-6, H.ZB, 4.90, H.F2, WT, H.TE, M.stucco, WOP2, g2);
    skinX(-6, 1.56, 3.12, H.F2 + 0.02, WT - 0.03, M.wood, []);
    (function () {
      const z0 = 1.58, z1 = 3.10, n = 15, p = (z1 - z0) / (n - 1);
      for (let i = 0; i < n; i++) {
        U.box({ w: 0.06, h: 3.28, d: 0.075, mat: M.wood, x: -6.155, y: 5.32, z: z0 + i * p, parent: gFacade, shadow: true });
      }
    })();
    // 书房窗（隔墙北侧）
    addWindow({ parent: g2, axis: 'x', at: -6.065, a0: -2.05, a1: -0.26, y0: 4.35, y1: 6.70, mullions: 3, operable: true });
    // 次卧窗（隔墙南侧，与木饰面交接）
    addWindow({ parent: g2, axis: 'x', at: -6.065, a0: 0.44, a1: 1.55, y0: 4.35, y1: 6.70, mullions: 2, operable: true });
    addWindow({ parent: g2, axis: 'x', at: -6.065, a0: 3.12, a1: 4.42, y0: H.F2, y1: 6.95, type: 'door', operable: true });
    // 西侧小阳台（外挑 900）
    U.box({ w: 0.98, h: 0.17, d: 1.42, mat: M.stuccoWarm, x: -6.55, y: 3.55, z: 3.78, parent: g2 });
    U.box({ w: 1.06, h: 0.15, d: 1.5, mat: M.metal, x: -6.53, y: 3.41, z: 3.78, parent: g2 });
    railing(g2, -6.99, 3.10, -6.99, 4.44, H.F2, 1.05, { frameless: true });   // 西（外侧）
    railing(g2, -6.99, 4.44, -6.02, 4.44, H.F2, 1.05, { frameless: true });   // 南
    railing(g2, -6.99, 3.10, -6.02, 3.10, H.F2, 1.05, { frameless: true });   // 北（补）
    // 阳台上方木盒 + 深灰挑檐
    U.box({ w: 1.0, h: 0.9, d: 1.42, mat: M.wood, x: -6.52, y: 6.52, z: 3.78, parent: g2 });
    U.box({ w: 1.16, h: 0.09, d: 1.58, mat: M.metal, x: -6.52, y: 6.99, z: 3.78, parent: g2 });

    /* ---------- 右山墙（东立面） ---------- */
    const EOP = [
      { a0: -3.25, a1: -2.60, b0: 0.55, b1: 2.68 },
      { a0: 0.15, a1: 0.80, b0: 0.55, b1: 2.68 },
      { a0: 1.45, a1: 2.50, b0: 0.50, b1: 2.70 }
    ];
    wallX(6, H.ZB, H.ZF, 0, H.F2, H.TE, M.stucco, EOP, g1);
    // 石材壁柱（后角 / 中 / 前角）
    slabX(6.145, H.ZB, -3.55, 0.54, 3.60, M.stone, 0.06);
    slabX(6.145, -0.35, 1.05, 0.54, 3.60, M.stone, 0.06);
    slabX(6.145, 2.90, H.ZF, 0.54, 3.60, M.stone, 0.06);
    // 石材勒脚（整圈）
    slabX(6.16, H.ZB, H.ZF, 0.0, 0.54, M.stone, 0.09);
    // 正面勒脚在入口门洞处断开（原来 x -6~6 通长，等于在门前砌了道 54cm 高的石墙，把门堵住）
    slabZ(4.645, -6, EX0, 0.0, 0.54, M.stone, 0.09);
    slabZ(4.645, EX1, 6, 0.0, 0.54, M.stone, 0.09);
    slabZ(-4.645, -6, 6, 0.0, 0.54, M.stone, 0.09);
    slabX(-6.16, H.ZB, H.ZF, 0.0, 0.54, M.stone, 0.09);
    // 勒脚四角封角：两条勒脚在角部各止于轴线，缺 0.20×0.19 的转角
    [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(function (d) {
      U.box({ w: 0.205, h: 0.54, d: 0.19, mat: M.stone,
        x: d[0] * 6.1025, y: 0.27, z: d[1] * 4.595, parent: g1 });
    });
    addWindow({ parent: g1, axis: 'x', at: 6.09, a0: -3.25, a1: -2.60, y0: 0.55, y1: 2.68, mullions: 1, operable: true });
    addWindow({ parent: g1, axis: 'x', at: 6.09, a0: 0.15, a1: 0.80, y0: 0.55, y1: 2.68, mullions: 1 });
    addWindow({ parent: g1, axis: 'x', at: 6.09, a0: 1.45, a1: 2.50, y0: 0.50, y1: 2.70, mullions: 2 });
    // 二层：后段竖向木饰面 + 两樘高窄窗
    const EOP2 = [
      { a0: -3.35, a1: -2.80, b0: 4.25, b1: 6.55 },
      { a0: -1.75, a1: -1.20, b0: 4.25, b1: 6.55 }
    ];
    wallX(6, H.ZB, TZ, H.F2, WT, H.TE, M.stucco, EOP2, g2);
    skinX(6, H.ZB, 1.0, H.F2 + 0.02, WT - 0.04, M.wood, EOP2);
    (function () {
      const z0 = H.ZB + 0.03, z1 = 0.98, n = 25, p = (z1 - z0) / (n - 1);
      for (let i = 0; i < n; i++) {
        const zz = z0 + i * p;
        const inWin = (zz > -3.45 && zz < -2.70) || (zz > -1.85 && zz < -1.10);
        if (inWin) continue;
        U.box({ w: 0.06, h: 3.26, d: 0.075, mat: M.wood, x: 6.155, y: 5.31, z: zz, parent: gFacade, shadow: true });
      }
    })();
    addWindow({ parent: g2, axis: 'x', at: 6.09, a0: -3.35, a1: -2.80, y0: 4.25, y1: 6.55, mullions: 1, operable: true });
    addWindow({ parent: g2, axis: 'x', at: 6.09, a0: -1.75, a1: -1.20, y0: 4.25, y1: 6.55, mullions: 1 });
    // 白色压檐
    slabX(6.13, H.ZB, TZ, WT - 0.02, WT + 0.10, M.stuccoWarm, 0.14);
    // 石材竖向塔身（右立面中部，高出屋面）
    (function () {
      // 石材塔身：原来 0.60 厚、中心 5.92，内表面到 5.62，比主卧墙内皮(5.91)多侵入 29cm，
      // 站在主卧里能看到一整片室外石材（含门窗洞口）。这里只把内表面收到墙内皮，
      // 外表面（6.23）与立面进深完全不变。
      U.box({ w: 0.30, h: 4.96, d: 1.32, mat: M.stone, x: 6.08, y: 5.74, z: 1.52, parent: gFacade });
      U.box({ w: 0.66, h: 0.26, d: 1.38, mat: M.stone, x: 5.92, y: 8.17, z: 1.52, parent: gFacade });
      U.box({ w: 0.70, h: 0.12, d: 1.42, mat: M.metal, x: 5.92, y: 8.36, z: 1.52, parent: gFacade });
      for (let i = 0; i < 9; i++) {
        U.box({ w: 0.02, h: 0.02, d: 1.3, mat: M.metal, x: 6.225, y: 4.0 + i * 0.46, z: 1.52, parent: gFacade, shadow: false });
      }
    })();

    /* ---------- 背立面（按房间布置五扇窗，均可开启） ---------- */
    // 一层：餐厅 / 楼梯厅 / 厨房
    wallZ(H.ZB, -6, 6, 0, H.F2, H.TE, M.stucco, [
      { a0: -5.35, a1: -3.05, b0: 0.90, b1: 2.62 },
      { a0: -0.55, a1: 1.35, b0: 0.80, b1: 2.70 },
      { a0: 2.20, a1: 3.75, b0: 1.08, b1: 2.42 }
    ], g1);
    // 二层：书房 / 走廊（楼梯厅上方）
    wallZ(H.ZB, -6, 6, H.F2, WT, H.TE, M.stucco, [
      { a0: -5.30, a1: -3.10, b0: 4.25, b1: 6.35 },
      { a0: -0.70, a1: 0.90, b0: 4.05, b1: 6.45 },
      { a0: 2.85, a1: 3.80, b0: 4.30, b1: 6.45 }
    ], g2);
    // 餐厅：横向大窗，两分格，右扇内开
    addWindow({ parent: g1, axis: 'z', at: H.ZB, a0: -5.35, a1: -3.05, y0: 0.90, y1: 2.62, mullions: 2, operable: true, cross: true });
    // 楼梯厅：十字分格，右扇内开（与二层走廊窗上下对齐）
    addWindow({ parent: g1, axis: 'z', at: H.ZB, a0: -0.55, a1: 1.35, y0: 0.80, y1: 2.70, mullions: 2, operable: true, cross: true });
    // 厨房：窗台抬高到 1.08（橱柜上方），矮宽窗，右扇内开
    addWindow({ parent: g1, axis: 'z', at: H.ZB, a0: 2.20, a1: 3.75, y0: 1.08, y1: 2.42, mullions: 2, operable: true, cross: true });
    // 书房：靠书桌的大窗，右扇内开
    addWindow({ parent: g2, axis: 'z', at: H.ZB, a0: -5.30, a1: -3.10, y0: 4.25, y1: 6.35, mullions: 2, operable: true, cross: true });
    // 走廊：竖向长窗，给楼梯厅补光，右扇内开
    addWindow({ parent: g2, axis: 'z', at: H.ZB, a0: -0.70, a1: 0.90, y0: 4.05, y1: 6.45, mullions: 2, operable: true, cross: true });
    // 主卫：磨砂玻璃窄高窗，保护私密，右扇内开
    addWindow({ parent: g2, axis: 'z', at: H.ZB, a0: 2.85, a1: 3.80, y0: 4.30, y1: 6.45, mullions: 1, operable: true, frost: true });
    // 背面白墙补齐至屋面：实体（0.18 厚，外皮与背墙齐平）
    (function backBand() {
      const yTop = ry(H.ZB) - 0.16;
      U.box({
        w: 12.0, h: yTop - WT, d: H.TE, mat: M.stucco,
        x: 0, y: (yTop + WT) / 2, z: H.ZB, parent: gFacade, shadow: true
      });
    })();

    /* ==================== 外墙转角填芯 ==================== */
    // 立面墙与山墙各自只画到轴线交点，角部留 0.09×0.09 的 L 形通缝。
    // 这里补的实体尺寸严格等于半墙厚，落在外轮廓之内，不改变建筑尺寸。
    (function wallCorners() {
      const h = H.TE / 2;
      function core(cx, cz, y0, y1, dz?) {
        const sx = cx > 0 ? 1 : -1, sz = cz > 0 ? 1 : -1;
        const d = dz || h;
        U.box({
          w: h, h: y1 - y0, d: d, mat: M.stucco,
          x: cx + sx * h / 2, y: (y0 + y1) / 2, z: cz + sz * d / 2,
          parent: gFacade
        });
      }
      // 一层四角
      core(-6, 4.5, 0, H.CEIL1); core(6, 4.5, 0, H.CEIL1);
      core(-6, -4.5, 0, H.CEIL1); core(6, -4.5, 0, H.CEIL1);
      // 二层：两处山墙角、西段外挑角（墙到 4.90 / 正面墙到 4.94）、露台东北角（东墙止于 TZ）
      core(-6, -4.5, H.F2, WT); core(6, -4.5, H.F2, WT);
      core(-6, 4.90, H.F2, WT, 0.04);
      core(6, TZ, H.F2, WT);
      // 露台西南角：正面中段墙止于 x=1.8，露台西墙止于 z=4.5
      core(1.8, 4.5, H.F2, WT);
    })();

    /* ==================== 内墙 ==================== */
    // 一层：厨房
    wallZ(-1.55, 1.8, 6, 0, H.CEIL1, H.TI, M.wallIn, [{ a0: 2.5, a1: 3.5, b0: 0, b1: 2.2 }], g1);
    wallX(1.8, -4.5, -1.55, 0, H.CEIL1, H.TI, M.wallIn, [{ a0: -3.2, a1: -2.2, b0: 0, b1: 2.2 }], g1);
    // 一层：卫生间
    wallX(2.3, -1.55, 0.6, 0, H.CEIL1, H.TI, M.wallIn, [{ a0: -1.2, a1: -0.35, b0: 0, b1: 2.15 }], g1);
    wallZ(0.6, 1.8, 6, 0, H.CEIL1, H.TI, M.wallIn, [], g1);
    // 卫生间墙面砖
    // 面砖贴在墙体外皮：北墙内皮 z=0.54 → 砖 0.52~0.54；西隔墙内皮 x=2.36 → 砖 2.36~2.38
    U.box({ w: 3.6, h: 2.4, d: 0.02, mat: M.floorBath, x: 4.15, y: 1.2, z: 0.53, parent: g1, shadow: false });
    U.box({ w: 0.02, h: 2.4, d: 2.1, mat: M.floorBath, x: 2.37, y: 1.2, z: -0.475, parent: g1, shadow: false });
    // 一层：卧室
    wallX(1.8, 0.6, 4.5, 0, H.CEIL1, H.TI, M.wallIn, [{ a0: 1.0, a1: 1.9, b0: 0, b1: 2.15 }], g1);
    // 门套与门
    [[2.5, 3.5, -1.55, 'z'], [-3.2, -2.2, 1.8, 'x'], [-1.2, -0.35, 2.3, 'x'], [1.0, 1.9, 1.8, 'x']].forEach(function (p: [number, number, number, string]) {
      const a0 = p[0], a1 = p[1], at = p[2];
      const g = new T.Group();
      const isZ = p[3] === 'z';
      const cx = isZ ? (a0 + a1) / 2 : at;
      const cz = isZ ? at : (a0 + a1) / 2;
      g.position.set(cx, 1.075, cz);
      if (!isZ) g.rotation.y = Math.PI / 2;
      g1.add(g);
      U.box({ w: (a1 - a0) - 0.04, h: 2.11, d: 0.05, mat: M.woodPlain, parent: g });
      U.box({ w: 0.02, h: 0.2, d: 0.02, mat: M.metalLight, x: (a1 - a0) / 2 - 0.12, y: -0.05, z: 0.04, parent: g });
      U.box({ w: (a1 - a0) + 0.1, h: 0.05, d: 0.14, mat: M.woodDark, y: 1.09, parent: g });
    });

    // 二层：书房 / 卧室 隔墙
    wallX(-2.4, -4.5, 4.5, H.F2, H.CEIL2, H.TI, M.wallIn, [
      { a0: -1.6, a1: -0.7, b0: H.F2, b1: 5.75 },
      { a0: 2.4, a1: 3.3, b0: H.F2, b1: 5.75 }
    ], g2);
    wallZ(0.2, -6, -2.4, H.F2, H.CEIL2, H.TI, M.wallIn, [], g2);
    // 二层：主卧 / 卫生间
    wallX(1.8, -0.4, 2.9, H.F2, H.CEIL2, H.TI, M.wallIn, [{ a0: 0.5, a1: 1.4, b0: H.F2, b1: 5.75 }], g2);
    wallZ(-0.4, 1.8, 6, H.F2, H.CEIL2, H.TI, M.wallIn, [], g2);
    wallX(2.2, -4.5, -0.4, H.F2, H.CEIL2, H.TI, M.wallIn, [{ a0: -1.7, a1: -0.9, b0: H.F2, b1: 5.75 }], g2);
    // 二层门
    [[0.5, 1.4, 1.8, 'x', 1.4, 2.35], [2.4, 3.3, -2.4, 'x', 1.4, 2.35], [-1.6, -0.7, -2.4, 'x', 1.4, 2.35], [-1.7, -0.9, 2.2, 'x', 1.4, 2.35]].forEach(function (p: [number, number, number, string, number, number]) {
      const g = new T.Group();
      g.position.set(p[2], H.F2 + 1.075, (p[0] + p[1]) / 2);
      g.rotation.y = Math.PI / 2;
      g2.add(g);
      U.box({ w: (p[1] - p[0]) - 0.05, h: 2.05, d: 0.05, mat: M.woodPlain, parent: g });
      U.box({ w: 0.02, h: 0.2, d: 0.02, mat: M.metalLight, x: (p[1] - p[0]) / 2 - 0.12, y: -0.05, z: 0.04, parent: g });
      U.box({ w: (p[1] - p[0]) + 0.1, h: 0.05, d: 0.14, mat: M.woodDark, y: 1.05, parent: g });
    });

    // 二层洞口栏板（北侧在小平台处断开，形成通往次卧门的通口）
    railing(g2, -1.45, 2.02, 1.78, 2.02, H.F2, 1.1);
    railing(g2, 1.32, -2.4, 1.32, 1.18, H.F2, 1.1);
    // 小平台临客厅上空的两侧栏板
    railing(g2, -1.45, 2.02, -1.45, 4.44, H.F2, 1.1);

    /* ==================== 楼梯 ==================== */
    (function stairs() {
      const riser = 0.2, n = 9, run = 2.4;
      const tread = run / n;
      // 第一跑：x 0.02..1.26，z 1.0 → -1.4
      for (let i = 0; i < n; i++) {
        const y = riser * (i + 1);
        const z = 1.0 - tread * (i + 0.5);
        U.box({ w: 1.22, h: 0.2, d: tread + 0.02, mat: M.wallIn, x: 0.64, y: y - 0.1, z: z, parent: gStair });
        U.box({ w: 1.26, h: 0.05, d: tread + 0.04, mat: M.woodPlain, x: 0.64, y: y - 0.017, z: z, parent: gStair });
      }
      // 休息平台
      U.box({ w: 2.5, h: 0.16, d: 0.95, mat: M.wallIn, x: 0, y: 1.8 - 0.08, z: -1.88, parent: gStair });
      U.box({ w: 2.54, h: 0.04, d: 0.99, mat: M.woodPlain, x: 0, y: 1.81, z: -1.88, parent: gStair });
      // 第二跑：x -1.26..-0.02，z -1.4 → 1.0
      for (let i = 0; i < n; i++) {
        const y = 1.8 + riser * (i + 1);
        const z = -1.4 + tread * (i + 0.5);
        U.box({ w: 1.22, h: 0.2, d: tread + 0.02, mat: M.wallIn, x: -0.64, y: y - 0.1, z: z, parent: gStair });
        U.box({ w: 1.26, h: 0.05, d: tread + 0.04, mat: M.woodPlain, x: -0.64, y: y - 0.017, z: z, parent: gStair });
      }
      // 楼梯扶手
      function handrail(x, z1, z2, y1, y2) {
        const len = Math.hypot(z2 - z1, y2 - y1);
        const g = new T.Group();
        g.position.set(x, (y1 + y2) / 2, (z1 + z2) / 2);
        g.rotation.x = Math.atan2(-(y2 - y1), (z2 - z1));
        gStair.add(g);
        U.box({ w: 0.05, h: 0.05, d: len, mat: M.metal, parent: g });
        const cnt = Math.max(2, Math.round(len / 0.6));
        for (let i = 0; i <= cnt; i++) {
          const k = i / cnt;
          U.box({ w: 0.022, h: 0.98, d: 0.022, mat: M.metal, x: x, y: y1 + (y2 - y1) * k - 0.5, z: z1 + (z2 - z1) * k, parent: gStair });
        }
      }
      handrail(1.26, 1.0, -1.4, 0.95, 2.75);
      handrail(-1.26, -1.4, 1.0, 2.75, 4.55);
      handrail(1.26, -1.4, -2.35, 2.75, 2.75);
      // 楼梯口栏杆
      railing(g2, 0.0, 1.16, 1.3, 1.16, H.F2, 1.1);
    })();

    /* ==================== 家具与软装（独立资产库） ==================== */
    // 家具全部在 src/furniture.js 中按房间布置，避免把数百个构件塞进建模主文件。
    // 这里只保留灯光点位（顶灯属于建筑电气，不属于家具资产）。
    addLamp(-4.05, 3.3, 1.95, 'living', 0xffe0b8, 5.5);
    addLamp(-4.15, 3.3, -2.55, 'dining', 0xffe0b8, 4.5);
    addLamp(3.9, 3.3, -3.2, 'kitchen', 0xfff2dd, 4.2);
    addLamp(4.2, 3.3, 2.4, 'bed1', 0xffdcb0, 3.6);
    addLamp(4.2, 3.3, -0.5, 'bath1', 0xf2f6ff, 2.6);
    addLamp(0, 6.9, -1.0, 'hall', 0xffe0b8, 3.2);
    addLamp(-3.9, 6.9, -1.6, 'study', 0xffe0b8, 3.2);
    addLamp(-4.2, 6.9, 2.6, 'bed2', 0xffdcb0, 3.2);
    addLamp(4.2, 6.9, 1.6, 'bed3', 0xffdcb0, 3.6);
    addLamp(4.4, 6.9, -2.4, 'bath2', 0xf2f6ff, 2.8);
    addLamp(0.2, 6.9, 3.2, 'void', 0xffe6c4, 2.4);
    addLamp(0.3, 6.9, -3.4, 'corridor', 0xffe0b8, 2.2);

    /* ==================== 室外环境 ==================== */
    (function ext() {
      // 草地
      const ground = new T.Mesh(new T.CircleGeometry(46, 64), M.grass);
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = H.GY;
      ground.receiveShadow = true;
      gExt.add(ground);

      // 入口平台与台阶
      // 平台顶面 = 0.02（与室内地面、门槛石齐平），背面抵住勒脚外皮 z=4.69
      U.box({ w: 4.4, h: 0.47, d: 0.655, mat: M.pave, x: -0.2, y: H.GY + 0.235, z: 5.0175, parent: gExt });
      // 三级踏步由内向外依次降低（原来标高写反，越往外越高，等于在门前堆了个台）
      for (let i = 0; i < 2; i++) {
        const top = 0.02 - 0.1367 * (i + 1);
        U.box({ w: 4.4, h: 0.16, d: 0.34, mat: M.pave, x: -0.2, y: top - 0.08, z: 5.345 + 0.34 * (i + 0.5), parent: gExt });
      }
      // 前庭铺装
      U.box({ w: 11.6, h: 0.06, d: 2.6, mat: M.pave, x: 0, y: H.GY + 0.03, z: 6.8, parent: gExt });
      // 步道
      U.box({ w: 2.2, h: 0.05, d: 8.5, mat: M.pave, x: -0.2, y: H.GY + 0.025, z: 11.5, parent: gExt });
      // 侧院木平台
      U.box({ w: 3.0, h: 0.12, d: 4.4, mat: M.woodPlain, x: -7.6, y: H.GY + 0.06, z: 1.6, parent: gExt });
      // 绿篱
      function hedge(x, z, w, d) {
        for (let i = 0; i < Math.max(2, Math.round((w + d) / 0.8)); i++) {
          const p = F.shrub(0.42);
          p.position.set(x + (rnd() - 0.5) * w, H.GY + 0.3, z + (rnd() - 0.5) * d);
          gExt.add(p);
        }
      }
      hedge(-7.2, 7.2, 8.5, 0.7);
      hedge(7.2, 7.2, 8.5, 0.7);
      hedge(-8.4, 0, 0.8, 8);
      hedge(8.4, 1.6, 0.8, 8);
      // 树
      [[-9.5, 4.0, 3.0], [-10.5, -3.5, 2.6], [9.6, -4.6, 3.2], [10.2, 3.2, 2.8], [-4.5, 13, 3.4], [5.2, 13.5, 3.0], [11.5, 9.5, 2.4]].forEach(function (p) {
        const t = F.tree(p[2], 1.15, 0);
        t.position.set(p[0], H.GY, p[1]);
        t.rotation.y = rnd() * 3;
        gExt.add(t);
      });
      // 入口种植池
      [[-2.6, 5.5], [2.2, 5.5]].forEach(function (p) {
        U.box({ w: 1.0, h: 0.42, d: 0.7, mat: M.concrete, x: p[0], y: H.GY + 0.21, z: p[1], parent: gExt });
        const pl = F.plant(1.0, 1); pl.position.set(p[0], H.GY + 0.42, p[1]); gExt.add(pl);
      });
      // 草坪灯
      [-4, 0.6, 5].forEach(function (x) {
        U.cyl({ r: 0.03, h: 0.6, mat: M.metal, x: x, y: H.GY + 0.3, z: 8.2, parent: gExt });
        U.cyl({ r: 0.06, h: 0.1, mat: M.emissive(0xffd9a0, 1.2), x: x, y: H.GY + 0.62, z: 8.2, parent: gExt, shadow: false });
      });
      // 围墙（远处矮墙）
      U.box({ w: 26, h: 0.8, d: 0.22, mat: M.concrete, x: 0, y: H.GY + 0.4, z: 17, parent: gExt });
    })();

    /* ==================== 设备（安全 / 绿色 / 智慧） ==================== */
    const devices: Record<string, any> = {};
    (function devicesBuild() {
      // 屋顶光伏
      const pvG = new T.Group();
      gRoof.add(pvG);
      const spots = [];
      for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) spots.push([-4.95 + c * 1.96, -3.45 + r * 2.05, true]);
      for (let c = 0; c < 2; c++) for (let r = 0; r < 2; r++) spots.push([3.35 + c * 2.05, -3.55 + r * 2.05, false]);
      for (let si = 0; si < spots.length; si++) {
        {
          const x = spots[si][0], z = spots[si][1], onSlope = spots[si][2];
          const g = new T.Group();
          g.position.set(x, (onSlope ? ry(z) : FT) + 0.15, z);
          g.rotation.x = onSlope ? -SL : -0.16;
          pvG.add(g);
          U.box({ w: 1.9, h: 0.05, d: 1.05, mat: M.pv, parent: g });
          U.box({ w: 1.94, h: 0.03, d: 1.09, mat: M.pvFrame, y: -0.035, parent: g });
          for (let i = 0; i < 3; i++) U.box({ w: 0.012, h: 0.052, d: 1.02, mat: M.pvFrame, x: -0.7 + i * 0.7, parent: g });
          U.box({ w: 0.05, h: 0.22, d: 0.05, mat: M.metal, y: -0.13, z: 0.4, parent: g });
          U.box({ w: 0.05, h: 0.22, d: 0.05, mat: M.metal, y: -0.13, z: -0.4, parent: g });
        }
      }
      devices.pv = pvG;
      // 屋顶雨水收集口 / 水箱
      U.cyl({ r: 0.42, h: 0.85, mat: M.metalLight, x: 5.0, y: FT + 0.53, z: -3.6, parent: gRoof });
      devices.tank = new T.Object3D();
      devices.tank.position.set(5.0, FT + 0.96, -3.6);
      gRoof.add(devices.tank);
      // 落水管
      [[-5.85, 4.35], [5.85, 3.2]].forEach(function (p) {
        U.cyl({ r: 0.055, h: 7.0, mat: M.metal, x: p[0], y: 3.5, z: p[1], parent: g1 });
      });

      // 安全设备（可点击）
      const comps = [];
      function comp(obj, data) {
        obj.userData.comp = data;
        comps.push({ obj: obj, data: data });
        return obj;
      }
      // 烟感（吊顶）
      [[-4.2, 3.28, 3.4], [-4.1, 3.28, -2.6], [4.2, 3.28, 2.4], [-3.9, 6.88, -1.4], [4.2, 6.88, 1.6]].forEach(function (p, i) {
        const g = new T.Group();
        g.position.set(p[0], p[1], p[2]);
        (p[1] > 5 ? gF2 : gF1).add(g);
        U.cyl({ r: 0.09, h: 0.035, mat: M.white, parent: g, shadow: false });
        const dot = U.sph({ r: 0.017, mat: M.emissive(0x36ff9a, 1.6), y: -0.025, parent: g, shadow: false });
        comp(g, {
          type: 'sensor', name: '独立式烟感探测器 SD-0' + (i + 1), status: 'ok',
          fn: '光电感应监测烟雾浓度，浓度超阈值 3 秒内本地声光报警并推送至住户终端。',
          maint: '每月自检一次，每 2 年更换电池，每 5 年更换整机。',
          loc: p[1] > 5 ? '二层' : '一层', dot: dot
        });
      });
      // 燃气报警器（厨房）
      (function () {
        const g = new T.Group();
        g.position.set(2.15, 2.2, -1.62); gF1.add(g);
        U.box({ w: 0.16, h: 0.11, d: 0.05, mat: M.white, parent: g });
        const dot = U.sph({ r: 0.012, mat: M.emissive(0x36ff9a, 1.6), x: 0.05, y: 0.02, z: 0.03, parent: g, shadow: false });
        comp(g, {
          type: 'sensor', name: '可燃气体探测器 JT-GD01', status: 'ok',
          fn: '实时监测天然气浓度，达到爆炸下限 8% 时联动切断燃气电磁阀并开启排风。',
          maint: '每半年用标准气体标定，传感器寿命 3 年。',
          loc: '厨房', dot: dot
        });
      })();
      // 燃气阀门
      (function () {
        const g = new T.Group();
        g.position.set(1.9, 0.55, -4.3); gF1.add(g);
        U.cyl({ r: 0.045, h: 0.18, mat: M.metalLight, parent: g, rx: Math.PI / 2 });
        const lever = U.box({ w: 0.16, h: 0.03, d: 0.03, mat: new T.MeshStandardMaterial({ color: 0xff5a52, roughness: 0.5 }), parent: g });
        comp(g, {
          type: 'valve', name: '燃气紧急切断阀 DN20', status: 'ok',
          fn: '接收报警信号后 1 秒内自动关闭，亦可手动旋转 90° 切断气源。',
          maint: '每季度活动阀芯一次，防止结垢卡涩。',
          loc: '厨房', extra: lever
        });
      })();
      // 源模型卧室墙在 x=1.8，展示页随通道扩宽把墙和玄关灭火器东移 0.5 m。
      [[1.59, 0.02, 3.54], [2.28, 0.02, -4.22]].forEach(function (p, i) {
        const g = new T.Group();
        g.position.set(p[0], p[1], p[2]); gF1.add(g);
        U.cyl({ r: 0.09, h: 0.5, mat: new T.MeshStandardMaterial({ color: 0xc8352c, roughness: 0.5 }), y: 0.25, parent: g });
        U.cyl({ r: 0.035, h: 0.1, mat: M.metal, y: 0.55, parent: g });
        comp(g, {
          type: 'extinguisher', name: '手提式干粉灭火器 MFZ/ABC4', status: 'ok',
          fn: '4kg 干粉，适用于 A/B/C 类火灾，射程 4m，位于疏散路径 15m 覆盖范围内。',
          maint: '压力表指针须在绿区；每 5 年水压试验，每 1 年称重检查。',
          loc: i === 0 ? '一层玄关' : '一层厨房'
        });
      });
      // 消火栓（室外）
      (function () {
        const g = new T.Group();
        g.position.set(-6.7, H.GY, 5.4); gExt.add(g);
        U.cyl({ r: 0.08, h: 0.9, mat: new T.MeshStandardMaterial({ color: 0xc8352c, roughness: 0.5 }), y: 0.45, parent: g });
        U.cyl({ r: 0.11, h: 0.1, mat: M.metal, y: 0.92, parent: g });
        comp(g, {
          type: 'hydrant', name: '室外消火栓 DN100', status: 'ok',
          fn: '提供 15L/s 消防供水，服务半径 120m，接口朝向消防车道。',
          maint: '每季度放水检查，冬季做保温处理。',
          loc: '前庭'
        });
      })();
      // 应急照明 + 疏散指示
      (function () {
        const g = new T.Group();
        g.position.set(1.45, 2.6, 1.6); g1.add(g);
        U.box({ w: 0.06, h: 0.22, d: 0.12, mat: M.white, parent: g });
        const dot = U.box({ w: 0.02, h: 0.16, d: 0.09, mat: M.emissive(0x8effc9, 1.4), x: 0.04, parent: g, shadow: false });
        comp(g, {
          type: 'light', name: '应急照明灯 + 疏散指示', status: 'ok',
          fn: '断电后自动切换蓄电池供电，持续 ≥90min，指示最近疏散方向。',
          maint: '每月按试验按钮，每半年放电测试。',
          loc: '一层楼梯口', dot: dot
        });
      })();
      // 防火门
      (function () {
        const g = new T.Group();
        g.position.set(1.3, 1.05, 0.4); g2.add(g);
        U.box({ w: 0.05, h: 2.1, d: 0.9, mat: new T.MeshStandardMaterial({ color: 0x6b6f70, roughness: 0.7, metalness: 0.3 }), parent: g });
        comp(g, {
          type: 'door', name: '乙级防火门 FM1021', status: 'ok',
          fn: '耐火完整性 ≥1.0h，常闭式，闭门器自动复位，阻断楼梯间烟气。',
          maint: '每月检查闭门器与顺序器，禁止堆放杂物阻挡。',
          loc: '二层楼梯间'
        });
      })();
      // 阳台栏杆（防坠落）
      (function () {
        const g = new T.Group();
        g.position.set(3.9, 4.15, 4.44); g2.add(g);
        U.box({ w: 4.06, h: 0.05, d: 0.06, mat: M.metal, parent: g });
        comp(g, {
          type: 'guard', name: '阳台玻璃栏板（防坠落）', status: 'ok',
          fn: '高度 1100mm，钢化夹胶玻璃，可承受 1.0kN/m 水平荷载，防止儿童攀爬坠落。',
          maint: '每半年检查驳接爪螺栓扭矩与玻璃有无自爆裂纹。',
          loc: '二层阳台'
        });
      })();
      // 外窗限位
      (function () {
        const g = new T.Group();
        g.position.set(-4.3, 5.6, 4.9); g2.add(g);
        U.box({ w: 0.5, h: 0.03, d: 0.03, mat: M.metal, parent: g });
        comp(g, {
          type: 'window', name: '外窗安全限位器', status: 'ok',
          fn: '开启宽度限制 100mm，兼顾通风与防坠落，可一键解锁满足逃生。',
          maint: '每年检查限位块磨损情况。',
          loc: '二层南向窗'
        });
      })();
      // 配电箱
      (function () {
        const g = new T.Group();
        g.position.set(1.88, 1.5, 0.15); gF1.add(g);
        U.box({ w: 0.04, h: 0.5, d: 0.34, mat: M.white, parent: g });
        comp(g, {
          type: 'power', name: '户内配电箱 + 漏电保护', status: 'ok',
          fn: '总开关 63A，照明/插座/空调/厨房分路，30mA 漏电保护 0.1s 动作。',
          maint: '每月按试验按钮，每年检查接线端子温升。',
          loc: '一层玄关'
        });
      })();
      // 智能门锁 / 摄像头 / 环境监测
      (function () {
        const g = new T.Group();
        g.position.set(1.12, 1.1, 4.06); gFacade.add(g);
        U.box({ w: 0.03, h: 0.22, d: 0.1, mat: M.metal, parent: g });
        const dot = U.cyl({ r: 0.012, h: 0.02, mat: M.emissive(0x57d0c0, 1.8), x: 0.02, y: 0.06, parent: g, rz: Math.PI / 2, shadow: false });
        comp(g, {
          type: 'lock', name: '智能门锁（指纹 / 密码 / NFC）', status: 'ok',
          fn: '活体指纹识别 0.3s 开锁，虚位密码防窥，异常试开自动抓拍并推送。',
          maint: '每半年更换电池，定期更新指纹模板。',
          loc: '入户门', dot: dot
        });
      })();
      devices.comps = comps;
    })();

    /* ==================== 汇总 ==================== */
    const house = {
      furnitureError: null,
      root: root,
      groups: { g1: g1, g2: g2, gRoof: gRoof, gFacade: gFacade, gStair: gStair, gF1: gF1, gF2: gF2, gExt: gExt },
      lamps: lamps,
      windows: winReg,
      doors: doorsReg,
      openings: openReg,
      devices: devices,
      comps: devices.comps,
      size: H
    };
    // 家具与室内软装（src/furniture.js）
    if (HV.buildFurniture) {
      try { HV.buildFurniture(house); }
      catch (e) { console.warn('[Furniture] 布置失败：', e); house.furnitureError = String(e && e.stack || e); }
    }
    return house;
  };
})();
