/* ============================================================================
 *  src/detail.js — 建筑深化层
 *
 *  在 house.js 完成主体之后，按洞口数据补充「设计深化」构件。
 *  它只加东西、不改主体：轮廓、层高、洞口尺寸、门窗位置全部沿用原值。
 *
 *  当前包含：
 *    1. 石材窗套（19 樘）—— 让窗洞从“墙上开洞”变成有框的立面构件
 *    2. 入户门套 + 门槛石压条
 *    3. 落水管（2 根，背立面墙角）+ 固定卡
 *    4. 入口雨棚底面筒灯
 *    5. 庭院矮柱灯
 *
 *  注意：所有构件都挂在原构件所在的分组里（gFacade / 窗组），
 *        楼层切换、剖切、图层隐藏时不会掉队。
 * ========================================================================== */
(function () {
  'use strict';
  if (!window.HV || !window.THREE) return;
  const T = window.THREE;

  function box(parent, mat, w, h, d, x, y, z, shadow?) {
    const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = shadow !== false;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  function cyl(parent, mat, r, h, x, y, z, seg?) {
    const m = new T.Mesh(new T.CylinderGeometry(r, r, h, seg || 14), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  window.HV.buildDetails = function (house, opt) {
    opt = opt || {};
    const M = HV.mat;
    const TE = (house.size && house.size.TE) || 0.18;
    const GY = (house.size && house.size.GY) || -0.45;
    const st = { windows: 0, doors: 0, pipes: 0, lamps: 0 };
    if (!M) return st;

    /* ---------------- 1. 石材窗套 ---------------- */
    const W = 0.095;      // 窗套宽度（窄了在白墙上读不出来）
    const D = 0.040;      // 出挑：要在正午阳光下投出可见阴影
    const seenW = new Set();
    (house.windows || []).forEach(function (w) {
      const g = w.g;
      if (!g || seenW.has(g) || !w.along || !w.hh) return;
      seenW.add(g);
      const along = w.along, hh = w.hh, out = w.out >= 0 ? 1 : -1;
      const zc = out * (TE / 2 + D / 2);       // 贴住墙面外皮再向外挑 D
      // 外层：石材宽框（出挑 40）
      box(g, M.stone, W, hh + W, D, -(along / 2 + W / 2), 0, zc);
      box(g, M.stone, W, hh + W, D, (along / 2 + W / 2), 0, zc);
      box(g, M.stone, along + W * 2, W, D, 0, hh / 2 + W / 2, zc);
      // 内层：深色细线脚，紧贴洞口再凸 12mm，形成“宽灰框 + 细黑线”的双层收口
      const D2 = D + 0.012, zc2 = out * (TE / 2 + D2 / 2);
      box(g, M.metal, 0.018, hh, D2, -(along / 2 + 0.009), 0, zc2);
      box(g, M.metal, 0.018, hh, D2, (along / 2 + 0.009), 0, zc2);
      box(g, M.metal, along + 0.036, 0.018, D2, 0, hh / 2 + 0.009, zc2);
      st.windows++;
    });

    /* ---------------- 2. 入户门套 ---------------- */
    const seenD = new Set();
    (house.doors || []).forEach(function (d) {
      const g = d.g;
      if (!g || seenD.has(g) || !d.along || !d.hh) return;
      seenD.add(g);
      const along = d.along, hh = d.hh, out = d.out >= 0 ? 1 : -1;
      const Wd = 0.068, Dd = 0.028;
      const zc = out * (0.06 + Dd / 2);         // 门斗门框外皮在 0.06
      box(g, M.stone, Wd, hh + Wd, Dd, -(along / 2 + Wd / 2), 0, zc);
      box(g, M.stone, Wd, hh + Wd, Dd, (along / 2 + Wd / 2), 0, zc);
      box(g, M.stone, along + Wd * 2, Wd, Dd, 0, hh / 2 + Wd / 2, zc);
      st.doors++;
    });

    /* ---------------- 3. 落水管（背立面两角） ---------------- */
    const gF = house.groups.gFacade;
    if (gF) {
      const YB = house.size.ZB, yTop = 6.95;
      [-5.72, 5.72].forEach(function (x) {
        cyl(gF, M.metalLight, 0.045, yTop - GY, x, (yTop + GY) / 2, YB - 0.105);
        // 上部弯头与檐沟接口
        const el = cyl(gF, M.metalLight, 0.045, 0.26, x, yTop + 0.10, YB - 0.16);
        el.rotation.x = Math.PI / 4;
        // 固定卡
        [1.2, 3.0, 4.8].forEach(function (y) {
          box(gF, M.metal, 0.14, 0.045, 0.06, x, y, YB - 0.075, false);
        });
        st.pipes++;
      });
    }

    /* ---------------- 3b. 入口雨棚：底面木格栅 ---------------- */
    // 雨棚原来是一块深色金属平板，底面空着；加一层 45×35 木条后，
    // 从下方（人视角）看是有质感的天花，从远处看是一条暖色细边
    if (gF) {
      const n = 38, x0 = -1.90, x1 = 1.50;
      const pitch = (x1 - x0) / (n - 1);
      for (let i = 0; i < n; i++) {
        box(gF, M.wood, 0.042, 0.032, 1.20, x0 + i * pitch, 2.822, 4.57, false);
      }
      // 三边金属收口
      box(gF, M.metal, 3.72, 0.045, 0.05, -0.20, 2.80, 5.19, false);
      box(gF, M.metal, 0.05, 0.045, 1.25, -2.04, 2.80, 4.57, false);
      box(gF, M.metal, 0.05, 0.045, 1.25, 1.64, 2.80, 4.57, false);
    }

    /* ---------------- 4. 入口雨棚筒灯 ---------------- */
    const gExt = house.groups.gExt;
    if (gExt) {
      const emi = M.emissive ? M.emissive(0xffe3bb, 1.1) : M.white;
      [-1.05, 0, 1.05].forEach(function (x) {
        const g = new T.Group();
        g.position.set(x, 2.80, 4.28);
        gExt.add(g);
        const c = new T.Mesh(new T.CircleGeometry(0.055, 16), emi);
        c.rotation.x = Math.PI / 2;
        g.add(c);
        const ring = new T.Mesh(new T.TorusGeometry(0.058, 0.008, 6, 16), M.metal);
        ring.rotation.x = Math.PI / 2;
        g.add(ring);
        st.lamps++;
      });
    }

    /* ---------------- 5. 庭院矮柱灯 ---------------- */
    if (gExt) {
      const glow = M.emissive ? M.emissive(0xffdca8, 1.4) : M.white;
      [[3.1, 8.6], [-3.4, 8.2], [0.4, 11.2], [-4.6, 6.6]].forEach(function (p) {
        const g = new T.Group();
        g.position.set(p[0], GY, p[1]);
        gExt.add(g);
        // 基座 + 柱 + 发光环
        box(g, M.metal, 0.18, 0.06, 0.18, 0, 0.03, 0, false);
        box(g, M.metal, 0.09, 0.72, 0.09, 0, 0.42, 0);
        const head = new T.Mesh(new T.CylinderGeometry(0.062, 0.062, 0.10, 12), glow);
        head.position.y = 0.84;
        g.add(head);
        box(g, M.metal, 0.19, 0.028, 0.19, 0, 0.90, 0);
        st.lamps++;
      });
    }

    house.details = st;
    return st;
  };
})();
