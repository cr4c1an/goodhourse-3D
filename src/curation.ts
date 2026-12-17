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
    // 悬挂浴室柜的柜顶承托石板。二层柜门原本朝墙，调整朝向并贴回西墙。
    for (const level of [1,2]) {
      const vanity = findGroup('FUR_BATH'+level+'_VANITY_01');
      for (const piece of vanity.children) {
        if (/^(wood_oak|metal_black)/.test(piece.name)) piece.position.y += .14;
      }
      const cabinet = findGroup('wood_oak_v_'+(level===1 ? 3599 : 5198));
      cabinet.position.z -= level===1 ? .005 : .015;
      cabinet.scale.z *= level===1 ? .49/.48 : .51/.48;
    }
    rotateTo('FUR_BATH2_VANITY_01', Math.PI/2);
    moveWorld('FUR_BATH2_VANITY_01', -.09,0,0);
    moveWorld('FUR_BATH2_MIRROR_01', -.105,0,0);
    const tray = findGroup('DEC_BATH2_ACC_01');
    tray.position.set(2.55,4.47,-2.12);
    tray.scale.x = .78;
    // 二层卧室休闲椅：椅背插进床尾 5cm
    moveWorld('DEC_BED2_CHAIR_01', -0.08, 0, 0);
    // 餐厅边柜上的装饰画：居中到边柜上方
    moveWorld('DEC_DINING_ART_01', 0, 0.02, 0);

    // 书房椅的五根脚沿半径连接中轴，脚底落在地毯绒面上。
    const bounds = o => {
      o.updateWorldMatrix(true, false);
      return new T.Box3().setFromObject(o);
    };
    const chair = findGroup('FUR_STUDY_CHAIR_01');
    for (const leg of chair.children) {
      if (leg.position.y < 0.1) leg.rotation.set(0, Math.atan2(leg.position.x, leg.position.z), 0);
    }
    chair.position.y += bounds(findGroup('fab_rug_wool_4638')).max.y - bounds(chair).min.y;

    // 餐厅吊灯跟随一层，保持灯罩高度，只将吊线延伸至灯盘底面。
    const pendant = findGroup('DEC_DINING_PENDANT_01');
    findGroup('FURN1').add(pendant);
    const wire = pendant.getObjectByName('metal_black_matte_4134');
    const drop = bounds(findGroup('mesh_2661')).min.y - pendant.position.y - 0.30;
    const cable = bounds(wire);
    wire.scale.y *= drop / (cable.max.y - cable.min.y);
    wire.position.y = 0.30 + drop / 2;

    // 复用格栅下沿的黑色收边，做成 4cm 高的内缩底座。
    const plinth = findGroup('metal_black_matte_2879');
    plinth.position.set(-0.25, 0.02, 0);
    const size = bounds(plinth).getSize(new T.Vector3());
    plinth.scale.multiply(new T.Vector3(0.34, 0.04, 1.68).divide(size));

    // 点选说明沿用房间和材质信息，尺寸按调整后的外包围盒重新计算。
    function describe(group, note) {
      const comp = group.userData.comp;
      if (!comp) return;
      const d = bounds(group).getSize(new T.Vector3());
      comp.fn = comp.loc + ' · ' + note + '（' + [d.x, d.z, d.y].map(v => v.toFixed(2)).join('×') + ' m）';
    }
    describe(pendant, '金属半球罩，吊线连接餐厅灯盘');
    describe(plinth.parent, '胡桃木格栅 + 落地矮柜 + 电视');

    // 两摞画册均从茶几面向上叠，GLB 合批前按原高度恢复各册的次序。
    const table = findGroup('FUR_LIVING_CTABLE_01');
    const top = bounds(table.getObjectByName('wood_oak_2805')).max.y;
    const books = findGroup('DEC_LIVING_BOOKS_01');
    books.position.set(-3.71, top, 2.06);
    books.rotation.y = 0;
    const stack = table.getObjectByName('grp_2817');
    stack.position.y = top - table.position.y;
    for (const pile of [books, stack]) {
      let y = 0;
      for (const book of pile.children.slice().sort((a, b) => a.position.y - b.position.y)) {
        const box = bounds(book);
        const h = box.max.y - box.min.y;
        book.position.y = y + h / 2;
        y += h;
      }
    }
  }

  function isWallMounted(n) {
    return /MIRROR|RAIL|BSPLASH|HOOD|MON|ART|CURTAIN|PENDANT|LANTERN|HOOKS|WALL/i.test(n);
  }

  function buildContactShadows() {
    const levels = [[], []];
    HV.house.root.traverse(o => {
      if (!/^(FUR|DEC)_/.test(o.name) || isWallMounted(o.name) || !(o.type === 'Object3D' || o.isGroup)) return;
      const bb = new T.Box3().setFromObject(o);
      if (bb.isEmpty()) return;
      const level = Number(bb.min.y > 3);
      const base = level * HV.house.size.F2;
      const size = bb.getSize(new T.Vector3());
      // 坐标用世界高度，台面小物件和墙面挂件不应在地面投下一块漂浮黑斑。
      if (Math.abs(bb.min.y - base) > .1 || Math.min(size.x,size.z) < .12) return;
      const d = new T.Object3D();
      bb.getCenter(d.position);
      d.position.y = base + .016;
      d.rotation.x = -Math.PI / 2;
      d.scale.set(size.x * 1.4 + .15, size.z * 1.4 + .15, 1);
      d.updateMatrix();
      levels[level].push(d.matrix);
    });
    // 设备直接用所在支撑面，复用一层的接触阴影批次。
    for (const { obj, data } of HV.house.comps) {
      if (data.type !== 'hydrant' && data.type !== 'extinguisher') continue;
      const d = new T.Object3D();
      d.position.copy(obj.position);
      d.position.y += .002;
      d.rotation.x = -Math.PI / 2;
      d.scale.setScalar(data.type === 'hydrant' ? .68 : .44);
      d.updateMatrix();
      levels[0].push(d.matrix);
    }
    const mat = new T.MeshBasicMaterial({
      map: shadowTexture(), color: 0x100b08, transparent: true, opacity: .52,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2
    });
    const geometry = new T.PlaneGeometry(1, 1);
    HV.contactShadows = levels.map((parts, level) => {
      const inst = new T.InstancedMesh(geometry, mat, parts.length);
      parts.forEach((matrix,i) => inst.setMatrixAt(i,matrix));
      inst.renderOrder = 1;
      inst.frustumCulled = false;
      inst.name = 'CONTACT_SHADOWS_F' + (level+1);
      HV.app.scene.add(inst);
      return inst;
    });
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
      HV.interior.add(p.contact);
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
    const aniso = HV.quality.detail >= 2 ?
      Math.min(HV.quality.detail === 3 ? 16 : 8, HV.app.renderer.capabilities.getMaxAnisotropy()) : 1;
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
          if (!n.includes('frost') && m.roughness !== undefined) m.roughness = Math.min(m.roughness, 0.08);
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
