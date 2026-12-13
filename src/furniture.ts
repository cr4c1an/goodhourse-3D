/* ============================================================================
 *  src/furniture.js — 全屋真实家具与室内软装资产库
 *  ----------------------------------------------------------------------------
 *  设计原则：
 *   1) 每件家具都是独立 Group，带稳定 ID / 房间 / 资产集合标记，可单独选取；
 *   2) 尺寸按真实产品取值（沙发 2.75×0.98、餐桌 1.9×0.95、床 1.8×2.05…），
 *      并留出真实通行净宽与门扇开启区；
 *   3) 不使用「一个立方体代表一件家具」：坐垫用超椭球软包、木作用带倒角的板、
 *      金属用圆柱/圆管、玻璃单独材质，软包带织物凹凸，木纹按米制 UV 统一方向；
 *   4) 全部静态几何复用（同尺寸同几何），软装小件不投影，控制 draw call。
 *
 *  资产集合（house.furniture.collections）：
 *   FURNITURE_LIVING / DINING / KITCHEN / BEDROOM / BATHROOM / STUDY / BALCONY
 *   DECORATION
 * ========================================================================== */
(function () {
  'use strict';
  if (!window.HV || !window.THREE) return;
  const T = window.THREE;
  const HV = window.HV;

  /* ==========================================================================
   *  0. 程序化贴图
   * ========================================================================== */
  function cv(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }
  function tex(canvas, rx, ry, srgb) {
    const t = new T.CanvasTexture(canvas);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.set(rx === undefined ? 1 : rx, ry === undefined ? 1 : ry);
    if (srgb !== false) t.encoding = T.sRGBEncoding;
    t.anisotropy = 8;
    return t;
  }
  // 伪随机（保证每次刷新贴图一致，避免导出前后不一致）
  const rnd = HV.randomStream(20261204);

  /* 平纹亚麻 / 棉麻：细密经纬 + 竹节 */
  function linenCanvas(base, thread) {
    const S = 256, c = cv(S, S), x = c.getContext('2d');
    x.fillStyle = base; x.fillRect(0, 0, S, S);
    const step = thread || 3;
    for (let i = 0; i < S; i += step) {
      x.fillStyle = 'rgba(255,255,255,0.16)';
      x.fillRect(0, i, S, 1);
      x.fillStyle = 'rgba(0,0,0,0.10)';
      x.fillRect(i, 0, 1, S);
    }
    for (let i = 0; i < 900; i++) {
      const g = rnd() > 0.5 ? 255 : 0;
      x.fillStyle = 'rgba(' + g + ',' + g + ',' + g + ',' + (0.03 + rnd() * 0.05) + ')';
      x.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 3, 1);
    }
    // 竹节：随机粗纱
    for (let i = 0; i < 40; i++) {
      x.strokeStyle = 'rgba(255,255,255,0.10)';
      x.lineWidth = 1 + rnd() * 1.4;
      const y = rnd() * S;
      x.beginPath(); x.moveTo(0, y); x.lineTo(S, y + (rnd() - 0.5) * 2); x.stroke();
    }
    return c;
  }
  /* 圈绒 / 羊羔绒：颗粒感 */
  function boucleCanvas(base) {
    const S = 256, c = cv(S, S), x = c.getContext('2d');
    x.fillStyle = base; x.fillRect(0, 0, S, S);
    for (let i = 0; i < 14000; i++) {
      const r = 0.7 + rnd() * 1.7;
      const v = rnd() > 0.5 ? 255 : 0;
      x.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',' + (0.02 + rnd() * 0.05) + ')';
      x.beginPath();
      x.arc(rnd() * S, rnd() * S, r, 0, 6.283);
      x.fill();
    }
    return c;
  }
  /* 手工羊毛地毯：粗糙经纬 + 绒毛 */
  function woolCanvas(a, b) {
    const S = 256, c = cv(S, S), x = c.getContext('2d');
    x.fillStyle = a; x.fillRect(0, 0, S, S);
    for (let i = 0; i < 7000; i++) {
      x.strokeStyle = 'rgba(' + b + ',' + (0.05 + rnd() * 0.18) + ')';
      x.lineWidth = 1 + rnd() * 2;
      const xx = rnd() * S, yy = rnd() * S;
      x.beginPath(); x.moveTo(xx, yy); x.lineTo(xx + (rnd() - 0.5) * 6, yy + (rnd() - 0.5) * 6); x.stroke();
    }
    return c;
  }
  /* 木纹：年轮 + 直纹（沿 U 方向） */
  function grainCanvas(light, dark, straight) {
    const S = 512, c = cv(S, S), x = c.getContext('2d');
    x.fillStyle = light; x.fillRect(0, 0, S, S);
    for (let i = 0; i < (straight ? 90 : 160); i++) {
      const y = rnd() * S;
      x.strokeStyle = 'rgba(' + dark + ',' + (0.04 + rnd() * 0.14) + ')';
      x.lineWidth = 0.6 + rnd() * 2.6;
      x.beginPath();
      x.moveTo(0, y);
      x.bezierCurveTo(S * 0.3, y + (rnd() - 0.5) * 14, S * 0.66, y + (rnd() - 0.5) * 14, S, y + (rnd() - 0.5) * 8);
      x.stroke();
    }
    // 结疤
    for (let i = 0; i < 4; i++) {
      const cx0 = rnd() * S, cy0 = rnd() * S;
      for (let k = 0; k < 7; k++) {
        x.strokeStyle = 'rgba(' + dark + ',' + (0.05 + rnd() * 0.06) + ')';
        x.lineWidth = 1;
        x.beginPath();
        x.ellipse(cx0, cy0, 4 + k * 5, 2 + k * 2.6, 0, 0, 6.283);
        x.stroke();
      }
    }
    // 导管孔（细短线）
    for (let i = 0; i < 1400; i++) {
      x.fillStyle = 'rgba(' + dark + ',' + (0.03 + rnd() * 0.06) + ')';
      x.fillRect(rnd() * S, rnd() * S, 3 + rnd() * 12, 0.8);
    }
    return c;
  }
  /* 大理石 / 岩板 */
  function marbleCanvas(base, vein) {
    const S = 512, c = cv(S, S), x = c.getContext('2d');
    x.fillStyle = base; x.fillRect(0, 0, S, S);
    for (let i = 0; i < 26; i++) {
      x.strokeStyle = 'rgba(' + vein + ',' + (0.05 + rnd() * 0.12) + ')';
      x.lineWidth = 0.6 + rnd() * 2.4;
      x.beginPath();
      let px = rnd() * S, py = rnd() * S;
      x.moveTo(px, py);
      for (let k = 0; k < 5; k++) {
        px += (rnd() - 0.3) * S * 0.4;
        py += (rnd() - 0.5) * S * 0.3;
        x.lineTo(px, py);
      }
      x.stroke();
    }
    for (let i = 0; i < 2600; i++) {
      x.fillStyle = 'rgba(' + vein + ',' + (rnd() * 0.04) + ')';
      x.fillRect(rnd() * S, rnd() * S, 2, 2);
    }
    return c;
  }
  /* 竖向木格栅（电视墙 / 柜门）：条纹沿 U 变化、沿 V 不变 */
  function slatCanvas() {
    const S = 512, c = cv(S, S), x = c.getContext('2d');
    x.fillStyle = '#3a2417'; x.fillRect(0, 0, S, S);
    const n = 16, w = S / n;          // 1 m 内 16 根，间距 62mm
    for (let i = 0; i < n; i++) {
      const g = x.createLinearGradient(i * w, 0, i * w + w, 0);
      const b = 118 + rnd() * 26;
      g.addColorStop(0, 'rgb(' + (b * 0.52 | 0) + ',' + (b * 0.34 | 0) + ',' + (b * 0.22 | 0) + ')');
      g.addColorStop(0.30, 'rgb(' + (b | 0) + ',' + (b * 0.66 | 0) + ',' + (b * 0.42 | 0) + ')');
      g.addColorStop(0.78, 'rgb(' + (b * 0.86 | 0) + ',' + (b * 0.56 | 0) + ',' + (b * 0.34 | 0) + ')');
      g.addColorStop(1, 'rgb(' + (b * 0.44 | 0) + ',' + (b * 0.28 | 0) + ',' + (b * 0.18 | 0) + ')');
      x.fillStyle = g;
      x.fillRect(i * w + 2, 0, w - 4, S);
      x.globalAlpha = 0.12;
      for (let k = 0; k < 4; k++) {
        x.strokeStyle = '#2a180d'; x.lineWidth = 0.8 + rnd();
        x.beginPath();
        const xx = i * w + 4 + rnd() * (w - 8);
        x.moveTo(xx, 0);
        x.bezierCurveTo(xx + 2, S * 0.3, xx - 2, S * 0.7, xx, S);
        x.stroke();
      }
      x.globalAlpha = 1;
    }
    return c;
  }
  /* 装饰画（抽象） */
  function artCanvas(kind) {
    const W = 256, H = 320, c = cv(W, H), x = c.getContext('2d');
    if (kind === 0) {
      x.fillStyle = '#e8e2d6'; x.fillRect(0, 0, W, H);
      x.fillStyle = '#8d9a92'; x.beginPath(); x.arc(W * 0.56, H * 0.44, W * 0.28, 0, 6.283); x.fill();
      x.fillStyle = '#c2755a'; x.fillRect(W * 0.2, H * 0.62, W * 0.3, H * 0.12);
      x.strokeStyle = '#2f3230'; x.lineWidth = 2; x.strokeRect(W * 0.1, H * 0.1, W * 0.8, H * 0.8);
    } else if (kind === 1) {
      x.fillStyle = '#efece5'; x.fillRect(0, 0, W, H);
      for (let i = 0; i < 5; i++) {
        x.fillStyle = ['#c9c3b5', '#9aa39c', '#b98e6d', '#6f7a7f', '#d8cdb9'][i];
        x.globalAlpha = 0.75;
        x.fillRect(W * (0.14 + i * 0.05), H * (0.2 + i * 0.08), W * 0.44, H * 0.1);
      }
      x.globalAlpha = 1;
    } else {
      x.fillStyle = '#3c423f'; x.fillRect(0, 0, W, H);
      x.strokeStyle = '#d8cfbe'; x.lineWidth = 1.2;
      for (let i = 0; i < 9; i++) {
        x.beginPath();
        x.moveTo(W * 0.16, H * (0.18 + i * 0.072));
        x.bezierCurveTo(W * 0.45, H * (0.1 + i * 0.072), W * 0.6, H * (0.3 + i * 0.072), W * 0.85, H * (0.2 + i * 0.072));
        x.stroke();
      }
    }
    return c;
  }

  const TEX: Record<string, import('three').Texture> = {
    linen: tex(linenCanvas('#cfc7b8', 3), 1, 1, true),
    linenGray: tex(linenCanvas('#b9b6ae', 3), 1, 1, true),
    boucle: tex(boucleCanvas('#ded6c6'), 1, 1, true),
    wool: tex(woolCanvas('#c3b7a3', '92,82,66'), 1, 1, true),
    oak: tex(grainCanvas('#b98d5c', '92,62,34', true), 1, 1, true),
    walnut: tex(grainCanvas('#7a5335', '48,30,18', true), 1, 1, true),
    marble: tex(marbleCanvas('#efeeea', '120,120,116'), 1, 1, true)
  };
  // 凹凸贴图复用同一张灰度（省内存）
  TEX.linenBump = TEX.linen.clone(); TEX.linenBump.needsUpdate = true;
  TEX.boucleBump = TEX.boucle.clone(); TEX.boucleBump.needsUpdate = true;
  TEX.woolBump = TEX.wool.clone(); TEX.woolBump.needsUpdate = true;
  TEX.oakBump = TEX.oak.clone(); TEX.oakBump.needsUpdate = true;

  /* ==========================================================================
   *  1. 家具材质库（HV.matF）
   * ========================================================================== */
  const F: Record<string, any> = {};
  const P = T.MeshPhysicalMaterial;

  F.linen = new P({
    name: 'fab_linen', color: 0xcfc7b6, map: TEX.linen, bumpMap: TEX.linenBump, bumpScale: 0.004,
    roughness: 0.96, metalness: 0, sheen: 0.6, sheenRoughness: 0.9, sheenColor: new T.Color(0xfff4e2)
  });
  F.linenGray = new P({
    name: 'fab_linen_gray', color: 0x9a9a96, map: TEX.linenGray, bumpMap: TEX.linenBump, bumpScale: 0.004,
    roughness: 0.97, metalness: 0, sheen: 0.5, sheenRoughness: 0.9, sheenColor: new T.Color(0xdfe4e6)
  });
  F.boucle = new P({
    name: 'fab_boucle', color: 0xded5c3, map: TEX.boucle, bumpMap: TEX.boucleBump, bumpScale: 0.006,
    roughness: 0.98, metalness: 0, sheen: 0.7, sheenRoughness: 0.95, sheenColor: new T.Color(0xfff1dc)
  });
  F.velvet = new P({
    name: 'fab_velvet', color: 0x5b646b, roughness: 0.78, metalness: 0,
    sheen: 1, sheenRoughness: 0.55, sheenColor: new T.Color(0xa9bcc8), clearcoat: 0.15
  });
  F.velvetRust = new P({
    name: 'fab_velvet_rust', color: 0x8a5a45, roughness: 0.8, sheen: 1, sheenRoughness: 0.6,
    sheenColor: new T.Color(0xd8a684)
  });
  F.wool = new P({
    name: 'fab_rug_wool', color: 0xa2957f, map: TEX.wool, bumpMap: TEX.woolBump, bumpScale: 0.012,
    roughness: 1, metalness: 0
  });
  F.woolDark = new P({
    name: 'fab_rug_dark', color: 0x8e8b83, map: TEX.wool, bumpMap: TEX.woolBump, bumpScale: 0.012,
    roughness: 1
  });
  F.leather = new P({ name: 'leather_cognac', color: 0x6d4a33, roughness: 0.52, metalness: 0.02, clearcoat: 0.35, clearcoatRoughness: 0.5 });

  F.slat = new P({
    name: 'wood_slat', color: 0xffffff, map: tex(slatCanvas(), 1, 1, true),
    bumpMap: tex(slatCanvas(), 1, 1, false), bumpScale: 0.012,
    roughness: 0.52, clearcoat: 0.15, clearcoatRoughness: 0.6
  });
  F.oak = new P({ name: 'wood_oak', color: 0xffffff, map: TEX.oak, bumpMap: TEX.oakBump, bumpScale: 0.0025, roughness: 0.52, metalness: 0, clearcoat: 0.18, clearcoatRoughness: 0.65 });
  F.oakV = new P({ name: 'wood_oak_v', color: 0xffffff, map: TEX.oak, bumpMap: TEX.oakBump, bumpScale: 0.0025, roughness: 0.52, clearcoat: 0.18, clearcoatRoughness: 0.65 });
  F.oakV.map = TEX.oak.clone(); F.oakV.map.center.set(0.5, 0.5); F.oakV.map.rotation = Math.PI / 2; F.oakV.map.needsUpdate = true;
  F.oakV.bumpMap = F.oakV.map;
  F.walnut = new P({ name: 'wood_walnut', color: 0xffffff, map: TEX.walnut, bumpMap: TEX.oakBump, bumpScale: 0.0025, roughness: 0.45, clearcoat: 0.25, clearcoatRoughness: 0.55 });
  F.walnutV = new P({ name: 'wood_walnut_v', color: 0xffffff, map: TEX.walnut, roughness: 0.45, clearcoat: 0.25, clearcoatRoughness: 0.55 });
  F.walnutV.map = TEX.walnut.clone(); F.walnutV.map.center.set(0.5, 0.5); F.walnutV.map.rotation = Math.PI / 2; F.walnutV.map.needsUpdate = true;
  F.oakDark = new P({ name: 'wood_smoked', color: 0x6a5540, roughness: 0.5, clearcoat: 0.2 });

  F.marble = new P({ name: 'stone_marble', color: 0xe6e4de, map: TEX.marble, roughness: 0.16, metalness: 0.02, clearcoat: 1, clearcoatRoughness: 0.06 });
  F.quartz = new P({ name: 'stone_quartz', color: 0xd2cec5, roughness: 0.26, metalness: 0.04, clearcoat: 0.6, clearcoatRoughness: 0.2 });

  F.black = new P({ name: 'metal_black_matte', color: 0x25282a, roughness: 0.44, metalness: 0.82 });
  F.steel = new P({ name: 'metal_steel', color: 0xb4b9bd, roughness: 0.26, metalness: 0.98 });
  F.brass = new P({ name: 'metal_brass', color: 0xb08c52, roughness: 0.32, metalness: 1 });
  F.chrome = new P({ name: 'metal_chrome', color: 0xd7dbde, roughness: 0.08, metalness: 1 });

  F.porcelain = new P({ name: 'ceramic_white', color: 0xf8f7f4, roughness: 0.1, metalness: 0.03, clearcoat: 0.9, clearcoatRoughness: 0.05 });
  F.stoneware = new P({ name: 'ceramic_stone', color: 0xb9ab97, roughness: 0.62 });
  F.blackClay = new P({ name: 'ceramic_black', color: 0x33312e, roughness: 0.55 });
  F.glass = new P({
    name: 'glass_clear', color: 0xdceef0, metalness: 0, roughness: 0.04, transparent: true, opacity: 0.16,
    envMapIntensity: 2.0, side: T.DoubleSide, depthWrite: false, clearcoat: 1, clearcoatRoughness: 0.02
  });
  F.glassFrost = new P({
    name: 'glass_frost', color: 0xe4eef0, metalness: 0, roughness: 0.55, transparent: true, opacity: 0.5,
    side: T.DoubleSide, depthWrite: false
  });
  F.mirror = new P({ name: 'mirror', color: 0xe9f0f2, metalness: 0.55, roughness: 0.07, envMapIntensity: 3.2, clearcoat: 1, clearcoatRoughness: 0.02 });

  F.shade = new T.MeshStandardMaterial({
    name: 'lamp_shade', color: 0xf6ecd8, emissive: 0xffbe7a, emissiveIntensity: 0.32,
    roughness: 0.9, side: T.DoubleSide
  });
  F.shadeOff = new T.MeshStandardMaterial({ name: 'lamp_shade_off', color: 0xf2e8d6, roughness: 0.9, side: T.DoubleSide });
  F.bulb = new T.MeshStandardMaterial({ name: 'lamp_bulb', color: 0x111111, emissive: 0xffd9a0, emissiveIntensity: 1.6, roughness: 1 });

  F.tvScreen = new P({ name: 'screen_tv', color: 0x08090a, roughness: 0.12, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.04 });
  F.soil = new T.MeshStandardMaterial({ name: 'soil', color: 0x3a2f26, roughness: 1 });
  F.leafA = new P({ name: 'leaf_a', color: 0x3f6b32, roughness: 0.72, metalness: 0, side: T.DoubleSide, clearcoat: 0.25, clearcoatRoughness: 0.6 });
  F.leafB = new P({ name: 'leaf_b', color: 0x54803c, roughness: 0.7, side: T.DoubleSide, clearcoat: 0.25, clearcoatRoughness: 0.6 });
  F.leafC = new P({ name: 'leaf_c', color: 0x2f5127, roughness: 0.74, side: T.DoubleSide });
  F.stem = new T.MeshStandardMaterial({ name: 'stem', color: 0x5c4a34, roughness: 0.9 });
  F.paper = new T.MeshStandardMaterial({ name: 'paper', color: 0xf1ebdd, roughness: 0.95 });
  F.bookA = new P({ name: 'book_a', color: 0x8c6a4f, roughness: 0.8 });
  F.bookB = new P({ name: 'book_b', color: 0x3f4a4d, roughness: 0.8 });
  F.bookC = new P({ name: 'book_c', color: 0xbfb5a2, roughness: 0.85 });
  F.bookD = new P({ name: 'book_d', color: 0x7b3f33, roughness: 0.8 });
  F.bookE = new P({ name: 'book_e', color: 0xd8d2c4, roughness: 0.9 });
  F.art = [0, 1, 2].map(function (k) {
    return new T.MeshStandardMaterial({ name: 'art_' + k, map: tex(artCanvas(k), 1, 1, true), roughness: 0.86 });
  });
  F.frame = new P({ name: 'frame_black', color: 0x1d1f20, roughness: 0.5, metalness: 0.3 });

  // 环境反射强度
  const ENV_LOW = [F.slat, F.linen, F.linenGray, F.boucle, F.wool, F.woolDark, F.leather, F.paper,
    F.bookA, F.bookB, F.bookC, F.bookD, F.bookE, F.oak, F.oakV, F.walnut, F.walnutV, F.oakDark,
    F.soil, F.leafA, F.leafB, F.leafC, F.stem, F.stoneware, F.blackClay, F.art[0], F.art[1], F.art[2]];
  ENV_LOW.forEach(function (m) { if (m) m.envMapIntensity = 0.45; });
  [F.black, F.steel, F.brass, F.chrome, F.mirror].forEach(function (m) { m.envMapIntensity = 1.25; });
  [F.porcelain, F.quartz, F.marble, F.tvScreen].forEach(function (m) { m.envMapIntensity = 1.0; });
  F.velvet.envMapIntensity = 0.6; F.velvetRust.envMapIntensity = 0.6;
  Object.keys(F).forEach(function (k) {
    const m = F[k];
    if (m && m.isMaterial && m.userData) m.userData.baseEnv = m.envMapIntensity;
  });

  /* ==========================================================================
   *  2. 几何工具
   * ========================================================================== */
  const GC = new Map();
  function cache(k, make) {
    let g = GC.get(k);
    if (!g) { g = make(); GC.set(k, g); }
    return g;
  }
  // 米制 UV 的立方体：贴图 1 单位 = 1 m，木纹/石纹尺度与真实一致
  function boxGeo(w, h, d) {
    const k = 'b' + w.toFixed(3) + '|' + h.toFixed(3) + '|' + d.toFixed(3);
    return cache(k, function () {
      const g = new T.BoxGeometry(w, h, d);
      const uv = g.attributes.uv;
      const dim = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
      for (let f = 0; f < 6; f++) {
        const a = dim[f][0], b = dim[f][1];
        for (let i = 0; i < 4; i++) {
          const idx = f * 4 + i;
          uv.setXY(idx, uv.getX(idx) * a, uv.getY(idx) * b);
        }
      }
      uv.needsUpdate = true;
      return g;
    });
  }
  // 倒角板：四边 + 上下沿都带 r 的圆角，用于台面、床头、层板
  function roundGeo(w, h, d, r) {
    const key = 'r' + w.toFixed(3) + '|' + h.toFixed(3) + '|' + d.toFixed(3) + '|' + r.toFixed(3);
    return cache(key, function () {
      const rr = Math.min(r, Math.min(w, d) / 2 - 0.002, h / 2 - 0.002);
      const s = new T.Shape();
      const x0 = -w / 2, x1 = w / 2, y0 = -d / 2, y1 = d / 2;
      s.moveTo(x0 + rr, y0);
      s.lineTo(x1 - rr, y0); s.quadraticCurveTo(x1, y0, x1, y0 + rr);
      s.lineTo(x1, y1 - rr); s.quadraticCurveTo(x1, y1, x1 - rr, y1);
      s.lineTo(x0 + rr, y1); s.quadraticCurveTo(x0, y1, x0, y1 - rr);
      s.lineTo(x0, y0 + rr); s.quadraticCurveTo(x0, y0, x0 + rr, y0);
      const g = new T.ExtrudeGeometry(s, {
        depth: Math.max(0.004, h - rr * 2), bevelEnabled: true, bevelThickness: rr, bevelSize: rr * 0.85,
        bevelSegments: 2, curveSegments: 3
      });
      g.rotateX(-Math.PI / 2);
      g.translate(0, -h / 2 + rr, 0);
      g.computeVertexNormals();
      return g;
    });
  }
  // 软包：超椭球 + 褶皱，用于坐垫 / 靠垫 / 枕头 / 床垫
  function puffGeo(w, h, d, power, seed) {
    const key = 'p' + w.toFixed(3) + '|' + h.toFixed(3) + '|' + d.toFixed(3) + '|' + power + '|' + seed;
    return cache(key, function () {
      const g = new T.SphereGeometry(0.5, 20, 14);
      const p = g.attributes.position;
      const pr = power || 0.62;
      const rr = HV.randomStream(9001 + (seed || 0) * 733);
      for (let i = 0; i < p.count; i++) {
        let x = p.getX(i) * 2, y = p.getY(i) * 2, z = p.getZ(i) * 2;
        x = Math.sign(x) * Math.pow(Math.abs(x), pr);
        y = Math.sign(y) * Math.pow(Math.abs(y), pr);
        z = Math.sign(z) * Math.pow(Math.abs(z), pr);
        const n = (rr() - 0.5) * 0.004;
        p.setXYZ(i, x * w / 2 * (1 + n * 0.5), y * h / 2 * (1 + n), z * d / 2 * (1 + n * 0.5));
      }
      g.computeVertexNormals();
      return g;
    });
  }
  function latheGeo(pts, seg) {
    const key = 'l' + pts.map(function (p) { return p[0].toFixed(3) + ',' + p[1].toFixed(3); }).join(';') + '|' + seg;
    return cache(key, function () {
      return new T.LatheGeometry(pts.map(function (p) { return new T.Vector2(p[0], p[1]); }), seg || 24);
    });
  }
  function leafGeo(len, wid) {
    const key = 'lf' + len.toFixed(3) + '|' + wid.toFixed(3);
    return cache(key, function () {
      const s = new T.Shape();
      s.moveTo(0, 0);
      s.bezierCurveTo(wid, len * 0.22, wid * 0.78, len * 0.78, 0, len);
      s.bezierCurveTo(-wid * 0.78, len * 0.78, -wid, len * 0.22, 0, 0);
      const g = new T.ShapeGeometry(s, 10);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i) / len;
        p.setZ(i, -0.22 * len * y * y + Math.abs(p.getX(i)) * 0.25);
      }
      g.computeVertexNormals();
      return g;
    });
  }

  /* ---- 摆放助手 ---- */
  function bx(parent, mat, w, h, d, x, y, z, o?) {
    const m = new T.Mesh(boxGeo(w, h, d), mat);
    m.position.set(x || 0, y || 0, z || 0);
    o = o || {};
    if (o.rx) m.rotation.x = o.rx;
    if (o.ry) m.rotation.y = o.ry;
    if (o.rz) m.rotation.z = o.rz;
    m.castShadow = o.shadow !== false;
    m.receiveShadow = o.receive !== false;
    parent.add(m);
    return m;
  }
  function rbx(parent, mat, w, h, d, r, x, y, z, o?) {
    const m = new T.Mesh(roundGeo(w, h, d, r), mat);
    m.position.set(x || 0, y || 0, z || 0);
    o = o || {};
    if (o.rx) m.rotation.x = o.rx;
    if (o.ry) m.rotation.y = o.ry;
    if (o.rz) m.rotation.z = o.rz;
    m.castShadow = o.shadow !== false;
    m.receiveShadow = o.receive !== false;
    parent.add(m);
    return m;
  }
  function pf(parent, mat, w, h, d, x, y, z, o) {
    o = o || {};
    const m = new T.Mesh(puffGeo(w, h, d, o.power, o.seed), mat);
    m.position.set(x || 0, y || 0, z || 0);
    if (o.rx) m.rotation.x = o.rx;
    if (o.ry) m.rotation.y = o.ry;
    if (o.rz) m.rotation.z = o.rz;
    m.castShadow = o.shadow !== false;
    m.receiveShadow = o.receive !== false;
    parent.add(m);
    return m;
  }
  function cy(parent, mat, rt, rb, h, x, y, z, o) {
    o = o || {};
    const seg = o.seg || 16;
    const g = cache('c' + rt.toFixed(3) + '|' + rb.toFixed(3) + '|' + h.toFixed(3) + '|' + seg,
      function () { return new T.CylinderGeometry(rt, rb, h, seg, 1, !!o.open); });
    const m = new T.Mesh(g, mat);
    m.position.set(x || 0, y || 0, z || 0);
    if (o.rx) m.rotation.x = o.rx;
    if (o.ry) m.rotation.y = o.ry;
    if (o.rz) m.rotation.z = o.rz;
    m.castShadow = o.shadow !== false;
    m.receiveShadow = o.receive !== false;
    parent.add(m);
    return m;
  }
  // 锥形木腿
  function leg(parent, x, z, h, r0, r1, mat) {
    return cy(parent, mat || F.oak, (r0 || 0.022), (r1 || 0.016), h, x, h / 2, z, { seg: 8 });
  }
  // 金属细腿（方形收分）
  function metalLeg(parent, x, z, h, t, mat) {
    bx(parent, mat || F.black, t, h, t, x, h / 2, z, { shadow: true });
  }
  // 拉手
  function pull(parent, x, y, z, w, vertical, mat) {
    const m = mat || F.black;
    if (vertical) bx(parent, m, 0.012, w, 0.014, x, y, z);
    else bx(parent, m, w, 0.012, 0.014, x, y, z);
  }

  /* ==========================================================================
   *  3. 家具工厂（FN）
   * ========================================================================== */
  const FN: Record<string, Function> = {};

  /* ---------------- 软装小件 ---------------- */
  FN.rug = function (w, d, mat, opt) {
    opt = opt || {};
    const g = new T.Group();
    bx(g, mat || F.wool, w, 0.012, d, 0, 0.006, 0, { shadow: false });
    // 包边
    bx(g, opt.border || F.woolDark, w + 0.02, 0.009, 0.03, 0, 0.008, -d / 2, { shadow: false });
    bx(g, opt.border || F.woolDark, w + 0.02, 0.009, 0.03, 0, 0.008, d / 2, { shadow: false });
    bx(g, opt.border || F.woolDark, 0.03, 0.009, d, -w / 2, 0.008, 0, { shadow: false });
    bx(g, opt.border || F.woolDark, 0.03, 0.009, d, w / 2, 0.008, 0, { shadow: false });
    return g;
  };

  FN.pillow = function (w, h, mat, ry, rz) {
    const g = new T.Group();
    pf(g, mat, w, h, 0.15, 0, 0, 0, { power: 0.55, ry: ry || 0, rz: rz || 0, seed: (w * 100) | 0 });
    return g;
  };

  FN.throwBlanket = function (w, mat) {
    const g = new T.Group();
    // 搭在扶手上：上片 + 垂片 + 卷边
    rbx(g, mat, w, 0.03, 0.34, 0.014, 0, 0.015, 0);
    rbx(g, mat, w, 0.40, 0.030, 0.014, 0, -0.20, -0.16, { rx: 0.05 });
    rbx(g, mat, w, 0.045, 0.075, 0.020, 0, 0.012, 0.175);
    return g;
  };

  FN.books = function (n, mat, maxW) {
    const g = new T.Group();
    let x = 0, y = 0;
    const mw = maxW || 0.24;
    for (let i = 0; i < n; i++) {
      const t = 0.016 + rnd() * 0.022;
      const w = 0.16 + rnd() * 0.1;
      const h = 0.022 + rnd() * 0.012;
      bx(g, mat || [F.bookA, F.bookB, F.bookC, F.bookD, F.bookE][(rnd() * 5) | 0],
        w, h, mw * 0.8, x + w / 2, y + h / 2, 0, { shadow: false });
      y += h;
      x += (rnd() - 0.5) * 0.01;
    }
    return g;
  };

  FN.vase = function (h, mat, stem) {
    const g = new T.Group();
    const m = mat || F.stoneware;
    const prof = [[0.001, 0], [h * 0.30, 0], [h * 0.36, h * 0.12], [h * 0.40, h * 0.45],
      [h * 0.26, h * 0.86], [h * 0.24, h], [h * 0.20, h], [h * 0.22, h * 0.86]];
    const mesh = new T.Mesh(latheGeo([[0.0, 0.0]].concat(prof.slice(1)), 20), m);
    mesh.castShadow = true; mesh.receiveShadow = true;
    g.add(mesh);
    if (stem !== false) {
      const n = 3 + ((rnd() * 3) | 0);
      for (let i = 0; i < n; i++) {
        const a = rnd() * 6.283, lean = 0.1 + rnd() * 0.18;
        const sh = h * (0.55 + rnd() * 0.5);
        const s = cy(g, F.stem, 0.004, 0.005, sh, Math.cos(a) * 0.01, h * 0.95 + sh / 2, Math.sin(a) * 0.01, { seg: 5, shadow: false });
        s.rotation.z = Math.cos(a) * lean;
        s.rotation.x = -Math.sin(a) * lean;
        const lf = new T.Mesh(leafGeo(0.10 + rnd() * 0.06, 0.035), i % 2 ? F.leafB : F.leafA);
        lf.position.set(Math.cos(a) * 0.03, h * 0.95 + sh, Math.sin(a) * 0.03);
        lf.rotation.set(rnd() * 0.8 - 0.4, a, rnd() * 0.6 - 0.3);
        g.add(lf);
      }
    }
    return g;
  };

  FN.bowl = function (r, mat, fill) {
    const g = new T.Group();
    const m = mat || F.porcelain;
    const mesh = new T.Mesh(latheGeo([[0.002, 0], [r * 0.72, 0], [r, r * 0.42], [r * 0.96, r * 0.46]], 20), m);
    mesh.castShadow = true; mesh.receiveShadow = true;
    g.add(mesh);
    if (fill) {
      const f = new T.Mesh(new T.SphereGeometry(r * 0.78, 12, 8), fill);
      f.scale.y = 0.5; f.position.y = r * 0.28;
      g.add(f);
    }
    return g;
  };

  FN.tray = function (w, d, mat) {
    const g = new T.Group();
    const m = mat || F.walnut;
    bx(g, m, w, 0.012, d, 0, 0.006, 0);
    bx(g, m, w, 0.026, 0.012, 0, 0.019, -d / 2);
    bx(g, m, w, 0.026, 0.012, 0, 0.019, d / 2);
    bx(g, m, 0.012, 0.026, d, -w / 2, 0.019, 0);
    bx(g, m, 0.012, 0.026, d, w / 2, 0.019, 0);
    return g;
  };

  FN.candle = function (h, r) {
    const g = new T.Group();
    cy(g, F.porcelain, r, r, h, 0, h / 2, 0, { seg: 14 });
    cy(g, F.bulb, 0.008, 0.008, 0.012, 0, h + 0.006, 0, { seg: 6, shadow: false });
    return g;
  };

  /* ---------------- 客厅 ---------------- */
  FN.sofa = function (w, d, mat) {
    const g = new T.Group();
    const fab = mat || F.linen;
    const legH = 0.11, baseH = 0.25, seatT = 0.17, bh = 0.52;
    const armW = 0.18;
    // 内收实木踢脚
    bx(g, F.walnut, w - 0.16, 0.05, d - 0.16, 0, legH - 0.02, 0);
    // 四条小方脚
    [-1, 1].forEach(function (sx) {
      [-1, 1].forEach(function (sz) {
        bx(g, F.walnut, 0.05, legH, 0.05, sx * (w / 2 - 0.10), legH / 2, sz * (d / 2 - 0.10));
      });
    });
    // 布艺包覆底座（整块，不留木色）
    rbx(g, fab, w, baseH, d, 0.02, 0, legH + baseH / 2, 0);
    // 座面与底座之间的暗缝
    bx(g, F.linenGray, w - 0.02, 0.006, d - 0.02, 0, legH + baseH + 0.003, 0, { shadow: false });
    // 靠背（略后倾，布艺包覆）
    const back = new T.Group();
    back.position.set(0, legH + baseH, -d / 2 + 0.11);
    back.rotation.x = -0.07;
    g.add(back);
    rbx(back, fab, w, bh + 0.10, 0.20, 0.03, 0, (bh + 0.10) / 2, 0);
    // 靠背三条竖向分缝
    for (let i = 1; i < 3; i++) {
      bx(back, F.linenGray, 0.006, bh * 0.9, 0.004, -w / 2 + (w / 3) * i, bh * 0.5, 0.101, { shadow: false });
    }
    const n = 3, cw = (w - armW * 2) / n;
    // 座垫
    for (let i = 0; i < n; i++) {
      pf(g, fab, cw - 0.006, seatT, d - 0.24, -w / 2 + armW + cw * (i + 0.5), legH + baseH + seatT / 2, 0.075,
        { power: 0.36, seed: i + 11 });
    }
    // 背垫（贴靠背，略前倾）
    for (let i = 0; i < n; i++) {
      pf(back, fab, cw - 0.01, 0.46, 0.18, -w / 2 + armW + cw * (i + 0.5), bh * 0.50, 0.10,
        { power: 0.42, seed: i + 3, rx: -0.05 });
    }
    // 扶手（方形软包 + 上沿圆角）
    [-1, 1].forEach(function (sx) {
      rbx(g, fab, armW, 0.30, d, 0.03, sx * (w / 2 - armW / 2), legH + baseH + 0.15, 0);
      rbx(g, F.linenGray, 0.004, 0.26, d - 0.12, 0.001, sx * (w / 2 - 0.003), legH + baseH + 0.13, 0, { shadow: false });
    });
    // 抱枕
    const seatY = legH + baseH + seatT;
    const p1 = FN.pillow(0.42, 0.42, F.linenGray, 0.22, 0.06); p1.position.set(-w / 2 + 0.46, seatY + 0.20, -d / 2 + 0.34); g.add(p1);
    const p2 = FN.pillow(0.40, 0.40, F.boucle, -0.18, -0.05); p2.position.set(w / 2 - 0.48, seatY + 0.19, -d / 2 + 0.34); g.add(p2);
    const p3 = FN.pillow(0.34, 0.26, F.velvetRust, 0.1, 0.12); p3.position.set(0.06, seatY + 0.15, -d / 2 + 0.32); g.add(p3);
    // 搭毯（南侧扶手）
    const tb = FN.throwBlanket(0.30, F.wool); tb.position.set(w / 2 - 0.12, legH + baseH + 0.26, 0.16); tb.rotation.z = -0.03; g.add(tb);
    g.userData.size = [w, legH + baseH + bh, d];
    return g;
  };

  FN.loungeChair = function (mat) {
    const g = new T.Group();
    const fab = mat || F.boucle;
    const legH = 0.14, seatY = 0.40;
    // 座箱（软包）
    rbx(g, fab, 0.76, 0.26, 0.76, 0.03, 0, seatY - 0.13, 0);
    // 座垫
    pf(g, fab, 0.66, 0.15, 0.66, 0, seatY + 0.07, 0.03, { power: 0.40, seed: 21 });
    // 靠背（后倾 10°，软包 + 竖向分缝）
    const back = new T.Group();
    back.position.set(0, seatY - 0.02, -0.34);
    back.rotation.x = -0.16;
    g.add(back);
    rbx(back, fab, 0.76, 0.60, 0.16, 0.03, 0, 0.30, 0);
    bx(back, F.linenGray, 0.005, 0.52, 0.004, 0, 0.30, 0.082, { shadow: false });
    // 扶手（软包，前低后高）
    [-1, 1].forEach(function (sx) {
      rbx(g, fab, 0.11, 0.30, 0.74, 0.03, sx * 0.335, seatY + 0.12, 0.01);
      bx(g, F.linenGray, 0.004, 0.26, 0.60, sx * 0.391, seatY + 0.12, 0.01, { shadow: false });
    });
    // 四条外张金属脚
    [-1, 1].forEach(function (sx) {
      [-1, 1].forEach(function (sz) {
        const l = cy(g, F.black, 0.016, 0.011, legH, sx * 0.29, legH / 2, sz * 0.29, { seg: 8 });
        l.rotation.x = sz * 0.10;
        l.rotation.z = -sx * 0.10;
      });
    });
    g.userData.size = [0.8, seatY + 0.58, 0.8];
    return g;
  };

  FN.coffeeTable = function (w, d) {
    const g = new T.Group();
    const h = 0.40;
    rbx(g, F.oak, w, 0.045, d, 0.012, 0, h, 0);
    // 下层搁板
    rbx(g, F.oak, w - 0.16, 0.028, d - 0.16, 0.008, 0, 0.13, 0);
    // 四腿（方木，内收 6cm）
    [-1, 1].forEach(function (sx) {
      [-1, 1].forEach(function (sz) {
        bx(g, F.oak, 0.05, h - 0.02, 0.05, sx * (w / 2 - 0.07), (h - 0.02) / 2, sz * (d / 2 - 0.07));
      });
    });
    // 陈设：书 + 托盘 + 小碗
    const bs = FN.books(3, null, 0.20); bs.position.set(-w / 2 + 0.28, h + 0.0225, 0.02); bs.rotation.y = 0.2; g.add(bs);
    const tr = FN.tray(0.30, 0.20, F.walnut); tr.position.set(0.10, h + 0.024, 0.0); g.add(tr);
    const bw = FN.bowl(0.055, F.blackClay, F.leafA); bw.position.set(0.12, h + 0.034, 0.0); g.add(bw);
    const cd = FN.candle(0.10, 0.035); cd.position.set(0.27, h + 0.034, -0.03); g.add(cd);
    return g;
  };

  FN.sideTable = function (r, h) {
    const g = new T.Group();
    const rr = r || 0.22;
    cy(g, F.walnut, rr, rr, 0.03, 0, h || 0.48, 0, { seg: 22 });
    cy(g, F.black, 0.016, 0.016, (h || 0.48) - 0.03, 0, ((h || 0.48) - 0.03) / 2, 0, { seg: 10 });
    cy(g, F.black, rr * 0.72, rr * 0.72, 0.012, 0, 0.006, 0, { seg: 20 });
    return g;
  };

  FN.floorLamp = function () {
    const g = new T.Group();
    cy(g, F.black, 0.14, 0.15, 0.022, 0, 0.011, 0, { seg: 20 });
    cy(g, F.black, 0.011, 0.011, 1.42, 0, 0.73, 0, { seg: 8 });
    // 灯罩：双层锥台，内层发光
    const sh = new T.Mesh(latheGeo([[0.185, 0], [0.19, 0.02], [0.185, 0.24], [0.165, 0.25]], 28), F.shade);
    sh.position.y = 1.40; sh.material.side = T.DoubleSide; sh.castShadow = false;
    g.add(sh);
    cy(g, F.shade, 0.16, 0.16, 0.20, 0, 1.52, 0, { seg: 20, open: true, shadow: false });
    cy(g, F.bulb, 0.03, 0.03, 0.075, 0, 1.51, 0, { seg: 10, shadow: false });
    cy(g, F.black, 0.012, 0.012, 0.06, 0, 1.44, 0, { seg: 6, shadow: false });
    return g;
  };

  FN.tableLamp = function (h, base) {
    const g = new T.Group();
    cy(g, base || F.stoneware, 0.075, 0.09, 0.20, 0, 0.10, 0, { seg: 18 });
    cy(g, F.brass, 0.012, 0.012, h || 0.26, 0, 0.20 + (h || 0.26) / 2, 0, { seg: 8 });
    const sh = new T.Mesh(latheGeo([[0.10, 0], [0.115, 0.06], [0.125, 0.14], [0.12, 0.145]], 20), F.shade);
    sh.position.y = 0.20 + (h || 0.26);
    sh.material.side = T.DoubleSide; sh.castShadow = false;
    g.add(sh);
    cy(g, F.bulb, 0.02, 0.02, 0.04, 0, 0.20 + (h || 0.26) + 0.03, 0, { seg: 6, shadow: false });
    return g;
  };

  // 电视隔断墙 + 矮柜 + 电视 + 音响
  FN.mediaWall = function (w) {
    const g = new T.Group();
    const hw = w / 2;
    // 木格栅背板（贴图表现竖条，避免 40 根独立条）
    const panel = bx(g, F.slat, 0.10, 1.62, w, 0, 0.42 + 0.81, 0);
    panel.receiveShadow = true;
    // 顶部收边、柜底内缩踢脚
    bx(g, F.black, 0.11, 0.018, w, 0, 0.42 + 1.62, 0);
    bx(g, F.black, 0.34, 0.04, w - 0.22, -0.25, 0.02, 0);
    // 矮柜
    bx(g, F.walnutV, 0.40, 0.40, w - 0.10, -0.25, 0.24, 0);
    bx(g, F.black, 0.42, 0.02, w - 0.10, -0.25, 0.45, 0, { shadow: false });
    // 柜门分缝
    const n = 3;
    for (let i = 1; i < n; i++) {
      bx(g, F.black, 0.004, 0.36, 0.006, -0.452, 0.23, -hw + 0.05 + (w - 0.10) / n * i, { shadow: false });
    }
    for (let i = 0; i < n; i++) {
      pull(g, -0.455, 0.34, -hw + 0.05 + (w - 0.10) / n * (i + 0.5), 0.10, true, F.black);
    }
    // 电视
    bx(g, F.tvScreen, 0.035, 0.84, 1.46, -0.075, 1.42, 0);
    bx(g, F.black, 0.012, 0.80, 1.42, -0.056, 1.42, 0, { shadow: false });
    // 音响
    bx(g, F.black, 0.10, 0.075, 0.86, -0.10, 0.50, 0, { shadow: false });
    // 柜上陈设
    const v = FN.vase(0.22, F.blackClay); v.position.set(-0.22, 0.46, -hw + 0.28); g.add(v);
    const bk = FN.books(4, null, 0.26); bk.position.set(-0.24, 0.46, hw - 0.42); bk.rotation.y = 0.1; g.add(bk);
    return g;
  };

  // 窗帘：褶皱面 + 轨道 + 环
  FN.curtain = function (w, h, mat, single) {
    const g = new T.Group();
    const fold = Math.max(3, Math.round(w / 0.17));
    const geo = cache('cur' + w.toFixed(2) + '|' + h.toFixed(2), function () {
      const pg = new T.PlaneGeometry(w, h, fold * 2, 1);
      const p = pg.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const t = (p.getX(i) + w / 2) / w;
        p.setZ(i, Math.sin(t * Math.PI * 2 * fold) * 0.05 - Math.cos(t * Math.PI * 4 * fold) * 0.008);
      }
      pg.computeVertexNormals();
      return pg;
    });
    const m = new T.Mesh(geo, mat || F.linen);
    m.position.y = h / 2;
    m.castShadow = true; m.receiveShadow = true;
    m.material.side = T.DoubleSide;
    g.add(m);
    // 布带 + 环
    bx(g, F.linenGray, w, 0.07, 0.045, 0, h - 0.03, 0, { shadow: false });
    for (let i = 0; i < 6; i++) {
      const t = new T.Mesh(new T.TorusGeometry(0.022, 0.004, 5, 12), F.black);
      t.rotation.y = Math.PI / 2;
      t.position.set(-w / 2 + (w / 6) * (i + 0.5), h + 0.02, 0);
      g.add(t);
    }
    if (!single) {
      cy(g, F.black, 0.012, 0.012, w + 0.24, 0, h + 0.05, 0, { rz: Math.PI / 2, seg: 8, shadow: false });
    }
    return g;
  };

  FN.wallArt = function (w, h, kind) {
    const g = new T.Group();
    bx(g, F.frame, w, h, 0.03, 0, 0, 0, { shadow: false });
    const m = new T.Mesh(new T.PlaneGeometry(w - 0.06, h - 0.06), F.art[(kind || 0) % 3]);
    m.position.z = 0.019;
    g.add(m);
    // 画框、卡纸、画芯的正面依次为 15、17、19 mm
    bx(g, F.paper, w - 0.03, h - 0.03, 0.004, 0, 0, 0.015, { shadow: false });
    return g;
  };

  // 室内盆栽：三种形态
  FN.plant = function (kind, scale, potMat) {
    const g = new T.Group();
    const s = scale || 1;
    const pot = potMat || F.stoneware;
    const ph = 0.27 * s, pr = 0.135 * s;
    const body = new T.Mesh(latheGeo([[0.001, 0], [pr * 0.82, 0], [pr, ph * 0.9], [pr * 0.96, ph], [pr * 0.9, ph]], 20), pot);
    body.castShadow = true; body.receiveShadow = true;
    g.add(body);
    cy(g, F.soil, pr * 0.9, pr * 0.9, 0.012, 0, ph - 0.006, 0, { seg: 18, shadow: false });
    const nLeaf = kind === 2 ? 5 : 9;
    if (kind === 2) {
      // 琴叶榕：粗干 + 大叶
      cy(g, F.stem, 0.018 * s, 0.026 * s, 0.9 * s, 0, ph + 0.45 * s, 0, { seg: 8 });
      for (let i = 0; i < nLeaf; i++) {
        const a = i * 2.399, y = ph + (0.45 + i * 0.11) * s;
        const lf = new T.Mesh(leafGeo(0.30 * s, 0.10 * s), i % 2 ? F.leafC : F.leafA);
        lf.position.set(Math.cos(a) * 0.05, y, Math.sin(a) * 0.05);
        lf.rotation.set(0.9 - i * 0.08, a, (i % 2 ? 1 : -1) * 0.35);
        lf.castShadow = true;
        g.add(lf);
        cy(g, F.stem, 0.005 * s, 0.005 * s, 0.10 * s, Math.cos(a) * 0.05, y - 0.03, Math.sin(a) * 0.05, { seg: 5, rz: 1.2, ry: -a, shadow: false });
      }
    } else if (kind === 1) {
      // 橄榄/细叶灌木：多个小枝团
      for (let i = 0; i < 10; i++) {
        const a = i * 1.7, r = (0.06 + rnd() * 0.12) * s;
        const st = cy(g, F.stem, 0.006 * s, 0.008 * s, (0.3 + rnd() * 0.25) * s,
          Math.cos(a) * r, ph + (0.15 + rnd() * 0.2) * s, Math.sin(a) * r, { seg: 5 });
        st.rotation.z = Math.cos(a) * 0.28;
        st.rotation.x = -Math.sin(a) * 0.28;
        for (let k = 0; k < 7; k++) {
          const lf = new T.Mesh(leafGeo(0.105 * s, 0.022 * s), k % 2 ? F.leafB : F.leafA);
          lf.position.set(Math.cos(a) * (r + 0.02), ph + (0.28 + rnd() * 0.3) * s, Math.sin(a) * (r + 0.02));
          lf.rotation.set(rnd() * 1.2 - 0.6, a + rnd(), rnd() * 0.6 - 0.3);
          g.add(lf);
        }
      }
    } else {
      // 龟背竹 / 阔叶
      for (let i = 0; i < nLeaf; i++) {
        const a = i * 2.399, lean = 0.35 + rnd() * 0.4;
        const hgt = (0.30 + rnd() * 0.34) * s;
        const st = cy(g, F.stem, 0.007 * s, 0.009 * s, hgt, 0, ph + hgt / 2, 0, { seg: 5 });
        st.rotation.z = Math.cos(a) * lean;
        st.rotation.x = -Math.sin(a) * lean;
        const lf = new T.Mesh(leafGeo(0.24 * s, 0.11 * s), i % 3 === 0 ? F.leafC : (i % 2 ? F.leafB : F.leafA));
        lf.position.set(Math.cos(a) * hgt * lean * 0.5, ph + hgt * 0.96, Math.sin(a) * hgt * lean * 0.5);
        lf.rotation.set(1.05, a, 0);
        lf.castShadow = true;
        g.add(lf);
      }
    }
    return g;
  };

  /* ---------------- 餐厅 ---------------- */
  FN.diningTable = function (w, d) {
    const g = new T.Group();
    rbx(g, F.oak, w, 0.05, d, 0.014, 0, 0.735, 0);
    // 裙板
    bx(g, F.oak, w - 0.24, 0.09, 0.03, 0, 0.665, -d / 2 + 0.09);
    bx(g, F.oak, w - 0.24, 0.09, 0.03, 0, 0.665, d / 2 - 0.09);
    // 八字腿
    [-1, 1].forEach(function (sx) {
      [-1, 1].forEach(function (sz) {
        const l = bx(g, F.oak, 0.07, 0.71, 0.07, sx * (w / 2 - 0.13), 0.355, sz * (d / 2 - 0.13));
        l.rotation.z = -sx * 0.02;
      });
    });
    return g;
  };

  FN.diningChair = function (mat) {
    const g = new T.Group();
    const fab = mat || F.leather;
    const sh = 0.45;
    // 座垫
    pf(g, fab, 0.45, 0.075, 0.43, 0, sh, 0, { power: 0.48, seed: 41 });
    bx(g, F.oak, 0.44, 0.03, 0.42, 0, sh - 0.055, 0);
    // 弧形靠背
    const back = new T.Mesh(cache('dch', function () {
      const geo = new T.CylinderGeometry(0.235, 0.245, 0.34, 18, 1, true, Math.PI * 0.62, Math.PI * 0.62);
      return geo;
    }), fab);
    back.position.set(0, sh + 0.25, -0.02);
    back.material = fab;
    back.castShadow = true; back.receiveShadow = true;
    g.add(back);
    // 靠背木框
    const frame = new T.Mesh(cache('dchf', function () {
      return new T.CylinderGeometry(0.25, 0.258, 0.028, 18, 1, true, Math.PI * 0.62, Math.PI * 0.62);
    }), F.oak);
    frame.position.set(0, sh + 0.42, -0.02); frame.castShadow = true;
    g.add(frame);
    // 四腿
    [-1, 1].forEach(function (sx) {
      [-1, 1].forEach(function (sz) {
        const l = cy(g, F.oak, 0.019, 0.014, sh - 0.02, sx * 0.185, (sh - 0.02) / 2, sz * 0.175, { seg: 8 });
        l.rotation.x = sz * 0.05;
        l.rotation.z = -sx * 0.05;
      });
    });
    // 横撑
    bx(g, F.oak, 0.36, 0.018, 0.018, 0, 0.14, -0.17);
    bx(g, F.oak, 0.36, 0.018, 0.018, 0, 0.14, 0.17);
    return g;
  };

  FN.sideboard = function (w, d) {
    const g = new T.Group();
    const h = 0.74;
    bx(g, F.walnut, w, h - 0.12, d, 0, 0.12 + (h - 0.12) / 2, 0);
    // 柜脚
    [-1, 1].forEach(function (sx) {
      [-1, 1].forEach(function (sz) {
        leg(g, sx * (w / 2 - 0.09), sz * (d / 2 - 0.08), 0.12, 0.018, 0.014, F.black);
      });
    });
    // 台面
    rbx(g, F.marble, w + 0.03, 0.03, d + 0.02, 0.01, 0, h + 0.012, 0);
    // 门板分缝与拉手
    const n = 3;
    for (let i = 1; i < n; i++) bx(g, F.black, 0.005, h - 0.16, 0.004, -w / 2 + w / n * i, 0.12 + (h - 0.12) / 2, -d / 2 - 0.002, { shadow: false });
    for (let i = 0; i < n; i++) pull(g, -w / 2 + w / n * (i + 0.5), 0.46, -d / 2 - 0.01, 0.14, false, F.brass);
    return g;
  };

  FN.tableSetting = function (w, d) {
    const g = new T.Group();
    // 桌旗
    bx(g, F.linenGray, w * 0.82, 0.006, 0.34, 0, 0.003, 0, { shadow: false });
    // 盘子 + 杯
    for (let i = 0; i < 3; i++) {
      const x = -w * 0.30 + i * w * 0.30;
      [-1, 1].forEach(function (sz) {
        const pl = new T.Mesh(latheGeo([[0.001, 0], [0.11, 0], [0.13, 0.014], [0.128, 0.017]], 20), F.porcelain);
        pl.position.set(x, 0.008, sz * 0.20);
        pl.castShadow = false; pl.receiveShadow = true;
        g.add(pl);
        cy(g, F.glass, 0.034, 0.028, 0.085, x + 0.16, 0.045, sz * 0.20, { seg: 14, shadow: false });
        // 餐具
        bx(g, F.steel, 0.015, 0.004, 0.17, x - 0.17, 0.008, sz * 0.20, { shadow: false });
        bx(g, F.steel, 0.012, 0.004, 0.16, x + 0.175, 0.008, sz * 0.20, { shadow: false });
      });
    }
    // 中心花器
    const v = FN.vase(0.16, F.blackClay); v.position.set(0, 0.006, 0); g.add(v);
    const cd = FN.candle(0.14, 0.035); cd.position.set(0.26, 0.006, 0.06); g.add(cd);
    return g;
  };

  FN.pendantLamp = function (drop, r) {
    const g = new T.Group();
    cy(g, F.black, 0.006, 0.006, drop, 0, drop / 2 + 0.30, 0, { seg: 6, shadow: false });
    // 半球金属罩
    const dome = new T.Mesh(cache('dome' + r.toFixed(2), function () {
      const geo = new T.SphereGeometry(r, 24, 10, 0, Math.PI * 2, 0, Math.PI * 0.42);
      return geo;
    }), F.black);
    dome.position.y = 0.30; dome.rotation.x = Math.PI;
    dome.castShadow = true;
    g.add(dome);
    const inner = new T.Mesh(cache('domei' + r.toFixed(2), function () {
      return new T.SphereGeometry(r * 0.97, 22, 8, 0, Math.PI * 2, 0, Math.PI * 0.40);
    }), F.shade);
    inner.position.y = 0.302; inner.rotation.x = Math.PI;
    g.add(inner);
    cy(g, F.bulb, 0.035, 0.035, 0.07, 0, 0.28, 0, { seg: 8, shadow: false });
    return g;
  };

  FN.barStool = function (h) {
    const g = new T.Group();
    const hh = h || 0.66;
    cy(g, F.oak, 0.17, 0.17, 0.035, 0, hh, 0, { seg: 20 });
    [-1, 1].forEach(function (sx) {
      [-1, 1].forEach(function (sz) {
        const l = cy(g, F.black, 0.013, 0.011, hh, sx * 0.13, hh / 2, sz * 0.11, { seg: 8 });
        l.rotation.x = sz * 0.06; l.rotation.z = -sx * 0.06;
      });
    });
    cy(g, F.black, 0.115, 0.115, 0.012, 0, 0.24, 0, { seg: 16, shadow: false });
    return g;
  };

  /* ---------------- 厨房 ---------------- */
  // 地柜单元：局部坐标背面 z=-d/2、正面 z=+d/2，y 从 0 起
  FN.baseRun = function (w, d, o) {
    o = o || {};
    const g = new T.Group();
    const h = o.h || 0.90;
    const plinth = 0.10;
    const bodyH = h - plinth - 0.04;
    // 踢脚（内收 70）
    bx(g, F.black, w - 0.01, plinth, d - 0.07, 0, plinth / 2, -0.035);
    // 柜体
    bx(g, F.oakDark, w - 0.01, bodyH, d - 0.02, 0, plinth + bodyH / 2, 0);
    // 门板 / 抽屉（竖向木纹）
    const n = o.doors || Math.max(1, Math.round(w / 0.6));
    const dw = (w - 0.012) / n;
    for (let i = 0; i < n; i++) {
      const dx = -w / 2 + 0.006 + dw * (i + 0.5);
      if (o.drawers) {
        for (let k = 0; k < 3; k++) {
          const dh = bodyH / 3 - 0.012;
          bx(g, F.oakV, dw - 0.012, dh, 0.018, dx, plinth + dh / 2 + 0.004 + (bodyH / 3) * k, d / 2 - 0.002);
          pull(g, dx, plinth + dh * 0.78 + (bodyH / 3) * k, d / 2 + 0.012, Math.min(0.26, dw * 0.6), false, F.black);
        }
      } else {
        bx(g, F.oakV, dw - 0.012, bodyH - 0.012, 0.018, dx, plinth + bodyH / 2, d / 2 - 0.002);
        if (o.knob) {
          cy(g, F.black, 0.012, 0.012, 0.022, dx, plinth + bodyH * 0.6, d / 2 + 0.014, { rx: Math.PI / 2, seg: 10, shadow: false });
        } else {
          pull(g, dx, plinth + bodyH * 0.82, d / 2 + 0.012, Math.min(0.20, dw * 0.5), false, F.black);
        }
      }
    }
    // 台面（前缘出挑 20）
    rbx(g, o.top || F.quartz, w + 0.004, 0.04, d + 0.03, 0.006, 0, h - 0.02, 0.015);
    return g;
  };

  FN.wallCabinet = function (w, h, d, o) {
    o = o || {};
    const g = new T.Group();
    bx(g, F.oakDark, w, h, d - 0.02, 0, 0, -0.01);
    const n = o.doors || Math.max(1, Math.round(w / 0.5));
    const dw = w / n;
    for (let i = 0; i < n; i++) {
      bx(g, F.oakV, dw - 0.012, h - 0.012, 0.018, -w / 2 + dw * (i + 0.5), 0, d / 2 - 0.002);
      pull(g, -w / 2 + dw * (i + 0.5), -h / 2 + 0.08, d / 2 + 0.012, Math.min(0.18, dw * 0.5), false, F.black);
    }
    return g;
  };

  FN.hood = function (w) {
    const g = new T.Group();
    // 锥形罩体
    const body = new T.Mesh(cache('hood' + w.toFixed(2), function () {
      const geo = new T.CylinderGeometry(w * 0.30, w * 0.5, 0.34, 4, 1, true);
      geo.rotateY(Math.PI / 4);
      return geo;
    }), F.steel);
    body.scale.z = 0.55;
    body.position.y = -0.17;
    body.material.side = T.DoubleSide;
    body.castShadow = true;
    g.add(body);
    bx(g, F.steel, w, 0.05, w * 0.55, 0, -0.36, 0);
    bx(g, F.black, w * 0.94, 0.012, w * 0.5, 0, -0.39, 0, { shadow: false });
    // 烟道
    bx(g, F.steel, w * 0.34, 0.55, w * 0.30, 0, 0.275, -0.10);
    return g;
  };

  FN.sink = function (w, d) {
    const g = new T.Group();
    // 台下盆：内壁 + 底部
    const bw = w, bd = d;
    bx(g, F.steel, bw, 0.012, bd, 0, -0.18, 0);
    bx(g, F.steel, 0.01, 0.19, bd, -bw / 2, -0.09, 0, { shadow: false });
    bx(g, F.steel, 0.01, 0.19, bd, bw / 2, -0.09, 0, { shadow: false });
    bx(g, F.steel, bw, 0.19, 0.01, 0, -0.09, -bd / 2, { shadow: false });
    bx(g, F.steel, bw, 0.19, 0.01, 0, -0.09, bd / 2, { shadow: false });
    cy(g, F.steel, 0.028, 0.028, 0.008, 0, -0.184, 0, { seg: 12, shadow: false });
    return g;
  };

  FN.faucet = function (tall) {
    const g = new T.Group();
    const h = tall ? 0.18 : 0.13;
    cy(g, F.chrome, 0.021, 0.024, h, 0, h / 2, 0, { seg: 14 });
    // 弯头出水
    const arc = new T.Mesh(new T.TorusGeometry(0.075, 0.018, 8, 24, Math.PI), F.chrome);
    arc.position.set(0, h, 0.075);
    arc.rotation.set(0, -Math.PI / 2, 0);
    arc.castShadow = true;
    g.add(arc);
    cy(g, F.chrome, 0.014, 0.014, 0.05, 0, h - 0.025, 0.15, { seg: 10 });
    // 手柄
    cy(g, F.chrome, 0.012, 0.012, 0.09, 0.036, h * 0.42, 0, { rz: -0.5, seg: 8, shadow: false });
    return g;
  };

  FN.cooktop = function (w, d) {
    const g = new T.Group();
    bx(g, F.tvScreen, w, 0.008, d, 0, 0.004, 0);
    const zones = [[-0.15, -0.09, 0.085], [0.15, -0.09, 0.085], [-0.15, 0.10, 0.075], [0.15, 0.10, 0.075]];
    zones.forEach(function (z) {
      const t = new T.Mesh(new T.TorusGeometry(z[2], 0.004, 5, 24), F.steel);
      t.rotation.x = Math.PI / 2;
      t.position.set(z[0], 0.010, z[1]);
      g.add(t);
    });
    for (let i = 0; i < 4; i++) bx(g, F.steel, 0.008, 0.002, 0.008, -0.16 + i * 0.10, 0.011, 0.19, { shadow: false });
    return g;
  };

  FN.fridge = function (w, h, d) {
    const g = new T.Group();
    bx(g, F.steel, w, h, d, 0, h / 2, 0);
    // 门缝：上下两门
    bx(g, F.black, w + 0.004, 0.008, d + 0.004, 0, h * 0.62, 0, { shadow: false });
    bx(g, F.black, 0.006, h, d + 0.004, 0, h / 2, 0, { shadow: false });
    // 竖向拉手
    [0.34, 0.86].forEach(function (k) {
      cy(g, F.black, 0.012, 0.012, 0.42, -w * 0.06, h * k, d / 2 + 0.03, { seg: 8 });
      cy(g, F.black, 0.010, 0.010, 0.04, -w * 0.06, h * k + 0.20, d / 2 + 0.014, { rx: Math.PI / 2, seg: 6, shadow: false });
      cy(g, F.black, 0.010, 0.010, 0.04, -w * 0.06, h * k - 0.20, d / 2 + 0.014, { rx: Math.PI / 2, seg: 6, shadow: false });
    });
    return g;
  };

  FN.tallUnit = function (w, h, d, o) {
    o = o || {};
    const g = new T.Group();
    bx(g, F.oakDark, w, h, d - 0.02, 0, h / 2, 0);
    bx(g, F.oakV, w - 0.01, h * 0.34 - 0.01, 0.018, 0, h * 0.17, d / 2 - 0.002);
    bx(g, F.oakV, w - 0.01, h * 0.30 - 0.01, 0.018, 0, h * 0.66, d / 2 - 0.002);
    // 嵌入式烤箱
    bx(g, F.tvScreen, w - 0.05, 0.44, 0.02, 0, h * 0.42, d / 2 + 0.005);
    bx(g, F.steel, w - 0.09, 0.30, 0.006, 0, h * 0.42, d / 2 + 0.016, { shadow: false });
    bx(g, F.black, w - 0.02, 0.035, 0.02, 0, h * 0.42 + 0.24, d / 2 + 0.012, { shadow: false });
    return g;
  };

  FN.kitchenDecor = function () {
    const g = new T.Group();
    // 案板
    rbx(g, F.oak, 0.44, 0.022, 0.30, 0.008, 0, 0.011, 0);
    // 刀架
    bx(g, F.walnut, 0.16, 0.05, 0.11, 0.30, 0.025, -0.10);
    // 调味罐
    for (let i = 0; i < 3; i++) {
      cy(g, F.porcelain, 0.032, 0.032, 0.11, -0.30 + i * 0.09, 0.055, 0.08, { seg: 12 });
      cy(g, F.oak, 0.033, 0.033, 0.014, -0.30 + i * 0.09, 0.116, 0.08, { seg: 12, shadow: false });
    }
    // 水壶
    const kettle = new T.Mesh(latheGeo([[0.001, 0], [0.075, 0], [0.082, 0.06], [0.06, 0.15], [0.05, 0.18]], 18), F.blackClay);
    kettle.position.set(0.14, 0, -0.02);
    kettle.castShadow = true;
    g.add(kettle);
    return g;
  };

  /* ---------------- 卫浴 ---------------- */
  FN.vanity = function (w, d, o) {
    o = o || {};
    const g = new T.Group();
    const h = 0.82;
    // 悬挂柜体
    bx(g, F.oakV, w, h - 0.28, d - 0.02, 0, h - 0.14 - (h - 0.28) / 2, 0);
    const n = o.doors || 2;
    const dw = w / n;
    for (let i = 0; i < n; i++) {
      bx(g, F.oakV, dw - 0.01, h - 0.30, 0.016, -w / 2 + dw * (i + 0.5), h - 0.14 - (h - 0.28) / 2, d / 2 - 0.002);
      pull(g, -w / 2 + dw * (i + 0.5), h - 0.30, d / 2 + 0.012, 0.12, false, F.black);
    }
    // 台面
    rbx(g, F.marble, w + 0.02, 0.03, d + 0.02, 0.008, 0, h + 0.015, 0.005);
    // 台盆（台上盆）
    const basin = new T.Mesh(latheGeo([[0.001, 0], [0.14, 0.004], [0.19, 0.06], [0.205, 0.115], [0.195, 0.118]], 26), F.porcelain);
    basin.position.set(0, h + 0.03, 0.01);
    basin.castShadow = true; basin.receiveShadow = true;
    g.add(basin);
    cy(g, F.steel, 0.024, 0.024, 0.006, 0, h + 0.035, 0.01, { seg: 12, shadow: false });
    const fc = FN.faucet(true); fc.position.set(0, h + 0.03, -d / 2 + 0.026); g.add(fc);
    return g;
  };

  FN.mirrorPanel = function (w, h, o) {
    o = o || {};
    const g = new T.Group();
    bx(g, F.black, w + 0.02, h + 0.02, 0.02, 0, 0, -0.005, { shadow: false });
    const m = new T.Mesh(new T.PlaneGeometry(w, h), F.mirror);
    m.material.side = T.DoubleSide;
    m.position.z = 0.007;
    g.add(m);
    // 镜前灯
    bx(g, F.steel, w * 0.8, 0.03, 0.05, 0, h / 2 + 0.05, 0.03, { shadow: false });
    bx(g, F.bulb, w * 0.78, 0.014, 0.03, 0, h / 2 + 0.032, 0.05, { shadow: false });
    return g;
  };

  FN.toilet = function () {
    const g = new T.Group();
    // 底座
    bx(g, F.porcelain, 0.30, 0.28, 0.30, 0, 0.14, 0.06);
    // 便体（椭圆）
    const bowl = new T.Mesh(puffGeo(0.40, 0.24, 0.56, 0.55, 7), F.porcelain);
    bowl.position.set(0, 0.34, 0.10);
    bowl.castShadow = true;
    g.add(bowl);
    // 座圈
    const seat = new T.Mesh(new T.TorusGeometry(0.15, 0.035, 8, 22), F.porcelain);
    seat.rotation.x = Math.PI / 2;
    seat.scale.set(1, 1.32, 1);
    seat.position.set(0, 0.455, 0.10);
    g.add(seat);
    // 盖板（抬起 12°）
    const lid = new T.Mesh(new T.CylinderGeometry(0.165, 0.165, 0.022, 20), F.porcelain);
    lid.scale.set(1, 1, 1.3);
    lid.rotation.x = Math.PI / 2 - 0.22;
    lid.position.set(0, 0.52, -0.06);
    g.add(lid);
    // 水箱
    rbx(g, F.porcelain, 0.40, 0.36, 0.17, 0.012, 0, 0.62, -0.20);
    bx(g, F.steel, 0.20, 0.055, 0.008, 0, 0.70, -0.288, { shadow: false });
    return g;
  };

  FN.shower = function (w, d, o) {
    o = o || {};
    const g = new T.Group();
    // 淋浴盘
    rbx(g, F.quartz, w, 0.04, d, 0.01, 0, 0.02, 0);
    cy(g, F.steel, 0.045, 0.045, 0.004, 0, 0.042, 0, { seg: 14, shadow: false });
    // 玻璃隔断（U 型槽 + 8mm 玻璃）
    const gh = 1.98;
    function panel(px, pz, len, alongX) {
      const ww = alongX ? len : 0.012;
      const dd = alongX ? 0.012 : len;
      bx(g, F.glass, ww, gh, dd, px, 0.04 + gh / 2, pz, { shadow: false });
      // 上下金属槽
      bx(g, F.black, alongX ? len : 0.03, 0.03, alongX ? 0.03 : len, px, 0.055, pz, { shadow: false });
      bx(g, F.black, alongX ? len : 0.03, 0.02, alongX ? 0.03 : len, px, 0.04 + gh, pz, { shadow: false });
    }
    panel(0, d / 2, w, true);
    panel(w / 2, 0, d, false);
    // 花洒
    cy(g, F.steel, 0.014, 0.014, 0.24, -w / 2 + 0.16, 2.10, -d / 2 + 0.14, { rx: 0.35, seg: 8 });
    const head = cy(g, F.steel, 0.105, 0.105, 0.02, -w / 2 + 0.20, 2.22, -d / 2 + 0.24, { seg: 20, shadow: false });
    head.rotation.x = 0.18;
    // 混水阀
    cy(g, F.steel, 0.035, 0.035, 0.03, -w / 2 + 0.02, 1.10, -d / 2 + 0.10, { rz: Math.PI / 2, seg: 14 });
    cy(g, F.steel, 0.026, 0.026, 0.14, -w / 2 + 0.06, 1.02, -d / 2 + 0.10, { rx: Math.PI / 2, seg: 12, shadow: false });
    return g;
  };

  FN.tub = function (w, d) {
    const g = new T.Group();
    // 外框（亚克力）
    rbx(g, F.porcelain, w, 0.58, d, 0.03, 0, 0.29, 0);
    // 内胆：内壁 + 缸底（做出真实凹槽）
    bx(g, F.porcelain, w - 0.13, 0.30, d - 0.13, 0, 0.30, 0);
    bx(g, F.mirror === null ? F.porcelain : F.porcelain, w - 0.15, 0.02, d - 0.15, 0, 0.16, 0);
    bx(g, F.porcelain, w - 0.11, 0.10, d - 0.11, 0, 0.44, 0, { shadow: false });
    // 龙头
    cy(g, F.chrome, 0.022, 0.022, 0.20, -w / 2 + 0.14, 0.66, -d / 2 + 0.12, { seg: 12 });
    const sp = cy(g, F.chrome, 0.016, 0.016, 0.14, -w / 2 + 0.16, 0.74, -d / 2 + 0.18, { rx: 1.2, seg: 10, shadow: false });
    return g;
  };

  FN.towelRail = function (w) {
    const g = new T.Group();
    [-1, 1].forEach(function (s) {
      bx(g, F.black, 0.03, 0.03, 0.07, s * w / 2, 0, -0.035);
    });
    cy(g, F.black, 0.012, 0.012, w, 0, 0, 0, { rz: Math.PI / 2, seg: 10 });
    // 毛巾
    bx(g, F.linenGray, w * 0.7, 0.32, 0.02, 0, -0.18, 0.016, { shadow: false });
    bx(g, F.linenGray, w * 0.7, 0.05, 0.05, 0, -0.02, 0.016, { shadow: false });
    return g;
  };

  FN.bathAccessories = function () {
    const g = new T.Group();
    // 皂液瓶 ×2 + 牙刷杯
    cy(g, F.stoneware, 0.033, 0.033, 0.14, 0, 0.07, 0, { seg: 12 });
    cy(g, F.steel, 0.009, 0.009, 0.04, 0, 0.16, 0, { seg: 6, shadow: false });
    cy(g, F.blackClay, 0.030, 0.030, 0.12, 0.09, 0.06, 0.05, { seg: 12 });
    cy(g, F.porcelain, 0.034, 0.034, 0.10, 0.17, 0.05, 0.02, { seg: 12 });
    // 折叠毛巾
    rbx(g, F.linenGray, 0.26, 0.05, 0.18, 0.02, -0.13, 0.026, 0.02);
    return g;
  };

  /* ---------------- 卧室 ---------------- */
  FN.bed = function (w, l, fab, headMat) {
    const g = new T.Group();
    const f = fab || F.linen;
    // 床架
    bx(g, F.walnut, w + 0.06, 0.22, l + 0.06, 0, 0.19, 0);
    // 内收踢脚
    bx(g, F.black, w - 0.10, 0.08, l - 0.10, 0, 0.04, 0);
    // 床垫
    pf(g, F.linenGray, w - 0.02, 0.26, l - 0.06, 0, 0.40, 0.01, { power: 0.45, seed: 5 });
    // 被子（覆盖 2/3，带翻边）
    rbx(g, f, w + 0.02, 0.10, l * 0.70, 0.035, 0, 0.50, l * 0.14);
    rbx(g, f, w + 0.02, 0.14, 0.20, 0.05, 0, 0.51, -l * 0.21);
    // 垂边
    rbx(g, f, w + 0.02, 0.20, 0.06, 0.02, 0, 0.42, l * 0.49);
    // 床头板（软包 + 竖缝）
    const hb = headMat || f;
    rbx(g, hb, w + 0.14, 1.02, 0.10, 0.03, 0, 0.72, -l / 2 - 0.04);
    for (let i = 1; i < 4; i++) {
      bx(g, F.linenGray, 0.006, 0.96, 0.004, -w / 2 + (w / 4) * i, 0.72, -l / 2 + 0.005, { shadow: false });
    }
    // 枕头（2 大 + 2 小）
    [-1, 1].forEach(function (sx, i) {
      const p = FN.pillow(w * 0.40, 0.24, F.linenGray, sx * 0.08, sx * 0.06);
      p.position.set(sx * w * 0.22, 0.62, -l / 2 + 0.24);
      p.rotation.x = -0.30;
      g.add(p);
      const p2 = FN.pillow(w * 0.34, 0.18, F.boucle, -sx * 0.10, sx * 0.04);
      p2.position.set(sx * w * 0.20, 0.72, -l / 2 + 0.14);
      p2.rotation.x = -0.42;
      g.add(p2);
    });
    // 床尾毯：薄毯横铺 + 两侧垂边
    const rw = w + 0.02, rd = 0.42;
    rbx(g, F.wool, rw, 0.022, rd, 0.008, 0, 0.556, l * 0.20);
    rbx(g, F.wool, 0.024, 0.16, rd, 0.006, -rw / 2 + 0.01, 0.48, l * 0.20);
    rbx(g, F.wool, 0.024, 0.16, rd, 0.006, rw / 2 - 0.01, 0.48, l * 0.20);
    rbx(g, F.woolDark, rw - 0.06, 0.006, 0.03, 0.001, 0, 0.568, l * 0.20 + rd / 2 - 0.03, { shadow: false });
    // 抱枕
    const p3 = FN.pillow(0.36, 0.26, F.velvet, 0.12, 0.1);
    p3.position.set(0, 0.62, -l / 2 + 0.40); p3.rotation.x = -0.24; g.add(p3);
    return g;
  };

  FN.nightstand = function () {
    const g = new T.Group();
    const w = 0.46, d = 0.40, h = 0.48;
    bx(g, F.walnut, w, h - 0.10, d, 0, 0.10 + (h - 0.10) / 2, 0);
    rbx(g, F.walnut, w + 0.015, 0.022, d + 0.015, 0.006, 0, h, 0);
    // 抽屉
    bx(g, F.walnutV, w - 0.02, 0.16, 0.016, 0, h - 0.11, d / 2 - 0.002);
    pull(g, 0, h - 0.11, d / 2 + 0.012, 0.14, false, F.brass);
    // 四条锥腿
    [-1, 1].forEach(function (sx) {
      [-1, 1].forEach(function (sz) {
        leg(g, sx * (w / 2 - 0.05), sz * (d / 2 - 0.05), 0.10, 0.017, 0.012, F.black);
      });
    });
    return g;
  };

  FN.wardrobe = function (w, h, d) {
    const g = new T.Group();
    bx(g, F.oakDark, w, h - 0.08, d, 0, 0.08 + (h - 0.08) / 2, 0);
    bx(g, F.black, w - 0.06, 0.08, d - 0.05, 0, 0.04, 0);
    const n = Math.max(2, Math.round(w / 0.55));
    const dw = w / n;
    for (let i = 0; i < n; i++) {
      bx(g, F.oakV, dw - 0.006, h - 0.10, 0.02, -w / 2 + dw * (i + 0.5), 0.08 + (h - 0.08) / 2, d / 2 - 0.002);
      // 长条金属拉手
      if (i % 2 === 0) cy(g, F.black, 0.008, 0.008, 0.30, -w / 2 + dw * (i + 0.5) - dw * 0.30, h * 0.55, d / 2 + 0.022, { seg: 8 });
      else cy(g, F.black, 0.008, 0.008, 0.30, -w / 2 + dw * (i + 0.5) + dw * 0.30, h * 0.55, d / 2 + 0.022, { seg: 8 });
    }
    // 顶部收口
    bx(g, F.black, w + 0.01, 0.015, d + 0.01, 0, h - 0.006, 0, { shadow: false });
    return g;
  };

  FN.bench = function (w, d) {
    const g = new T.Group();
    rbx(g, F.linen, w, 0.13, d, 0.03, 0, 0.40, 0);
    bx(g, F.walnut, w - 0.02, 0.05, d - 0.02, 0, 0.32, 0);
    [-1, 1].forEach(function (sx) {
      [-1, 1].forEach(function (sz) {
        bx(g, F.walnut, 0.04, 0.32, 0.04, sx * (w / 2 - 0.06), 0.16, sz * (d / 2 - 0.06));
      });
    });
    return g;
  };

  FN.dresser = function (w, d) {
    const g = new T.Group();
    const h = 0.78;
    bx(g, F.walnut, w, h - 0.12, d, 0, 0.12 + (h - 0.12) / 2, 0);
    rbx(g, F.marble, w + 0.02, 0.025, d + 0.02, 0.006, 0, h + 0.012, 0);
    for (let k = 0; k < 3; k++) {
      bx(g, F.walnutV, w - 0.03, (h - 0.16) / 3 - 0.01, 0.016, 0, 0.14 + (h - 0.16) / 3 * (k + 0.5), d / 2 - 0.002);
      pull(g, 0, 0.14 + (h - 0.16) / 3 * (k + 0.5), d / 2 + 0.012, 0.16, false, F.brass);
    }
    [-1, 1].forEach(function (sx) {
      [-1, 1].forEach(function (sz) {
        leg(g, sx * (w / 2 - 0.08), sz * (d / 2 - 0.06), 0.12, 0.018, 0.013, F.black);
      });
    });
    return g;
  };

  /* ---------------- 书房 ---------------- */
  FN.desk = function (w, d) {
    const g = new T.Group();
    const h = 0.74;
    rbx(g, F.oak, w, 0.035, d, 0.01, 0, h, 0);
    // 一侧抽屉柜 + 一侧金属腿
    bx(g, F.walnut, 0.42, h - 0.06, d - 0.06, -w / 2 + 0.24, (h - 0.06) / 2, 0);
    for (let k = 0; k < 3; k++) {
      bx(g, F.walnutV, 0.40, (h - 0.10) / 3 - 0.01, 0.014, -w / 2 + 0.24, 0.05 + (h - 0.10) / 3 * (k + 0.5), d / 2 - 0.035);
      pull(g, -w / 2 + 0.24, 0.05 + (h - 0.10) / 3 * (k + 0.5), d / 2 - 0.022, 0.12, false, F.black);
    }
    [-1, 1].forEach(function (sz) {
      bx(g, F.black, 0.045, h - 0.02, 0.045, w / 2 - 0.09, (h - 0.02) / 2, sz * (d / 2 - 0.06));
    });
    bx(g, F.black, 0.045, 0.045, d - 0.12, w / 2 - 0.09, 0.10, 0);
    // 走线槽
    bx(g, F.black, w * 0.5, 0.05, 0.08, -0.1, h - 0.06, -d / 2 + 0.10, { shadow: false });
    return g;
  };

  FN.taskChair = function () {
    const g = new T.Group();
    // 五星脚
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * 2 / 5;
      const l = bx(g, F.black, 0.045, 0.035, 0.30, Math.cos(a) * 0.15, 0.06, Math.sin(a) * 0.15);
      l.rotation.y = Math.PI / 2 - a;
    }
    cy(g, F.black, 0.03, 0.035, 0.36, 0, 0.24, 0, { seg: 10 });
    // 座
    pf(g, F.velvet, 0.48, 0.10, 0.46, 0, 0.47, 0, { power: 0.5, seed: 13 });
    // 靠背
    const bk = pf(g, F.velvet, 0.44, 0.52, 0.10, 0, 0.80, -0.22, { power: 0.62, seed: 17 });
    bk.rotation.x = -0.12;
    cy(g, F.black, 0.02, 0.02, 0.28, 0, 0.58, -0.25, { rx: 0.2, seg: 8, shadow: false });
    // 扶手
    [-1, 1].forEach(function (sx) {
      bx(g, F.black, 0.035, 0.035, 0.30, sx * 0.24, 0.60, -0.05);
      cy(g, F.black, 0.016, 0.016, 0.14, sx * 0.24, 0.53, 0.09, { seg: 8, shadow: false });
    });
    return g;
  };

  FN.bookshelf = function (w, h, d) {
    const g = new T.Group();
    bx(g, F.oak, w, h, 0.02, 0, h / 2, -d / 2 + 0.01);
    bx(g, F.oak, 0.025, h, d, -w / 2 + 0.0125, h / 2, 0);
    bx(g, F.oak, 0.025, h, d, w / 2 - 0.0125, h / 2, 0);
    const rows = 5;
    for (let i = 0; i <= rows; i++) {
      bx(g, F.oak, w, 0.024, d, 0, (h / rows) * i, 0);
    }
    // 书：竖排 + 少量横放
    for (let r = 0; r < rows; r++) {
      const y0 = (h / rows) * r + 0.026;
      let x = -w / 2 + 0.06;
      let guard = 0;
      while (x < w / 2 - 0.10 && guard++ < 40) {
        if (rnd() < 0.12) { x += 0.08; continue; }
        const t = 0.022 + rnd() * 0.026;
        const bh = 0.22 + rnd() * 0.10;
        const bd = d * (0.62 + rnd() * 0.2);
        bx(g, [F.bookA, F.bookB, F.bookC, F.bookD, F.bookE][(rnd() * 5) | 0],
          t, bh, bd, x + t / 2, y0 + bh / 2, -d / 2 + bd / 2 + 0.04, { shadow: false });
        x += t + 0.004;
      }
      // 平放一摞
      if (r % 2 === 0) {
        const bx0 = w / 2 - 0.22;
        for (let k = 0; k < 3; k++) {
          bx(g, [F.bookC, F.bookE, F.bookB][k], 0.16 - k * 0.012, 0.026, 0.20,
            bx0, y0 + 0.013 + k * 0.026, -d / 2 + 0.14, { shadow: false });
        }
      }
    }
    return g;
  };

  FN.monitor = function (w) {
    const g = new T.Group();
    const ww = w || 0.62;
    bx(g, F.black, 0.28, 0.012, 0.18, 0, 0.006, 0.10);
    bx(g, F.black, 0.05, 0.26, 0.05, 0, 0.14, 0.06);
    bx(g, F.tvScreen, ww, ww * 0.58, 0.022, 0, ww * 0.29 + 0.24, 0.02);
    bx(g, F.black, ww + 0.01, ww * 0.58 + 0.01, 0.008, 0, ww * 0.29 + 0.24, 0.007, { shadow: false });
    // 键盘 + 鼠标
    bx(g, F.black, 0.42, 0.012, 0.14, 0, 0.008, 0.26, { shadow: false });
    bx(g, F.black, 0.06, 0.022, 0.10, 0.30, 0.011, 0.26, { shadow: false });
    return g;
  };

  FN.deskLamp = function () {
    const g = new T.Group();
    cy(g, F.black, 0.07, 0.075, 0.018, 0, 0.009, 0, { seg: 16 });
    cy(g, F.black, 0.010, 0.010, 0.34, 0.02, 0.18, 0, { seg: 8, rz: -0.10 });
    const arm = cy(g, F.black, 0.010, 0.010, 0.26, 0.12, 0.36, 0, { seg: 8, rz: -1.15 });
    const head = new T.Mesh(cache('dlhead', function () {
      return new T.CylinderGeometry(0.05, 0.07, 0.10, 16, 1, true);
    }), F.black);
    head.position.set(0.22, 0.42, 0);
    head.rotation.z = -0.5;
    head.material = F.black;
    g.add(head);
    cy(g, F.bulb, 0.038, 0.038, 0.012, 0.235, 0.40, 0, { seg: 12, shadow: false });
    return g;
  };

  FN.deskStuff = function () {
    const g = new T.Group();
    // 笔筒
    cy(g, F.stoneware, 0.038, 0.038, 0.10, 0, 0.05, 0, { seg: 12 });
    for (let i = 0; i < 4; i++) {
      cy(g, i % 2 ? F.black : F.brass, 0.004, 0.004, 0.15, (rnd() - 0.5) * 0.03, 0.10, (rnd() - 0.5) * 0.03, { seg: 5, rx: (rnd() - 0.5) * 0.3, rz: (rnd() - 0.5) * 0.3, shadow: false });
    }
    // 笔记本
    rbx(g, F.leather, 0.22, 0.018, 0.30, 0.004, 0.22, 0.009, 0.05);
    // 书堆
    const bs = FN.books(3, null, 0.24); bs.position.set(-0.24, 0.0, 0.02); bs.rotation.y = 0.3; g.add(bs);
    // 咖啡杯
    cy(g, F.porcelain, 0.042, 0.037, 0.09, -0.02, 0.045, 0.22, { seg: 14, shadow: false });
    return g;
  };

  /* ---------------- 阳台 / 户外 ---------------- */
  FN.outdoorChair = function (mat) {
    const g = new T.Group();
    const m = mat || F.boucle;
    // 铝框
    [-1, 1].forEach(function (sx) {
      [-1, 1].forEach(function (sz) {
        bx(g, F.black, 0.035, 0.32, 0.035, sx * 0.28, 0.16, sz * 0.28);
      });
    });
    bx(g, F.black, 0.62, 0.04, 0.60, 0, 0.33, 0);
    pf(g, m, 0.58, 0.12, 0.56, 0, 0.40, 0.01, { power: 0.56, seed: 23 });
    const bk = pf(g, m, 0.58, 0.44, 0.12, 0, 0.62, -0.26, { power: 0.58, seed: 29 });
    bk.rotation.x = -0.14;
    bx(g, F.black, 0.58, 0.03, 0.03, 0, 0.84, -0.31);
    return g;
  };

  FN.outdoorTable = function (r, h) {
    const g = new T.Group();
    cy(g, F.oak, r || 0.26, r || 0.26, 0.04, 0, h || 0.42, 0, { seg: 22 });
    cy(g, F.black, 0.022, 0.022, (h || 0.42) - 0.04, 0, ((h || 0.42) - 0.04) / 2, 0, { seg: 10 });
    cy(g, F.black, (r || 0.26) * 0.7, (r || 0.26) * 0.75, 0.02, 0, 0.01, 0, { seg: 18 });
    return g;
  };

  FN.planter = function (w, h, d) {
    const g = new T.Group();
    const box = new T.Mesh(roundGeo(w, h, d, 0.02), F.concrete || F.stoneware);
    box.position.y = h / 2;
    box.castShadow = true; box.receiveShadow = true;
    g.add(box);
    bx(g, F.soil, w - 0.06, 0.03, d - 0.06, 0, h - 0.012, 0, { shadow: false });
    // 观赏草
    const n = 16;
    for (let i = 0; i < n; i++) {
      const a = rnd() * 6.283, r = rnd() * (w / 2 - 0.06);
      const hh = 0.22 + rnd() * 0.26;
      const b = new T.Mesh(leafGeo(hh, 0.012), i % 3 ? F.leafB : F.leafC);
      b.position.set(Math.cos(a) * r, h, Math.sin(a) * r);
      b.rotation.set(0.12 - rnd() * 0.24, a + 1.57, (rnd() - 0.5) * 0.4);
      b.castShadow = true;
      g.add(b);
    }
    return g;
  };

  FN.lantern = function (h) {
    const g = new T.Group();
    const hh = h || 0.34;
    bx(g, F.black, 0.16, 0.02, 0.16, 0, 0.01, 0);
    // 玻璃罩 + 烛光
    bx(g, F.glassFrost, 0.13, hh * 0.7, 0.13, 0, 0.02 + hh * 0.35, 0, { shadow: false });
    bx(g, F.black, 0.15, 0.02, 0.15, 0, 0.02 + hh * 0.72, 0);
    cy(g, F.bulb, 0.022, 0.026, 0.08, 0, 0.08, 0, { seg: 10, shadow: false });
    // 提梁
    const hd = new T.Mesh(new T.TorusGeometry(0.08, 0.006, 5, 14, Math.PI), F.black);
    hd.position.y = 0.02 + hh * 0.72;
    g.add(hd);
    return g;
  };

  /* ==========================================================================
   *  4. 平面布置
   *  --------------------------------------------------------------------------
   *  所有坐标均为世界坐标；F1 地面完成面 y=0.02，F2 完成面 y=3.62。
   *  布置依据：墙体内皮（-5.91 / 5.91 / -4.41 / 4.41；内墙 0.66 / 1.74 / -1.49 …）、
   *  门扇开启区（入户门 z 2.99~3.95 × x -0.95~0.95；西侧门 x -6~-5.2 × z 3.55~4.35）、
   *  以及 0.9~1.2m 的通行净宽。
   * ========================================================================== */
  const ROOMS = HV.ROOMS;
  // 门扇 / 推拉扇开启区（世界坐标 AABB），布置时不得占用
  const SWING = [
    { n: '入户门（平开扇）', f: 1, x0: -0.98, x1: 0.98, z0: 2.97, z1: 3.98 },
    { n: '西侧门（平开扇）', f: 1, x0: -5.94, x1: -5.16, z0: 3.53, z1: 4.37 },
    { n: '厨房窗（内开扇）', f: 1, y0: 1.20, x0: 2.18, x1: 3.77, z0: -4.44, z1: -4.06 }
  ];

  const COLL = {
    LIVING: 'FURNITURE_LIVING', DINING: 'FURNITURE_DINING', KITCHEN: 'FURNITURE_KITCHEN',
    BEDROOM: 'FURNITURE_BEDROOM', BATHROOM: 'FURNITURE_BATHROOM', STUDY: 'FURNITURE_STUDY',
    BALCONY: 'FURNITURE_BALCONY', DECORATION: 'DECORATION'
  };

  HV.buildFurniture = function (house) {
    const gF1 = house.groups.gF1, gF2 = house.groups.gF2;
    const Y1 = 0.02, Y2 = 3.62;
    const items = [];

    function rectCorners(cx, cz, hx, hz, r) {
      const c = Math.cos(r), s = Math.sin(r);
      return [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]].map(function (q) {
        return [cx + q[0] * c + q[1] * s, cz - q[0] * s + q[1] * c];
      });
    }
    function polyOverlap(A, B) {
      const axes = [];
      [A, B].forEach(function (P) {
        for (let i = 0; i < 4; i++) {
          const p = P[i], q = P[(i + 1) % 4];
          axes.push([-(q[1] - p[1]), q[0] - p[0]]);
        }
      });
      let depth = Infinity;
      for (let k = 0; k < axes.length; k++) {
        const ax = axes[k];
        let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
        A.forEach(function (p) { const d = ax[0] * p[0] + ax[1] * p[1]; if (d < a0) a0 = d; if (d > a1) a1 = d; });
        B.forEach(function (p) { const d = ax[0] * p[0] + ax[1] * p[1]; if (d < b0) b0 = d; if (d > b1) b1 = d; });
        const ov = Math.min(a1, b1) - Math.max(a0, b0);
        if (ov <= 0.02) return 0;
        const len = Math.hypot(ax[0], ax[1]) || 1;
        depth = Math.min(depth, ov / len);
      }
      return depth === Infinity ? 0 : depth;
    }

    function put(roomKey, collKey, id, label, obj, x, y, z, ry, opt) {
      if (ry && typeof ry === 'object') { opt = ry; ry = 0; }
      opt = opt || {};
      // 空间冲突自动修复的坐标覆盖表（src/spatial-fixes.js）。
      // 只有被自动修复挪动过 / 移入待处理列表的资产才会出现在这里，源码原始坐标保持不变以便追溯。
      const fx = (window.HV && HV.SPATIAL_FIXES) ? HV.SPATIAL_FIXES[id] : null;
      if (fx && fx.remove) {
        // 无合适摆放位置：不挂入场景、不登记资产，仅列入待处理清单。
        obj.name = 'DEFERRED_' + id;
        return obj;
      }
      if (fx && fx.pos) {
        x = fx.pos[0]; y = fx.pos[1]; z = fx.pos[2];
        if (fx.pos.length > 3) ry = fx.pos[3];
      }
      obj.name = id;
      obj.position.set(x, y, z);
      obj.rotation.y = 0;
      obj.updateMatrixWorld(true);
      const lb = new T.Box3().setFromObject(obj);
      obj.rotation.y = ry || 0;
      // 保留旧 GLB 导出的遍历编号，餐厅吊灯载入后由 curateFurniture 归到一层。
      (y > 2 ? gF2 : gF1).add(obj);
      obj.updateMatrixWorld(true);
      const data = {
        type: 'furniture', name: label,
        status: 'ok',
        fn: (ROOMS[roomKey] ? ROOMS[roomKey].label : '') + ' · ' + (opt.note || '成套家具'),
        maint: '家具 / 软装资产，可在 Three.js 中单独选中；源文件 src/furniture.js',
        loc: y >= house.size.CEIL1 ? '二层' : '一层'
      };
      obj.userData.comp = data;
      obj.traverse(function (o) { if (o.isMesh) o.userData.comp = data; });
      const b = new T.Box3().setFromObject(obj);
      const cx = (lb.min.x + lb.max.x) / 2, cz = (lb.min.z + lb.max.z) / 2;
      const rec = {
        id: id, name: label, room: roomKey, roomLabel: ROOMS[roomKey] ? ROOMS[roomKey].label : roomKey,
        collection: COLL[collKey] || collKey,
        pos: [+x.toFixed(3), +y.toFixed(3), +z.toFixed(3)], ry: +(ry || 0).toFixed(3),
        w: +(lb.max.x - lb.min.x).toFixed(3), h: +(b.max.y - b.min.y).toFixed(3), d: +(lb.max.z - lb.min.z).toFixed(3),
        y0: +b.min.y.toFixed(3), y1: +b.max.y.toFixed(3),
        corners: rectCorners(cx, cz, (lb.max.x - lb.min.x) / 2, (lb.max.z - lb.min.z) / 2, ry || 0),
        meshes: 0, soft: !!opt.soft, note: opt.note || ''
      };
      obj.traverse(function (o) { if (o.isMesh) rec.meshes++; });
      items.push(rec);
      return obj;
    }

    /* ===================== 一层 · 客厅 ===================== */
    put('LIVING', 'LIVING', 'FUR_LIVING_SOFA_01', '布艺沙发（2.1m）', FN.sofa(2.10, 0.98, F.linen), -5.38, Y1, 2.26, Math.PI / 2, { note: '棉麻软包，三人位，含抱枕与搭毯' });
    put('LIVING', 'LIVING', 'FUR_LIVING_RUG_01', '羊毛地毯', FN.rug(3.30, 2.40, F.wool), -4.20, Y1, 2.10, 0, { soft: true, note: '手工羊毛，包边' });
    put('LIVING', 'LIVING', 'FUR_LIVING_CTABLE_01', '实木茶几', FN.coffeeTable(1.10, 0.62), -3.98, Y1, 2.26, 0, { note: '白橡木，含书/托盘/器皿' });
    put('LIVING', 'LIVING', 'FUR_LIVING_CHAIR_01', '休闲单椅', FN.loungeChair(F.boucle), -3.45, Y1, 1.22, 0, { note: '羊羔绒环抱单椅' });
    put('LIVING', 'LIVING', 'FUR_LIVING_MEDIA_01', '电视隔断墙与影音柜', FN.mediaWall(1.90), -1.98, Y1, 2.00, 0, { note: '胡桃木格栅 + 落地矮柜 + 电视' });
    put('LIVING', 'LIVING', 'FUR_LIVING_LAMP_01', '落地灯', FN.floorLamp(), -5.62, Y1, 0.86, 0, { note: '亚麻灯罩 + 黑色灯杆' });
    // 窗帘：正面景窗已由 0.92×1.90 开大到 1.84×1.90（x -4.80~-2.96），两幅帘改为分挂窗洞两侧，
    // 各压窗框 40mm，窗洞不再被遮挡。帘高由 2.30 提到 2.56，帘头略高于窗楣（2.62）。
    // 西侧帘外缘 -5.10，避让"西侧门"平开扇开启区（x ≤ -5.16）。
    put('LIVING', 'DECORATION', 'DEC_LIVING_CURTAIN_01', '客厅窗帘 A', FN.curtain(0.34, 2.56, F.linen, true), -4.93, Y1 + 0.10, 4.32, 0, { note: '棉麻褶皱帘，双层轨道' });
    put('LIVING', 'DECORATION', 'DEC_LIVING_CURTAIN_02', '客厅窗帘 B', FN.curtain(0.34, 2.56, F.linen, true), -2.83, Y1 + 0.10, 4.32, 0, { note: '棉麻褶皱帘，双层轨道' });
    cy(gF1, F.black, 0.010, 0.010, 2.56, -3.88, Y1 + 2.70, 4.30, { rz: Math.PI / 2, seg: 8, shadow: false });
    put('LIVING', 'DECORATION', 'DEC_LIVING_ART_01', '装饰画（抽象）', FN.wallArt(0.86, 1.06, 0), -5.88, Y1 + 1.62, 1.95, Math.PI / 2, { note: '框 86×106' });
    put('LIVING', 'DECORATION', 'DEC_LIVING_PLANT_01', '客厅绿植', FN.plant(1, 0.90), -4.78, Y1, 3.92, 0.5, { note: '琴叶榕' });
    put('LIVING', 'DECORATION', 'DEC_LIVING_BOOKS_01', '茶几书册', FN.books(3, null, 0.22), -3.71, Y1 + 0.4225, 2.06, 0, { soft: true, note: '画册 3 册' });

    /* ===================== 一层 · 餐厅 ===================== */
    put('DINING', 'DINING', 'FUR_DINING_TABLE_01', '六人餐桌', FN.diningTable(1.90, 0.95), -4.15, Y1, -2.55, 0, { note: '白橡木 1.9×0.95' });
    for (let i = 0; i < 6; i++) {
      const row = i < 3 ? -1 : 1;
      const idx = i % 3;
      put('DINING', 'DINING', 'FUR_DINING_CHAIR_0' + (i + 1), '餐椅 ' + (i + 1),
        FN.diningChair(F.leather), -4.75 + idx * 0.60, Y1, -2.55 + row * 0.87,
        row < 0 ? 0 : Math.PI, { note: '曲木靠背 + 皮革坐垫' });
    }
    const st = FN.tableSetting(1.90, 0.95);
    put('DINING', 'DINING', 'FUR_DINING_SET_01', '餐具与桌花', st, -4.15, Y1 + 0.76, -2.55, 0, { soft: true, note: '6 人份餐具 + 花器 + 烛台' });
    put('DINING', 'DINING', 'FUR_DINING_SIDEBOARD_01', '餐边柜', FN.sideboard(1.70, 0.44), -1.95, Y1, -4.17, 0, { note: '胡桃木 + 大理石台面' });
    put('DINING', 'DECORATION', 'DEC_DINING_ART_01', '装饰画（色块）', FN.wallArt(1.00, 0.72, 1), -1.95, Y1 + 1.56, -4.38, 0, { note: '框 100×72' });
    put('DINING', 'DECORATION', 'DEC_DINING_PENDANT_01', '餐桌吊灯', FN.pendantLamp(0.89, 0.22), -4.15, Y1 + 2.06, -2.55, 0, { note: '金属半球罩，吊线连接餐厅灯盘' });
    put('DINING', 'DECORATION', 'DEC_DINING_PLANT_01', '餐厅绿植', FN.plant(3, 1.10), -5.48, Y1, -3.98, 0.2, { note: '龟背竹' });
    put('DINING', 'DECORATION', 'DEC_DINING_VASE_01', '餐边柜花瓶', FN.vase(0.30, F.blackClay), -1.70, Y1 + 0.765, -4.18, 0, { soft: true, note: '黑陶 + 干枝' });
    // 楼梯旁吧凳（利用楼梯下三角区，不挡动线）
    put('DINING', 'DINING', 'FUR_DINING_STOOL_01', '吧凳', FN.barStool(0.62), 1.55, Y1, -4.05, 0, { note: '楼梯侧备用座' });

    /* ===================== 一层 · 厨房 ===================== */
    const run = FN.baseRun(3.22, 0.60, { doors: 5, drawers: false });
    put('KITCHEN', 'KITCHEN', 'FUR_KITCHEN_BASE_01', '地柜与操作台', run, 4.21, Y1, -4.10, 0, { note: '3.22m 地柜 + 石英石台面' });
    put('KITCHEN', 'KITCHEN', 'FUR_KITCHEN_SINK_01', '水槽', FN.sink(0.62, 0.42), 3.05, Y1 + 0.90, -4.10, 0, { soft: true, note: '台下不锈钢单槽' });
    put('KITCHEN', 'KITCHEN', 'FUR_KITCHEN_FAUCET_01', '龙头', FN.faucet(true), 3.05, Y1 + 0.90, -4.355, 0, { note: '抽拉式高抛龙头' });
    put('KITCHEN', 'KITCHEN', 'FUR_KITCHEN_COOK_01', '灶具', FN.cooktop(0.58, 0.50), 4.85, Y1 + 0.902, -4.11, 0, { note: '四眼电磁灶' });
    put('KITCHEN', 'KITCHEN', 'FUR_KITCHEN_HOOD_01', '油烟机', FN.hood(0.80), 4.85, Y1 + 1.98, -4.19, 0, { note: '不锈钢锥罩 + 烟道' });
    put('KITCHEN', 'KITCHEN', 'FUR_KITCHEN_WALL_01', '吊柜 A', FN.wallCabinet(0.62, 0.70, 0.34, { doors: 1 }), 4.10, Y1 + 1.62, -4.22, 0, { note: '橡木饰面吊柜' });
    put('KITCHEN', 'KITCHEN', 'FUR_KITCHEN_WALL_02', '吊柜 B', FN.wallCabinet(0.54, 0.70, 0.34, { doors: 1 }), 5.55, Y1 + 1.62, -4.22, 0, { note: '橡木饰面吊柜' });
    put('KITCHEN', 'KITCHEN', 'FUR_KITCHEN_TALL_01', '高柜（嵌入式烤箱）', FN.tallUnit(0.68, 2.20, 0.62), 2.21, Y1, -1.86, Math.PI / 2, { note: '烤箱 + 储物' });
    put('KITCHEN', 'KITCHEN', 'FUR_KITCHEN_FRIDGE_01', '冰箱', FN.fridge(0.75, 1.92, 0.68), 5.53, Y1, -2.30, -Math.PI / 2, { note: '双门对开 480L' });
    put('KITCHEN', 'KITCHEN', 'FUR_KITCHEN_DECOR_01', '台面陈设', FN.kitchenDecor(), 3.55, Y1 + 0.90, -4.15, 0, { soft: true, note: '案板 / 调味罐 / 水壶' });
    put('KITCHEN', 'KITCHEN', 'FUR_KITCHEN_BSPLASH_01', '防溅墙', (function () {
      const g = new T.Group();
      bx(g, F.marble, 2.00, 0.52, 0.02, 0, 0, 0, { shadow: false });
      return g;
    })(), 4.85, Y1 + 1.20, -4.40, 0, { note: '石英石防溅板' });

    /* ===================== 一层 · 卫生间 ===================== */
    put('BATH1', 'BATHROOM', 'FUR_BATH1_VANITY_01', '洗手台', FN.vanity(1.50, 0.50, { doors: 2 }), 4.15, Y1, 0.27, Math.PI, { note: '悬挂浴室柜 + 台上盆' });
    put('BATH1', 'BATHROOM', 'FUR_BATH1_MIRROR_01', '镜柜', FN.mirrorPanel(1.30, 0.78), 4.15, Y1 + 1.70, 0.48, Math.PI, { note: '镜柜 + 镜前灯' });
    put('BATH1', 'BATHROOM', 'FUR_BATH1_WC_01', '马桶', FN.toilet(), 5.45, Y1, 0.16, Math.PI, { note: '壁挂式坐便器' });
    put('BATH1', 'BATHROOM', 'FUR_BATH1_SHOWER_01', '淋浴房', FN.shower(1.30, 1.30), 5.20, Y1, -0.80, -Math.PI / 2, { note: '8mm 玻璃隔断 + 顶喷' });
    put('BATH1', 'BATHROOM', 'FUR_BATH1_RAIL_01', '毛巾架', FN.towelRail(0.60), 2.42, Y1 + 1.12, -0.95, Math.PI / 2, { note: '黑色五金 + 毛巾' });
    put('BATH1', 'DECORATION', 'DEC_BATH1_MAT_01', '浴室地垫', FN.rug(0.80, 0.50, F.woolDark), 4.15, Y1, -0.55, 0, { soft: true, note: '吸湿地垫' });
    put('BATH1', 'DECORATION', 'DEC_BATH1_ACC_01', '洗漱用品', FN.bathAccessories(), 3.62, Y1 + 0.85, 0.26, 0, { soft: true, note: '皂液器 / 漱口杯 / 折叠毛巾' });

    /* ===================== 一层 · 卧室 ===================== */
    put('BEDROOM1', 'BEDROOM', 'FUR_BED1_BED_01', '双人床', FN.bed(1.80, 2.05, F.linen, F.linen), 4.77, Y1, 2.55, -Math.PI / 2, { note: '1.8m 布艺软包床 + 床品四件套' });
    put('BEDROOM1', 'BEDROOM', 'FUR_BED1_NS_01', '床头柜 A', FN.nightstand(), 5.63, Y1, 1.22, 0, { note: '胡桃木双抽' });
    put('BEDROOM1', 'BEDROOM', 'FUR_BED1_NS_02', '床头柜 B', FN.nightstand(), 5.63, Y1, 3.88, 0, { note: '胡桃木双抽' });
    put('BEDROOM1', 'DECORATION', 'DEC_BED1_LAMP_01', '床头灯 A', FN.tableLamp(0.24, F.stoneware), 5.63, Y1 + 0.48, 1.22, 0, { soft: true, note: '陶土底座台灯' });
    put('BEDROOM1', 'DECORATION', 'DEC_BED1_LAMP_02', '床头灯 B', FN.tableLamp(0.24, F.stoneware), 5.63, Y1 + 0.48, 3.88, 0, { soft: true, note: '陶土底座台灯' });
    put('BEDROOM1', 'BEDROOM', 'FUR_BED1_WARDROBE_01', '衣柜', FN.wardrobe(2.20, 2.46, 0.62), 4.30, Y1, 0.97, 0, { note: '2.2m 四门通顶衣柜' });
    put('BEDROOM1', 'BEDROOM', 'FUR_BED1_BENCH_01', '床尾凳', FN.bench(1.35, 0.42), 3.44, Y1, 2.45, Math.PI / 2, { note: '布艺软包长凳' });
    put('BEDROOM1', 'DECORATION', 'DEC_BED1_RUG_01', '卧室地毯', FN.rug(2.60, 1.90, F.woolDark), 4.10, Y1, 2.55, 0, { soft: true });
    put('BEDROOM1', 'DECORATION', 'DEC_BED1_CURTAIN_01', '窗帘 A', FN.curtain(0.78, 2.55, F.linen, true), 2.46, Y1 + 0.10, 4.28, Math.PI, { note: '遮光 + 纱帘' });
    put('BEDROOM1', 'DECORATION', 'DEC_BED1_CURTAIN_02', '窗帘 B', FN.curtain(0.78, 2.55, F.linen, true), 5.34, Y1 + 0.10, 4.28, Math.PI, { note: '遮光 + 纱帘' });
    cy(gF1, F.black, 0.010, 0.010, 2.90, 3.90, Y1 + 2.72, 4.26, { rz: Math.PI / 2, seg: 8, shadow: false });
    put('BEDROOM1', 'DECORATION', 'DEC_BED1_ART_01', '装饰画（线条）', FN.wallArt(0.72, 0.92, 2), 5.88, Y1 + 1.88, 2.55, -Math.PI / 2, { note: '框 72×92' });
    put('BEDROOM1', 'DECORATION', 'DEC_BED1_PLANT_01', '卧室绿植', FN.plant(1, 0.80), 4.55, Y1, 3.95, 0, { note: '橄榄树' });

    /* ===================== 二层 · 书房 ===================== */
    put('STUDY', 'STUDY', 'FUR_STUDY_DESK_01', '书桌', FN.desk(1.80, 0.70), -4.15, Y2, -3.98, 0, { note: '1.8m 橡木书桌 + 抽屉柜' });
    put('STUDY', 'STUDY', 'FUR_STUDY_CHAIR_01', '办公椅', FN.taskChair(), -4.15, Y2 + 0.012 - 0.0425, -3.16, Math.PI, { note: '人体工学转椅' });
    put('STUDY', 'STUDY', 'FUR_STUDY_SHELF_01', '书柜', FN.bookshelf(2.20, 2.00, 0.36), -2.68, Y2, -3.20, -Math.PI / 2, { note: '通高五层书架 + 藏书' });
    put('STUDY', 'STUDY', 'FUR_STUDY_MON_01', '显示器', FN.monitor(0.62), -4.15, Y2 + 0.74, -4.02, Math.PI, { soft: true, note: '27 寸 + 键鼠' });
    put('STUDY', 'DECORATION', 'DEC_STUDY_LAMP_01', '台灯', FN.deskLamp(), -4.86, Y2 + 0.74, -4.02, 0, { soft: true, note: '金属摇臂台灯' });
    put('STUDY', 'DECORATION', 'DEC_STUDY_STUFF_01', '桌面文具', FN.deskStuff(), -3.55, Y2 + 0.74, -4.00, 0, { soft: true, note: '笔记本 / 笔筒 / 咖啡' });
    put('STUDY', 'DECORATION', 'DEC_STUDY_RUG_01', '书房地毯', FN.rug(2.20, 1.60, F.wool), -4.05, Y2, -2.72, 0, { soft: true });
    put('STUDY', 'DECORATION', 'DEC_STUDY_CHAIR_02', '阅读单椅', FN.loungeChair(F.linenGray), -5.16, Y2, -1.18, 0.55, { note: '阅读角' });
    put('STUDY', 'DECORATION', 'DEC_STUDY_LAMP_02', '落地灯', FN.floorLamp(), -5.62, Y2, -0.26, 0, { note: '阅读落地灯' });
    put('STUDY', 'DECORATION', 'DEC_STUDY_ART_01', '装饰画（肌理）', FN.wallArt(0.70, 0.90, 1), -5.88, Y2 + 1.55, -3.40, Math.PI / 2, { note: '框 70×90' });
    put('STUDY', 'DECORATION', 'DEC_STUDY_PLANT_01', '书房绿植', FN.plant(2, 0.95), -5.55, Y2, -3.92, 0.8, { note: '琴叶榕' });

    /* ===================== 二层 · 次卧 ===================== */
    const b2x = -5.91 + 1.095;
    put('BEDROOM2', 'BEDROOM', 'FUR_BED2_BED_01', '单人床', FN.bed(1.50, 1.95, F.boucle, F.boucle), b2x, Y2, 2.75, Math.PI / 2, { note: '1.5m 软包床 + 床品' });
    put('BEDROOM2', 'BEDROOM', 'FUR_BED2_NS_01', '床头柜 A', FN.nightstand(), -5.55, Y2, 1.58, 0, { note: '胡桃木双抽' });
    put('BEDROOM2', 'BEDROOM', 'FUR_BED2_NS_02', '床头柜 B', FN.nightstand(), -5.55, Y2, 3.92, 0, { note: '胡桃木双抽' });
    put('BEDROOM2', 'DECORATION', 'DEC_BED2_LAMP_01', '床头灯', FN.tableLamp(0.22, F.blackClay), -5.55, Y2 + 0.48, 1.58, 0, { soft: true, note: '黑陶台灯' });
    put('BEDROOM2', 'BEDROOM', 'FUR_BED2_WARDROBE_01', '衣柜', FN.wardrobe(1.60, 2.46, 0.60), -3.48, Y2, 0.58, 0, { note: '1.6m 三门衣柜' });
    put('BEDROOM2', 'BEDROOM', 'FUR_BED2_DRESSER_01', '五斗柜', FN.dresser(1.00, 0.45), -2.72, Y2, 1.58, -Math.PI / 2, { note: '三抽斗柜 + 大理石面' });
    put('BEDROOM2', 'DECORATION', 'DEC_BED2_RUG_01', '卧室地毯', FN.rug(2.20, 1.70, F.wool), -4.35, Y2, 2.75, 0, { soft: true });
    put('BEDROOM2', 'DECORATION', 'DEC_BED2_CURTAIN_01', '西窗窗帘', FN.curtain(0.62, 2.30, F.linen), -5.82, Y2 + 0.10, 1.02, Math.PI / 2, { note: '棉麻帘' });
    put('BEDROOM2', 'DECORATION', 'DEC_BED2_CURTAIN_02', '南窗窗帘 A', FN.curtain(0.70, 2.30, F.linen, true), -5.40, Y2 + 0.10, 4.72, Math.PI, { note: '遮光帘' });
    put('BEDROOM2', 'DECORATION', 'DEC_BED2_CURTAIN_03', '南窗窗帘 B', FN.curtain(0.70, 2.30, F.linen, true), -3.16, Y2 + 0.10, 4.72, Math.PI, { note: '遮光帘' });
    put('BEDROOM2', 'DECORATION', 'DEC_BED2_ART_01', '装饰画（色块）', FN.wallArt(0.78, 0.60, 1), -4.42, Y2 + 1.72, 0.30, 0, { note: '框 78×60' });
    put('BEDROOM2', 'DECORATION', 'DEC_BED2_CHAIR_01', '窗边单椅', FN.loungeChair(F.linen), -3.28, Y2, 3.86, -0.9, { note: '窗边阅读位' });

    /* ===================== 二层 · 主卧 ===================== */
    const b3x = 5.90 - 1.14;
    put('MASTER', 'BEDROOM', 'FUR_MASTER_BED_01', '主卧双人床', FN.bed(1.85, 2.05, F.linen, F.velvet), 4.80, Y2, 1.28, -Math.PI / 2, { note: '1.85m 软包床 + 羽绒床品' });
    put('MASTER', 'BEDROOM', 'FUR_MASTER_NS_01', '床头柜 A', FN.nightstand(), 5.64, Y2, -0.01, 0, { note: '胡桃木双抽' });
    put('MASTER', 'BEDROOM', 'FUR_MASTER_NS_02', '床头柜 B', FN.nightstand(), 5.64, Y2, 2.56, 0, { note: '胡桃木双抽' });
    put('MASTER', 'DECORATION', 'DEC_MASTER_LAMP_01', '床头灯 A', FN.tableLamp(0.26, F.stoneware), 5.64, Y2 + 0.48, -0.01, 0, { soft: true, note: '陶土台灯' });
    put('MASTER', 'DECORATION', 'DEC_MASTER_LAMP_02', '床头灯 B', FN.tableLamp(0.26, F.stoneware), 5.64, Y2 + 0.48, 2.56, 0, { soft: true, note: '陶土台灯' });
    put('MASTER', 'BEDROOM', 'FUR_MASTER_WARDROBE_01', '主卧衣柜', FN.wardrobe(1.70, 2.46, 0.62), 2.85, Y2, 0.02, 0, { note: '1.9m 四门衣柜' });
    put('MASTER', 'BEDROOM', 'FUR_MASTER_DRESSER_01', '梳妆台', FN.dresser(1.10, 0.46), 2.12, Y2, 2.05, Math.PI / 2, { note: '梳妆台 + 大理石面' });
    put('MASTER', 'DECORATION', 'DEC_MASTER_MIRROR_01', '梳妆镜', FN.mirrorPanel(0.80, 0.90), 1.90, Y2 + 1.32, 2.05, Math.PI / 2, { note: '圆角镜 + 灯带' });
    put('MASTER', 'BEDROOM', 'FUR_MASTER_BENCH_01', '床尾凳', FN.bench(1.50, 0.42), 3.35, Y2, 1.35, Math.PI / 2, { note: '布艺床尾凳' });
    put('MASTER', 'DECORATION', 'DEC_MASTER_RUG_01', '主卧地毯', FN.rug(2.70, 1.90, F.wool), 4.30, Y2, 1.35, 0, { soft: true });
    put('MASTER', 'DECORATION', 'DEC_MASTER_CURTAIN_01', '露台门窗帘 A', FN.curtain(0.80, 2.60, F.linen, true), 2.52, Y2 + 0.10, 2.74, Math.PI, { note: '遮光帘' });
    put('MASTER', 'DECORATION', 'DEC_MASTER_CURTAIN_02', '露台门窗帘 B', FN.curtain(0.80, 2.60, F.linen, true), 5.28, Y2 + 0.10, 2.80, Math.PI, { note: '遮光帘' });
    cy(gF2, F.black, 0.010, 0.010, 3.20, 3.90, Y2 + 2.78, 2.72, { rz: Math.PI / 2, seg: 8, shadow: false });
    put('MASTER', 'DECORATION', 'DEC_MASTER_ART_01', '装饰画（抽象）', FN.wallArt(0.90, 1.10, 0), 5.88, Y2 + 1.92, 1.35, -Math.PI / 2, { note: '框 90×110' });
    put('MASTER', 'DECORATION', 'DEC_MASTER_VASE_01', '梳妆台花器', FN.vase(0.24, F.blackClay), 2.30, Y2 + 0.795, 1.62, 0, { soft: true, note: '细叶榕' });

    /* ===================== 二层 · 主卫 ===================== */
    put('BATH2', 'BATHROOM', 'FUR_BATH2_TUB_01', '浴缸', FN.tub(1.70, 0.85), 4.95, Y2, -3.85, 0, { note: '独立式浴缸 + 落地龙头' });
    put('BATH2', 'BATHROOM', 'FUR_BATH2_SHOWER_01', '淋浴房', FN.shower(1.10, 1.10), 2.95, Y2, -3.85, 0, { note: '玻璃隔断 + 顶喷' });
    put('BATH2', 'BATHROOM', 'FUR_BATH2_VANITY_01', '洗手台', FN.vanity(1.25, 0.50, { doors: 2 }), 2.62, Y2, -2.50, -Math.PI / 2, { note: '悬挂浴室柜 + 台上盆' });
    put('BATH2', 'BATHROOM', 'FUR_BATH2_MIRROR_01', '镜柜', FN.mirrorPanel(1.05, 0.80), 2.38, Y2 + 1.70, -2.50, Math.PI / 2, { note: '镜柜 + 镜前灯' });
    put('BATH2', 'BATHROOM', 'FUR_BATH2_WC_01', '马桶', FN.toilet(), 5.45, Y2, -0.72, Math.PI / 2, { note: '壁挂式坐便器' });
    put('BATH2', 'BATHROOM', 'FUR_BATH2_RAIL_01', '毛巾架', FN.towelRail(0.60), 2.38, Y2 + 1.12, -1.28, Math.PI / 2, { note: '黑色五金 + 毛巾' });
    put('BATH2', 'DECORATION', 'DEC_BATH2_MAT_01', '浴室地垫', FN.rug(1.20, 0.55, F.woolDark), 3.20, Y2, -2.30, 0, { soft: true });
    put('BATH2', 'DECORATION', 'DEC_BATH2_ACC_01', '洗漱用品', FN.bathAccessories(), 2.68, Y2 + 0.98, -2.20, -Math.PI / 2, { soft: true, note: '皂液器 / 漱口杯 / 毛巾' });

    /* ===================== 二层 · 露台 ===================== */
    put('TERRACE', 'BALCONY', 'FUR_TERRACE_CHAIR_01', '户外座椅 A', FN.outdoorChair(F.boucle), 3.00, Y2, 3.42, 0, { note: '铝框户外单椅' });
    put('TERRACE', 'BALCONY', 'FUR_TERRACE_CHAIR_02', '户外座椅 B', FN.outdoorChair(F.boucle), 4.45, Y2, 3.40, 0, { note: '铝框户外单椅' });
    put('TERRACE', 'BALCONY', 'FUR_TERRACE_TABLE_01', '户外茶几', FN.outdoorTable(0.28, 0.40), 3.68, Y2, 3.82, 0, { note: '实木圆几' });
    put('TERRACE', 'BALCONY', 'FUR_TERRACE_PLANTER_01', '花箱 A', FN.planter(0.70, 0.42, 0.32), 2.32, Y2, 4.00, 0, { note: '观赏草 + 混凝土花箱' });
    put('TERRACE', 'BALCONY', 'FUR_TERRACE_PLANTER_02', '花箱 B', FN.planter(0.70, 0.42, 0.32), 5.44, Y2, 4.00, 0, { note: '观赏草 + 混凝土花箱' });
    put('TERRACE', 'DECORATION', 'DEC_TERRACE_LANTERN_01', '户外风灯', FN.lantern(0.34), 3.68, Y2 + 0.42, 3.82, 0, { soft: true, note: '玻璃风灯 + 蜡烛' });

    /* ===================== 玄关 / 走道小件 ===================== */
    put('ENTRY', 'DECORATION', 'DEC_ENTRY_MAT_01', '入户地垫', FN.rug(1.10, 0.70, F.woolDark), 0, Y1, 4.05, 0, { soft: true, note: '防滑入户垫' });
    put('ENTRY', 'DECORATION', 'DEC_ENTRY_HOOKS_01', '衣帽挂钩', (function () {
      const g = new T.Group();
      bx(g, F.walnut, 0.06, 0.70, 0.02, 0, 0, 0, { shadow: false });
      for (let i = 0; i < 3; i++) {
        cy(g, F.brass, 0.012, 0.012, 0.10, 0.055, -0.22 + i * 0.22, 0, { rz: Math.PI / 2, seg: 8 });
        cy(g, F.brass, 0.018, 0.018, 0.012, 0.105, -0.22 + i * 0.22, 0, { rz: Math.PI / 2, seg: 8, shadow: false });
      }
      return g;
    })(), -1.505, Y1 + 1.62, 4.20, 0, { note: '胡桃木挂板 + 黄铜钩' });
    put('LIVING', 'DECORATION', 'DEC_LIVING_GALLERY_01', '走道装饰画', FN.wallArt(0.60, 0.80, 2), 1.72, Y1 + 1.60, 3.10, -Math.PI / 2, { note: '框 60×80' });
    put('CORRIDOR', 'DECORATION', 'DEC_CORRIDOR_PLANT_01', '回廊绿植', FN.plant(1, 0.85), -1.90, Y2, 4.16, 0, { note: '小型观叶植物' });

    /* ===================== 统计 / 自检 ===================== */
    const byColl = {}, byRoom = {};
    items.forEach(function (it) {
      byColl[it.collection] = (byColl[it.collection] || 0) + 1;
      byRoom[it.room] = (byRoom[it.room] || 0) + 1;
    });

    const violations = [];
    items.forEach(function (it) {
      const R = ROOMS[it.room];
      if (!R) return;
      let out = null;
      it.corners.forEach(function (c) {
        if (c[0] < R.x0 - 0.005 || c[0] > R.x1 + 0.005 || c[1] < R.z0 - 0.005 || c[1] > R.z1 + 0.005) {
          out = [+c[0].toFixed(3), +c[1].toFixed(3)];
        }
      });
      if (out) violations.push({ type: '超出房间边界', id: it.id, room: R.label, corner: out, room4: [R.x0, R.z0, R.x1, R.z1] });
      const cy0 = it.pos[1] > 3 ? 3.60 : 0.00;
      if (it.y0 < cy0 - 0.03) violations.push({ type: '低于完成面', id: it.id, y0: it.y0, floor: cy0 });
      if (it.y1 > (cy0 > 2 ? 7.00 : 3.40) + 0.02) violations.push({ type: '高于吊顶', id: it.id, y1: it.y1 });
      if (it.soft) return;
      const f = it.y0 > 2 ? 2 : 1;
      SWING.forEach(function (sw) {
        if (sw.f !== f) return;
        if (sw.y0 !== undefined && it.y1 <= sw.y0) return;
        const hit = it.corners.some(function (c) { return c[0] > sw.x0 && c[0] < sw.x1 && c[1] > sw.z0 && c[1] < sw.z1; });
        if (hit) violations.push({ type: '占用门扇开启区', id: it.id, zone: sw.n });
      });
    });
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i], b = items[j];
        if (a.soft || b.soft) continue;
        if (a.room !== b.room) continue;
        if (a.y1 < b.y0 + 0.02 || b.y1 < a.y0 + 0.02) continue;   // 竖向叠放（台灯在床头柜上）不算穿插
        const dp = polyOverlap(a.corners, b.corners);
        if (dp > 0.02) violations.push({ type: '家具穿插', a: a.id, b: b.id, depth: +dp.toFixed(3) });
      }
    }

    const rep = {
      total: items.length,
      meshes: items.reduce(function (s, i) { return s + i.meshes; }, 0),
      collections: byColl, rooms: byRoom,
      violations: violations
    };
    house.furniture = { items: items, collections: byColl, rooms: byRoom, violations: violations, report: rep };
    if (violations.length) console.warn('[Furniture] 布置自检发现问题 ' + violations.length + ' 项', violations.slice(0, 8));
    return rep;
  };

  // 供空间冲突检测模块复用的房间 / 门扇区 / 资产集合定义
  HV.SWING = SWING;
  HV.FURN_COLL = COLL;
  HV.matF = F;
  HV.furn = FN;
  HV.furnGeo = { boxGeo: boxGeo, roundGeo: roundGeo, puffGeo: puffGeo, leafGeo: leafGeo, latheGeo: latheGeo };
  HV.furnHelper = { bx: bx, rbx: rbx, pf: pf, cy: cy, leg: leg, pull: pull };
})();
