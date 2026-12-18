import { landscape, leafLight, seeded as rng } from './landscape';
/* ============================================================
   vegetation.js — 程序化乔木（纯 three.js，不依赖外部资产）
   ------------------------------------------------------------
   site_web.glb 里的 6 棵 tree_small_02 在网页端缩放/材质失真：
   树干被拉成尖锥、叶片透明排序后只剩稀疏碎点。这里直接隐藏旧树，
   按同一批锚点重建带真实分枝结构 + 叶片卡片树冠的乔木。
   ============================================================ */
(function () {
  'use strict';
  var T = window.THREE;
  var HV = (window.HV = window.HV || {});
  if (!T) return;

  // 不规则枝条和成对叶脉。不同长度的小叶让树冠外缘保持空隙。
  function leafTexture(seed) {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d'), r = rng(seed);
    function blade(x,y,a,len,hue,value) {
      const w = len*(.15+.11*r());
      g.save();
      g.translate(x,y);
      g.rotate(a);
      const gradient = g.createLinearGradient(0,-w,0,w);
      for (const [t,light] of [[0,9],[.48,3],[.51,-5],[1,0]]) {
        gradient.addColorStop(t,'hsl('+hue+',31%,'+(value+light)+'%)');
      }
      g.fillStyle = gradient;
      g.beginPath();
      g.moveTo(0,0);
      g.bezierCurveTo(.27*len,-1.4*w,.71*len,-w,len,-w*.12);
      g.bezierCurveTo(.71*len,w,.29*len,1.2*w,0,0);
      g.fill();
      g.restore();
    }
    for (let i=0; i<19; i++) {
      const a = i*2.4 + .45*r(), len = 105+100*r();
      const hue = 79+29*r(), light = 21+13*r();
      g.save();
      g.translate(222+64*r(),229+48*r());
      g.rotate(a);
      const bend = 43*r()-18;
      g.beginPath();
      g.moveTo(0,0);
      g.quadraticCurveTo(len*.5,0,len,bend);
      g.strokeStyle = '#564931';
      g.lineWidth = 2;
      g.stroke();
      for (let j=1; j<=9; j++) {
        const t = (j-.4*r())/9;
        for (const side of [-1,1]) {
          blade(len*t,t*t*bend,side*(.45+.84*r())+.2,25+32*r(),hue+6*r(),light+11*t);
        }
      }
      blade(len-7,bend,.15,38,hue,42);
      g.restore();
    }
    const tex = new T.CanvasTexture(c);
    tex.encoding = T.sRGBEncoding;
    tex.anisotropy = 2;
    return tex;
  }

  function barkTexture() {
    var W = 128, H = 256, c = document.createElement('canvas');
    c.width = W; c.height = H;
    var x = c.getContext('2d');
    x.fillStyle = '#5d4b39';
    x.fillRect(0, 0, W, H);
    var r = rng(31);
    for (var i = 0; i < 90; i++) {
      var px = r() * W, w = 1 + r() * 4, l = 0.10 + r() * 0.25;
      x.strokeStyle = r() > 0.5 ? 'rgba(38,29,20,' + l + ')' : 'rgba(120,101,78,' + l + ')';
      x.lineWidth = w;
      x.beginPath();
      x.moveTo(px, -10);
      x.bezierCurveTo(px + (r() - 0.5) * 12, H * 0.35, px + (r() - 0.5) * 12, H * 0.7, px + (r() - 0.5) * 8, H + 10);
      x.stroke();
    }
    for (var j = 0; j < 700; j++) {
      var gx = r() * W, gy = r() * H;
      x.fillStyle = 'rgba(' + (30 + (r() * 50 | 0)) + ',' + (24 + (r() * 36 | 0)) + ',' + (16 + (r() * 26 | 0)) + ',' + (0.12 + r() * 0.3) + ')';
      x.fillRect(gx, gy, 1 + r() * 2, 1 + r() * 4);
    }
    var tex = new T.CanvasTexture(c);
    tex.encoding = T.sRGBEncoding;
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.repeat.set(2, 2);
    return tex;
  }

  function shadowTexture() {
    var S = 128, c = document.createElement('canvas');
    c.width = c.height = S;
    var x = c.getContext('2d');
    var g = x.createRadialGradient(S / 2, S / 2, 2, S / 2, S / 2, S / 2);
    g.addColorStop(0, 'rgba(255,255,255,0.82)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.42)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, S, S);
    var tex = new T.CanvasTexture(c);
    tex.encoding = T.sRGBEncoding;
    return tex;
  }

  /* ---------------- 几何合并 ---------------- */
  function mergeParts(parts) {
    var pos = [], nor = [], uv = [];
    parts.forEach(function (p) {
      var g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
      g.applyMatrix4(p.matrix);
      var pa = g.attributes.position.array, na = g.attributes.normal.array, ua = g.attributes.uv ? g.attributes.uv.array : null;
      for (var i = 0; i < pa.length; i++) pos.push(pa[i]);
      for (var j = 0; j < na.length; j++) nor.push(na[j]);
      if (ua) for (var k = 0; k < ua.length; k++) uv.push(ua[k]);
      g.dispose();
    });
    var geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
    if (uv.length) geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    return geo;
  }

  /* ---------------- 单棵树 ---------------- */
  var LEAF_TEX = null, BARK_TEX = null, SHADOW_TEX = null;
  var barkMat, leafMat, farMat, proxyMat;

  function initMaterials() {
    if (leafMat) return;
    LEAF_TEX = leafTexture(7);
    BARK_TEX = barkTexture();
    SHADOW_TEX = shadowTexture();
    leafMat = new T.MeshBasicMaterial({
      map: LEAF_TEX,
      alphaTest: 0.23, transparent: false, side: T.DoubleSide
    });
    leafLight(leafMat,true);
    farMat = crownMaterial();
    proxyMat = new T.MeshBasicMaterial({
      map: LEAF_TEX, alphaTest: leafMat.alphaTest, side: T.DoubleSide,
      colorWrite: false, depthWrite: false
    });
    barkMat = new T.MeshStandardMaterial({
      map: BARK_TEX, color: 0xead4b4, roughness: 0.94, metalness: 0
    });
    barkMat.envMapIntensity = 0.55;
    if (HV.perf.studio) {
      barkMat.bumpMap = BARK_TEX;
      barkMat.bumpScale = .016;
      BARK_TEX.anisotropy = 8;
    }
  }

  var UP = new T.Vector3(0, 1, 0);

  // 远处每团树冠只用一张朝向观察者的面片，面片位置仍跟随真实枝梢。
  function crownMaterial() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 192;
    const ctx = canvas.getContext('2d'), r = rng(27);
    for (let i = 0; i < 760; i++) {
      const t = 2 * Math.PI * r(), rad = (69 + 16 * r() + 6 * Math.sin(5 * t)) * Math.sqrt(r());
      const x = 96 + Math.cos(t) * rad, y = 96 + Math.sin(t) * rad * .91;
      const v = .36 + r() * .5 - y / 350;
      ctx.fillStyle = 'hsl(' + (86 + r() * 26) + ',32%,' + (18 + 26 * v) + '%)';
      ctx.beginPath();
      ctx.ellipse(x, y, 3 + r() * 6, 2 + r() * 3, r() * Math.PI, 0, 2 * Math.PI);
      ctx.fill();
    }
    const map = new T.CanvasTexture(canvas);
    map.encoding = T.sRGBEncoding;
    const mat = new T.MeshBasicMaterial({ map, alphaTest: .38 });
    mat.onBeforeCompile = function (shader) {
      shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', [
        'vec4 mvPosition = modelViewMatrix * instanceMatrix[3];',
        'mvPosition.xy += position.xy * length(instanceMatrix[0].xyz);',
        'gl_Position = projectionMatrix * mvPosition;'
      ].join('\n'));
    };
    return mat;
  }

  function buildLevels(group, tips, near, scale) {
    // 均匀抽取每根枝条的叶片并放大，避免只剩靠近第一根枝条的叶片。
    const mid = new T.InstancedMesh(near.geometry, leafMat, Math.ceil(near.count / 4));
    const m = new T.Matrix4(), tint = new T.Color();
    for (let i = 0; i < mid.count; i++) {
      near.getMatrixAt(i * 4, m);
      mid.setMatrixAt(i, m.scale(new T.Vector3(1.74, 1.74, 1.74)));
      near.getColorAt(i * 4, tint);
      mid.setColorAt(i, tint);
    }
    mid.name = 'VEG_MID';
    const far = new T.InstancedMesh(new T.PlaneGeometry(1, 1), farMat, tips.length);
    far.name = 'VEG_FAR';
    // 固定太阳看到的叶片密度。相机换档或树移出屏幕时，仍由同一批叶片裁切投影。
    const caster = HV.quality.detail >= 2 ? near : mid;
    caster.castShadow = true;
    const proxy = new T.InstancedMesh(caster.geometry, proxyMat, caster.count);
    proxy.instanceMatrix = caster.instanceMatrix;
    proxy.name = 'VEG_SHADOW';
    proxy.castShadow = true;
    // r147 先画阴影，再调用主视图的对象回调。投影代理不参与颜色和透射两遍绘制。
    proxy.onBeforeRender = () => { proxy.count = 0; };
    proxy.onAfterRender = () => { proxy.count = caster.count; };
    const bounds = new T.Box3();
    tips.forEach((tip, i) => {
      const p = tip.p, r = tip.r;
      far.setMatrixAt(i, m.makeScale(r * 2.55, r * 2.55, r * 2.55).setPosition(p));
      bounds.union(new T.Box3().setFromCenterAndSize(p, new T.Vector3().setScalar(2.8 * r + .6 * scale)));
    });
    for (const o of [mid, far, proxy]) {
      o.frustumCulled = false;
      group.add(o);
    }
    group.lod = { levels: [near, mid, far], caster, proxy, sphere: bounds.getBoundingSphere(new T.Sphere()), index: -2 };
  }

  const clip = new T.Frustum(), vp = new T.Matrix4(), sphere = new T.Sphere();
  let updateLandscape: ReturnType<typeof landscape>;
  const counts = HV.treeCounts = [0, 0, 0];
  HV.updateTrees = function (camera) {
    const q = HV.quality.detail;
    const near = HV.perf.studio ? 29 : [7, 11, 16, 21][q], far = [21, 29, 38, 52][q];
    clip.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    counts.fill(0);
    const day = HV.themes.comfort.dayFactor;
    farMat.color.setScalar(.10 + .79 * day);
    updateLandscape(day,camera);
    for (const tree of HV.trees) {
      const lod = tree.lod;
      sphere.copy(lod.sphere).applyMatrix4(tree.matrixWorld);
      let level = -1;
      if (clip.intersectsSphere(sphere)) {
        const d = sphere.center.distanceTo(camera.position) * Math.tan(camera.fov * Math.PI / 360) / .344;
        level = d < near + (lod.index === 0 ? 1 : 0) ? 0 :
          d < far + (lod.index === 1 ? 1 : 0) ? 1 : 2;
        counts[level]++;
      }
      // 显示的就是投影层时直接复用，只有刷新阴影且显示层不同时才提交代理。
      lod.proxy.visible = HV.app.renderer.shadowMap.needsUpdate && lod.levels[level] !== lod.caster;
      if (level === lod.index) continue;
      lod.levels.forEach((o, i) => { o.visible = i === level; });
      lod.index = level;
    }
  };

  function buildTree(opts) {
    initMaterials();
    var r = rng(opts.seed);
    var s = opts.scale || 1;
    var group = new T.Group();
    group.name = 'VEG_TREE';
    var parts = [];
    var tips = [];

    var branches = 0;
    function addSeg(p0, p1, r0, r1) {
      branches++;
      var dir = new T.Vector3().subVectors(p1, p0);
      var len = dir.length();
      if (len < 0.02) return;
      dir.normalize();
      const sides = HV.perf.studio ? (r0>.08 ? 18 : r0>.02 ? 10 : 4) : 8;
      var geo = new T.CylinderGeometry(r1, r0, len+Math.min(r0,r1)*.66, sides, 1, true);
      if (HV.perf.studio) {
        const uv = geo.attributes.uv;
        for (let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)*Math.max(.38,8*r0),uv.getY(i)*1.4*len);
      }
      var q = new T.Quaternion().setFromUnitVectors(UP, dir);
      var m = new T.Matrix4().compose(
        new T.Vector3().addVectors(p0, p1).multiplyScalar(0.5), q, new T.Vector3(1, 1, 1)
      );
      parts.push({ geo: geo, matrix: m });
    }

    function spread(dir, angle, roll) {
      var axis = new T.Vector3().crossVectors(dir, UP);
      if (axis.lengthSq() < 1e-4) axis.set(1, 0, 0);
      axis.normalize().applyAxisAngle(dir, roll);
      return dir.clone().applyAxisAngle(axis, angle).normalize();
    }

    // 主干：略带倾斜
    var p = new T.Vector3(0, 0, 0);
    var dir = new T.Vector3((r() - 0.5) * 0.14, 1, (r() - 0.5) * 0.14).normalize();
    var trunkH = (opts.trunk || 3.0) * s;
    var rad0 = .137 * s;
    const lean = new T.Vector3(Math.cos(opts.seed),0,Math.sin(opts.seed));
    var nSeg = 4;
    for (var i = 0; i < nSeg; i++) {
      var len = trunkH / nSeg * (1 - i * 0.05);
      var p1 = p.clone().addScaledVector(dir, len);
      p1.addScaledVector(lean,s*.092*Math.sin(1.8*i));
      addSeg(p, p1, rad0, rad0 * 0.80);
      p = p1;
      rad0 *= 0.80;
    }
    // 根部扩张
    var flare = new T.CylinderGeometry(rad0 * 1.5, rad0 * 3.2, 0.38 * s, 9, 1, true);
    parts.push({ geo: flare, matrix: new T.Matrix4().makeTranslation(0, 0.17 * s, 0) });

    if (HV.perf.studio) {
      const detail = rng(85+opts.seed);
      for (let i=0;i<8;i++) {
        const a = 2.4*i+.27*detail(), x = Math.cos(a), z = Math.sin(a);
        const start = new T.Vector3(x*.064,.22+.15*detail(),z*.064).multiplyScalar(s);
        const knee = new T.Vector3(x*.16,.043,z*.16).multiplyScalar(s);
        const length = s*(.27+.25*detail());
        addSeg(start,knee,.054*s,.066*s);
        addSeg(knee,new T.Vector3(x*length,-.024,z*length),.066*s,.018*s);
      }
    }

    // 主枝 + 二级枝 + 树冠团
    var crownBase = p.clone();
    var nMain = 7;
    for (var b = 0; b < nMain; b++) {
      var t = b / (nMain - 1);
      var start = crownBase.clone().multiplyScalar(1 - .88 * s * (1 - t) / crownBase.y);
      var azimuth = b * 2.39996 + r() * .5;
      var out = new T.Vector3(Math.cos(azimuth), .36 + .57*t + r() * .62, Math.sin(azimuth)).normalize();
      var L = (1.30 + r() * 0.95) * s;
      var end = start.clone().addScaledVector(out, L);
      const bend = start.clone().lerp(end,.48).addScaledVector(lean,.2*s*Math.cos(b*2.9));
      bend.y -= s*.14;
      addSeg(start,bend,rad0*1.3,rad0);
      addSeg(bend,end,rad0,rad0*.72);
      tips.push({ p: end, r: (0.62 + r() * 0.38) * s });

      for (var k = 0; k < 2; k++) {
        var d2 = spread(out, (0.45 + r() * 0.5), r() * Math.PI * 2);
        var e2 = end.clone().addScaledVector(d2, L * (0.5 + r() * 0.25));
        addSeg(end, e2, rad0 * 0.85, rad0 * 0.42);
        tips.push({ p: e2, r: (0.5 + r() * 0.34) * s });
      }
      // 顶部直立枝
      if (t > 0.5) {
        var up2 = new T.Vector3((r() - 0.5) * 0.6, 1, (r() - 0.5) * 0.6).normalize();
        var e3 = start.clone().addScaledVector(up2, L * 0.95);
        addSeg(start, e3, rad0 * 0.95, rad0 * 0.34);
        tips.push({ p: e3, r: (0.5 + r() * 0.32) * s });
      }
    }

    // 叶片卡片
    var dummy = new T.Object3D();
    var col = new T.Color();
    var total = 0;
    tips.forEach(function (tp) {
      var n = Math.round((opts.density || 120) * (tp.r / s) * (0.8 + r() * 0.4));
      if (HV.perf.studio) n = 4*Math.round(n/4);
      tp.count = n;
      total += n;
    });
    // 每根末梢承接四簇叶。中景按四个一组抽取时，每根枝梢仍有一簇。
    const studio = HV.perf.studio;
    const leaf = new T.PlaneGeometry(.68*s, .68*s, studio ? 2 : 1, studio ? 2 : 1);
    if (studio) {
      const rand = rng(opts.seed+733), pos = leaf.attributes.position;
      for (let k=0;k<pos.count;k++) pos.setZ(k,-.37*(pos.getX(k)**2+pos.getY(k)**2)/s);
      for (const tip of tips) {
        const n = Math.ceil(tip.count/4), angle = rand()*6.28;
        tip.shoots = [];
        for (let k=0;k<n;k++) {
          const y = 1.-2*(k+rand())/n, d = Math.sqrt(1-y*y), a = k*2.4+angle;
          const v = new T.Vector3(d*Math.cos(a),.82*y,d*Math.sin(a)).multiplyScalar(tip.r*(.66+.31*rand()));
          const u = tip.p.clone().add(v);
          const fork = tip.p.clone().lerp(u,.57);
          fork.y -= .09*s;
          addSeg(tip.p,fork,.012*s,.009*s);
          addSeg(fork,u,.009*s,.004*s);
          tip.shoots.push(v);
        }
      }
    }
    var trunk = new T.Mesh(mergeParts(parts), barkMat);
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    trunk.name = 'VEG_TRUNK';
    group.add(trunk);

    var inst = new T.InstancedMesh(leaf, leafMat, total);
    inst.name = 'VEG_LEAVES';
    inst.frustumCulled = false;
    var idx = 0;
    tips.forEach(function (tp) {
      var n = tp.count;
      if (!isFinite(tp.p.x) || !isFinite(tp.p.y) || !isFinite(tp.p.z) || !isFinite(tp.r)) {
        console.warn('[vegetation] bad tip', tp.p, tp.r);
        return;
      }
      for (var i = 0; i < n; i++) {
        // 球内偏外壳采样，树冠更蓬松
        var v = new T.Vector3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1);
        if (v.lengthSq() > 1) { i--; continue; }
        v.normalize().multiplyScalar(Math.pow(r(), 0.22));
        v.multiplyScalar(tp.r * 1.07);
        v.y *= 0.86;
        if (studio) {
          const stem = tp.shoots[i>>2];
          v.multiplyScalar(i%4 ? .16 : 0).addScaledVector(stem, i%4 ? .88 : 1);
        }
        dummy.position.copy(tp.p).add(v);
        dummy.rotation.set(r() * Math.PI, r() * Math.PI, r() * Math.PI);
        dummy.scale.setScalar((.64 + r() * .48)*(studio && i%4===0 ? 1.1 : 1));
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
        var g1 = .65 + r() * .4 + v.y * .32;
        col.setRGB(g1 * (.77 + r() * .32 + .14*Math.cos(opts.seed)), g1*.94, g1 * (.8 + r() * .28));
        inst.setColorAt(idx, col);
        idx++;
      }
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    group.add(inst);
    buildLevels(group, tips, inst, s);
    group.lod.levels.forEach(o => { o.renderOrder = 38; });

    return group;
  }

  /* ---------------- 布置 ---------------- */
  HV.placeTrees = function (site) {
    const scene = HV.app.scene;

    // 隐藏破损旧树（保留锚点位置）
    var anchors = [];
    site.updateMatrixWorld(true);
    site.traverse(function (o) {
      if (!/^TREE_\d+$/.test(o.name)) return;
      var p = o.getWorldPosition(new T.Vector3());
      anchors.push(p);
      o.visible = false;
    });

    initMaterials();
    var trees = [];
    var shadowItems = [];
    anchors.sort(function (a, b) { return (a.z - b.z) || (a.x - b.x); });
    anchors.forEach(function (p, i) {
      var front = p.z > 9;
      // 避开左侧泳池机位、右侧设备巡检与喷灌演示视线。
      if (front) p.set(p.x > 0 ? 9.15 : -8.35, p.y, p.x > 0 ? 12.43 : 13.52);
      else if (p.x > 0 && p.z > 0) p.set(15.35, p.y, 11.38);
      var g = buildTree({
        seed: 1000 + i * 97,
        scale: front ? .77 : (.89 + (i % 3) * .075),
        trunk: front ? 2.7 : 3.0,
        density: 72
      });
      g.position.set(p.x, p.y, p.z);
      g.rotation.y = i * 1.7 + 0.4;
      scene.add(g);
      g.updateMatrixWorld(true);
      g.traverse(o => { o.matrixAutoUpdate = false; });
      trees.push(g);
      shadowItems.push({ x: p.x, y: p.y + 0.019, z: p.z, w: 5.2 * (front ? 1 : 1.1), d: 5.2 * (front ? 1 : 1.1) });
    });

    HV.trees = trees;
    HV.treeShadowItems = shadowItems.slice();
    updateLandscape = landscape(scene, shadowItems, LEAF_TEX, SHADOW_TEX);

    // 树木接触阴影单独一批
    var mat = new T.MeshBasicMaterial({
      map: SHADOW_TEX, color: 0x000000, transparent: true, opacity: 0.34,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2
    });
    var inst = new T.InstancedMesh(new T.PlaneGeometry(1, 1), mat, shadowItems.length);
    var d = new T.Object3D();
    shadowItems.forEach(function (it, i) {
      d.position.set(it.x, it.y, it.z);
      d.rotation.x = -Math.PI / 2;
      d.scale.set(it.w, it.d, 1);
      d.updateMatrix();
      inst.setMatrixAt(i, d.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.renderOrder = 1;
    inst.frustumCulled = false;
    scene.add(inst);

  };
})();
