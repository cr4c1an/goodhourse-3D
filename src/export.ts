/* ============================================================
   export.js  —  Three.js 场景 → GLB 导出（独立模块）
   ------------------------------------------------------------
   原则：
   1) 不修改 src/house.js 的建模逻辑，只调用 HV.buildHouse(scene) 同一个入口；
   2) 不改动 index.html / main.js 的交互代码；
   3) 导出前仅做三件事（都只作用于本页内存中的副本语义）：
      · 补全空的对象名，便于 Blender 大纲定位；
      · 把石材的世界坐标 UV 烘焙进几何（three 端靠 onBeforeCompile 注入，
        glTF 无法携带着色器补丁，不烘焙的话 Wall 贴图会按每个 box 的 0~1 铺满）；
      · 其余属性（层级、几何、法线、材质名、贴图、世界坐标）原样导出。
   ============================================================ */
export function exportHouse() {
  const T = THREE;
  const HV = (window.HV = window.HV || {});
  const logEl = document.getElementById('log');

  const out: Record<string, any> = { ready: false, error: null, house: null, stats: null, bbox: null, baked: 0, named: 0 };

  function log(s) {
    if (logEl) logEl.textContent += '\n' + s;
  }

  /* ---------------- 1. 建场景 ---------------- */
  const scene = new T.Scene();
  scene.name = 'HouseScene';
  const house = HV.buildHouse(scene);
  HV.house = house;
  out.house = house;

  // 建筑深化层：窗套 / 门套 / 落水管 / 入口筒灯 / 庭院灯
  // 只加构件，不改主体；失败不阻断导出
  if (HV.buildDetails) {
    try { out.details = HV.buildDetails(house); }
    catch (e) { out.detailsError = String(e && e.message || e); }
  }

  const root = house.root;
  root.name = root.name || 'House';
  root.updateMatrixWorld(true);

  /* ---------------- 2. 统计 ---------------- */
  function collectStats() {
    let meshes = 0, tris = 0, verts = 0, groups = 0;
    const mats = new Set<import('three').Material>();
    const byGroup = {};
    root.traverse(function (o) {
      if (o.isGroup) groups++;
      if (!o.isMesh) return;
      meshes++;
      const g = o.geometry;
      tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
      verts += g.attributes.position.count;
      const list = Array.isArray(o.material) ? o.material : [o.material];
      list.forEach(function (m) { if (m) mats.add(m); });
      // 归属到最近的一级命名组（F1/F2/ROOF/…）
      let p = o, tag = 'OTHER';
      while (p && p !== root) { if (p.name && p.parent === root) { tag = p.name; break; } p = p.parent; }
      byGroup[tag] = (byGroup[tag] || 0) + 1;
    });
    return {
      meshes: meshes, triangles: Math.round(tris), vertices: verts,
      groups: groups, materials: mats.size,
      materialNames: [...mats].map(function (m) { return m.name || '(unnamed)'; }).sort(),
      byGroup: byGroup
    };
  }

  /* ---------------- 3. 包围盒（世界坐标） ---------------- */
  function collectBBox(obj) {
    obj.updateMatrixWorld(true);
    const b = new T.Box3().setFromObject(obj);
    return {
      min: [+b.min.x.toFixed(4), +b.min.y.toFixed(4), +b.min.z.toFixed(4)],
      max: [+b.max.x.toFixed(4), +b.max.y.toFixed(4), +b.max.z.toFixed(4)],
      size: [+(b.max.x - b.min.x).toFixed(4), +(b.max.y - b.min.y).toFixed(4), +(b.max.z - b.min.z).toFixed(4)]
    };
  }

  /* ---------------- 4. 石材世界 UV 烘焙 ---------------- */
  // three 端：vUv = 世界坐标按主法线轴投影 × 0.56，再乘贴图 repeat(2,2)
  // 等效尺度 = 世界坐标 × 1.12；这里直接烘焙 1.12 并把贴图 repeat 归 1，
  // 保证 Blender 里不开任何贴图变换也得到同样的石缝密度。
  const STONE_SCALE = 0.8333;   // 与 materials.js 的世界 UV 系数一致（1/1.2m）

  function bakeStoneUV(node, scale) {
    const stone = HV.mat && HV.mat.stone;
    if (!stone) return 0;
    let n = 0;
    const v = new T.Vector3(), nv = new T.Vector3(), nm = new T.Matrix3();

    // 全楼石材共用同一个导出材质（否则 100+ 个 box 会各自克隆出一份，进 Blender 后散成上百个材质）
    let baked = null;
    function bakedStone() {
      if (baked) return baked;
      baked = stone.clone();
      baked.name = 'stone';
      if (stone.map) {
        baked.map = stone.map.clone();
        baked.map.repeat.set(1, 1);
        baked.map.offset.set(0, 0);
        baked.map.needsUpdate = true;
      }
      baked.onBeforeCompile = function () { };
      baked.customProgramCacheKey = function () { return 'stone-export'; };
      return baked;
    }

    node.traverse(function (o) {
      if (!o.isMesh || o.material !== stone) return;
      const src = o.geometry;
      if (!src.attributes.normal) return;

      const g = src.clone();
      const pos = g.attributes.position, nor = g.attributes.normal;
      const uv = new Float32Array(pos.count * 2);
      nm.getNormalMatrix(o.matrixWorld);

      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        nv.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
        let u, w;
        if (Math.abs(nv.y) > 0.7) { u = v.x; w = v.z; }        // 水平面 → XZ
        else if (Math.abs(nv.x) > 0.7) { u = v.z; w = v.y; }   // 朝东/西 → ZY
        else { u = v.x; w = v.y; }                             // 朝南/北 → XY
        uv[i * 2] = u * scale;
        uv[i * 2 + 1] = w * scale;
      }
      g.setAttribute('uv', new T.BufferAttribute(uv, 2));

      o.geometry = g;
      o.material = bakedStone();
      n++;
    });
    return n;
  }

  /* ---------------- 5. 空名称补全 ---------------- */
  function fillNames(node) {
    let i = 0;
    node.traverse(function (o) {
      if (o === node) return;
      if (o.name) return;
      if (o.isMesh) {
        const mn = (Array.isArray(o.material) ? o.material[0] : o.material);
        o.name = (mn && mn.name ? mn.name : 'mesh') + '_' + String(++i).padStart(4, '0');
      } else if (o.isGroup) {
        o.name = 'grp_' + String(++i).padStart(4, '0');
      }
      i++;
    });
    return i;
  }

  /* ---------------- 5b. 材质命名（原工程未给材质取名） ---------------- */
  function fillMaterialNames() {
    const map = new Map();
    const dict = HV.mat || {};
    Object.keys(dict).forEach(function (k) {
      const v = dict[k];
      if (v && v.isMaterial && !map.has(v)) map.set(v, k);
    });
    const seen = new Map();
    let named = 0, auto = 0;
    root.traverse(function (o) {
      if (!o.isMesh) return;
      const list = Array.isArray(o.material) ? o.material : [o.material];
      list.forEach(function (m) {
        if (!m || seen.has(m)) return;
        seen.set(m, true);
        if (m.name) return;
        if (map.has(m)) { m.name = map.get(m); named++; }
        else {
          const hex = m.color ? m.color.getHexString() : 'x';
          m.name = 'mat_' + hex + '_' + (++auto);
        }
      });
    });
    return { fromLibrary: named, auto: auto, total: seen.size };
  }

  /* ---------------- 5d. 交互语义标注 ---------------- */
  // windows / doors / comps / lamps 是 three 运行时的语义对象，glTF 只认节点和变换。
  // 这里给「可动节点 / 构件组 / 灯罩组」起稳定名字，并把纯数据（开合方向、构件文案、
  // 灯光参数）单独导出成 house_meta.json —— Three.js 读回后即可原样重建交互，
  // Blender 也只当它是普通空物体，不影响精修。
  function tagSemantics() {
    const meta = { version: 1, windows: [], doors: [], comps: [], lamps: [], pv: null };
    function tag(o, prefix, i) {
      if (!o) return null;
      o.name = prefix + String(i).padStart(3, '0') + '_' + (o.name || '');
      return o.name;
    }

    (house.windows || []).forEach(function (w, i) {
      const node = w.kind === 'slide' ? w.panel : w.hinge;
      if (!node) return;
      meta.windows.push({
        node: tag(node, 'HVW', i), kind: w.kind,
        sign: w.sign || 0, width: w.w || 0,
        base: w.base || 0, delta: w.delta || 0
      });
    });

    (house.doors || []).forEach(function (d, i) {
      if (!d.hinge) return;
      meta.doors.push({ node: tag(d.hinge, 'HVD', i), sign: d.sign || 0 });
    });

    (house.comps || []).forEach(function (c, i) {
      if (!c.obj) return;
      const d = c.data || {};
      const rec = { dot: undefined, node: tag(c.obj, 'HVC', i), data: {} };
      ['type', 'name', 'status', 'fn', 'maint', 'loc'].forEach(function (k) {
        if (d[k] !== undefined) rec.data[k] = d[k];
      });
      if (d.dot) rec.dot = tag(d.dot, 'HVS', i);
      meta.comps.push(rec);
    });

    (house.lamps || []).forEach(function (L, i) {
      const rec: Record<string, unknown> = { room: L.room || '', base: L.base || 5, node: null, light: null };
      if (L.group) rec.node = tag(L.group, 'HVL', i);
      if (L.light) {
        rec.light = tag(L.light, 'HVLAMP', i);
        const p = new T.Vector3();
        L.light.getWorldPosition(p);
        rec.pos = [+p.x.toFixed(4), +p.y.toFixed(4), +p.z.toFixed(4)];
        rec.color = L.light.color ? L.light.color.getHex() : 0xffffff;
        rec.intensity = L.light.intensity;
        rec.distance = L.light.distance;
        rec.decay = L.light.decay;
      }
      meta.lamps.push(rec);
    });

    if (house.devices && house.devices.pv) meta.pv = tag(house.devices.pv, 'HVP', 0);
    return meta;
  }

  /* ---------------- 5c. 场地大刀盘不入模 ---------------- */
  // gExt 里有一块半径 46m 的草地圆盘（CircleGeometry），它会把包围盒撑到 92×92，
  // 精修时也没意义，导出默认剔除；需要保留时传 keepGround:true。
  function dropGround() {
    let hit = null;
    root.traverse(function (o) {
      if (o.isMesh && o.geometry && o.geometry.type === 'CircleGeometry' &&
        o.geometry.parameters && o.geometry.parameters.radius > 20) hit = o;
    });
    if (!hit) return null;
    const par = hit.parent;
    par.remove(hit);
    return { name: hit.name || '(grass disc)', r: hit.geometry.parameters.radius };
  }

  /* ---------------- 6. 导出 ---------------- */
  function toBase64(buf) {
    const bytes = new Uint8Array(buf);
    let s = '';
    const CH = 0x8000;
    for (let i = 0; i < bytes.length; i += CH) {
      s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    }
    return btoa(s);
  }

  const SITE_GROUP = 'EXT';
  function collectBuildingBBox() {
    const b = new T.Box3();
    Object.keys(house.groups).forEach(function (k) {
      const g = house.groups[k];
      if (g && g.name !== SITE_GROUP) b.expandByObject(g);
    });
    return {
      min: [+b.min.x.toFixed(4), +b.min.y.toFixed(4), +b.min.z.toFixed(4)],
      max: [+b.max.x.toFixed(4), +b.max.y.toFixed(4), +b.max.z.toFixed(4)],
      size: [+(b.max.x - b.min.x).toFixed(4), +(b.max.y - b.min.y).toFixed(4), +(b.max.z - b.min.z).toFixed(4)]
    };
  }

  out.prepare = function (opt) {
    opt = opt || {};
    if (opt.bakeUV !== false) out.baked = bakeStoneUV(root, STONE_SCALE);
    if (opt.name !== false) out.named = fillNames(root);
    out.materials = fillMaterialNames();
    out.semantics = tagSemantics();
    root.updateMatrixWorld(true);
    out.siteBBox = collectBBox(root);            // 含草地圆盘的整场包围盒
    if (!opt.keepGround) out.ground = dropGround();
    if (opt.includeSite === false && house.groups.gExt) {
      const par = house.groups.gExt.parent;
      if (par) par.remove(house.groups.gExt);
      out.siteDropped = true;
    }
    root.updateMatrixWorld(true);
    out.stats = collectStats();
    out.buildingBBox = collectBuildingBBox();
    out.bbox = collectBBox(root);
    log('网格 ' + out.stats.meshes + ' / 三角面 ' + out.stats.triangles +
      ' / 材质 ' + out.stats.materials + ' / 组 ' + out.stats.groups);
    log('材质命名 ' + JSON.stringify(out.materials));
    log('语义标注 window ' + out.semantics.windows.length + ' / door ' +
      out.semantics.doors.length + ' / comp ' + out.semantics.comps.length +
      ' / lamp ' + out.semantics.lamps.length);
    log('建筑 bbox ' + JSON.stringify(out.buildingBBox.size) + '  导出口 bbox ' + JSON.stringify(out.bbox.size));
    return out;
  };

  out.exportGLB = function (opt) {
    opt = opt || {};
    return new Promise(function (resolve, reject) {
      const exporter = new T.GLTFExporter();
      exporter.parse(root, function (res) {
        resolve({ b64: toBase64(res), bytes: res.byteLength });
      }, function (err) {
        reject(new Error(err && err.message ? err.message : String(err)));
      }, {
        binary: true,
        onlyVisible: false,
        includeCustomExtensions: false,
        truncateDrawRange: false,
        maxTextureSize: opt.maxTextureSize || 2048
      });
    });
  };

  /* ---------------- 7. 只导出指定分组（家具资产包） ---------------- */
  // 家具单独成包：便于按房间/楼层裁剪、在 Blender 里合并前先核对，
  // 也避免每次改家具都要重跑整栋楼的导出。
  out.exportSubset = function (names, opt) {
    opt = opt || {};
    const all = Object.keys(house.groups).map(function (k) { return house.groups[k]; });
    const list = names.map(function (n) {
      return all.filter(function (g) { return g && g.name === n; })[0] || house.groups[n];
    }).filter(Boolean);
    if (!list.length) return Promise.reject(new Error('找不到分组：' + names.join(',')));
    list.forEach(function (g) { g.updateMatrixWorld(true); });
    return new Promise(function (resolve, reject) {
      const exporter = new T.GLTFExporter();
      exporter.parse(list, function (res) {
        resolve({ b64: toBase64(res), bytes: res.byteLength });
      }, function (err) {
        reject(new Error(err && err.message ? err.message : String(err)));
      }, {
        binary: true, onlyVisible: false, includeCustomExtensions: false,
        truncateDrawRange: false, maxTextureSize: opt.maxTextureSize || 1024
      });
    });
  };

  out.ready = true;
  log('建模完成，等待导出。');
  window.HVExport = out;
}
