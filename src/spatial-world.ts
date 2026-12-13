/* 在加载后的住宅上统一构造门洞、无障碍坡道、碰撞层和跨层通路。坐标单位为米。 */
function createSpatialWorld() {
  const HV = window.HV, T = THREE;
  type Point = number[];
  type Rect = [number, number, number, number]; // x0, z0, x1, z1
  type Door = {
    id: string, name: string, hinge: import('three').Object3D, rect: Rect, y: number,
    open: boolean, locked: boolean, travel: number, exterior?: any, panel?: any
  };
  const doors: Door[] = [], dynamic: import('three').Object3D[] = [];
  const points: Record<string, Point> = {
    LIVING: [-3.4, 0, 3.5], ENTRY: [0, 0, 3.3], DINING: [-2.6, 0, -2.5],
    BATH1: [3.2, 0, -.5], BEDROOM1: [3.2, 0, 2.25], KITCHEN: [3.4, 0, -2.75],
    CORRIDOR: [-1.9, 3.6, 2.7], STUDY: [-3.6, 3.6, -1.3], MASTER: [2.7, 3.6, 1],
    BATH2: [3.6, 3.6, -1.3], BEDROOM2: [-3.2, 3.6, 2.65], TERRACE: [3, 3.6, 3.45],
    COURT: [-1.6, -.45, 12], EXIT: [0, -.45, 9.6], SIDE: [-7.6, -.45, 4]
  };
  const stairs = [[.65, 0, 1.4], [.65, 0, 1], [.65, 1.8, -1.4], [.65, 1.8, -1.85],
    [-.65, 1.8, -1.85], [-.65, 1.8, -1.4], [-.65, 3.6, 1], [-.65, 3.6, 1.5]];
  let chair: import('three').Group;
  const obstruction: Rect = [-.7, 3.45, .7, 3.93];
  let imported: Rect;
  function setImported(bounds?: import('three').Box3) {
    imported = bounds && [bounds.min.x, bounds.min.z, bounds.max.x, bounds.max.z];
    HV.residents?.replan?.();
    HV.inspector?.access.replan();
    HV.themes?.safety?.replan?.();
  }

  let seat: import('three').Group, seatDown = true;
  function toggleSeat() {
    seatDown = !seatDown;
    return seatDown;
  }

  const nightLights = [
    { room: 'bed1', x: 2.36, z: 2.4, side: 1, level: 0 },
    { room: 'bath1', x: 2.38, z: .18, side: 1, level: 0 },
    { room: 'hall', x: 2.24, z: .34, side: -1, level: 0 },
    { room: 'hall', x: 2.24, z: 2.78, side: -1, level: 0 },
    { room: 'living', x: -1.93, z: 2.65, side: 1, level: 0 }
  ];
  let lens: import('three').InstancedMesh, pools: import('three').InstancedMesh;
  const tint = new T.Color();
  function addFootlights(parent, part, metal) {
    // 贴近地面的漫射光斑和发光面各一次绘制，不占实时点光源名额。
    const data = new Uint8Array(32 * 32 * 4).fill(255);
    for (let i = 0; i < 1024; i++) {
      const u = (i % 32) / 31, v = Math.floor(i / 32) / 31 - .5;
      data[4 * i + 3] = 185 * Math.pow(1 - u, 2) * Math.exp(-v * v * 28);
    }
    const tex = new T.DataTexture(data, 32, 32);
    tex.magFilter = T.LinearFilter;
    tex.needsUpdate = true;
    lens = new T.InstancedMesh(new T.BoxGeometry(.008, .045, .14),
      new T.MeshBasicMaterial({ toneMapped: false }), nightLights.length);
    pools = new T.InstancedMesh(new T.PlaneGeometry(.94, 1.16).rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: T.AdditiveBlending }),
      nightLights.length);
    lens.name = 'FootlightLens';
    pools.name = 'FootlightPool';
    const m = new T.Matrix4();
    nightLights.forEach(({ x, z, side }, i) => {
      part(parent, 'FootlightHousing', metal, .022, .09, .19, x + .01 * side, .19, z);
      lens.setMatrixAt(i, m.makeTranslation(x + .022 * side, .19, z));
      pools.setMatrixAt(i, m.makeRotationY(side > 0 ? 0 : Math.PI).setPosition(x + .475 * side, .023, z));
      lens.setColorAt(i, tint.setHex(0x302922));
      pools.setColorAt(i, tint.setHex(0));
    });
    parent.add(lens, pools);
    dynamic.push(lens, pools);
    pools.visible = false;
  }

  function updateFootlights(dt: number) {
    const state = HV.sim?.state;
    if (!state) return;
    const night = state.devices.light && state.environment.dayFactor < .18;
    const wheelchair = HV.residents.wheelchair;
    let lit = false;
    nightLights.forEach((lamp, i) => {
      const near = ({ x, y, z }) => y < 1.8 && Math.hypot(x - lamp.x, z - lamp.z) < 2.2;
      const present = night && (HV.app.people.some(p => p.root.visible && near(p.root.position)) ||
        wheelchair?.visible && near(wheelchair.position) || HV.walk?.grounded && near(HV.app.camera.position));
      const target = present ? .38 + .62 * state.lights[lamp.room] : 0;
      if (lamp.level !== target) {
        const gap = target - lamp.level;
        lamp.level += Math.abs(gap) < .005 ? gap : gap * Math.min(1, dt * (present ? 9 : 3));
        lens.setColorAt(i, tint.setHex(0xffdf99).multiplyScalar(.025 + lamp.level));
        pools.setColorAt(i, tint.setHex(0xffbe6d).multiplyScalar(lamp.level));
        lens.instanceColor.needsUpdate = pools.instanceColor.needsUpdate = true;
      }
      lit ||= lamp.level > 0;
    });
    pools.visible = lit;
  }

  function init(house) {
    const { root, groups: { g1, g2, gExt } } = house;
    const get = name => root.getObjectByName(name);
    const mesh = n => get('mesh_' + String(n).padStart(4, '0'));
    function part(parent, name, material, w, h, d, x, y, z) {
      const o = new T.Mesh(new T.BoxGeometry(w, h, d), material);
      o.name = name;
      if (/^(BathTile|Landing|StairLip|AccessibleRamp)/.test(name)) o.userData.name = 'V28_' + name;
      o.position.set(x, y, z);
      o.castShadow = o.receiveShadow = true;
      parent.add(o);
      return o;
    }
    // 保留导出节点和顶点顺序，以便 UV2 仍能绑定。新增补片不复用原节点的光照图键。
    function span(o, axis, oldSize, lo, hi) {
      o.position[axis] = (lo + hi) / 2;
      o.scale[axis] = (hi - lo) / oldSize;
    }
    const metal = mesh(2072).material, wood = mesh(419).material;
    const tile = mesh(385).material;
    // 一层卫生间门洞扩至 1 m；原面砖是贯穿整个门洞的一整面墙。
    span(mesh(377), 'z', .85, -1.2, -.2);
    span(mesh(379), 'z', .95, -.2, .6);
    span(mesh(385), 'z', 2.1, -.2, .52);
    part(g1, 'BathTileBack', tile, .02, 2.4, .29, 2.37, 1.2, -1.345);
    part(g1, 'BathTileTop', tile, .02, .25, 1, 2.37, 2.275, -.7);
    // 卧室西墙与卫生间对齐，楼梯东侧原有的 45 cm 瓶颈消失。
    span(mesh(381), 'x', 4.2, 2.3, 6);
    for (const n of [387, 389, 391]) mesh(n).position.x = 2.3;
    span(mesh(389), 'z', .9, 1, 2);
    span(mesh(391), 'z', 2.6, 2, 4.5);
    get('DEC_BED1_CURTAIN_01').position.x += .32;
    get('DEC_LIVING_GALLERY_01').position.x += .5;
    // 卧室西墙移动后，应急灯背板也要贴上门楣。
    const emergency = house.comps.find(c => c.obj.name.startsWith('HVC010')).obj;
    emergency.position.x = mesh(389).position.x - .06 - .03;
    emergency.rotation.y = Math.PI;
    const panel = house.comps.find(c => c.obj.name.startsWith('HVC014')).obj;
    panel.position.set(2.22, 1.4, 2.4);
    panel.rotation.y = Math.PI;
    // 两个原本挡门的毛巾架改挂在盥洗区侧墙。移开挡住西侧出口的盆栽。
    for (const [name, x, y, z] of [['BATH1', 3.95, 1.14, -1.43], ['BATH2', 4.55, 4.74, -.52]] as const) {
      const bar = get('FUR_' + name + '_RAIL_01');
      bar.position.set(x, y, z);
      bar.rotation.y = name === 'BATH1' ? 0 : Math.PI;
    }
    get('DEC_LIVING_PLANT_01').position.set(-5.55, .02, -.05);
    span(get('stone_2326'), 'z', 9, -4.5, 3.48);
    // 二层廊板往楼梯井内补出 55 cm，与末级踏步衔接，同时让开主卧门。
    const rail = get('grp_1279');
    span(rail, 'z', 3.58, -2.4, .63);
    get('grp_1305').position.z = .63;
    part(g2, 'LandingExtension', mesh(441).material, 1.3, .2, .61, .65, 3.5, .895);
    part(g2, 'LandingFinish', mesh(461).material, 1.3, .02, .61, .65, 3.61, .895);
    part(g2, 'StairLip', mesh(461).material, 1.3, .16, .18, -.65, 3.54, 1.11);
    // 前厅外的平台加深，坡道与台阶并排，水平长度 5.64 m，高差 0.47 m。
    const pave = mesh(5560).material;
    span(mesh(5560), 'z', .655, 4.69, 5.6);
    for (const n of [5562, 5564]) {
      span(mesh(n), 'x', 4.4, -.8, 2);
      mesh(n).position.z += .255;
    }
    const angle = Math.atan(1 / 12), run = Math.hypot(5.64, .47);
    part(gExt, 'AccessibleRamp', pave, 1.6, .12, run, -1.6, -.275, 8.42).rotation.x = angle;
    for (const x of [-2.36, -.84]) {
      for (const h of [.04, .68, .88]) {
        part(gExt, 'RampRail', metal, .052, h === .04 ? .09 : .045, run, x, -.215 + h, 8.42).rotation.x = angle;
      }
      for (let i = 0; i <= 6; i++) {
        part(gExt, 'RampPost', metal, .04, .88, .04, x, .46 - .47 * i / 6, 5.6 + .94 * i);
      }
    }
    // 坐便器侧边与后墙扶手，淋浴区增设固定扶手。
    part(g1, 'GrabRail', metal, .64, .04, .04, 5.44, .83, .45);
    part(g1, 'GrabRail', metal, .04, .04, .7, 5.82, .78, .08);
    part(g1, 'GrabRail', metal, .04, .8, .04, 5.82, 1.1, -.8);
    for (const x of [5.16, 5.72]) part(g1, 'GrabMount', metal, .04, .04, .07, x, .83, .485);
    for (const z of [-.25, .41]) part(g1, 'GrabMount', metal, .09, .04, .04, 5.865, .78, z);
    for (const y of [.73, 1.47]) part(g1, 'GrabMount', metal, .09, .04, .04, 5.865, y, -.8);

    // 折叠座椅与淋浴地板均在玻璃隔间内。板条沿长边留缝，座面外缘和支架端部倒圆。
    const steel = get('metal_steel_3661').material;
    seat = new T.Group();
    seat.name = 'FoldingShowerSeat';
    seat.position.set(5.84, .48, -.505);
    g1.add(seat);
    dynamic.push(seat);
    const slats = [];
    for (let i = 0; i < 4; i++) {
      const x = -.418 + i * .102, w = .095, z = .213, r = .022;
      const shape = new T.Shape();
      shape.moveTo(x + r, -z);
      shape.lineTo(x + w - r, -z);
      shape.quadraticCurveTo(x + w, -z, x + w, -z + r);
      shape.lineTo(x + w, z - r);
      shape.quadraticCurveTo(x + w, z, x + w - r, z);
      shape.lineTo(x + r, z);
      shape.quadraticCurveTo(x, z, x, z - r);
      shape.lineTo(x, -z + r);
      shape.quadraticCurveTo(x, -z, x + r, -z);
      slats.push(shape);
    }
    const board = new T.Mesh(new T.ExtrudeGeometry(slats, {
      depth: .023, bevelThickness: .003, bevelSize: .002, bevelSegments: 2, curveSegments: 4
    }).rotateX(-Math.PI / 2), wood);
    board.name = 'RoundedSeatSlats';
    board.castShadow = board.receiveShadow = true;
    seat.add(board);
    for (const dz of [-.16, .16]) {
      part(g1, 'SeatFixing', steel, .067, .14, .055, 5.875, .44, -.505 + dz);
      part(seat, 'SeatSupport', steel, .36, .034, .033, -.184, -.021, dz);
      const pin = new T.Mesh(new T.CylinderGeometry(.026, .026, .08, 16).rotateX(Math.PI / 2), steel);
      pin.name = 'SeatPivot';
      pin.position.set(5.84, .465, -.505 + dz);
      pin.castShadow = pin.receiveShadow = true;
      g1.add(pin);
    }
    const grip = new T.MeshStandardMaterial({ color: 0x819490, roughness: .98 });
    for (let i = -7; i <= 7; i++) {
      if (i) part(g1, 'ShowerGrip', grip, .033, .005, 1.17, 5.2 + i * .08, .062, -.8);
    }
    addFootlights(g1, part, metal);

    for (const [i, d] of house.doors.entries()) {
      const rect: Rect = i === 2 ? [-6.12, 3.55, -6, 4.35] : [i ? 0 : -.95, 3.91, i ? .95 : 0, 4];
      doors.push({ id: 'HVD00' + i, name: ['正门左扇', '正门右扇', '侧门'][i], y: 0, rect,
        hinge: d.hinge, exterior: d, travel: d.sign * 1.52, open: false, locked: false });
    }
    // 门扇与把手一起入墙，门楣保持不动。室内门不受旧场景的外门总开关联动。
    function pocket(n, name, x, z, width, travel) {
      const leaf = mesh(n), frame = leaf.parent, handle = mesh(n + 2), lintel = mesh(n + 4);
      frame.position.x = x;
      frame.position.z = z;
      if (n === 411 || n === 419) {
        const old = n === 411 ? .85 : .9;
        leaf.scale.x = (width - .04) / (old - .04);
        lintel.scale.x = (width + .1) / (old + .1);
        handle.position.x = width / 2 - .12;
      }
      const hinge = new T.Group();
      hinge.name = 'Pocket_' + n;
      frame.add(hinge);
      hinge.add(leaf, handle);
      dynamic.push(hinge);
      const dx = n === 395 ? width / 2 : .04, dz = n === 395 ? .04 : width / 2;
      doors.push({ id: hinge.name, name, hinge, rect: [x - dx, z - dz, x + dx, z + dz],
        y: n > 1000 ? 3.6 : 0, open: false, locked: false, travel });
    }
    pocket(395, '厨房内门', 3, -1.55, 1, 1);
    pocket(403, '厨房门', 1.8, -2.7, 1, 1);
    pocket(411, '一层卫生间门', 2.3, -.7, 1, -1);
    pocket(419, '一层卧室门', 2.3, 1.5, 1, -1);
    pocket(1235, '主卧门', 1.8, .95, .9, .9);
    pocket(1243, '次卧门', -2.4, 2.85, .9, .9);
    pocket(1251, '书房门', -2.4, -1.15, .9, .9);
    pocket(1259, '主卫门', 2.2, -1.3, .8, .8);
    const fire = house.comps.find(c => c.obj.name.startsWith('HVC011')).obj;
    fire.position.set(-.65, 4.67, 1.15);
    fire.rotation.y = Math.PI / 2;
    fire.scale.z = 1.26 / .9;
    const slide = new T.Group();
    g2.add(slide);
    slide.add(fire);
    doors.push({ id: 'HVC011', name: '楼梯间防火门', hinge: slide, rect: [-1.3, 1.12, 0, 1.18],
      y: 3.6, open: false, locked: false, travel: 1.3 });
    // 露台门改为向右推开，出口对齐床尾过道。
    const left = house.windows.find(w => w.panel?.name.startsWith('HVW005'));
    const right = house.windows.find(w => w.panel?.name.startsWith('HVW006'));
    left.delta = 1.42;
    right.delta = 0;
    get('DEC_MASTER_CURTAIN_01').position.x -= .22;
    get('FUR_TERRACE_CHAIR_01').position.x -= .7;
    doors.push({ id: 'HVW005', name: '露台推拉门', hinge: left.panel, panel: left,
      rect: [2.37, 2.83, 3.78, 3], y: 3.6, open: false, locked: false, travel: left.delta });

    // 将床尾凳挪作玄关障碍演示，床头靠墙，给轮椅留出回转余量。
    const bed = get('FUR_BED1_BED_01');
    bed.scale.z = .88;
    bed.position.x += .134;
    const vanity = get('FUR_BATH1_VANITY_01'), mirror = get('FUR_BATH1_MIRROR_01');
    vanity.scale.x = mirror.scale.x = .62;
    vanity.position.x = mirror.position.x = 4.44;
    const tray = get('DEC_BATH1_ACC_01');
    tray.position.x = 4.20;
    tray.scale.x = .65;

    chair = get('FUR_BED1_BENCH_01');
    chair.name = 'EntryBench';
    chair.position.set(0, .02, 3.69);
    chair.rotation.set(0, 0, 0);
    chair.visible = false;
    g1.add(chair);
    dynamic.push(chair, slide, left.panel, right.panel, ...house.doors.map(d => d.hinge));
    root.updateMatrixWorld(true);
    buildMaps(house);
  }

  // 每层一张 10 cm 栅格。静态障碍只在模型就绪时膨胀一次；临时障碍仅覆盖查询副本。
  const W = 201, N = W * W;
  const index = (x, z) => 100 + Math.round(x * 10) + W * (70 + Math.round(z * 10));
  const X = i => (i % W - 100) / 10, Z = i => (Math.floor(i / W) - 70) / 10;
  const radius = wheelchair => wheelchair ? .36 : .23;
  const maps: Uint8Array[] = [];
  function paint(map, [x0, z0, x1, z1]: Rect, r) {
    for (let z = Math.ceil((z0 - r) * 10); z <= Math.floor((z1 + r) * 10); z++) {
      const a = Math.max(1, 100 + Math.ceil((x0 - r) * 10));
      const b = Math.min(W - 2, 100 + Math.floor((x1 + r) * 10));
      const row = (z + 70) * W;
      if (row >= 0 && row < N && a <= b) map.fill(1, row + a, row + b + 1);
    }
  }
  function buildMaps(house) {
    const boxes: Rect[][] = [
      [ // 外墙、入口门斗、楼梯井和坡道两侧防护栏。
        [-6.2, -4.68, 6.2, -4.41], [5.9, -4.5, 6.2, 4.68], [-6.2, -4.5, -5.9, 3.55],
        [-6.2, 4.3, -5.9, 4.68], [-6.2, 4.41, -1.55, 4.68], [1.55, 4.41, 6.2, 4.68],
        [-1.65, 3.89, -.95, 4.04], [.95, 3.89, 1.65, 4.04], [-1.65, 4, -1.53, 4.5], [1.53, 4, 1.65, 4.5],
        [-1.28, -2.38, 1.28, 1.02], [-2.4, 4.69, -2.32, 11.25], [-.86, 5.6, -.8, 11.25],
        [1.95, 4.69, 2, 6.28], [.51, 8.1, .69, 8.3], [.3, 11.1, .5, 11.3], [-3.5, 8.1, -3.3, 8.3]
      ], [
        [-10, -7, 10, -4.41], [-10, -4.5, -5.91, 13], [5.91, -4.5, 10, 13],
        [-6, 4.75, -2.4, 13], [-2.4, 4.4, 6, 13], [-1.45, 2.02, 1.8, 4.5],
        [-1.3, -2.4, 0, 1.02], [0, -2.4, 1.34, .74],
        [1.8, 2.81, 2.37, 3], [3.78, 2.81, 6, 3]
      ]
    ];
    // 使用修正后的 GLB 世界包围盒，不依赖导出时的家具原点与朝向。
    house.root.traverse(o => {
      if (!(o.isMesh && o.material.name === 'wallIn_WEB' && o.parent !== house.groups.gStair) &&
          !/^(FUR_|DEC_|HVC00[7-9]|HVC014)/.test(o.name)) return;
      const { min, max } = new T.Box3().setFromObject(o);
      for (const level of [0, 1]) {
        const y = level * 3.6;
        if (max.y > y + .1 && min.y < y + 1.7) boxes[level].push([min.x, min.z, max.x, max.z]);
      }
    });
    for (const level of [0, 1]) {
      for (const chairMode of [false, true]) {
        const map = new Uint8Array(N), r = radius(chairMode);
        for (let i = 0; i < W; i++) map[i] = map[N - 1 - i] = map[i * W] = map[i * W + W - 1] = 1;
        for (const box of boxes[level]) paint(map, box, r);
        if (chairMode && !level) {
          paint(map, [-.8, 5.6, 2, 6.28], r);
          paint(map, [-6.75, 3.49, -6.18, 4.41], r);
        }
        maps.push(map);
      }
    }
  }
  const stairZone = (x, z) => Math.abs(x) <= 1.28 && z <= 1.02 && z >= -2.38;
  function onStairs(x, y, z) {
    return stairZone(x, z) && !(x > 0 && y > 2.7 && z >= .6);
  }
  function floor([x, y, z]: Point) {
    if (onStairs(x, y, z)) {
      const climb = Math.max(0, Math.min(1.8, (1 - z) * .75));
      return x > 0 ? climb : 3.6 - climb;
    }
    if (y > 2.7) return 3.6;
    if (x >= -2.4 && x <= 2 && z >= 4.5) {
      if (z <= 5.60001) return 0;
      if (x <= -.8) return Math.max(-.45, .02 - (z - 5.6) / 12);
      if (z < 6.28) return z < 5.94 ? -.137 : -.273;
    }
    if (z >= 3.49 && z <= 4.41 && x < -6.2 && x >= -6.75) return x >= -6.45 ? 0 : -.145;
    if (x <= -6.21 && x >= -9.1 && z >= -.6 && z <= 3.80001) return -.33;
    return Math.abs(x) <= 6.2 && Math.abs(z) <= 4.68 ? 0 : -.45;
  }
  function inside(x, z, [a, b, c, d]: Rect, r) {
    return x >= a - r && x <= c + r && z >= b - r && z <= d + r;
  }
  function blocked([x, y, z]: Point, wheelchair = false, canOpen = false) {
    const r = radius(wheelchair);
    if (onStairs(x, y, z)) {
      return wheelchair || Math.abs(x) > 1.26 - r || z < -2.36 + r ||
        z > -1.4 - r && Math.abs(x) < r || Math.abs(floor([x, y, z]) - y) > .3;
    }
    if (Math.abs(x) > 10 || z < -7 || z > 13) return false;
    const mouth = !wheelchair && z > 1 && z < 1.35 &&
      (y > 2.7 ? x <= -.23 && x >= -1 : x >= .23 && x <= 1);
    if (!mouth && maps[(y > 2.7 ? 2 : 0) + Number(wheelchair)][index(x, z)]) return true;
    if (chair.visible && y < 1 && inside(x, z, obstruction, r)) return true;
    if (imported && y < 1 && inside(x, z, imported, r)) return true;
    return doors.some(d => (d.locked || !canOpen && !d.open) && Math.abs(y - d.y) < .7 && inside(x, z, d.rect, r));
  }

  // A* 采用八方向邻接，禁止沿两个障碍物相接的角斜切。路径仅合并同坡度的可见直线段。
  function search(map: Uint8Array, a: number, b: number) {
    if (map[a] || map[b]) return [];
    const from = new Int32Array(N).fill(-1), cost = new Float32Array(N).fill(Infinity);
    const queue: { cell: number, score: number }[] = [];
    cost[a] = 0;
    function push(cell) {
      const dx = Math.abs(cell % W - b % W), dz = Math.abs(Math.floor(cell / W) - Math.floor(b / W));
      const score = cost[cell] + 10 * Math.max(dx, dz) + 4 * Math.min(dx, dz);
      let i = queue.length;
      while (i && score < queue[(i - 1) >> 1].score) {
        queue[i] = queue[(i - 1) >> 1];
        i = (i - 1) >> 1;
      }
      queue[i] = { cell, score };
    }
    function pop() {
      const cell = queue[0].cell, last = queue.pop();
      if (queue.length) {
        let i = 0;
        while (2 * i + 1 < queue.length) {
          let j = 2 * i + 1;
          if (j + 1 < queue.length && queue[j + 1].score < queue[j].score) j++;
          if (queue[j].score >= last.score) break;
          queue[i] = queue[j];
          i = j;
        }
        queue[i] = last;
      }
      return cell;
    }
    push(a);
    const offsets = [-1, 1, -W, W, -W - 1, -W + 1, W - 1, W + 1];
    while (queue.length) {
      const u = pop();
      if (u === b) {
        const path = [];
        for (let i = b; i !== -1; i = from[i]) path.push(i);
        return path.reverse();
      }
      if (map[u]) continue;
      map[u] = 2;
      for (const d of offsets) {
        const v = u + d, diagonal = Math.abs(d) !== 1 && Math.abs(d) !== W;
        if (map[v]) continue;
        if (diagonal) {
          const side = d < 0 ? -W : W;
          if (map[u + side] === 1 || map[v - side] === 1) continue;
        }
        const next = cost[u] + (diagonal ? 14 : 10);
        if (cost[v] <= next) continue;
        from[v] = u;
        cost[v] = next;
        push(v);
      }
    }
    return [];
  }

  function planar(start: Point, end: Point, wheelchair: boolean, avoid: Point[]) {
    const high = start[1] > 2.7, y = high ? 3.6 : 0, r = radius(wheelchair);
    const map = maps[(high ? 2 : 0) + Number(wheelchair)].slice();
    for (const d of doors) if (d.locked && d.y === y) paint(map, d.rect, r);
    if (!high && chair.visible) paint(map, obstruction, r);
    if (!high && imported) paint(map, imported, r);
    for (const [x, h, z, size] of avoid) if (Math.abs(y - h) < 1) paint(map, [x, z, x, z], r + size);
    const grid = search(map, index(start[0], start[2]), index(end[0], end[2]));
    if (!grid.length) return [];
    const path = grid.map(i => [X(i), floor([X(i), y, Z(i)]), Z(i)]);
    path[0] = start.slice();
    if (grid.length === 1) return [path[0], end.slice()];
    path[path.length - 1] = end.slice();
    // 在障碍栅格上检查直线通视，消掉八方向搜索的锯齿，台阶和坡度拐点保留。
    function clear(a: Point, b: Point) {
      const dx = b[0] - a[0], dz = b[2] - a[2], steps = Math.ceil(Math.hypot(dx, dz) * 40);
      let prev = index(a[0], a[2]);
      for (let j = 1; j <= steps; j++) {
        const t = j / steps, x = a[0] + dx * t, z = a[2] + dz * t;
        const at = index(x, z);
        if (map[at] === 1 || Math.abs(floor([x, y, z]) - (a[1] + (b[1] - a[1]) * t)) > .025) return false;
        if (Math.abs(at - prev) > 1 && Math.abs(at - prev) !== W) {
          const side = at > prev ? W : -W;
          if (map[prev + side] === 1 || map[at - side] === 1) return false;
        }
        prev = at;
      }
      return true;
    }
    const result = [path[0]];
    for (let i = 0; i + 1 < path.length; ) {
      let next = i + 1;
      while (next + 1 < path.length && clear(path[i], path[next + 1])) next++;
      result.push(path[next]);
      i = next;
    }
    return result;
  }
  function route(start: Point, end: Point, wheelchair = false, avoid: Point[] = []) {
    if ([start, end].some(([x, , z]) => Math.abs(x) >= 10 || z <= -7 || z >= 13)) return [];
    // 演练中重新锁门或临时放置障碍时，起点可能在两跑楼梯的任意一段上。
    if (onStairs(start[0], start[1], start[2])) {
      if (wheelchair || blocked(start)) return [];
      const high = end[1] > 2.7;
      if (high && doors.find(d => d.id === 'HVC011').locked) return [];
      const next = start[2] < -1.4 ? 4 : start[0] > 0 ? 2 : 6;
      const link = high ? stairs.slice(next) : stairs.slice(0, next).reverse();
      const rest = planar(link[link.length - 1], end, false, avoid);
      return rest.length ? [start, ...link.slice(0, -1), ...rest] : [];
    }
    if ((start[1] > 2.7) === (end[1] > 2.7)) return planar(start, end, wheelchair, avoid);
    if (wheelchair || doors.find(d => d.id === 'HVC011').locked) return [];
    const link = start[1] > 2.7 ? stairs.slice().reverse() : stairs;
    const first = planar(start, link[0], false, avoid);
    const last = planar(link[link.length - 1], end, false, avoid);
    return first.length && last.length ? first.concat(link.slice(1, -1), last) : [];
  }

  function setDoor(d: Door, open: boolean) {
    d.open = open && !d.locked;
    if (d.exterior) d.exterior.target = d.open ? d.travel : 0;
    if (d.panel) d.panel.target = d.panel.base + (d.open ? d.travel : 0);
    HV.perf.invalidate();
  }
  function toggleDoor(i?: number) {
    const nearest = i === undefined;
    if (nearest) {
      const p = HV.app.camera.position;
      const distance = d => {
        const [x0, z0, x1, z1] = d.rect;
        return Math.hypot(p.x - (x0 + x1) / 2, p.z - (z0 + z1) / 2, p.y - 1.5 - d.y);
      };
      i = doors.indexOf(doors.reduce((a, b) => distance(a) < distance(b) ? a : b));
    }
    const door = doors[i];
    if (nearest && i < 2 && !door.locked) setDoor(doors[1 - i], !door.open);
    setDoor(door, !door.open);
    return door;
  }
  function lockDoor(i: number, locked: boolean) {
    const d = doors[i];
    d.locked = locked;
    if (locked) setDoor(d, false);
    HV.residents?.replan?.();
    HV.inspector?.access.replan();
    HV.themes?.safety?.replan?.();
  }
  function toggleObstacle() {
    chair.visible = !chair.visible;
    HV.residents?.replan?.();
    HV.perf.invalidate();
    HV.themes?.safety?.replan?.();
    return chair.visible;
  }
  function openPath(path: Point[]) {
    for (let i = 1; i < path.length; i++) {
      const [x, y, z] = path[i - 1], [u, v, w] = path[i];
      const n = Math.max(1, Math.ceil(Math.hypot(u - x, w - z) * 10));
      for (let j = 0; j <= n; j++) {
        const t = j / n;
        for (const d of doors) {
          if (!d.open && !d.locked && Math.abs(y + (v - y) * t - d.y) < .5 &&
              inside(x + (u - x) * t, z + (w - z) * t, d.rect, .4)) setDoor(d, true);
        }
      }
    }
  }
  function snapshot() {
    return { obstacle: chair.visible, seatDown, doors: doors.map(({ open, locked }) => ({ open, locked })) };
  }
  function restore(state: ReturnType<typeof snapshot>) {
    chair.visible = state.obstacle;
    seatDown = state.seatDown;
    doors.forEach((d, i) => {
      d.locked = state.doors[i].locked;
      setDoor(d, state.doors[i].open);
    });
    HV.residents?.replan?.();
  }
  function reset() {
    HV.perf.invalidate();
    restore({ obstacle: false, seatDown: true, doors: doors.map(() => ({ open: false, locked: false })) });
  }
  function update(dt: number) {
    updateFootlights(dt);
    const gap = (seatDown ? 0 : -Math.PI / 2) - seat.rotation.z;
    if (gap) {
      seat.rotation.z += Math.sign(gap) * Math.min(Math.abs(gap), dt * 3);
      HV.perf.invalidate();
    }
    for (const d of doors) {
      if (d.exterior || d.panel) {
        // 外门和露台门仍由主题系统驱动，尊重其目标值和封锁状态。
        const control = d.exterior || d.panel;
        const base = d.panel ? d.panel.base : 0;
        if (d.locked) control.target = base;
        d.open = Math.abs((control.target ?? base) - base) > .1;
        continue;
      }
      const gap = (d.open ? d.travel : 0) - d.hinge.position.x;
      if (!gap) continue;
      d.hinge.position.x += Math.abs(gap) < .001 ? gap : gap * Math.min(1, dt * 8);
      // 防火门沿斜轨收至栏板后方，留出主卧前的回廊。
      if (d.id === 'HVC011') d.hinge.position.z = -.44 * d.hinge.position.x / d.travel;
      HV.perf.invalidate();
    }
  }

  // 以眼高 1.5 m 推出足底高度。小步扫掠并分轴滑动，避免加速时穿过薄隔墙。
  function walk(position: import('three').Vector3, delta: import('three').Vector3) {
    const p = position.clone();
    const n = Math.max(1, Math.ceil(Math.hypot(delta.x, delta.z) / .05));
    const part = delta.clone().divideScalar(n);
    for (let i = 0; i < n; i++) {
      for (const axis of ['x', 'z'] as const) {
        if (!part[axis]) continue;
        const x = p.x + (axis === 'x' ? part.x : 0), z = p.z + (axis === 'z' ? part.z : 0);
        const h = floor([x, p.y - 1.5, z]);
        if (Math.abs(h + 1.5 - p.y) > .31 || blocked([x, h, z])) continue;
        p[axis] += part[axis];
        p.y = h + 1.5;
      }
    }
    return p.sub(position);
  }

  return {
    init, update, route, walk, floor, blocked, doors, points, dynamic, openPath,
    toggleDoor, lockDoor, toggleObstacle, snapshot, restore, reset, setImported,
    toggleSeat, nightLights, get seatDown() { return seatDown; },
    get imported() { return imported; },
    get obstacle() { return chair.visible; }
  };
}

window.HV.spatial = createSpatialWorld();
declare global {
  type SpatialWorld = ReturnType<typeof createSpatialWorld>;
}
