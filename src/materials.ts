/* ============================================================
   materials.js  —  程序化贴图与材质库
   ============================================================ */
(function () {
  const T = THREE;
  if (T.ColorManagement) T.ColorManagement.legacyMode = false;
  const HV = (window.HV = window.HV || {});

  // 复用家具贴图的固定序列。材质、摆件和场地各用一组，避免彼此影响。
  HV.randomStream = function (seed) {
    return function () {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
  };
  const rnd = HV.randomStream(20261201);

  /* ---------- canvas 工具 ---------- */
  function cv(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }
  function noise(ctx, w, h, amount, alpha?) {
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (rnd() - 0.5) * amount;
      d[i] += n; d[i + 1] += n; d[i + 2] += n;
      if (alpha) d[i + 3] = d[i + 3];
    }
    ctx.putImageData(img, 0, 0);
  }
  function tex(canvas, rx, ry, aniso?) {
    const t = new T.CanvasTexture(canvas);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.set(rx || 1, ry || 1);
    t.encoding = T.sRGBEncoding;
    t.anisotropy = aniso === undefined ? 4 : aniso;
    return t;
  }

  /* ---------- 石材（灰色天然石材，错缝砌筑） ---------- */
  function stoneCanvas() {
    // 600×300 石材幕墙板：一张贴图 = 1.2×1.2 m（2 列 × 4 行，错缝半块）
    // 缝宽 3px ≈ 3.5mm，深色底 + 边缘切角高光，远看是规整板缝，近看有切石质感
    const S = 1024, c = cv(S, S), x = c.getContext('2d');
    const COLS = 2, ROWS = 4;
    const bw = S / COLS, bh = S / ROWS;
    const GAP = 5;   // ≈6mm 明缝

    // 缝底
    x.fillStyle = '#4b4a46';
    x.fillRect(0, 0, S, S);

    for (let r = 0; r < ROWS; r++) {
      const offset = (r % 2) * 0.5;
      for (let ci = -1; ci <= COLS; ci++) {
        const bx = (ci + offset) * bw;
        const by = r * bh;

        // 板面：底色轻微波动
        const g0 = 118 + rnd() * 20;   // 深灰：现代石材幕墙的常见基调，与米白墙形成明暗关系
        const tint = rnd() * 6 - 3;
        x.fillStyle = 'rgb(' + (g0 | 0) + ',' + (g0 | 0) + ',' + ((g0 - 5 + tint) | 0) + ')';
        x.fillRect(bx + GAP, by + GAP, bw - GAP * 2, bh - GAP * 2);

        // 天然石纹：细长层理，低对比
        x.globalAlpha = 0.07;
        for (let k = 0; k < 14; k++) {
          const yy = by + GAP + 4 + rnd() * (bh - GAP * 2 - 8);
          x.strokeStyle = rnd() > 0.45 ? '#ffffff' : '#3a3934';
          x.lineWidth = 0.6 + rnd() * 1.6;
          x.beginPath();
          x.moveTo(bx + GAP, yy);
          x.bezierCurveTo(
            bx + bw * 0.3, yy + (rnd() - 0.5) * 10,
            bx + bw * 0.65, yy + (rnd() - 0.5) * 10,
            bx + bw - GAP, yy + (rnd() - 0.5) * 8
          );
          x.stroke();
        }
        x.globalAlpha = 1;

        // 切边：上/左受光，下/右背光（让缝看起来是凹进去的）
        x.fillStyle = 'rgba(255,255,255,0.30)';
        x.fillRect(bx + GAP, by + GAP, bw - GAP * 2, 1.5);
        x.fillRect(bx + GAP, by + GAP, 1.5, bh - GAP * 2);
        x.fillStyle = 'rgba(0,0,0,0.28)';
        x.fillRect(bx + GAP, by + bh - GAP - 1.5, bw - GAP * 2, 1.5);
        x.fillRect(bx + bw - GAP - 1.5, by + GAP, 1.5, bh - GAP * 2);
      }
    }
    noise(x, S, S, 10);
    return c;
  }

  /* ---------- 木饰面（竖向格栅） ---------- */
  function woodSlatCanvas() {
    const S = 512, c = cv(S, S), x = c.getContext('2d');
    x.fillStyle = '#2b1c11'; x.fillRect(0, 0, S, S);
    const n = 12, w = S / n;
    for (let i = 0; i < n; i++) {
      const base = 140 + rnd() * 40;
      const g = x.createLinearGradient(i * w, 0, i * w + w, 0);
      g.addColorStop(0, 'rgb(' + (base * 0.62 | 0) + ',' + (base * 0.4 | 0) + ',' + (base * 0.24 | 0) + ')');
      g.addColorStop(0.35, 'rgb(' + (base | 0) + ',' + (base * 0.67 | 0) + ',' + (base * 0.42 | 0) + ')');
      g.addColorStop(0.72, 'rgb(' + (base * 0.82 | 0) + ',' + (base * 0.53 | 0) + ',' + (base * 0.31 | 0) + ')');
      g.addColorStop(1, 'rgb(' + (base * 0.5 | 0) + ',' + (base * 0.32 | 0) + ',' + (base * 0.19 | 0) + ')');
      x.fillStyle = g;
      x.fillRect(i * w + 1.5, 0, w - 3, S);
      // 木纹
      x.globalAlpha = 0.14;
      for (let k = 0; k < 5; k++) {
        x.strokeStyle = '#3a2413';
        x.lineWidth = 0.8 + rnd();
        x.beginPath();
        const xx = i * w + 3 + rnd() * (w - 6);
        x.moveTo(xx, 0);
        x.bezierCurveTo(xx + 3, S * 0.3, xx - 3, S * 0.6, xx + 1, S);
        x.stroke();
      }
      x.globalAlpha = 1;
    }
    noise(x, S, S, 10);
    return c;
  }

  /* ---------- 木地板 ---------- */
  function floorWoodCanvas() {
    const S = 512, c = cv(S, S), x = c.getContext('2d');
    x.fillStyle = '#9a7346'; x.fillRect(0, 0, S, S);
    const rows = 10, rh = S / rows;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (S / 3);
      for (let i = -1; i < 3; i++) {
        const bx = i * (S / 2) + off;
        const b = 140 + rnd() * 40;
        x.fillStyle = 'rgb(' + (b | 0) + ',' + (b * 0.72 | 0) + ',' + (b * 0.5 | 0) + ')';
        x.fillRect(bx + 1, r * rh + 1, S / 2 - 2, rh - 2);
        x.globalAlpha = 0.16;
        for (let k = 0; k < 7; k++) {
          x.strokeStyle = '#5a3c22';
          x.lineWidth = 0.8;
          x.beginPath();
          const yy = r * rh + 2 + rnd() * (rh - 4);
          x.moveTo(bx + 2, yy);
          x.bezierCurveTo(bx + 80, yy + 2, bx + 160, yy - 2, bx + S / 2 - 2, yy);
          x.stroke();
        }
        x.globalAlpha = 1;
      }
    }
    noise(x, S, S, 8);
    return c;
  }

  /* ---------- 瓷砖 ---------- */
  function tileCanvas(size, base, gap) {
    const S = 512, c = cv(S, S), x = c.getContext('2d');
    x.fillStyle = gap || '#b9b7b1'; x.fillRect(0, 0, S, S);
    const n = S / size;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const v = base + rnd() * 10 - 5;
      x.fillStyle = 'rgb(' + (v | 0) + ',' + (v | 0) + ',' + ((v - 3) | 0) + ')';
      x.fillRect(i * size + 1.5, j * size + 1.5, size - 3, size - 3);
    }
    noise(x, S, S, 6);
    return c;
  }

  /* ---------- 草地 ---------- */
  function grassCanvas() {
    const S = 512, c = cv(S, S), x = c.getContext('2d');
    x.fillStyle = '#415c31'; x.fillRect(0, 0, S, S);
    for (let i = 0; i < 5000; i++) {
      const g = 70 + rnd() * 70;
      x.strokeStyle = 'rgba(' + (g * 0.55 | 0) + ',' + (g | 0) + ',' + (g * 0.42 | 0) + ',' + (0.3 + rnd() * 0.5) + ')';
      x.lineWidth = 1 + rnd();
      const xx = rnd() * S, yy = rnd() * S;
      x.beginPath(); x.moveTo(xx, yy); x.lineTo(xx + (rnd() - 0.5) * 4, yy - 4 - rnd() * 6); x.stroke();
    }
    return c;
  }

  /* ---------- 铺装 ---------- */
  function paveCanvas() {
    const S = 512, c = cv(S, S), x = c.getContext('2d');
    x.fillStyle = '#9d9a92'; x.fillRect(0, 0, S, S);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const v = 156 + rnd() * 22;
      x.fillStyle = 'rgb(' + (v | 0) + ',' + (v - 2 | 0) + ',' + (v - 8 | 0) + ')';
      x.fillRect(i * 128 + 3, j * 128 + 3, 122, 122);
      x.globalAlpha = 0.06;
      x.fillStyle = '#000';
      for (let k = 0; k < 30; k++) x.fillRect(i * 128 + 6 + rnd() * 116, j * 128 + 6 + rnd() * 116, 3, 3);
      x.globalAlpha = 1;
    }
    noise(x, S, S, 10);
    return c;
  }

  /* ---------- 建筑外墙涂料（微颗粒） ---------- */
  function stuccoCanvas(r, g, b) {
    const S = 256, c = cv(S, S), x = c.getContext('2d');
    x.fillStyle = 'rgb(' + r + ',' + g + ',' + b + ')'; x.fillRect(0, 0, S, S);
    for (let i = 0; i < 9000; i++) {
      const v = rnd() * 22 - 11;
      x.fillStyle = 'rgba(' + (r + v | 0) + ',' + (g + v | 0) + ',' + (b + v | 0) + ',0.5)';
      x.fillRect(rnd() * S, rnd() * S, 2, 2);
    }
    return c;
  }

  /* ---------- 材质 ---------- */
  const stoneTex = tex(stoneCanvas(), 1, 1, 8);
  const slatTex = tex(woodSlatCanvas(), 1, 1);
  const woodFloorTex = tex(floorWoodCanvas(), 5, 5);
  const tileTex = tex(tileCanvas(64, 226, '#c3c1bb'), 4, 4);
  const bathTileTex = tex(tileCanvas(128, 214, '#9aa3a6'), 3, 3);
  const grassTex = tex(grassCanvas(), 14, 14);
  const paveTex = tex(paveCanvas(), 8, 8);
  const stuccoTex = tex(stuccoCanvas(233, 226, 212), 3, 3);

  const M: Record<string, any> = {};
  M.stucco = new T.MeshStandardMaterial({ color: 0xefe7d9, map: stuccoTex, roughness: 0.92, metalness: 0.0 });
  M.stuccoWarm = new T.MeshStandardMaterial({ color: 0xf3ece0, map: stuccoTex, roughness: 0.9 });
  M.stuccoGray = new T.MeshStandardMaterial({ color: 0xd7d2c6, map: stuccoTex, roughness: 0.94 });
  // 颜色交给贴图（贴图已是浅灰板 + 深缝），材质色保持白，否则会整体压暗
  M.stone = new T.MeshStandardMaterial({ color: 0xffffff, map: stoneTex, roughness: 0.9, metalness: 0.0 });
  // 石材改用「世界坐标 UV + 按朝向投影」：相邻块体（勒脚/饰面/壁柱/转角）的石缝能连续对齐，
  // 5cm 宽的转角返口也不会把整张纹理压缩成细条纹（原来每个 box 都是 0~1 UV）。
  M.stone.onBeforeCompile = function (sh) {
    sh.vertexShader = sh.vertexShader.replace(
      '#include <uv_vertex>',
      [
        '#include <uv_vertex>',
        'vec4 stW = modelMatrix * vec4(position, 1.0);',
        'vec3 stN = normalize(mat3(modelMatrix) * normal);',
        'vec2 stUv = abs(stN.y) > 0.7 ? stW.xz : (abs(stN.x) > 0.7 ? stW.zy : stW.xy);',
        'vUv = stUv * 0.8333;'   // 1/1.2：一张贴图正好 600×300 石板两列四行
      ].join('\n')
    );
  };
  M.stone.customProgramCacheKey = function () { return 'stone-world-uv'; };
  M.wood = new T.MeshStandardMaterial({ color: 0xffffff, map: slatTex, roughness: 0.62, metalness: 0.02 });
  M.woodPlain = new T.MeshStandardMaterial({ color: 0x9c7142, roughness: 0.72 });
  M.woodDark = new T.MeshStandardMaterial({ color: 0x5b4028, roughness: 0.7 });
  M.metal = new T.MeshStandardMaterial({ color: 0x2c3035, roughness: 0.38, metalness: 0.85 });
  M.metalLight = new T.MeshStandardMaterial({ color: 0x8d949a, roughness: 0.32, metalness: 0.9 });
  // ---- 屋面瓦（横向瓦垄 + 竖缝） ----
  function roofTileCanvas() {
    const S = 512, cv = document.createElement('canvas');
    cv.width = cv.height = S;
    const x = cv.getContext('2d');
    x.fillStyle = '#2b2e31'; x.fillRect(0, 0, S, S);
    const rows = 10, rh = S / rows;
    for (let r = 0; r < rows; r++) {
      const y = r * rh;
      const g = 46 + rnd() * 9;
      x.fillStyle = 'rgb(' + (g + 2 | 0) + ',' + (g + 3 | 0) + ',' + (g + 4 | 0) + ')';
      x.fillRect(0, y + 1.2, S, rh - 2.2);
      x.fillStyle = 'rgba(255,240,220,0.10)';
      x.fillRect(0, y, S, 1.4);
      x.fillStyle = 'rgba(0,0,0,0.42)';
      x.fillRect(0, y + rh - 2.2, S, 2.2);
      const off = (r % 2) * rh * 0.5;
      x.strokeStyle = 'rgba(0,0,0,0.30)'; x.lineWidth = 1.2;
      for (let i = 0; i < 7; i++) {
        const px = (i * S / 7 + off) % S;
        x.beginPath(); x.moveTo(px, y); x.lineTo(px, y + rh); x.stroke();
      }
    }
    for (let i = 0; i < 2600; i++) {
      x.fillStyle = 'rgba(' + (rnd() > 0.5 ? '255,255,255' : '0,0,0') + ',' + (rnd() * 0.05) + ')';
      x.fillRect(rnd() * S, rnd() * S, 2, 2);
    }
    return cv;
  }
  const roofTileTex = tex(roofTileCanvas(), 0.85, 0.85);
  M.roof = new T.MeshStandardMaterial({ color: 0xc9cdd0, map: roofTileTex, roughness: 0.72, metalness: 0.14 });
  M.roofDeck = new T.MeshStandardMaterial({ color: 0x54575a, roughness: 0.93 });
  M.concrete = new T.MeshStandardMaterial({ color: 0xb3b0a9, roughness: 0.95 });
  M.slab = new T.MeshStandardMaterial({ color: 0xe4e1da, roughness: 0.95 });
  M.wallIn = new T.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.96 });
  M.wallInWarm = new T.MeshStandardMaterial({ color: 0xece5d8, roughness: 0.96 });
  M.floorWood = new T.MeshStandardMaterial({ color: 0xd9bfa0, map: woodFloorTex, roughness: 0.5 });
  M.floorTile = new T.MeshStandardMaterial({ color: 0xffffff, map: tileTex, roughness: 0.35, metalness: 0.05 });
  M.floorBath = new T.MeshStandardMaterial({ color: 0xffffff, map: bathTileTex, roughness: 0.3 });
  M.grass = new T.MeshStandardMaterial({ color: 0xdfe4d2, map: grassTex, roughness: 1 });
  M.pave = new T.MeshStandardMaterial({ color: 0xffffff, map: paveTex, roughness: 0.92 });
  M.gravel = new T.MeshStandardMaterial({ color: 0x8e8b84, roughness: 1 });

  M.glass = new T.MeshPhysicalMaterial({
    color: 0xcfe4ea, metalness: 0.0, roughness: 0.06, transparent: true, opacity: 0.22,
    envMapIntensity: 2.2, side: T.DoubleSide, depthWrite: false,
    clearcoat: 1, clearcoatRoughness: 0.03
  });
  M.glassRail = new T.MeshPhysicalMaterial({
    color: 0xbcd8de, metalness: 0.0, roughness: 0.04, transparent: true, opacity: 0.22,
    envMapIntensity: 2.4, side: T.DoubleSide, depthWrite: false
  });
  M.glassTint = new T.MeshPhysicalMaterial({
    color: 0x9fb9c0, metalness: 0.1, roughness: 0.1, transparent: true, opacity: 0.42,
    envMapIntensity: 2.0, side: T.DoubleSide, depthWrite: false
  });
  // 磨砂玻璃（卫生间）
  M.glassFrost = new T.MeshPhysicalMaterial({
    color: 0xdbe7e6, metalness: 0.0, roughness: 0.62, transparent: true, opacity: 0.66,
    side: T.DoubleSide, depthWrite: false, envMapIntensity: 0.6
  });

  M.fabric = new T.MeshStandardMaterial({ color: 0x8b8880, roughness: 0.98 });
  M.fabric2 = new T.MeshStandardMaterial({ color: 0xa8937b, roughness: 0.98 });
  M.fabric3 = new T.MeshStandardMaterial({ color: 0x6f7a80, roughness: 0.98 });
  M.leather = new T.MeshStandardMaterial({ color: 0x6b4a33, roughness: 0.7 });
  M.rug = new T.MeshStandardMaterial({ color: 0xc9bda9, roughness: 1 });
  M.white = new T.MeshStandardMaterial({ color: 0xeeece7, roughness: 0.6 });
  M.ceramic = new T.MeshStandardMaterial({ color: 0xfbfbfa, roughness: 0.15, metalness: 0.05 });
  M.plantA = new T.MeshStandardMaterial({ color: 0x41682f, roughness: 0.95 });
  M.plantB = new T.MeshStandardMaterial({ color: 0x527a3c, roughness: 0.95 });
  M.plantC = new T.MeshStandardMaterial({ color: 0x35562b, roughness: 0.95 });
  M.trunk = new T.MeshStandardMaterial({ color: 0x6b5340, roughness: 0.95 });
  M.screen = new T.MeshStandardMaterial({ color: 0x101214, roughness: 0.25, metalness: 0.4 });
  M.pv = new T.MeshStandardMaterial({ color: 0x101c2b, roughness: 0.3, metalness: 0.45 });
  M.pvFrame = new T.MeshStandardMaterial({ color: 0x6e767c, roughness: 0.4, metalness: 0.8 });

  // 环境贴图强度：哑光材质弱化，金属/玻璃强化
  ['stucco','stuccoWarm','stuccoGray','stone','wood','woodPlain','woodDark','roof','roofDeck',
   'concrete','slab','wallIn','wallInWarm','floorWood','floorTile','floorBath','grass','pave',
   'gravel','fabric','fabric2','fabric3','leather','rug','white','ceramic','plantA','plantB',
   'plantC','trunk','screen','pv'].forEach(function (k) {
    if (M[k]) M[k].envMapIntensity = 0.42;
  });
  M.metal.envMapIntensity = 1.5;
  M.metalLight.envMapIntensity = 1.4;
  M.pvFrame.envMapIntensity = 0.9;
  M.ceramic.envMapIntensity = 0.8;

  // 记录环境反射基准强度
  Object.keys(M).forEach(function (k) {
    if (M[k] && M[k].isMaterial) M[k].userData.baseEnv = M[k].envMapIntensity === undefined ? 1 : M[k].envMapIntensity;
  });

  M.emissive = function (hex, i) {
    return new T.MeshStandardMaterial({
      color: 0x111111, emissive: hex, emissiveIntensity: i === undefined ? 1 : i, roughness: 1
    });
  };

  HV.mat = M;
  HV.fx = { tex: tex, cv: cv, stuccoCanvas: stuccoCanvas };
})();
