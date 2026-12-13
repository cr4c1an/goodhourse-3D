/* ============================================================
   curation.js — 家具摆位修正 + 接触阴影（纯 three.js）
   ------------------------------------------------------------
   1) 旋转/微调 GLB 中朝向或间距不合理的家具（不改模型、不改尺寸）
   2) 给落地家具生成柔和接触阴影，补足“落地感”
   ============================================================ */
(function () {
  'use strict';
  var T = window.THREE;
  var HV = (window.HV = window.HV || {});
  if (!T) return;


  function shadowTexture() {
    var S = 128, c = document.createElement('canvas');
    c.width = c.height = S;
    var x = c.getContext('2d');
    var g = x.createRadialGradient(S / 2, S / 2, 2, S / 2, S / 2, S / 2);
    g.addColorStop(0, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.4, 'rgba(255,255,255,0.5)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, S, S);
    var tex = new T.CanvasTexture(c);
    tex.encoding = T.sRGBEncoding;
    return tex;
  }

  function findGroup(name) {
    var hit = null;
    HV.house.root.traverse(function (o) { if (!hit && o.name === name) hit = o; });
    return hit;
  }

  function rotateTo(name, ry) {
    var o = findGroup(name);
    if (!o) return;
    o.rotation.y = ry;
  }

  function moveWorld(name, dx, dy, dz) {
    var o = findGroup(name);
    if (!o) return;
    var v = new T.Vector3(dx, dy, dz);
    if (o.parent) {
      var q = new T.Quaternion();
      o.parent.getWorldQuaternion(q).invert();
      v.applyQuaternion(q);
    }
    o.position.add(v);
  }

  /* 家具修正表：只处理明确的朝向/贴墙问题 */
  function curateFurniture() {
    // 客厅单人椅：放到茶几背窗一侧（-z 侧）、仍正对采光窗（+z），与茶几留出与沙发侧相近的 0.25m 间距
    rotateTo('FUR_LIVING_CHAIR_01', 0);
    moveWorld('FUR_LIVING_CHAIR_01', -0.17, 0, 0.08);
    // 一层卫生间隔间：洗手盆侧碰淋浴玻璃，内收 10cm
    moveWorld('FUR_BATH1_WC_01', 0, 0, 0.10);
    // 二层卧室休闲椅：椅背插进床尾 5cm
    moveWorld('DEC_BED2_CHAIR_01', -0.08, 0, 0);
    // 餐厅边柜上的装饰画：居中到边柜上方
    moveWorld('DEC_DINING_ART_01', 0, 0.02, 0);
  }

  function isWallMounted(n) {
    return /MIRROR|RAIL|BSPLASH|HOOD|MON|ART|CURTAIN|PENDANT|LANTERN|HOOKS|WALL/i.test(n);
  }

  function buildContactShadows() {
    var items = [];
    HV.house.root.traverse(function (o) {
      var n = o.name || '';
      if (n.indexOf('FUR_') !== 0 && n.indexOf('DEC_') !== 0) return;
      if (o.type !== 'Object3D' && !o.isGroup) return;
      if (isWallMounted(n)) return;
      var bb = new T.Box3().setFromObject(o);
      if (bb.isEmpty()) return;
      var sx = bb.max.x - bb.min.x, sz = bb.max.z - bb.min.z;
      if (sx < 0.12 || sz < 0.12) return;
      if (bb.min.y > 1.0) return;             // 悬空/台面类不做落地阴影
      items.push({
        x: (bb.min.x + bb.max.x) / 2,
        y: bb.min.y + 0.004,
        z: (bb.min.z + bb.max.z) / 2,
        w: sx * 1.5 + 0.18,
        d: sz * 1.5 + 0.18
      });
    });

    if (!items.length) return;
    var mat = new T.MeshBasicMaterial({
      map: shadowTexture(), color: 0x000000, transparent: true, opacity: 0.42,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2
    });
    var inst = new T.InstancedMesh(new T.PlaneGeometry(1, 1), mat, items.length);
    var d = new T.Object3D();
    items.forEach(function (it, i) {
      d.position.set(it.x, it.y, it.z);
      d.rotation.x = -Math.PI / 2;
      d.scale.set(it.w, it.d, 1);
      d.updateMatrix();
      inst.setMatrixAt(i, d.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.renderOrder = 1;
    inst.frustumCulled = false;
    inst.name = 'CONTACT_SHADOWS';
    HV.app.scene.add(inst);
    HV.contactShadow = inst;
  }

  // 普通画质下用单层反光玻璃，省去物理透射所需的一次全场景绘制。
  // 只替换静态表面材质，灯罩、交互状态灯和动态材质保留。
  HV.gradeMaterials = function (root) {
    const detail = HV.quality.detail;
    const copies = new Map();
    root.traverse(function (o) {
      if (!o.isMesh || !o.material.isMeshStandardMaterial) return;
      const m = o.material;
      if (copies.has(m)) { o.material = copies.get(m); return; }
      const glass = /glass/i.test(m.name);
      const simple = /^(book_|leaf_|stem_|soil_|paper_|plant[A-C]|shrub_|CTX_|WEB_GRASS)/i.test(m.name);
      const props = /^(fab_|wood_(oak|walnut|smoked)|ceramic|leather|frame_|art_)/i.test(m.name);
      if (detail < 3 && (glass || m.transmission > 0)) {
        m.transmission = 0;
        m.transparent = true;
        m.opacity = /frost/i.test(m.name) ? .54 : /tint/i.test(m.name) ? .32 : .17;
        m.depthWrite = false;
        m.forceSinglePass = true;
      }
      if ((detail < 2 && simple) || (detail === 0 && props)) {
        const cheap = new T.MeshLambertMaterial({
          name: m.name, map: m.map, color: m.color, alphaTest: m.alphaTest,
          emissive: m.color.clone().multiplyScalar(.055), side: m.side, vertexColors: m.vertexColors
        });
        copies.set(m, cheap);
        o.material = cheap;
      } else if (m.isMeshPhysicalMaterial && detail < 2) {
        m.clearcoat = 0;
        m.sheen = 0;
      }
    });
  };

  let feetMaterial;
  HV.updateFeet = function (p) {
    if (!p.contact) {
      if (!feetMaterial) feetMaterial = new T.MeshBasicMaterial({
        map: shadowTexture(), color: 0x000000, opacity: .5, transparent: true,
        depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1
      });
      p.contact = new T.Mesh(new T.PlaneGeometry(.86, .63), feetMaterial);
      p.contact.rotation.x = -Math.PI / 2;
      p.contact.name = 'FootContact';
      HV.app.scene.add(p.contact);
    }
    const shadow = p.contact;
    shadow.visible = p.root.visible;
    if (!shadow.visible) return;
    shadow.position.copy(p.root.position);
    shadow.position.y += .012;
    const fall = Math.abs(Math.sin(p.root.rotation.x));
    shadow.rotation.z = p.root.rotation.y;
    shadow.scale.y = 1 + 1.7 * fall;
    if (fall > .1) shadow.position.y = .014;
  };

  function tuneMaterials() {
    var seen = {};
    const aniso = HV.quality.detail >= 2 ? Math.min(4, HV.app.renderer.capabilities.getMaxAnisotropy()) : 1;
    HV.house.root.traverse(function (o) {
      if (!o.isMesh) return;
      var mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach(function (m) {
        if (!m || seen[m.uuid]) return;
        seen[m.uuid] = 1;
        if (m.map && aniso > 1) m.map.anisotropy = aniso;
        var n = (m.name || '').toLowerCase();
        if (/glass/.test(n)) {
          m.envMapIntensity = 2.1;
          if (m.roughness !== undefined) m.roughness = Math.min(m.roughness, 0.08);
        } else if (/metal|steel|chrome|brass/.test(n)) {
          m.envMapIntensity = 1.35;
        }
        // 室内绿植：叶片裁切更干净
        if (/^(leaf_a|leaf_b|leaf_c)/.test(n) && m.map) {
          m.alphaTest = 0.35;
          m.transparent = false;
          m.side = T.DoubleSide;
        }
      });
    });
  }

  HV.curateHouse = function () {
    curateFurniture();
    tuneMaterials();
    HV.correctSurfaces(HV.house);
  };
  HV.buildContactShadows = buildContactShadows;
})();
