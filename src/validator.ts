/* ============================================================
   validator.js — 建筑构件接缝检测（只读，不修改任何几何）
   用法：HV.Validator.run({ grid: 0.1 })  →  返回报告对象
        HV.Validator.mark(report)        →  在场景里用红框标出问题
        HV.Validator.clear()             →  清除标记
   ============================================================ */
(function () {
  const T = THREE;
  const HV = (window.HV = window.HV || {});

  const EPS = 0.002;          // 2mm 判定容差
  const STRUCT = { F1: 1, F2: 1, ROOF: 1, FACADE: 1, STAIR: 1 };
  let markGroup = null;

  function hex(c) { return c ? '#' + c.getHexString() : '#?'; }

  function isAABB(o) {
    const e = new T.Matrix4().extractRotation(o.matrixWorld).elements;
    for (let i = 0; i < 3; i++) {
      const a = [Math.abs(e[i * 4]), Math.abs(e[i * 4 + 1]), Math.abs(e[i * 4 + 2])];
      if (Math.max(a[0], a[1], a[2]) < 0.9999) return false;
    }
    return true;
  }

  function isBox(o) { return o.geometry && o.geometry.type === 'BoxGeometry'; }

  function collect() {
    const root = HV.house.root, out = [];
    if (!root) return out;
    root.updateMatrixWorld(true);
    root.traverse(function (o) {
      if (!o.isMesh || o.userData.staticBatch) return;
      let g = o, gn = '';
      while (g && g !== root) { if (STRUCT[g.name]) { gn = g.name; break; } g = g.parent; }
      if (!gn) return;
      const b = new T.Box3().setFromObject(o);
      if (!isFinite(b.min.x) || !isFinite(b.max.x)) return;
      const s = [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z];
      if (s[0] < 1e-4 && s[1] < 1e-4) return;
      if (s[1] < 1e-4 && s[2] < 1e-4) return;
      out.push({
        o: o, g: gn, hex: hex(o.material && o.material.color),
        aa: isAABB(o), bx: isBox(o), b: b, s: s,
        id: gn + ' ' + hex(o.material && o.material.color) +
            ' ' + s[0].toFixed(2) + '×' + s[1].toFixed(2) + '×' + s[2].toFixed(2) +
            ' @(' + ((b.min.x + b.max.x) / 2).toFixed(2) + ',' +
            ((b.min.y + b.max.y) / 2).toFixed(2) + ',' +
            ((b.min.z + b.max.z) / 2).toFixed(2) + ')'
      });
    });
    return out;
  }

  /* ---------- 1. 共面重叠 / 重复实体（Z-Fighting 主因） ---------- */
  function scanOverlap(list, coverFn) {
    const pairs = [], dups = [];
    const ax = ['x', 'y', 'z'];
    for (let i = 0; i < list.length; i++) {
      const A = list[i]; if (!A.aa || !A.bx) continue;
      for (let j = i + 1; j < list.length; j++) {
        const B = list[j]; if (!B.aa || !B.bx) continue;
        // 粗筛
        if (A.b.max.x < B.b.min.x - EPS || B.b.max.x < A.b.min.x - EPS) continue;
        if (A.b.max.y < B.b.min.y - EPS || B.b.max.y < A.b.min.y - EPS) continue;
        if (A.b.max.z < B.b.min.z - EPS || B.b.max.z < A.b.min.z - EPS) continue;

        const ov = [], aligned = [];
        let vol = 1, ok = true;
        for (let k = 0; k < 3; k++) {
          const a0 = A.b.min[ax[k]], a1 = A.b.max[ax[k]];
          const b0 = B.b.min[ax[k]], b1 = B.b.max[ax[k]];
          const v = Math.min(a1, b1) - Math.max(a0, b0);
          if (v <= EPS) { ok = false; break; }
          ov.push(v); vol *= v;
          aligned.push(Math.abs(a0 - b0) < EPS || Math.abs(a1 - b1) < EPS);
        }
        if (!ok || vol < 0.0008) continue;

        const area = [ov[1] * ov[2], ov[0] * ov[2], ov[0] * ov[1]];
        // 一个完全包住另一个 => 内部构件，不可见，不算接缝缺陷
        const contA = A.b.min.x <= B.b.min.x + EPS && A.b.max.x >= B.b.max.x - EPS &&
                      A.b.min.y <= B.b.min.y + EPS && A.b.max.y >= B.b.max.y - EPS &&
                      A.b.min.z <= B.b.min.z + EPS && A.b.max.z >= B.b.max.z - EPS;
        const contB = B.b.min.x <= A.b.min.x + EPS && B.b.max.x >= A.b.max.x - EPS &&
                      B.b.min.y <= A.b.min.y + EPS && B.b.max.y >= A.b.max.y - EPS &&
                      B.b.min.z <= A.b.min.z + EPS && B.b.max.z >= A.b.max.z - EPS;
        if (contA || contB) continue;
        const faces = [];
        for (let k = 0; k < 3; k++) if (aligned[k] && area[k] > 0.01) faces.push(ax[k] + '=' + (ov[k] > 0 ? (Math.abs(A.b.min[ax[k]] - B.b.min[ax[k]]) < EPS ? A.b.min[ax[k]] : A.b.max[ax[k]]) : '').toFixed(2) + '(' + area[k].toFixed(2) + '㎡)');

        const vA = A.s[0] * A.s[1] * A.s[2], vB = B.s[0] * B.s[1] * B.s[2];
        const ratio = vol / Math.max(1e-6, Math.min(vA, vB));

        if (faces.length) {
          // 取共面重叠区中心点，沿该面法线外偏 1cm，看是否仍被实体包住 → 隐藏面
          let hidden = false;
          for (let k = 0; k < 3; k++) {
            if (!aligned[k] || area[k] <= 0.01) continue;
            const p = [0, 0, 0], lo = [0, 0, 0], hi = [0, 0, 0];
            for (let m = 0; m < 3; m++) {
              lo[m] = Math.max(A.b.min[ax[m]], B.b.min[ax[m]]);
              hi[m] = Math.min(A.b.max[ax[m]], B.b.max[ax[m]]);
              p[m] = (lo[m] + hi[m]) / 2;
            }
            const up = Math.abs(A.b.max[ax[k]] - B.b.max[ax[k]]) < EPS &&
                       !(Math.abs(A.b.min[ax[k]] - B.b.min[ax[k]]) < EPS);
            p[k] = up ? hi[k] + 0.012 : lo[k] - 0.012;
            if (coverFn && coverFn(p[0], p[1], p[2])) hidden = true;
          }
          if (!hidden) {
            pairs.push({
              a: A.id, b: B.id, vol: +vol.toFixed(4),
              faces: faces.join(','), cover: +ratio.toFixed(2)
            });
          }
        } else if (ratio > 0.6) {
          dups.push({ a: A.id, b: B.id, vol: +vol.toFixed(4), cover: +ratio.toFixed(2) });
        }
      }
    }
    pairs.sort(function (p, q) { return q.vol - p.vol; });
    dups.sort(function (p, q) { return q.vol - p.vol; });
    return { coplanarOverlap: pairs.slice(0, 40), duplicateSolid: dups.slice(0, 20), count: pairs.length, dupCount: dups.length };
  }

  /* ---------- 2. 点覆盖（用于找"洞"） ---------- */
  function makeSolid(list) {
    const arr = list.filter(function (m) { return m.aa && m.s[0] > 1e-3 && m.s[1] > 1e-3 && m.s[2] > 1e-3; });
    return function (x, y, z) {
      for (let i = 0; i < arr.length; i++) {
        const b = arr[i].b;
        if (x > b.min.x - 0.002 && x < b.max.x + 0.002 &&
            y > b.min.y - 0.002 && y < b.max.y + 0.002 &&
            z > b.min.z - 0.002 && z < b.max.z + 0.002) return true;
      }
      return false;
    };
  }

  // 把布尔网格聚成矩形块
  function components(grid, nx, ny, ox, oy, dx, dy, plane) {
    const seen = new Uint8Array(nx * ny), out = [];
    for (let iy = 0; iy < ny; iy++) {
      for (let ix = 0; ix < nx; ix++) {
        const idx = iy * nx + ix;
        if (!grid[idx] || seen[idx]) continue;
        const st = [idx], cells = [];
        seen[idx] = 1;
        while (st.length) {
          const c = st.pop(); cells.push(c);
          const cx = c % nx, cy = (c - cx) / nx;
          const nb = [[cx - 1, cy], [cx + 1, cy], [cx, cy - 1], [cx, cy + 1]];
          for (let k = 0; k < 4; k++) {
            const nx2 = nb[k][0], ny2 = nb[k][1];
            if (nx2 < 0 || ny2 < 0 || nx2 >= nx || ny2 >= ny) continue;
            const n = ny2 * nx + nx2;
            if (grid[n] && !seen[n]) { seen[n] = 1; st.push(n); }
          }
        }
        let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
        for (let k = 0; k < cells.length; k++) {
          const cx = cells[k] % nx, cy = (cells[k] - cx) / nx;
          x0 = Math.min(x0, cx); x1 = Math.max(x1, cx);
          y0 = Math.min(y0, cy); y1 = Math.max(y1, cy);
        }
        const w = (x1 - x0 + 1) * dx, h = (y1 - y0 + 1) * dy;
        const bbA = w * h;
        out.push({
          area: +(cells.length * dx * dy).toFixed(3),
          fill: +(cells.length * dx * dy / Math.max(1e-6, bbA)).toFixed(2),
          rect: [ +(ox + x0 * dx).toFixed(2), +(ox + (x1 + 1) * dx).toFixed(2),
                  +(oy + y0 * dy).toFixed(2), +(oy + (y1 + 1) * dy).toFixed(2) ],
          box: w + '×' + h + (plane || ''), cells: cells.length
        });
      }
    }
    out.sort(function (a, b) { return b.area - a.area; });
    return out;
  }

  /* ---------- 3. 四立面覆盖扫描（找外墙洞/缝） ---------- */
  function scanFacades(cover, g) {
    const res = {};
    const defs = [
      { name: '正面(z=4.5)', plane: 'z', at: 4.55, x0: -6.15, x1: 6.15, y0: 0.05, y1: 6.95 },
      { name: '背面(z=-4.5)', plane: 'z', at: -4.55, x0: -6.15, x1: 6.15, y0: 0.05, y1: 6.95 },
      { name: '左侧(x=-6)', plane: 'x', at: -6.04, z0: -4.6, z1: 4.95, y0: 0.05, y1: 6.95 },
      { name: '右侧(x=6)', plane: 'x', at: 6.04, z0: -4.6, z1: 4.95, y0: 0.05, y1: 6.95 }
    ];
    defs.forEach(function (d) {
      const nx = Math.round((d.x1 !== undefined ? d.x1 - d.x0 : d.z1 - d.z0) / g) + 1;
      const ny = Math.round((d.y1 - d.y0) / g) + 1;
      const grid = new Uint8Array(nx * ny);
      for (let iy = 0; iy < ny; iy++) {
        for (let ix = 0; ix < nx; ix++) {
          const u = (d.x1 !== undefined ? d.x0 : d.z0) + ix * g;
          const y = d.y0 + iy * g;
          const hit = d.plane === 'z' ? cover(u, y, d.at) : cover(d.at, y, u);
          grid[iy * nx + ix] = hit ? 0 : 1;
        }
      }
      res[d.name] = components(grid, nx, ny,
        d.x1 !== undefined ? d.x0 : d.z0, d.y0, g, g, ' m');
    });
    return res;
  }

  /* ---------- 4. 角部 / 楼层 / 屋面交接 ---------- */
  function scanJoints(cover) {
    const out = { corners: [], floor2: [], roof: [] };
    // 四个外墙角：在墙厚范围内取 2cm 网格，看是否被实体填满
    const cs = [[-6, 4.5], [6, 4.5], [-6, -4.5], [6, -4.5]];
    const hs = [0.3, 1.2, 2.2, 3.1, 4.5, 6.0, 6.9];
    cs.forEach(function (c) {
      const bad = [];
      hs.forEach(function (y) {
        let miss = 0, tot = 0;
        for (let dx = -0.09; dx <= 0.09; dx += 0.02) {
          for (let dz = -0.09; dz <= 0.09; dz += 0.02) {
            tot++;
            if (!cover(c[0] + dx, y, c[1] + dz)) miss++;
          }
        }
        if (miss) bad.push({ y: y, miss: miss, tot: tot });
      });
      if (bad.length) out.corners.push({ at: '(' + c[0] + ',' + c[1] + ')', bad: bad });
    });
    // 二层楼板边（沿外墙内皮一圈，采样在楼板厚度中）
    const y2 = 3.5, edge = [];
    for (let x = -5.9; x <= 5.9; x += 0.1) {
      if (!cover(x, y2, 4.44)) edge.push([+x.toFixed(2), 4.44]);
      if (!cover(x, y2, -4.42)) edge.push([+x.toFixed(2), -4.42]);
    }
    for (let z = -4.4; z <= 4.4; z += 0.1) {
      if (!cover(-5.92, y2, z)) edge.push([-5.92, +z.toFixed(2)]);
      if (!cover(5.92, y2, z)) edge.push([5.92, +z.toFixed(2)]);
    }
    out.floor2 = edge;
    // 屋面与二层墙顶（y=7.02 一圈）
    const rj = [];
    for (let x = -5.9; x <= 5.9; x += 0.15) {
      if (!cover(x, 7.02, 4.30)) rj.push([+x.toFixed(2), 4.30]);
      if (!cover(x, 7.02, -4.30)) rj.push([+x.toFixed(2), -4.30]);
    }
    out.roof = rj;
    return out;
  }

  /* ---------- 5. 几何健壮性（法线 / 退化三角形） ---------- */
  function scanGeo(list) {
    const bad = { inverted: 0, degenerate: 0, noNormal: 0, nan: 0, items: [] };
    const seen = new Set();
    list.forEach(function (m) {
      const geo = m.o.geometry;
      if (!geo || seen.has(geo.uuid)) return;
      seen.add(geo.uuid);
      const pos = geo.attributes.position, nor = geo.attributes.normal;
      if (!pos) return;
      if (!nor) bad.noNormal++;
      const idx = geo.index;
      const tri = idx ? idx.count / 3 : pos.count / 3;
      let inv = 0, deg = 0, nan = 0;
      for (let t = 0; t < tri; t++) {
        const a = idx ? idx.getX(t * 3) : t * 3;
        const b = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
        const c = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
        const ax = pos.getX(a), ay = pos.getY(a), az = pos.getZ(a);
        const bx = pos.getX(b), by = pos.getY(b), bz = pos.getZ(b);
        const cx = pos.getX(c), cy = pos.getY(c), cz = pos.getZ(c);
        if ([ax, ay, az, bx, by, bz, cx, cy, cz].some(function (v) { return !isFinite(v); })) { nan++; continue; }
        const ux = bx - ax, uy = by - ay, uz = bz - az;
        const vx = cx - ax, vy = cy - ay, vz = cz - az;
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const len = Math.hypot(nx, ny, nz);
        if (len < 1e-9) { deg++; continue; }
        if (nor) {
          const sxn = nor.getX(a) + nor.getX(b) + nor.getX(c);
          const syn = nor.getY(a) + nor.getY(b) + nor.getY(c);
          const szn = nor.getZ(a) + nor.getZ(b) + nor.getZ(c);
          if (nx * sxn + ny * syn + nz * szn < 0) inv++;
        }
      }
      if (inv + deg + nan > 0) {
        bad.inverted += inv; bad.degenerate += deg; bad.nan += nan;
        if (bad.items.length < 25) {
          bad.items.push({ id: m.id, inv: inv, deg: deg, nan: nan, tris: tri });
        }
      }
    });
    return bad;
  }

  /* ---------- 6. 阴影设置（假裂缝来源之一） ---------- */
  function scanShadow() {
    const r = HV.app && HV.app.renderer, sun = HV.app && HV.app.sun;
    if (!r || !sun) return null;
    const cam = sun.shadow.camera;
    const w = cam.right - cam.left, h = cam.top - cam.bottom;
    const dx = w / sun.shadow.mapSize.x, dy = h / sun.shadow.mapSize.y;
    return {
      mapSize: sun.shadow.mapSize.x,
      cover: w.toFixed(2) + ' × ' + h.toFixed(2) + ' m',
      texel: (dx * 1000).toFixed(2) + ' × ' + (dy * 1000).toFixed(2) + ' mm',
      bias: sun.shadow.bias,
      normalBias: sun.shadow.normalBias,
      type: r.shadowMap.type,
      note: (function () {
        const k = sun.shadow.normalBias / Math.max(dx, dy);
        if (k > 2.5) return 'normalBias ≈ ' + k.toFixed(1) + ' texel，偏大：墙脚容易漏光/漂移';
        if (k < 0.4) return 'normalBias ≈ ' + k.toFixed(1) + ' texel，偏小：浅角度易出 shadow acne';
        return 'normalBias ≈ ' + k.toFixed(1) + ' texel，在合理范围';
      })()
    };
  }

  /* ---------- 主入口 ---------- */
  function run(opts) {
    opts = opts || {};
    const g = opts.grid || 0.1;
    const t0 = performance.now();
    const list = collect();
    const cover = makeSolid(list);
    const report = { ms: 0,
      meta: {
        meshes: list.length, grid: g,
        bounds: (function () {
          let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
          list.forEach(function (m) {
            x0 = Math.min(x0, m.b.min.x); x1 = Math.max(x1, m.b.max.x);
            z0 = Math.min(z0, m.b.min.z); z1 = Math.max(z1, m.b.max.z);
          });
          return { x: [+x0.toFixed(2), +x1.toFixed(2)], z: [+z0.toFixed(2), +z1.toFixed(2)] };
        })()
      },
      overlap: scanOverlap(list, cover),
      facades: scanFacades(cover, g),
      joints: scanJoints(cover),
      geo: scanGeo(list),
      shadow: scanShadow()
    };
    report.ms = Math.round(performance.now() - t0);
    return report;
  }

  function mark(report) {
    clear();
    const T2 = THREE;
    markGroup = new T2.Group();
    markGroup.name = 'VALIDATOR';
    (HV.app ? HV.app.scene : HV.house.root).add(markGroup);
    const mat = new T2.MeshBasicMaterial({ color: 0xff2d55, wireframe: true, depthTest: false, transparent: true, opacity: 0.9 });
    const dot = new T2.MeshBasicMaterial({ color: 0xff2d55, depthTest: false });
    function addBox(x0, x1, y0, y1, z0, z1) {
      const b = new T2.Mesh(new T2.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat);
      b.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      b.renderOrder = 999;
      markGroup.add(b);
    }
    const f = report.facades;
    Object.keys(f).forEach(function (k) {
      f[k].forEach(function (c) {
        if (c.area < 0.08) return;
        if (k.indexOf('正面') === 0) addBox(c.rect[0], c.rect[1], c.rect[2], c.rect[3], 4.50, 4.60);
        if (k.indexOf('背面') === 0) addBox(c.rect[0], c.rect[1], c.rect[2], c.rect[3], -4.60, -4.50);
        if (k.indexOf('左侧') === 0) addBox(-6.10, -6.00, c.rect[2], c.rect[3], c.rect[0], c.rect[1]);
        if (k.indexOf('右侧') === 0) addBox(6.00, 6.10, c.rect[2], c.rect[3], c.rect[0], c.rect[1]);
      });
    });
    return markGroup;
  }

  function clear() {
    if (markGroup && markGroup.parent) markGroup.parent.remove(markGroup);
    markGroup = null;
  }

  HV.Validator = {
    run: run, mark: mark, clear: clear,
    collect: collect,
    summary: function (r) {
      const s = {
        结构构件: r.meta.meshes,
        共面重叠: r.overlap.count,
        重复实体: r.overlap.dupCount,
        法线反向三角: r.geo.inverted,
        退化三角: r.geo.degenerate,
        二层板边缺口点: r.joints.floor2.length,
        屋面交接缺口点: r.joints.roof.length,
        角部缺陷: r.joints.corners.length,
        耗时ms: r.ms
      };
      Object.keys(r.facades).forEach(function (k) { s[k + ' 空洞块'] = r.facades[k].length; });
      return s;
    }
  };
})();
