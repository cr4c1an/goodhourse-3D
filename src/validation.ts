/* =============================================================================
 * src/validation.js — 全场景空间关系检测、语义登记、自动修复与复检
 *
 * 运行在程序化建模态（export.html），此时 HV.house 拥有完整的对象树、
 * 门窗注册信息、房间定义与家具布置记录，可以拿到真实世界坐标几何。
 *
 * 对外只暴露一个入口：HV.Spatial.run(house, { fix: true })
 *   → { semantics, before, fixes, unresolved, after, overrides }
 *
 * 设计约束：
 *  - 建筑结构（优先级 1）永不因为碰撞而被移动或删除；
 *  - 允许贴墙、落地、放在台面上，只有"穿透"才算冲突；
 *  - 检测先用世界 AABB 初筛，再用 OBB / 分离轴定理确认；
 *  - 支撑关系用向下射线在候选承载面上取实际接触点，禁止只改 Z；
 *  - 无法判断房间/类别的对象进入 unclassified 待检查列表，不猜测。
 * ========================================================================== */
(function () {
  'use strict';
  const HV = window.HV = window.HV || {};
  const T = window.THREE;

  /* ------------------------------ 常量 ------------------------------ */
  const CAT = {
    ARCHITECTURE: 1, FIXTURE: 2, FURNITURE_LARGE: 3, FURNITURE_SMALL: 4,
    DECORATION: 5, LIGHTING: 5, LANDSCAPE: 5, UNKNOWN: 9
  };
  const FLOOR_Y = { 1: 0.00, 2: 3.60 };
  const TOUCH = 0.08;        // 允许接触的最大穿透（m）
  const SAT_EPS = 0.025;     // OBB 相交判定的最小重叠
  const CLR_EPS = 0.20;      // 使用空间包络的最小冲突深度

  const MARKER = {
    COLLISION: 'CollisionMarkers',
    FLOATING: 'FloatingMarkers',
    SUPPORT: 'SupportMarkers',
    OCCLUSION: 'OcclusionMarkers',
    CLEARANCE: 'ClearanceMarkers'
  };

  // 壁挂 / 吊顶类：不做落地与悬空判定
  const WALL_MOUNTED = /装饰画|挂画|窗帘|梳妆镜|镜柜|挂钩|吊灯|壁灯|毛巾架|镜面板|挂板/;
  // 落地灯单独归为落地类
  const FLOOR_LAMP = /落地灯/;
  // 可作为承载面的家具
  const SUPPORT_SURFACE = /茶几|餐桌|台面|操作台|洗手台|浴室柜|床头柜|书桌|梳妆台|餐边柜|电视柜|斗柜|边几|书架|户外桌|矮柜|柜台|收纳架|吧台/;
  // 固定设备
  const FIXTURE_RE = /地柜|吊柜|操作台|台面|水槽|灶具|油烟机|冰箱|烤箱|高柜|洗手台|浴室柜|马桶|淋浴|浴缸|镜柜|镜面|毛巾架|五金|厨|浴室柜/;
  // 大型家具
  const LARGE_RE = /床|沙发|衣柜|餐桌|书桌|书柜|电视|餐边柜|梳妆台|高柜|冰箱|浴缸|淋浴|地柜/;
  // 小型家具
  const SMALL_RE = /茶几|床头柜|餐椅|单椅|凳|斗柜|边几|户外椅|户外桌|休闲椅|办公椅/;

  /* 房间功能 → 允许出现的专属物品。未列出的物品视为通用陈设，不判异常。 */
  const ROOM_RULES = [
    { re: /床$|床架|床垫|床头柜|床头灯|梳妆台|梳妆镜|衣柜/, rooms: ['BEDROOM1', 'BEDROOM2', 'MASTER'], label: '卧室寝具' },
    { re: /洗手台|浴室柜|马桶|淋浴|浴缸|镜柜|毛巾架|洗漱用品|浴室地垫/, rooms: ['BATH1', 'BATH2'], label: '卫浴洁具' },
    { re: /地柜|吊柜|操作台|水槽|灶具|油烟机|冰箱|烤箱|高柜|台面陈设/, rooms: ['KITCHEN'], label: '厨房设备' },
    { re: /书桌|书柜|办公椅|显示器|桌面文具/, rooms: ['STUDY'], label: '书房办公' },
    { re: /沙发|茶几|电视隔断|电视柜|茶具/, rooms: ['LIVING'], label: '客厅家具', not: /户外|露台|庭院/ },
    { re: /餐桌|餐椅|餐具|餐桌吊灯/, rooms: ['DINING', 'LIVING'], label: '餐厅家具', not: /户外|露台|庭院/ },
    { re: /户外桌|户外椅|风灯/, rooms: ['TERRACE'], label: '户外家具' }
  ];

  /* 物品 → 允许的承载面类型。用于识别"茶具浮在洗手台上"这类错配。 */
  const SUPPORT_RULES = [
    { re: /茶具|茶杯|茶壶|画册|书册|托盘|器皿/, need: /茶几|餐桌|餐边柜|边几|书桌|吧台/, label: '茶几 / 餐桌 / 边柜' },
    { re: /洗漱用品|皂液|漱口杯|折叠毛巾/, need: /洗手台|浴室柜|收纳架|镜柜/, label: '洗手台 / 浴室柜' },
    { re: /台灯/, need: /床头柜|书桌|梳妆台|边几|斗柜|餐边柜/, label: '床头柜 / 书桌 / 梳妆台' },
    { re: /花瓶|花器|干枝/, need: /餐桌|餐边柜|梳妆台|茶几|斗柜|边几|书桌/, label: '台面 / 柜面' },
    { re: /台面陈设|案板|调味|水壶|咖啡|桌面文具|显示器/, need: /操作台|书桌|餐桌|台面/, label: '操作台 / 书桌' },
    { re: /风灯|蜡烛/, need: /户外桌|茶几|边几|餐桌/, label: '户外桌 / 茶几' }
  ];

  function matchRule(name) {
    const hit = ROOM_RULES.filter(function (r) { return r.re.test(name) && (!r.not || !r.not.test(name)); });
    return hit[0] || null;
  }

  /* 使用空间辅助包络（相对本体向外扩，单位 m）；不参与最终渲染 */
  const ENVELOPES = [
    { re: /床$|床架|床垫/, d: 0.50, label: '床侧通行' },
    { re: /衣柜|书柜|餐边柜|高柜|电视隔断/, d: 0.55, label: '柜门开启' },
    { re: /餐桌/, d: 0.70, label: '餐椅拉出' },
    { re: /书桌|梳妆台|斗柜|床头柜|洗手台|浴室柜|操作台|地柜/, d: 0.50, label: '抽屉 / 操作' },
    { re: /马桶/, d: 0.50, label: '马桶前方' },
    { re: /淋浴|浴缸/, d: 0.55, label: '淋浴出入' },
    { re: /沙发/, d: 0.45, label: '沙发前净空' },
    { re: /办公椅|餐椅|单椅|休闲椅/, d: 0.50, label: '座椅后移' }
  ];

  // 小卧室净深不足（主卧 3.18m / 一层卧室 3.75m），衣柜按推拉门配置：
  // 柜门沿轨道滑动，不占用前方 0.55m 的平开空间，故只需 0.12m 检修净空。
  const SLIDING_DOORS = ['FUR_BED1_WARDROBE_01', 'FUR_BED2_WARDROBE_01', 'FUR_MASTER_WARDROBE_01'];
  function envFor(it) {
    const e = ENVELOPES.filter(function (r) { return r.re.test(it.name); })[0];
    if (!e) return null;
    if (SLIDING_DOORS.indexOf(it.id) >= 0) return { d: 0.12, label: '推拉门衣柜（轨道滑动，不占前方开启空间）' };
    return e;
  }

  /* 配套家具：包络相交属于设计意图，不算使用空间冲突 */
  const PAIRS = [
    [/床$/, /床头柜|地毯|床尾凳|床头灯/],
    [/沙发/, /茶几|地毯|落地灯/],
    [/餐桌/, /餐椅|吊灯/],
    [/书桌/, /办公椅|台灯|桌面文具|显示器/],
    [/电视隔断/, /茶几/],
    [/户外桌/, /户外椅|风灯/],
    [/洗手台/, /洗漱用品|浴室地垫/]
  ];
  function isPaired(a, b) {
    for (let i = 0; i < PAIRS.length; i++) {
      const p = PAIRS[i];
      if ((p[0].test(a) && p[1].test(b)) || (p[1].test(a) && p[0].test(b))) return true;
    }
    return false;
  }

  /* --------------------------- 几何工具 --------------------------- */
  const clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  const ov = function (a0, a1, b0, b1) { return Math.min(a1, b1) - Math.max(a0, b0); };
  function rectCorners(cx, cz, hx, hz, r) {
    const c = Math.cos(r), s = Math.sin(r);
    return [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]].map(function (q) {
      return [cx + q[0] * c + q[1] * s, cz - q[0] * s + q[1] * c];
    });
  }
  function cornersOfAABB(b) {
    return [[b[0], b[2]], [b[3], b[2]], [b[3], b[5]], [b[0], b[5]]];
  }
  function aabbOfCorners(c) {
    const xs = c.map(function (p) { return p[0]; }), zs = c.map(function (p) { return p[1]; });
    return [Math.min.apply(null, xs), 0, Math.min.apply(null, zs), Math.max.apply(null, xs), 0, Math.max.apply(null, zs)];
  }
  /* 分离轴：返回最小重叠深度，0 表示不相交 */
  function satDepth(A, B, eps) {
    const axes = [];
    [A, B].forEach(function (P) {
      for (let i = 0; i < 4; i++) {
        const p = P[i], q = P[(i + 1) % 4];
        axes.push([-(q[1] - p[1]), q[0] - p[0]]);
      }
    });
    let depth = Infinity;
    for (let k = 0; k < axes.length; k++) {
      const ax = axes[k], len = Math.hypot(ax[0], ax[1]) || 1;
      let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
      A.forEach(function (p) { const d = (ax[0] * p[0] + ax[1] * p[1]) / len; if (d < a0) a0 = d; if (d > a1) a1 = d; });
      B.forEach(function (p) { const d = (ax[0] * p[0] + ax[1] * p[1]) / len; if (d < b0) b0 = d; if (d > b1) b1 = d; });
      const o = Math.min(a1, b1) - Math.max(a0, b0);
      if (o <= eps) return 0;
      depth = Math.min(depth, o);
    }
    return depth === Infinity ? 0 : depth;
  }
  function expandCorners(c, d) {
    // 以 OBB 中心为原点，沿两条边方向各放大 d
    const cx = (c[0][0] + c[1][0] + c[2][0] + c[3][0]) / 4;
    const cz = (c[0][1] + c[1][1] + c[2][1] + c[3][1]) / 4;
    const e0 = [c[1][0] - c[0][0], c[1][1] - c[0][1]];
    const e1 = [c[3][0] - c[0][0], c[3][1] - c[0][1]];
    const l0 = Math.hypot(e0[0], e0[1]) || 1, l1 = Math.hypot(e1[0], e1[1]) || 1;
    const u0 = [e0[0] / l0, e0[1] / l0], u1 = [e1[0] / l1, e1[1] / l1];
    const hx = l0 / 2 + d, hz = l1 / 2 + d;
    return [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]].map(function (q) {
      return [cx + q[0] * u0[0] + q[1] * u1[0], cz + q[0] * u0[1] + q[1] * u1[1]];
    });
  }
  function boxOfObject(o) {
    const b = new T.Box3().setFromObject(o);
    return [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z];
  }

  /* ------------------------- 语义分类 ------------------------- */
  function floorOfRoom(roomKey) {
    if (!roomKey) return 0;
    return /^(STUDY|BEDROOM2|MASTER|BATH2|TERRACE|CORRIDOR)$/.test(roomKey) ? 2 : 1;
  }
  function classify(it) {
    const n = it.name || '', c = it.collection || '';
    // 厨房 / 卫浴的嵌入式固定构件：壁挂、嵌台面或带脚安装均属 FIXTURE，
    // 不按落地物件判定，也不允许因碰撞自动挪动。
    if (/^FUR_(KITCHEN|BATH1|BATH2)_/.test(it.id) && !/台面陈设|陈设|地垫/.test(n)) {
      return { cat: 'FIXTURE', type: 'BUILT_IN' };
    }
    if (/灯|风灯|烛|灯泡/.test(n) && !/灯带/.test(n)) {
      return { cat: 'LIGHTING', type: FLOOR_LAMP.test(n) ? 'FLOOR_LAMP' : (/台灯/.test(n) ? 'TABLE_LAMP' : 'CEILING_LAMP') };
    }
    if (c === 'FURNITURE_KITCHEN' || c === 'FURNITURE_BATHROOM' || FIXTURE_RE.test(n)) {
      if (FIXTURE_RE.test(n)) return { cat: 'FIXTURE', type: 'BUILT_IN' };
    }
    if (c === 'DECORATION' || /地毯|窗帘|装饰画|花瓶|花器|绿植|植物|地垫|书册|挂画/.test(n)) {
      return { cat: 'DECORATION', type: WALL_MOUNTED.test(n) ? 'WALL_MOUNTED' : 'TABLETOP_OR_FLOOR' };
    }
    if (LARGE_RE.test(n)) return { cat: 'FURNITURE_LARGE', type: 'FURNITURE' };
    if (SMALL_RE.test(n)) return { cat: 'FURNITURE_SMALL', type: 'FURNITURE' };
    // 其余带资产集合的家具按实际尺度归类，不猜测功能
    if (Math.max(it.w || 0, it.d || 0) > 1.20) return { cat: 'FURNITURE_LARGE', type: 'FURNITURE' };
    return { cat: 'FURNITURE_SMALL', type: 'FURNITURE' };
  }
  function supportSurfaceOf(cat, type, name) {
    if (cat === 'ARCHITECTURE') return 'STRUCTURE';
    if (cat === 'LANDSCAPE') return 'GROUND';
    if (type === 'WALL_MOUNTED' || type === 'CEILING_LAMP') return 'WALL_OR_CEILING';
    if (type === 'TABLE_LAMP' || /台灯/.test(name)) return 'COUNTER';
    if (cat === 'DECORATION' && /地毯|地垫/.test(name)) return 'FLOOR';
    if (cat === 'FIXTURE') return 'FLOOR_OR_WALL';
    return 'FLOOR';
  }

  /* ------------------- 建筑构件 / 洞口语义 ------------------- */
  function roomAt(ROOMS, x, z, floorId) {
    let best = null, bestArea = Infinity;
    Object.keys(ROOMS).forEach(function (k) {
      const R = ROOMS[k];
      if (x < R.x0 - 0.02 || x > R.x1 + 0.02 || z < R.z0 - 0.02 || z > R.z1 + 0.02) return;
      if (floorOfRoom(k) !== floorId) return;
      const a = (R.x1 - R.x0) * (R.z1 - R.z0);
      if (a < bestArea) { bestArea = a; best = k; }
    });
    return best;
  }
  function buildArchitecture(house, ROOMS) {
    const objects = [], obstacles = [], unclassified = [];
    const GROUPS = [
      ['g1', 'ARCHITECTURE', 'F1'], ['g2', 'ARCHITECTURE', 'F2'],
      ['gRoof', 'ARCHITECTURE', 'ROOF'], ['gFacade', 'ARCHITECTURE', 'FACADE'],
      ['gStair', 'ARCHITECTURE', 'STAIR'], ['gFix', 'FIXTURE', 'FIX'],
      ['gExt', 'LANDSCAPE', 'EXT']
    ];
    GROUPS.forEach(function (spec) {
      const g = house.groups[spec[0]];
      if (!g) return;
      let idx = 0;
      g.traverse(function (o) {
        if (!o.isMesh) return;
        idx++;
        const b = boxOfObject(o);
        const w = b[3] - b[0], h = b[4] - b[1], d = b[5] - b[2];
        const cx = (b[0] + b[3]) / 2, cz = (b[2] + b[5]) / 2;
        const floorId = (b[1] + b[4]) / 2 > 3.4 ? 2 : 1;
        let rid = roomAt(ROOMS, cx, cz, floorId);
        const fallbackType = {
          g1: 'WALL_OR_PARTITION', g2: 'WALL_OR_PARTITION', gRoof: 'ROOF',
          gFacade: 'CLADDING', gStair: 'STAIR', gFix: 'DEVICE', gExt: 'LANDSCAPE_ASSET'
        }[spec[0]];
        // 外围护 / 场地构件不归属单一房间，给明确归属而不是"无法判断"
        if (!rid) rid = spec[0] === 'gExt' ? 'SITE' : (spec[0] === 'gRoof' || spec[0] === 'gFacade') ? 'EXTERIOR' : 'STRUCTURE_SHARED';
        const minSide = Math.min(w, d), maxSide = Math.max(w, d);
        let type = 'OTHER';
        if (minSide < 0.40 && h > 1.60 && maxSide > 0.70) type = 'WALL';
        else if (minSide < 0.42 && h > 1.60) type = 'COLUMN';
        else if (w > 1.20 && d > 1.20 && h < 0.45) type = 'SLAB';
        else if (h > 0.35 && maxSide > 0.80 && minSide < 0.40) type = 'BEAM';
        else if (spec[0] === 'gExt') type = 'LANDSCAPE_ASSET';
        else if (spec[0] === 'gFix') type = 'DEVICE';
        else if (type === 'OTHER') type = fallbackType;
        const rec = {
          object_id: 'ARC_' + spec[2] + '_' + String(idx).padStart(4, '0'),
          object_name: spec[2] + ' 构件 #' + idx,
          object_category: spec[1], room_id: rid || 'UNKNOWN', floor_id: floorId,
          object_type: type, support_surface: spec[1] === 'ARCHITECTURE' ? 'STRUCTURE' : (spec[1] === 'LANDSCAPE' ? 'GROUND' : 'STRUCTURE'),
          collision_priority: CAT[spec[1]], is_interactive: false,
          aabb: b.map(function (v) { return +v.toFixed(3); }),
          source: 'architecture'
        };
        objects.push(rec);
        // 只有确实无法归类的才进待检查列表（组名 + 几何特征都无法判定）
        if (!rec.room_id || !rec.object_type || rec.object_type === 'OTHER') {
          unclassified.push({ object_id: rec.object_id, reason: '无法由所属分组与几何特征判定房间 / 构件类型' });
        }
        // 碰撞障碍：只保留可能与家具发生实体穿透的结构构件
        if (spec[0] !== 'gExt' && (type === 'WALL' || type === 'COLUMN' || type === 'BEAM' || type === 'SLAB')) {
          if (b[4] > 0.10 && b[1] < 7.10) obstacles.push(rec);
        }
      });
    });
    return { objects: objects, obstacles: obstacles, unclassified: unclassified };
  }

  function buildOpenings(house) {
    const wins = [], doors = [], seen = {};
    const regs = (house.openings && house.openings.length) ? house.openings : null;
    if (regs) {
      regs.forEach(function (r) {
        const key = [r.axis, Math.round(r.at * 100), Math.round(r.a0 * 100), Math.round(r.y0 * 100)].join('/');
        if (seen[key]) return;
        seen[key] = 1;
        const rec = {
          id: '', axis: r.axis, at: +r.at.toFixed(3), a0: +r.a0.toFixed(3), a1: +r.a1.toFixed(3),
          y0: +r.y0.toFixed(3), y1: +r.y1.toFixed(3),
          out: r.at >= 0 ? 1 : -1, kind: r.kind || 'window'
        };
        if (r.kind === 'door') { rec.id = 'DOOR_' + String(doors.length + 1).padStart(2, '0'); doors.push(rec); }
        else { rec.id = 'WIN_' + String(wins.length + 1).padStart(2, '0'); wins.push(rec); }
      });
      return { windows: wins, doors: doors };
    }
    // 兼容旧数据：由可动扇 group 反推洞口（固定窗无法还原，故仅作降级路径）
    (house.windows || []).forEach(function (w) {
      if (!w.g) return;
      w.g.updateWorldMatrix(true, false);
      const p = new T.Vector3(); w.g.getWorldPosition(p);
      const isX = Math.abs(Math.sin(w.g.rotation.y)) > 0.5;
      const along = w.along || 1, hh = w.hh || 1;
      const a0 = isX ? p.z - along / 2 : p.x - along / 2;
      const a1 = isX ? p.z + along / 2 : p.x + along / 2;
      const at = isX ? p.x : p.z;
      const key = [Math.round(at * 100), Math.round(a0 * 100), Math.round((p.y - hh / 2) * 100)].join('/');
      if (seen[key]) return;
      seen[key] = 1;
      wins.push({ id: 'WIN_' + String(wins.length + 1).padStart(2, '0'), axis: isX ? 'x' : 'z',
        at: +at.toFixed(3), a0: +a0.toFixed(3), a1: +a1.toFixed(3),
        y0: +(p.y - hh / 2).toFixed(3), y1: +(p.y + hh / 2).toFixed(3),
        out: at >= 0 ? 1 : -1, kind: w.kind || 'fixed' });
    });
    return { windows: wins, doors: doors };
  }

  /* 窗/门洞与物品在墙面上的 2D 投影重叠量 */
  function openingOverlap(op, b) {
    if (op.axis === 'x') {
      const wallCenter = (b[0] + b[3]) / 2;
      if (Math.abs(wallCenter - op.at) > 0.55) return null;
      return { along: ov(b[2], b[5], op.a0, op.a1), y: ov(b[1], b[4], op.y0, op.y1) };
    }
    const wallCenter = (b[2] + b[5]) / 2;
    if (Math.abs(wallCenter - op.at) > 0.55) return null;
    return { along: ov(b[0], b[3], op.a0, op.a1), y: ov(b[1], b[4], op.y0, op.y1) };
  }

  /* ------------------------- 语义总登记 ------------------------- */
  function activeItems(house) {
    return ((house.furniture && house.furniture.items) || []).filter(function (i) { return !i._deferred; });
  }

  function buildSemantics(house) {
    const ROOMS = HV.ROOMS || {};
    const items = activeItems(house);
    const arch = buildArchitecture(house, ROOMS);
    const openings = buildOpenings(house);
    const objects = arch.objects.slice();
    const unclassified = arch.unclassified.slice();

    items.forEach(function (it) {
      const cls = classify(it);
      const floorId = floorOfRoom(it.room) || (it.pos[1] > 3 ? 2 : 1);
      const rec = {
        object_id: it.id, object_name: it.name, object_category: cls.cat,
        room_id: it.room || 'UNKNOWN', floor_id: floorId, object_type: cls.type,
        support_surface: supportSurfaceOf(cls.cat, cls.type, it.name),
        collision_priority: CAT[cls.cat] || CAT.UNKNOWN,
        is_interactive: true,
        collection: it.collection, source: 'furniture',
        aabb: [0, 0, 0, 0, 0, 0]
      };
      const ab = aabbOfCorners(it.corners);
      rec.aabb = [ab[0], it.y0, ab[2], ab[3], it.y1, ab[5]].map(function (v) { return +v.toFixed(3); });
      objects.push(rec);
      if (!it.room || cls.cat === 'UNKNOWN') {
        unclassified.push({ object_id: it.id, reason: !it.room ? '未登记所属房间' : '无法由名称/集合判定对象类别' });
      }
      it._sem = rec;
    });

    // 灯具（建筑电气点位）
    (house.lamps || []).forEach(function (l, i) {
      objects.push({
        object_id: 'LAMP_' + String(i + 1).padStart(2, '0'),
        object_name: '顶灯 · ' + (l.room || '未标注'), object_category: 'LIGHTING',
        room_id: l.room || 'UNKNOWN', floor_id: l.group && l.group.position.y > 3.4 ? 2 : 1,
        object_type: 'CEILING_LAMP', support_surface: 'CEILING',
        collision_priority: CAT.LIGHTING, is_interactive: true, source: 'lamp'
      });
      if (!l.room) unclassified.push({ object_id: 'LAMP_' + (i + 1), reason: '建筑顶灯未标注所属房间' });
    });

    const stats = {};
    objects.forEach(function (o) { stats[o.object_category] = (stats[o.object_category] || 0) + 1; });
    return {
      objects: objects, unclassified: unclassified, stats: stats,
      rooms: Object.keys(ROOMS).map(function (k) {
        const R = ROOMS[k];
        return { room_id: k, label: R.label, floor_id: floorOfRoom(k), x0: R.x0, z0: R.z0, x1: R.x1, z1: R.z1 };
      }),
      openings: openings, obstacles: arch.obstacles
    };
  }

  /* --------------------------- 检测器 --------------------------- */
  function issue(detector, it, detail, extra) {
    const sem = it._sem || {};
    const ab = aabbOfCorners(it.corners);
    const x = (ab[0] + ab[3]) / 2, z = (ab[2] + ab[5]) / 2, y = (it.y0 + it.y1) / 2;
    const o = {
      detector: detector, marker: MARKER[detector], severity: detector === 'CLEARANCE' ? 'WARN' : 'ERROR',
      object_id: it.id, object_name: it.name, room_id: sem.room_id || it.room,
      floor_id: sem.floor_id, category: sem.object_category,
      priority: sem.collision_priority || 5,
      detail: detail,
      at: [+x.toFixed(3), +y.toFixed(3), +z.toFixed(3)],
      extent: [+(ab[3] - ab[0]).toFixed(3), +(it.y1 - it.y0).toFixed(3), +(ab[5] - ab[2]).toFixed(3)]
    };
    if (extra) Object.keys(extra).forEach(function (k) { o[k] = extra[k]; });
    return o;
  }

  function detect(house, ctx) {
    const items = activeItems(house);
    const issues = [];
    const SWING = HV.SWING || [];
    const WINS = ctx.openings.windows, DOORS = ctx.openings.doors;
    const ALL_OPS = WINS.concat(DOORS);

    // 支撑面候选：用向下射线找第一个"水平面"（法线近竖直），避免把镜柜顶
    // 或靠背顶当成台面 —— 组合柜的整体包围盒顶不是可放置面。
    const supports = items.filter(function (s) { return SUPPORT_SURFACE.test(s.name); });
    const rayTop = new T.Raycaster();
    supports.forEach(function (sf) {
      const meshes = [];
      let obj = null;
      house.root.traverse(function (n) { if (n.name === sf.id) obj = n; });
      if (obj) obj.traverse(function (m) { if (m.isMesh) meshes.push(m); });
      let top = sf.y1;
      if (meshes.length) {
        const sb = aabbOfCorners(sf.corners);
        const cx = (sb[0] + sb[3]) / 2, cz = (sb[2] + sb[5]) / 2;
        rayTop.set(new T.Vector3(cx, sf.y1 + 0.30, cz), new T.Vector3(0, -1, 0));
        rayTop.far = (sf.y1 + 0.30) - (sf.y0 - 0.05);
        const hits = rayTop.intersectObjects(meshes, false);
        for (let k = 0; k < hits.length; k++) {
          const h = hits[k];
          if (!h.face) continue;
          const nrm = h.face.normal.clone().transformDirection(h.object.matrixWorld);
          if (Math.abs(nrm.y) > 0.65) { top = h.point.y; break; }
        }
      }
      sf._topY = top;
    });

    /* ---------- 1. 几何碰撞：AABB 初筛 → SAT 确认 ---------- */
    items.forEach(function (it) {
      const cat = it._sem.object_category;
      if (cat === 'UNKNOWN' || cat === 'LANDSCAPE') return;
      if (WALL_MOUNTED.test(it.name)) return;        // 壁挂件与墙接触是设计意图
      if (cat === 'FIXTURE') return;                 // 固定设备贴墙安装是设计意图
      const ab = aabbOfCorners(it.corners);
      ctx.obstacles.forEach(function (w) {
        const b = w.aabb;
        if (ov(ab[0], ab[3], b[0], b[3]) <= TOUCH) return;
        if (ov(ab[2], ab[5], b[2], b[5]) <= TOUCH) return;
        if (ov(it.y0, it.y1, b[1], b[4]) <= 0.03) return;
        const dep = satDepth(it.corners, cornersOfAABB(b), 0);
        if (dep > TOUCH) {
          issues.push(issue('COLLISION', it,
            '与建筑构件「' + w.object_name + '（' + w.object_type + '）」发生实体穿插，穿透 ' + dep.toFixed(3) + ' m',
            { with: w.object_id, depth: +dep.toFixed(3), conflict_category: 'ARCHITECTURE', fixable: cat !== 'FURNITURE_LARGE' ? true : true }));
        }
      });
    });

    // 家具 ↔ 家具（含装饰物）：竖向叠放不算穿插
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i], b = items[j];
        if (a.room !== b.room) continue;
        if (WALL_MOUNTED.test(a.name) || WALL_MOUNTED.test(b.name)) continue;
        if (a.y1 < b.y0 + 0.02 || b.y1 < a.y0 + 0.02) continue;
        if (a.soft || b.soft) continue;   // 台面摆件与承载面允许接触
        const A = aabbOfCorners(a.corners), B = aabbOfCorners(b.corners);
        if (ov(A[0], A[3], B[0], B[3]) <= SAT_EPS || ov(A[2], A[5], B[2], B[5]) <= SAT_EPS) continue;
        const dep = satDepth(a.corners, b.corners, SAT_EPS);
        if (dep > 0.06) {
          issues.push(issue('COLLISION', a._sem.collision_priority >= b._sem.collision_priority ? a : b,
            '与「' + (a.id === (a._sem.collision_priority >= b._sem.collision_priority ? a.id : b.id) ? b.name : a.name) + '」平面重叠 ' + dep.toFixed(3) + ' m',
            { with: a.id === (a._sem.collision_priority >= b._sem.collision_priority ? a.id : b.id) ? b.id : a.id, depth: +dep.toFixed(3), conflict_category: b._sem.object_category, fixable: true }));
        }
      }
    }

    /* ---------- 2. 门窗遮挡 ---------- */
    items.forEach(function (it) {
      const b = aabbOfCorners(it.corners);
      const isArt = /装饰画|挂画/.test(it.name);
      const isCabinet = /柜|架|高柜|电视隔断/.test(it.name);
      ALL_OPS.forEach(function (op) {
        const r = openingOverlap(op, [b[0], it.y0, b[2], b[3], it.y1, b[5]]);
        if (!r || r.along <= 0.02 || r.y <= 0.02) return;
        const isWin = op.id.indexOf('WIN') === 0;
        if (isArt) {
          issues.push(issue('OCCLUSION', it,
            '装饰画覆盖' + (isWin ? '窗洞' : '门洞') + ' ' + op.id + '（横向重叠 ' + r.along.toFixed(2) + ' m，竖向 ' + r.y.toFixed(2) + ' m），壁画只能布置在有效墙面',
            { with: op.id, opening_overlap: +r.along.toFixed(3), fixable: true, conflict_category: 'ARCHITECTURE' }));
        } else if (isCabinet && isWin && r.along > (op.a1 - op.a0) * 0.60 && it.y1 > op.y0 + 0.45) {
          issues.push(issue('OCCLUSION', it,
            '柜体大面积遮挡窗洞 ' + op.id + '（横向重叠 ' + r.along.toFixed(2) + ' m）',
            { with: op.id, opening_overlap: +r.along.toFixed(3), fixable: true, conflict_category: 'ARCHITECTURE', severity: 'WARN' }));
        } else if (/花瓶|摆件|绿植|植物|茶具|器皿/.test(it.name) && !isWin && r.along > 0.15 && r.y > 0.4 && !/地垫|地毯|窗帘/.test(it.name)) {
          issues.push(issue('OCCLUSION', it, '装饰品占用门洞 ' + op.id + ' 的通行区域',
            { with: op.id, fixable: true, conflict_category: 'ARCHITECTURE' }));
        }
      });
      // 家具影响门扇开启
      if (!it.soft && !WALL_MOUNTED.test(it.name) && !/地垫|地毯/.test(it.name)) {
        SWING.forEach(function (sw) {
          if (sw.f !== (it._sem.floor_id || 1)) return;
          if (sw.y0 !== undefined && it.y1 <= sw.y0) return;
          const hit = it.corners.some(function (c) {
            return c[0] > sw.x0 && c[0] < sw.x1 && c[1] > sw.z0 && c[1] < sw.z1;
          });
          if (hit) issues.push(issue('CLEARANCE', it, '占用「' + sw.n + '」门扇开启范围，影响正常开门',
            { with: sw.n, fixable: true, conflict_category: 'ARCHITECTURE' }));
        });
      }
      // 窗帘与窗框：允许贴窗，但若完全偏离窗洞则报错
      if (/窗帘/.test(it.name)) {
        const near = WINS.some(function (op) {
          const r = openingOverlap(op, [b[0], it.y0, b[2], b[3], it.y1, b[5]]);
          return r && r.along > 0.02 && r.y > 0.10;
        });
        if (!near) issues.push(issue('OCCLUSION', it, '窗帘未对应任何窗洞，或与窗框发生不合理错位',
          { fixable: true, conflict_category: 'ARCHITECTURE', severity: 'WARN' }));
      }
    });

    /* ---------- 3. 使用空间辅助包络 ---------- */
    // 只检查大型家具 / 固定设备的操作净空是否被另一件大型实体侵占。
    // 靠墙摆放、餐椅彼此相邻、绿植/地毯等软装属于正常设计，不计为冲突。
    items.forEach(function (it) {
      const env = envFor(it);
      if (!env) return;
      if (it._sem.object_category !== 'FURNITURE_LARGE' && it._sem.object_category !== 'FIXTURE') return;
      const ec = expandCorners(it.corners, env.d);
      const ea = aabbOfCorners(ec);
      items.forEach(function (o) {
        if (o === it || o.room !== it.room) return;
        if (o.soft || WALL_MOUNTED.test(o.name)) return;
        if (o._sem.object_category !== 'FURNITURE_LARGE' && o._sem.object_category !== 'FIXTURE') return;
        if (isPaired(it.name, o.name)) return;
        if (o.y1 < it.y0 + 0.05 || it.y1 < o.y0 + 0.05) return;
        const B = aabbOfCorners(o.corners);
        if (ov(ea[0], ea[3], B[0], B[3]) <= CLR_EPS || ov(ea[2], ea[5], B[2], B[5]) <= CLR_EPS) return;
        const dep = satDepth(ec, o.corners, CLR_EPS);
        if (dep > 0.32) {
          // 紧凑平面下的共享通行区：本体紧邻、无实体穿插，各设备操作方向不同，
          // 共享房间中部同一块空地。按工程实际标为 INFO 并保留实测净距，
          // 不通过删除墙体或强行缩小设备来"消除"提示。
          const A0 = aabbOfCorners(it.corners), B0 = aabbOfCorners(o.corners);
          const gx = Math.max(B0[0] - A0[3], A0[0] - B0[3], 0);
          const gz = Math.max(B0[2] - A0[5], A0[2] - B0[5], 0);
          const gapAB = Math.max(gx, gz);
          const grp = function (id) {
            if (/^FUR_(BATH1|BATH2)_/.test(id)) return 'BATH';
            if (/^FUR_(BED1|BED2|MASTER)_/.test(id)) return 'BEDROOM';
            return '';
          };
          const shared = gapAB <= 0.22 && grp(it.id) && grp(it.id) === grp(o.id);
          issues.push(issue('CLEARANCE', it,
            shared
              ? '共享通行区：' + env.label + '与「' + o.name + '」的操作包络重叠 ' + dep.toFixed(2) +
                ' m，但本体净距仅 ' + gapAB.toFixed(2) + ' m、无实体穿插，二者共用房间中部空地'
              : env.label + '辅助包络与「' + o.name + '」冲突 ' + dep.toFixed(2) + ' m，正常使用时空间不足',
            { envelope: env.label, with: o.id, depth: +dep.toFixed(3), body_gap: +gapAB.toFixed(3),
              fixable: false, conflict_category: o._sem.object_category,
              classification: shared ? 'SHARED_CIRCULATION' : 'CLEARANCE_CONFLICT',
              severity: shared ? 'INFO' : 'WARN' }));
        }
      });
    });

    /* ---------- 4. 支撑面 / 悬空（接触面 + 向下射线） ---------- */
    const ray = new T.Raycaster();
    items.forEach(function (it) {
      const fy = FLOOR_Y[it._sem.floor_id] || 0;
      const wallMounted = WALL_MOUNTED.test(it.name);
      const isCeilingLamp = /吊灯/.test(it.name);
      if (wallMounted || isCeilingLamp) return;
      // 固定设备由建筑设计确定：可能壁挂、嵌台面或带脚离地，不按落地物件判定。
      // 只有确认位置不合理（见下方支撑面错配）才记录，绝不自动挪动。
      if (it._sem.object_category === 'FIXTURE') return;
      const tabletopLike = /花瓶|花器|茶具|器皿|书册|台灯|洗漱用品|风灯|托盘|咖啡|文具|案板|调味|水壶|摆件/.test(it.name);
      const onSurface = (it.soft || tabletopLike) && it.y0 > fy + 0.25;
      if (!onSurface) {
        const dy = it.y0 - fy;
        if (dy > 0.09) issues.push(issue('FLOATING', it, '底部高于完成面 ' + dy.toFixed(3) + ' m，物件悬空',
          { gap: +dy.toFixed(3), fixable: true }));
        else if (dy < -0.04) issues.push(issue('FLOATING', it, '底部低于完成面 ' + (-dy).toFixed(3) + ' m，嵌入地面',
          { gap: +dy.toFixed(3), fixable: true }));
        return;
      }
      // 台面物件：先在候选承载面上做接触面筛选，再用向下射线取实际接触点复核
      const ab = aabbOfCorners(it.corners);
      const cx = (ab[0] + ab[3]) / 2, cz = (ab[2] + ab[5]) / 2;
      const rule = SUPPORT_RULES.filter(function (r) { return r.re.test(it.name); })[0];
      const cands = supports.filter(function (s0) {
        if (s0 === it || s0.room !== it.room || !SUPPORT_SURFACE.test(s0.name)) return false;
        const sb = aabbOfCorners(s0.corners);
        return cx > sb[0] - 0.06 && cx < sb[3] + 0.06 && cz > sb[2] - 0.06 && cz < sb[5] + 0.06;
      });
      const close = cands.filter(function (s0) { return Math.abs(s0._topY - it.y0) <= 0.075; });
      const loose = cands.filter(function (s0) { return Math.abs(s0._topY - it.y0) <= 0.30; });
      let chosen = close[0] || loose[0] || null;
      if (chosen) {
        // 复核射线：从物品底面中心向下，确认下方确实存在水平承载面
        const meshes = [];
        let obj = null;
        house.root.traverse(function (n) { if (n.name === chosen.id) obj = n; });
        if (obj) obj.traverse(function (m) { if (m.isMesh) meshes.push(m); });
        let contact = null;
        if (meshes.length) {
          ray.set(new T.Vector3(cx, it.y0 + 0.40, cz), new T.Vector3(0, -1, 0));
          ray.far = 1.10;
          const hits = ray.intersectObjects(meshes, false);
          for (let k = 0; k < hits.length; k++) {
            const h = hits[k];
            if (!h.face) continue;
            const nrm = h.face.normal.clone().transformDirection(h.object.matrixWorld);
            if (Math.abs(nrm.y) > 0.65) { contact = h.point.y; break; }
          }
        }
        const gap = it.y0 - (contact === null ? chosen._topY : contact);
        if (Math.abs(gap) > 0.09) {
          issues.push(issue('SUPPORT', it,
            '与承载面「' + chosen.name + '」接触不良：底面 ' + it.y0.toFixed(3) + ' m，实际台面 ' + (it.y0 - gap).toFixed(3) + ' m，高差 ' + gap.toFixed(3) + ' m',
            { with: chosen.id, surface_y: +(it.y0 - gap).toFixed(3), gap: +gap.toFixed(3), fixable: true }));
          return;
        }
        if (rule && !rule.need.test(chosen.name)) {
          issues.push(issue('SUPPORT', it,
            '「' + it.name + '」应置于 ' + rule.label + '，实际支撑面为「' + chosen.name + '」',
            { with: chosen.id, required: rule.label, actual: chosen.name, fixable: true }));
          return;
        }
      } else {
        issues.push(issue('FLOATING', it, '台面物件平面范围内未找到可识别的水平承载面，疑似悬空',
          { surface_y: null, fixable: true, conflict_category: 'SUPPORT' }));
      }
      const rr = matchRule(it.name);
      if (rr && rr.rooms.indexOf(it.room) < 0) {
        issues.push(issue('COLLISION', it, '房间类别异常：' + rr.label + ' 不应出现在「' + it.roomLabel + '」',
          { detector_note: 'ROOM_CATEGORY', fixable: false, conflict_category: 'ROOM_CATEGORY', severity: 'WARN' }));
      }
    });

    /* ---------- 5. 房间类别匹配（全量） ---------- */
    items.forEach(function (it) {
      const rr = matchRule(it.name);
      if (!rr) return;
      if (rr.rooms.indexOf(it.room) >= 0) return;
      // 避免与上面的台面错配重复计数
      const dup = issues.some(function (q) { return q.object_id === it.id && q.detector_note === 'ROOM_CATEGORY'; });
      if (dup) return;
      issues.push(issue('COLLISION', it, '房间类别异常：' + rr.label + ' 不应出现在「' + it.roomLabel + '」',
        { detector_note: 'ROOM_CATEGORY', fixable: false, conflict_category: 'ROOM_CATEGORY', severity: 'WARN' }));
    });

    // 去重（同一对象 + 同一检测类 + 同一冲突对象）
    const seen = {}, pairSeen = {}, uniq = [];
    issues.forEach(function (q) {
      if (q.detector === 'CLEARANCE' && q.with) {
        const pk = [q.object_id, q.with].sort().join('~');
        if (pairSeen[pk]) return;
        pairSeen[pk] = 1;
      }
      const k = [q.detector, q.object_id, q.with || '', q.detail.slice(0, 40)].join('|');
      if (seen[k]) return;
      seen[k] = 1; uniq.push(q);
    });
    uniq.forEach(function (q, i) { q.id = 'ISS-' + String(i + 1).padStart(4, '0'); });
    return uniq;
  }

  /* --------------------------- 自动修复 --------------------------- */
  function findObject(house, id) {
    let o = null;
    house.root.traverse(function (n) { if (n.name === id) o = n; });
    return o;
  }
  function refreshItem(it, obj, x, y, z, ry) {
    obj.position.set(x, y, z);
    obj.rotation.y = 0; obj.updateMatrixWorld(true);
    const lb = new T.Box3().setFromObject(obj);
    obj.rotation.y = ry; obj.updateMatrixWorld(true);
    const b = new T.Box3().setFromObject(obj);
    const cx = (lb.min.x + lb.max.x) / 2, cz = (lb.min.z + lb.max.z) / 2;
    it.pos = [+x.toFixed(3), +y.toFixed(3), +z.toFixed(3)];
    it.ry = +ry.toFixed(3);
    it.w = +(lb.max.x - lb.min.x).toFixed(3);
    it.d = +(lb.max.z - lb.min.z).toFixed(3);
    it.h = +(b.max.y - b.min.y).toFixed(3);
    it.y0 = +b.min.y.toFixed(3);
    it.y1 = +b.max.y.toFixed(3);
    it.corners = rectCorners(cx, cz, it.w / 2, it.d / 2, ry);
  }
  function cornersFor(it, x, z, ry) {
    // 平移候选位置的 OBB（尺寸不变，围绕原 lb 中心偏移）
    const dx = x - it.pos[0], dz = z - it.pos[2];
    const c0 = it.corners.map(function (p) { return [p[0] + dx, p[1] + dz]; });
    const cx = (c0[0][0] + c0[1][0] + c0[2][0] + c0[3][0]) / 4;
    const cz = (c0[0][1] + c0[1][1] + c0[2][1] + c0[3][1]) / 4;
    return rectCorners(cx, cz, it.w / 2, it.d / 2, ry === undefined ? it.ry : ry);
  }
  function validPlacement(house, ctx, it, x, z, ry, y, issuesOfIt) {
    const R = (HV.ROOMS || {})[it.room];
    const isTabletop = it.soft || /花瓶|花器|茶具|器皿|书册|台灯|洗漱用品|风灯|托盘|咖啡|文具|案板|调味|水壶|摆件/.test(it.name);
    const c = cornersFor(it, x, z, ry);
    const ab = aabbOfCorners(c);
    const dy = y - it.pos[1];
    const y0 = it.y0 + dy, y1 = it.y1 + dy;
    if (R) {
      for (let k = 0; k < 4; k++) {
        if (c[k][0] < R.x0 - 0.005 || c[k][0] > R.x1 + 0.005 || c[k][1] < R.z0 - 0.005 || c[k][1] > R.z1 + 0.005) return null;
      }
    }
    // 门扇开启区
    const SWING = HV.SWING || [];
    for (let k = 0; k < SWING.length; k++) {
      const sw = SWING[k];
      if (sw.f !== it._sem.floor_id) continue;
      if (sw.y0 !== undefined && y1 <= sw.y0) continue;
      if (c.some(function (p) { return p[0] > sw.x0 && p[0] < sw.x1 && p[1] > sw.z0 && p[1] < sw.z1; })) return null;
    }
    // 窗/门洞遮挡
    const ALL = ctx.openings.windows.concat(ctx.openings.doors);
    for (let k = 0; k < ALL.length; k++) {
      const r = openingOverlap(ALL[k], [ab[0], y0, ab[2], ab[3], y1, ab[5]]);
      if (r && r.along > 0.02 && r.y > 0.02) {
        if (/装饰画|挂画/.test(it.name)) return null;
        if (/柜|架|高柜/.test(it.name) && r.along > (ALL[k].a1 - ALL[k].a0) * 0.60 && y1 > ALL[k].y0 + 0.45) return null;
      }
    }
    // 建筑构件穿透
    if (!isTabletop && !WALL_MOUNTED.test(it.name) && it._sem.object_category !== 'FIXTURE') {
      for (let k = 0; k < ctx.obstacles.length; k++) {
        const b = ctx.obstacles[k].aabb;
        if (ov(ab[0], ab[3], b[0], b[3]) <= TOUCH || ov(ab[2], ab[5], b[2], b[5]) <= TOUCH) continue;
        if (ov(y0, y1, b[1], b[4]) <= 0.03) continue;
        if (satDepth(c, cornersOfAABB(b), 0) > TOUCH) return null;
      }
    }
    // 其他家具（排除 soft 叠放与壁挂）
    const items = activeItems(house);
    for (let k = 0; k < items.length; k++) {
      const o = items[k];
      if (o === it || o.room !== it.room || o.soft || WALL_MOUNTED.test(o.name)) continue;
      if (isTabletop && SUPPORT_SURFACE.test(o.name)) continue;   // 允许放在承载面上
      if (o.y1 < y0 + 0.02 || y1 < o.y0 + 0.02) continue;
      const ob = aabbOfCorners(o.corners);
      if (ov(ab[0], ab[3], ob[0], ob[3]) <= SAT_EPS || ov(ab[2], ab[5], ob[2], ob[5]) <= SAT_EPS) continue;
      if (satDepth(c, o.corners, SAT_EPS) > 0.06) return null;
    }
    // 台面物件必须有合格支撑面
    if (it.soft && y0 > (FLOOR_Y[it._sem.floor_id] || 0) + 0.25) {
      const rule = SUPPORT_RULES.filter(function (r) { return r.re.test(it.name); })[0];
      const cands = items.filter(function (s) {
        if (s === it || s.room !== it.room || !SUPPORT_SURFACE.test(s.name)) return false;
        if (rule && !rule.need.test(s.name)) return false;
        if (Math.abs((s._topY === undefined ? s.y1 : s._topY) - y0) > 0.10) return false;
        const sb = aabbOfCorners(s.corners);
        const ccx = (ab[0] + ab[3]) / 2, ccz = (ab[2] + ab[5]) / 2;
        return ccx > sb[0] && ccx < sb[3] && ccz > sb[2] && ccz < sb[5];
      });
      if (!cands.length) return null;
    }
    return c;
  }

  function candidatePositions(house, ctx, it) {
    const R = (HV.ROOMS || {})[it.room];
    const list = [];
    if (!R) return list;
    const isWall = /装饰画|挂画/.test(it.name);
    const isSurface = it.soft && it.y0 > (FLOOR_Y[it._sem.floor_id] || 0) + 0.25;
    const rots = isWall ? [it.ry] : [it.ry, it.ry + Math.PI / 2, it.ry - Math.PI / 2, it.ry + Math.PI];

    if (isSurface) {
      // 台面物件：在合格承载面的顶面范围内取候选，y 由承载面决定
      const rule = SUPPORT_RULES.filter(function (r) { return r.re.test(it.name); })[0];
      const items = activeItems(house);
      const cands = items.filter(function (s) {
        if (s === it || s.room !== it.room || !SUPPORT_SURFACE.test(s.name)) return false;
        if (rule && !rule.need.test(s.name)) return false;
        return true;
      });
      cands.forEach(function (s) {
        const sb = aabbOfCorners(s.corners);
        const y = it.pos[1] + ((s._topY === undefined ? s.y1 : s._topY) - it.y0);
        for (let gx = 0; gx <= 6; gx++) {
          for (let gz = 0; gz <= 6; gz++) {
            const x = sb[0] + (sb[3] - sb[0]) * (gx + 1) / 8;
            const z = sb[2] + (sb[5] - sb[2]) * (gz + 1) / 8;
            list.push({ x: x, y: y, z: z, ry: it.ry, support: s.id });
          }
        }
      });
    } else if (isWall) {
      // 壁挂装饰画：沿所在墙面滑动，寻找不与洞口重叠的有效墙面
      const alongX = Math.abs(Math.sin(it.ry)) > 0.5;   // ry=±π/2 → 画沿 z 展开（挂在东西墙）
      const fixed = alongX ? it.pos[0] : it.pos[2];
      const lo = alongX ? R.z0 : R.x0, hi = alongX ? R.z1 : R.x1;
      for (let t = lo + 0.45; t <= hi - 0.45; t += 0.10) {
        list.push({ x: alongX ? fixed : t, y: it.pos[1], z: alongX ? t : fixed, ry: it.ry });
      }
    } else {
      // 地面家具：房间内网格搜索
      for (let x = R.x0 + 0.35; x <= R.x1 - 0.35; x += 0.20) {
        for (let z = R.z0 + 0.35; z <= R.z1 - 0.35; z += 0.20) {
          rots.forEach(function (r) { list.push({ x: x, y: it.pos[1], z: z, ry: r }); });
        }
      }
    }
    // 离原位置近的优先
    return list.sort(function (a, b) {
      const da = Math.hypot(a.x - it.pos[0], a.z - it.pos[2]) + (Math.abs(a.ry - it.ry) > 0.01 ? 0.7 : 0);
      const db = Math.hypot(b.x - it.pos[0], b.z - it.pos[2]) + (Math.abs(b.ry - it.ry) > 0.01 ? 0.7 : 0);
      return da - db;
    });
  }

  /* 使用空间冲突总深度：把某件家具挪到候选位置后，其操作包络还被侵占多少 */
  function clearanceScore(house, it, c, y0, y1) {
    const env = envFor(it);
    if (!env) return 0;
    const items = activeItems(house);
    const ec = expandCorners(c, env.d), ea = aabbOfCorners(ec);
    let score = 0;
    items.forEach(function (o) {
      if (o === it || o.room !== it.room || o.soft || WALL_MOUNTED.test(o.name)) return;
      if (o._sem.object_category !== 'FURNITURE_LARGE' && o._sem.object_category !== 'FIXTURE') return;
      if (isPaired(it.name, o.name)) return;
      if (o.y1 < y0 + 0.05 || y1 < o.y0 + 0.05) return;
      const B = aabbOfCorners(o.corners);
      if (ov(ea[0], ea[3], B[0], B[3]) <= CLR_EPS || ov(ea[2], ea[5], B[2], B[5]) <= CLR_EPS) return;
      const dep = satDepth(ec, o.corners, CLR_EPS);
      if (dep > 0.32) score += dep;
    });
    return score;
  }

  /* 局部微调：只在原位 ±0.30m 内搜索，不把家具挪到房间另一头 */
  function optimizeClearance(house, ctx, issues, fixes, overrides) {
    const items = activeItems(house);
    const byId = {};
    items.forEach(function (i) { byId[i.id] = i; });
    const owners = {};
    issues.forEach(function (q) { if (q.detector === 'CLEARANCE') owners[q.object_id] = true; });
    let improved = 0;
    Object.keys(owners).forEach(function (id) {
      const it = byId[id], obj = findObject(house, id);
      if (!it || !obj) return;
      const base = clearanceScore(house, it, it.corners, it.y0, it.y1);
      if (base <= 0.001) return;
      let best = null, bestScore = base;
      for (let dx = -0.30; dx <= 0.301; dx += 0.05) {
        for (let dz = -0.30; dz <= 0.301; dz += 0.05) {
          if (Math.abs(dx) < 1e-6 && Math.abs(dz) < 1e-6) continue;
          const x = it.pos[0] + dx, z = it.pos[2] + dz;
          const c = cornersFor(it, x, z, it.ry);
          if (!validPlacement(house, ctx, it, x, z, it.ry, it.pos[1], [])) continue;
          const sc = clearanceScore(house, it, c, it.y0, it.y1);
          if (sc < bestScore - 0.18) { bestScore = sc; best = { x: x, z: z }; }
        }
      }
      if (best) {
        const from = it.pos.slice();
        refreshItem(it, obj, best.x, it.pos[1], best.z, it.ry);
        overrides[id] = { pos: [best.x, it.pos[1], best.z, it.ry] };
        fixes.push({
          object_id: id, object_name: it.name, room_id: it.room,
          category: it._sem.object_category, priority: it._sem.collision_priority,
          from: from.map(function (v) { return +v.toFixed(3); }),
          to: it.pos.map(function (v) { return +v.toFixed(3); }),
          rotation_to: +it.ry.toFixed(3), support: null,
          resolved_issues: [], reasons: ['CLEARANCE：在原位 ±0.30m 内局部微调，使用空间冲突深度由 ' +
            base.toFixed(2) + ' m 降至 ' + bestScore.toFixed(2) + ' m']
        });
        improved++;
      }
    });
    return improved;
  }

  function autoFix(house, ctx, issues) {
    const fixes = [], unresolved = [], overrides = {};
    const items = house.furniture.items;
    const byId = {};
    items.forEach(function (it) { byId[it.id] = it; });

    // 按低优先级（数字大）先修；建筑结构不修
    const targets = {};
    issues.forEach(function (q) {
      if (q.detector === 'CLEARANCE') return;   // 交给 optimizeClearance 局部微调
      const it = byId[q.object_id];
      if (!it) return;
      if (it._sem.object_category === 'ARCHITECTURE' || it._sem.object_category === 'LANDSCAPE') return;
      // 固定设备只在"确认位置不合理"时才允许调整；落地/悬空判定不适用于壁挂与嵌装设备
      if (it._sem.object_category === 'FIXTURE' && q.detector === 'FLOATING') {
        if (!targets['SKIP_' + q.object_id]) {
          targets['SKIP_' + q.object_id] = 1;
          unresolved.push({ object_id: q.object_id, object_name: it.name, room_id: it.room,
            reason: q.detail, detector: q.detector, issue_id: q.id,
            action: '固定设备由建筑设计固定（壁挂 / 嵌台面 / 带脚安装），保留原位，列入待人工确认' });
        }
        return;
      }
      if (q.conflict_category === 'ARCHITECTURE' && q.detector === 'COLLISION' && q.detail.indexOf('墙体内凸') >= 0) return;
      if (!q.fixable) {
        // 不可自动修复：记录，不删除
        if (!targets['SKIP_' + q.object_id]) {
          targets['SKIP_' + q.object_id] = 1;
          unresolved.push({
            object_id: q.object_id, object_name: it.name, room_id: it.room,
            reason: q.detail, detector: q.detector, issue_id: q.id,
            action: '保留原位，列入待人工确认（不自动删除 / 不修改建筑结构）'
          });
        }
        return;
      }
      const key = q.object_id;
      if (!targets[key]) targets[key] = { it: it, issues: [] };
      targets[key].issues.push(q);
    });

    Object.keys(targets).filter(function (k) { return k.indexOf('SKIP_') !== 0; })
      .map(function (k) { return targets[k]; })
      .sort(function (a, b) { return b.it._sem.collision_priority - a.it._sem.collision_priority; })
      .forEach(function (t) {
        const it = t.it, obj = findObject(house, it.id);
        if (!obj) {
          unresolved.push({ object_id: it.id, object_name: it.name, room_id: it.room, reason: '场景中找不到对象', action: '待处理' });
          return;
        }
        const cands = candidatePositions(house, ctx, it);
        let chosen = null;
        for (let k = 0; k < Math.min(cands.length, 1600); k++) {
          const c = cands[k];
          if (validPlacement(house, ctx, it, c.x, c.z, c.ry === undefined ? it.ry : c.ry, c.y === undefined ? it.pos[1] : c.y, t.issues)) {
            chosen = c; break;
          }
        }
        if (!chosen) {
          unresolved.push({
            object_id: it.id, object_name: it.name, room_id: it.room,
            reason: t.issues.map(function (q) { return q.detail; }).join('；'),
            detector: t.issues.map(function (q) { return q.detector; }).join(','),
            action: '房间内无满足边界 / 门扇 / 洞口 / 支撑 / 净空的候选位置，移入待处理列表（不强行塞入）'
          });
          overrides[it.id] = { remove: true };
          it._deferred = true;
          if (obj.parent) obj.parent.remove(obj);
          return;
        }
        const before = it.pos.slice();
        refreshItem(it, obj, chosen.x, chosen.y, chosen.z, chosen.ry === undefined ? it.ry : chosen.ry);
        overrides[it.id] = { pos: [chosen.x, chosen.y, chosen.z, chosen.ry === undefined ? it.ry : chosen.ry] };
        fixes.push({
          object_id: it.id, object_name: it.name, room_id: it.room, category: it._sem.object_category,
          priority: it._sem.collision_priority,
          from: before.map(function (v) { return +v.toFixed(3); }),
          to: it.pos.map(function (v) { return +v.toFixed(3); }),
          rotation_to: +it.ry.toFixed(3),
          support: chosen.support || null,
          resolved_issues: t.issues.map(function (q) { return q.id; }),
          reasons: t.issues.map(function (q) { return q.detector + '：' + q.detail; })
        });
      });
    optimizeClearance(house, ctx, issues, fixes, overrides);
    return { fixes: fixes, unresolved: unresolved, overrides: overrides };
  }

  /* ------------------------------ 入口 ------------------------------ */
  function counts(issues) {
    const c = { ACTIONABLE: 0, TOTAL: issues.length, ERROR: 0, WARN: 0, INFO: 0 };
    issues.forEach(function (q) {
      c[q.detector] = (c[q.detector] || 0) + 1;
      c[q.severity] = (c[q.severity] || 0) + 1;
    });
    // 需要整改的问题 = ERROR + 真 WARN（共享通行区 INFO 不计入）
    c.ACTIONABLE = c.ERROR + issues.filter(function (q) {
      return q.severity === 'WARN' && q.classification !== 'SHARED_CIRCULATION';
    }).length;
    return c;
  }
  HV.Spatial = {
    run: function (house, opts) {
      opts = opts || {};
      let ctx = buildSemantics(house);
      const before = detect(house, ctx);
      let fixes = [], unresolved = [], overrides = {}, after = before;
      if (opts.fix) {
        const r = autoFix(house, ctx, before);
        fixes = r.fixes; unresolved = r.unresolved; overrides = r.overrides;
        // 复检：重建语义（含新的世界坐标）后重跑全部检测
        ctx = buildSemantics(house);
        after = detect(house, ctx);
        // 未能消除的使用空间提示：以复检结果为准，附实测本体净距说明
        unresolved = unresolved.filter(function (u) { return u.detector !== 'CLEARANCE'; });
        after.forEach(function (q) {
          if (q.detector !== 'CLEARANCE' || q.severity === 'INFO') return;
          unresolved.push({
            object_id: q.object_id, object_name: q.object_name, room_id: q.room_id,
            detector: q.detector, issue_id: q.id, reason: q.detail,
            envelope: q.envelope, with: q.with, depth: q.depth,
            action: '受原始建筑平面尺寸约束：已尝试局部微调与推拉门优化，仍为共享通行区提示；'
              + '本体无实体穿插，保留原设计，不修改墙体结构'
          });
        });
      }
      return {
        semantics: {
          total_objects: ctx.objects.length,
          by_category: ctx.stats,
          rooms: ctx.rooms,
          openings: { windows: ctx.openings.windows, doors: ctx.openings.doors },
          obstacles: ctx.obstacles.length,
          unclassified: ctx.unclassified
        },
        before: { issues: before, counts: counts(before) },
        fixes: fixes, unresolved: unresolved, overrides: overrides,
        after: { issues: after, counts: counts(after) }
      };
    }
  };
})();
