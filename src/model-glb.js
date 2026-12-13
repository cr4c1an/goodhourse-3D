/* ============================================================================
 *  src/model-glb.js — Blender 精修模型（GLB）+ 交互语义接入层
 *
 *  index.html 只有一套模型：models/house_optimized.glb。
 *  three 端的 windows / doors / comps / lamps 是运行时对象，glTF 带不走，
 *  所以导出时（src/export.js → tagSemantics）给这些节点起了稳定前缀名，
 *  并把纯数据写成 models/house_meta.json。这里按前缀把节点找回来，
 *  重建出与 src/house.js 完全同构的 house 对象，themes.js / ui.js 无需改动。
 *
 *  命名约定（导出端写入）：
 *    HVW### 窗扇可动节点（swing=铰链组 / slide=推拉扇）
 *    HVD### 门扇铰链组
 *    HVC### 构件组（烟感、燃气阀、配电箱…）  HVS### 构件状态灯
 *    HVL### 灯具组                          HVP### 光伏阵列
 * ========================================================================== */
(function () {
  'use strict';
  if (!window.HV || !window.THREE) return;
  const T = window.THREE;

  const GROUP_MAP = {
    g1: 'F1', g2: 'F2', gRoof: 'ROOF', gFacade: 'FACADE', gStair: 'STAIR',
    gF1: 'FURN1', gF2: 'FURN2', gExt: 'EXT', gFix: 'FIX'
  };

  // 与 src/house.js 的 H 常量一致（themes.js 用 house.size.GY 定位雨水箱等）
  const SIZE = {
    X0: -6, X1: 6, ZB: -4.5, ZF: 4.5,
    F1: 0, CEIL1: 3.4, F2: 3.6, CEIL2: 7.0, ROOF: 7.2,
    TE: 0.18, TI: 0.12, GY: -0.45
  };

  const KEY_LEN = 6;   // 'HVW000' / 'HVC000' / 'HVP000'

  window.HV.buildGLBHouse = function (scene, url, metaUrl) {
    url = url || HV.assets.house;
    metaUrl = metaUrl || HV.assets.meta;

    const root = new T.Group();
    root.name = 'House';
    scene.add(root);

    const groups = {};
    Object.keys(GROUP_MAP).forEach(function (k) {
      const g = new T.Group();
      g.name = GROUP_MAP[k];
      root.add(g);
      groups[k] = g;
    });

    const house = {
      root: root,
      groups: groups,
      size: SIZE,
      windows: [],
      doors: [],
      lamps: [],
      comps: [],
      devices: { pv: new T.Object3D() },
      glb: true,
      loaded: false,
      error: null,
      stats: null
    };

    const loader = new T.GLTFLoader();
    const metaLoader = new T.FileLoader();
    metaLoader.setResponseType('text');

    let gltfData = null, metaData = null, failed = false;

    function tryFinish() {
      if (!gltfData || !metaData) return;
      build(gltfData, metaData);
    }
    function fail(what, err) {
      if (failed) return;
      failed = true;
      house.error = what + '：' + (err && err.message ? err.message : err);
      console.warn('[GLB]', house.error);
      showError(house.error);
    }
    function showError(msg) {
      const box = document.getElementById('errbox');
      if (!box) return;
      box.innerHTML = msg +
        '<br>页面依赖 <code>models/house_inline.js</code>（模型内嵌数据，约 7.4 MB）。' +
        '<br>若该文件缺失，在项目根目录运行：' +
        '<br><code style="color:#ffd08a">node tools/embed-assets.js</code>' +
        ' 重新生成即可（需要已有 models/house_optimized.glb）。';
      box.style.display = 'block';
    }

    /* ---------------- 加载 ----------------
       · file:// 双击：浏览器禁止 XHR 读 .glb，所以用 models/house_inline.js 内嵌的
         base64（普通 <script>，不触发同源检查）→ loader.parse 解析。
       · http(s)：优先走网络（5.5MB 二进制比 7.4MB base64 快，且能吃到浏览器缓存），
         失败再回退内嵌数据。 */
    function b64ToBuffer(s) {
      const bin = atob(s);
      const n = bin.length;
      const u8 = new Uint8Array(n);
      for (let i = 0; i < n; i++) u8[i] = bin.charCodeAt(i);
      return u8.buffer;
    }

    function setBar(p) {
      const b = document.getElementById('loadBar');
      if (b) b.style.width = p + '%';
    }

    function loadInline() {
      setBar(35);
      loader.parse(b64ToBuffer(window.HV_GLB_B64), '', function (g) {
        gltfData = g;
        setBar(75);
        tryFinish();
      }, function (e) { fail('模型解析失败', e); });
    }

    function loadNet() {
      loader.load(url, function (g) {
        gltfData = g; tryFinish();
      }, function (ev) {
        if (ev && ev.total) setBar(20 + Math.round(ev.loaded / ev.total * 45));
      }, function (e) {
        if (window.HV_GLB_B64) {
          console.warn('[GLB] 网络加载失败，改用内嵌数据');
          loadInline();
        } else {
          fail('模型加载失败', e);
        }
      });
      if (!metaData) {
        metaLoader.load(metaUrl, function (txt) {
          try { metaData = JSON.parse(txt); } catch (e) { metaData = null; }
          tryFinish();
        }, null, function (e) { fail('语义表加载失败', e); });
      }
    }

    // 语义表只有 9 KB，内嵌副本最省事
    metaData = window.HV_META || null;

    const preferNet = (location.protocol === 'http:' || location.protocol === 'https:');
    if (preferNet) loadNet();
    else if (window.HV_GLB_B64) loadInline();
    else loadNet();

    /* ---------------- 组装 ---------------- */
    function build(gltf, meta) {
      const src = gltf.scene || gltf.scenes[0];
      src.name = 'House_SRC';
      root.add(src);
      src.updateMatrixWorld(true);

      // 1) 具名组接管（楼层切换 / 剖切靠它）
      const found = {};
      src.traverse(function (o) {
        if (!o.name) return;
        Object.keys(GROUP_MAP).forEach(function (k) {
          if (o.name === GROUP_MAP[k] && !found[k]) found[k] = o;
        });
      });
      Object.keys(GROUP_MAP).forEach(function (k) {
        const real = found[k];
        const shell = groups[k];
        if (real) {
          groups[k] = real;
          if (shell.parent) shell.parent.remove(shell);
        }
      });

      // 2) 语义节点索引（按 6 位前缀 HVW000 / HVD000 / …）
      const index = new Map();
      src.traverse(function (o) {
        const n = o.name || '';
        if (n.length < KEY_LEN || n.charAt(0) !== 'H' || n.indexOf('HV') !== 0) return;
        const key = n.slice(0, KEY_LEN);
        if (!index.has(key)) index.set(key, o);
      });
      function pick(name) {
        return name ? (index.get(name.slice(0, KEY_LEN)) || null) : null;
      }

      // 3) 阴影 + 玻璃
      let meshes = 0, tris = 0, glassCount = 0;
      src.traverse(function (o) {
        if (!o.isMesh) return;
        meshes++;
        const g = o.geometry;
        if (g && g.index) tris += g.index.count / 3;
        else if (g && g.attributes.position) tris += g.attributes.position.count / 3;

        const mats = Array.isArray(o.material) ? o.material : [o.material];
        const isGlass = mats.some(function (m) { return m && /glass/i.test(m.name || ''); });
        if (isGlass) {
          glassCount++;
          o.castShadow = false;
          o.receiveShadow = false;
          mats.forEach(function (m) {
            if (!m) return;
            m.transparent = true;
            m.depthWrite = false;
            m.side = T.DoubleSide;
            if ('envMapIntensity' in m) m.envMapIntensity = 1.35;
          });
        } else {
          o.castShadow = true;
          o.receiveShadow = true;
          mats.forEach(function (m) {
            if (m && 'envMapIntensity' in m) m.envMapIntensity = 1.0;
          });
        }
      });

      // 4) 补草地（导出时为控包围盒剔除了 r=46 圆盘）
      if (HV.mat && HV.mat.grass) {
        const g = new T.Mesh(new T.CircleGeometry(46, 72), HV.mat.grass);
        g.name = 'Ground_Grass';
        g.rotation.x = -Math.PI / 2;
        g.position.y = SIZE.GY - 0.002;
        g.receiveShadow = true;
        root.add(g);
        house.ground = g;
      }

      // 5) 窗
      const miss = { win: 0, door: 0, comp: 0, lamp: 0, pv: 0 };
      (meta.windows || []).forEach(function (w) {
        const o = pick(w.node);
        if (!o) { miss.win++; return; }
        if (w.kind === 'slide') {
          house.windows.push({ kind: 'slide', panel: o, base: o.position.x, delta: w.delta || 0 });
        } else {
          house.windows.push({ kind: 'swing', hinge: o, sign: w.sign || 0, w: w.width || 0 });
        }
      });

      // 6) 门
      (meta.doors || []).forEach(function (d) {
        const o = pick(d.node);
        if (!o) { miss.door++; return; }
        house.doors.push({ hinge: o, sign: d.sign || 0 });
      });

      // 7) 构件（状态灯材质必须各自独立，否则改一个全变）
      (meta.comps || []).forEach(function (c) {
        const o = pick(c.node);
        if (!o) { miss.comp++; return; }
        const data = Object.assign({}, c.data);
        if (c.dot) {
          const dot = pick(c.dot);
          if (dot && dot.isMesh) {
            dot.material = dot.material.clone();
            data.dot = dot;
          }
        }
        house.comps.push({ obj: o, data: data });
      });

      // 8) 灯具：glTF 不带灯，按语义表在世界位置重建点光源
      //    灯罩（HVL 组下首个 mesh）要用独立材质副本，否则改一盏会带动所有同材质灯带
      (meta.lamps || []).forEach(function (L) {
        const g = pick(L.node);
        if (!g) { miss.lamp++; return; }
        const light = new T.PointLight(L.color || 0xffe0b8, 0, L.distance || 7, L.decay || 2);
        light.name = 'lamp_' + (L.room || '');
        light.castShadow = false;
        g.add(light);

        let disc = null;
        g.traverse(function (c) {
          if (disc || !c.isMesh) return;
          if (c.material && 'emissiveIntensity' in c.material) {
            c.material = c.material.clone();
            disc = c;
          }
        });
        house.lamps.push({
          group: g, light: light,
          disc: disc || { material: { emissiveIntensity: 1 } },
          room: L.room || '', on: false, base: L.base || 5
        });
      });

      // 9) 光伏
      if (meta.pv) {
        const pv = pick(meta.pv);
        if (pv) house.devices.pv = pv; else miss.pv++;
      }

      // 9b) 家具与软装：按 FUR_/DEC_ 前缀还原名称、房间与资产集合
      //     家具是独立资产包，导入 Blender 后与主体一起导出，节点名保持稳定 ID。
      const fMap = new Map();
      (meta.furniture || []).forEach(function (f) { fMap.set(f.id, f); });
      let furnHit = 0;
      src.traverse(function (o) {
        const nm = o.name || '';
        if (nm.indexOf('FUR_') !== 0 && nm.indexOf('DEC_') !== 0) return;
        const f = fMap.get(nm);
        if (!f) return;
        furnHit++;
        const data = {
          type: 'furniture', name: f.name, status: 'ok',
          fn: f.room + ' · ' + (f.note || f.collection) +
            '（' + f.w.toFixed(2) + '×' + f.d.toFixed(2) + '×' + f.h.toFixed(2) + ' m）',
          maint: '家具资产：' + f.collection + '；编号 ' + f.id + '；源文件 src/furniture.js',
          loc: f.room
        };
        o.userData.comp = data;
        o.traverse(function (c) { if (c.isMesh) c.userData.comp = data; });
      });
      house.furnitureCount = furnHit;

      // 10) 点选：先给所有 mesh 挂通用构件信息，再用真实构件（烟感/燃气阀…）覆盖
      root.updateMatrixWorld(true);
      src.traverse(function (o) {
        if (!o.isMesh || o.userData.comp) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        const mn = mats.map(function (m) { return (m && m.name) || ''; }).filter(Boolean).join(' / ');
        const p = o.getWorldPosition(new T.Vector3());
        o.userData.comp = {
          type: 'part',
          name: mn ? mn.replace(/^MAT_/, '').toLowerCase() : '构件',
          status: 'ok',
          fn: '材质：' + (mn || '—') + '；' + (o.geometry.attributes.position
            ? o.geometry.attributes.position.count : 0) + ' 顶点。',
          maint: '静态几何，编辑请回到 blender/house_optimized.blend。',
          loc: p.y > 3.6 ? '二层' : (p.y > -0.2 ? '一层' : '室外')
        };
      });
      house.comps.forEach(function (c) {
        if (!c.obj) return;
        c.obj.traverse(function (o) {
          if (o.isMesh) o.userData.comp = c.data;
        });
      });

      house.loaded = true;
      house.glass = glassCount;
      setBar(95);
      house.stats = {
        meshes: meshes, triangles: Math.round(tris),
        windows: house.windows.length, doors: house.doors.length,
        comps: house.comps.length, lamps: house.lamps.length,
        missing: miss, groups: Object.keys(found).length, furniture: furnHit
      };

      if (HV.applyLayers) HV.applyLayers();
      if (HV.ui && HV.ui.toast) {
        HV.ui.toast('已载入精修模型 · ' + meshes + ' 网格 / ' +
          Math.round(tris / 1000) + 'k 面');
      }
      window.dispatchEvent(new CustomEvent('hv:glb-ready', { detail: house.stats }));
    }

    return house;
  };
})();
