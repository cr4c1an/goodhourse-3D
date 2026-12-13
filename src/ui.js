/* ============================================================
   ui.js  —  界面、图表、选择与提示
   ============================================================ */
(function () {
  const T = THREE;
  const HV = (window.HV = window.HV || {});
  const UI = (HV.ui = {});

  const panelBody = document.getElementById('panelBody');
  const dock = document.getElementById('dock');
  const toastEl = document.getElementById('toast');
  let tipEl = null;
  let current = 'overview';

  /* ---------------- 基础 ---------------- */
  UI.toast = function (msg, ms) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(UI._tt);
    UI._tt = setTimeout(function () { toastEl.classList.remove('show'); }, ms || 2400);
  };

  UI.showTip = function (text, x, y) {
    if (!tipEl) {
      tipEl = document.createElement('div');
      tipEl.className = 'lbl';
      tipEl.style.cssText = 'position:fixed;z-index:50;pointer-events:none;opacity:.96;border-color:rgba(210,171,108,.5);color:#f0e0c2';
      document.body.appendChild(tipEl);
    }
    tipEl.textContent = text;
    tipEl.style.opacity = 1;
    UI.moveTip(x, y);
  };
  UI.moveTip = function (x, y) {
    if (!tipEl) return;
    tipEl.style.left = (x + 14) + 'px';
    tipEl.style.top = (y + 16) + 'px';
    tipEl.style.transform = 'none';
  };
  UI.hideTip = function () { if (tipEl) tipEl.style.opacity = 0; };

  /* ---------------- 图表 ---------------- */
  function prep(cv) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = cv.clientWidth || 300;
    const h = parseInt(cv.dataset.h || '72', 10);
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    cv.style.height = h + 'px';
    const x = cv.getContext('2d');
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, w, h);
    return { x: x, w: w, h: h };
  }

  function lineChart(cv, series, opt) {
    opt = opt || {};
    const c = prep(cv), x = c.x, w = c.w, h = c.h;
    const pad = 4;
    let mn = 1e9, mx = -1e9;
    series.forEach(function (s) {
      s.data.forEach(function (v) { if (v < mn) mn = v; if (v > mx) mx = v; });
    });
    if (mn === mx) { mn -= 1; mx += 1; }
    const r = (mx - mn) * 0.16;
    mn -= r; mx += r;
    const n = series[0].data.length;
    const X = function (i) { return pad + (w - pad * 2) * (i / (n - 1)); };
    const Y = function (v) { return h - pad - (h - pad * 2) * ((v - mn) / (mx - mn)); };

    // 网格
    x.strokeStyle = 'rgba(255,255,255,.055)';
    x.lineWidth = 1;
    for (let i = 0; i <= 2; i++) {
      const yy = pad + (h - pad * 2) * (i / 2);
      x.beginPath(); x.moveTo(0, yy); x.lineTo(w, yy); x.stroke();
    }

    if (typeof opt.marker === 'number') {
      const mxx = pad + (w - pad * 2) * Math.max(0, Math.min(1, opt.marker));
      x.save();
      x.setLineDash([3, 3]);
      x.strokeStyle = 'rgba(255,255,255,.35)';
      x.beginPath(); x.moveTo(mxx, 0); x.lineTo(mxx, h); x.stroke();
      x.restore();
    }

    series.forEach(function (s) {
      const col = s.color || '#d2ab6c';
      if (s.fill !== false) {
        const g = x.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, col + '4d');
        g.addColorStop(1, col + '00');
        x.beginPath();
        x.moveTo(X(0), Y(s.data[0]));
        for (let i = 1; i < n; i++) {
          const x0 = X(i - 1), y0 = Y(s.data[i - 1]), x1 = X(i), y1 = Y(s.data[i]);
          const mxp = (x0 + x1) / 2;
          x.bezierCurveTo(mxp, y0, mxp, y1, x1, y1);
        }
        x.lineTo(X(n - 1), h);
        x.lineTo(X(0), h);
        x.closePath();
        x.fillStyle = g; x.fill();
      }
      x.beginPath();
      x.moveTo(X(0), Y(s.data[0]));
      for (let i = 1; i < n; i++) {
        const x0 = X(i - 1), y0 = Y(s.data[i - 1]), x1 = X(i), y1 = Y(s.data[i]);
        const mxp = (x0 + x1) / 2;
        x.bezierCurveTo(mxp, y0, mxp, y1, x1, y1);
      }
      x.strokeStyle = col;
      x.lineWidth = s.width || 1.6;
      x.lineJoin = 'round';
      x.stroke();
      // 末端点
      const lx = X(n - 1), ly = Y(s.data[n - 1]);
      x.beginPath(); x.arc(lx, ly, 2.4, 0, Math.PI * 2);
      x.fillStyle = col; x.fill();
      x.beginPath(); x.arc(lx, ly, 5, 0, Math.PI * 2);
      x.fillStyle = col + '33'; x.fill();
    });
  }

  function barChart(cv, values, colors) {
    const c = prep(cv), x = c.x, w = c.w, h = c.h;
    const n = values.length;
    const mx = Math.max.apply(null, values) || 1;
    const gap = 6;
    const bw = (w - gap * (n - 1)) / n;
    for (let i = 0; i < n; i++) {
      const bh = Math.max(2, (values[i] / mx) * (h - 14));
      const bx = i * (bw + gap);
      const g = x.createLinearGradient(0, h - bh, 0, h);
      const col = (colors && colors[i]) || '#d2ab6c';
      g.addColorStop(0, col);
      g.addColorStop(1, col + '33');
      x.fillStyle = g;
      const r = Math.min(3, bw / 2);
      x.beginPath();
      x.moveTo(bx, h);
      x.lineTo(bx, h - bh + r);
      x.quadraticCurveTo(bx, h - bh, bx + r, h - bh);
      x.lineTo(bx + bw - r, h - bh);
      x.quadraticCurveTo(bx + bw, h - bh, bx + bw, h - bh + r);
      x.lineTo(bx + bw, h);
      x.closePath();
      x.fill();
    }
  }

  function gauge(cv, value, max, unit, color) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const size = parseInt(cv.dataset.h || '86', 10);
    const w = cv.clientWidth || 100;
    cv.width = Math.round(w * dpr); cv.height = Math.round(size * dpr);
    cv.style.height = size + 'px';
    const x = cv.getContext('2d');
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, w, size);
    const cx = w / 2, cy = size * 0.78, r = Math.min(w * 0.38, size * 0.66);
    const a0 = Math.PI * 1.0, a1 = Math.PI * 2.0;
    x.lineCap = 'round';
    x.lineWidth = 5;
    x.strokeStyle = 'rgba(255,255,255,.08)';
    x.beginPath(); x.arc(cx, cy, r, a0, a1); x.stroke();
    const k = Math.max(0.001, Math.min(1, value / max));
    const g = x.createLinearGradient(cx - r, 0, cx + r, 0);
    g.addColorStop(0, color); g.addColorStop(1, color + 'cc');
    x.strokeStyle = g;
    x.beginPath(); x.arc(cx, cy, r, a0, a0 + (a1 - a0) * k); x.stroke();
    x.fillStyle = '#e9e7e2';
    x.font = '600 15px -apple-system,Segoe UI,sans-serif';
    x.textAlign = 'center';
    x.fillText(value.toFixed(0), cx, cy - 3);
    x.fillStyle = 'rgba(255,255,255,.35)';
    x.font = '400 8.5px -apple-system,Segoe UI,sans-serif';
    x.fillText(unit, cx, cy + 9);
  }

  UI.lineChart = lineChart;
  UI.barChart = barChart;
  UI.gauge = gauge;

  /* ---------------- 选择高亮 ---------------- */
  let ring = null, beam = null;
  function ensureHi() {
    if (ring) return;
    const g = new T.Group();
    ring = new T.Mesh(new T.RingGeometry(0.3, 0.44, 40), new T.MeshBasicMaterial({ color: 0xd2ab6c, transparent: true, opacity: 0.9, side: T.DoubleSide, depthWrite: false, depthTest: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.renderOrder = 20;
    g.add(ring);
    beam = new T.Mesh(new T.CylinderGeometry(0.012, 0.012, 1.2, 6, 1, true), new T.MeshBasicMaterial({ color: 0xd2ab6c, transparent: true, opacity: 0.35, depthWrite: false, depthTest: false }));
    beam.position.y = 0.6;
    beam.renderOrder = 20;
    g.add(beam);
    g.visible = false;
    HV._hi = g;
    if (HV.app) HV.app.scene.add(g);
  }

  let selected = null;
  HV.select = function (obj, data) {
    ensureHi();
    selected = obj && data ? { obj: obj, data: data } : null;
    HV._hi.visible = !!selected;
    if (selected) {
      const p = new T.Vector3();
      selected.obj.getWorldPosition(p);
      HV._hi.position.copy(p);
      HV._hi.userData.y0 = p.y;
    }
    UI.renderPanel(true);
    if (selected && data.focus) {
      // 视角靠近
      const p = new T.Vector3();
      selected.obj.getWorldPosition(p);
      HV.flyTo([p.x + 5.5, p.y + 3.6, p.z + 6.5], [p.x, p.y, p.z], 1.0);
    }
  };

  UI.clearHiddenSelection = function () {
    for (let o = selected && selected.obj; o; o = o.parent) {
      if (!o.visible) return HV.select(null);
    }
  };

  UI.pulse = function (t) {
    if (!ring || !HV._hi.visible) return;
    const s = 1 + Math.sin(t * 4) * 0.1;
    ring.scale.setScalar(s);
    ring.material.opacity = 0.55 + Math.sin(t * 4) * 0.3;
  };

  /* ---------------- 面板内容 ---------------- */
  const STATUS = { ok: '正常', warn: '预警', bad: '故障' };

  function head(eyebrow, title, desc) {
    return '<div class="p-head"><div><div class="p-eyebrow">' + eyebrow + '</div><h2 class="p-title">' + title + '</h2>' +
      (desc ? '<p class="p-desc">' + desc + '</p>' : '') + '</div></div>';
  }

  function selCard() {
    if (!selected) return '';
    const d = selected.data;
    return '<div class="sel">' +
      '<button class="x" onclick="HV.select(null)">×</button>' +
      '<div class="k">已选构件 · ' + (d.loc || '') + '</div>' +
      '<h4>' + d.name + '</h4>' +
      '<dl class="meta">' +
      '<dt>运行状态</dt><dd><span class="st ' + (d.status || 'ok') + '">' + (STATUS[d.status || 'ok']) + '</span></dd>' +
      '<dt>功能作用</dt><dd>' + d.fn + '</dd>' +
      '<dt>维护要点</dt><dd>' + d.maint + '</dd>' +
      '</dl></div>';
  }

  function roomList(rooms) {
    let h = '<div class="list">';
    rooms.forEach(function (r) {
      h += '<div class="row"><div class="ico">' + r.icon + '</div><div class="tt"><b>' + r.n + '</b><small>' + r.s + '</small></div>' +
        '<span class="st ' + (r.st || 'ok') + '">' + r.a + '㎡</span></div>';
    });
    return h + '</div>';
  }

  const ICON = {
    sofa: '<svg viewBox="0 0 24 24"><path d="M4 12V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4"/><path d="M3 12h18v6H3z"/><path d="M6 18v2M18 18v2"/></svg>',
    bed: '<svg viewBox="0 0 24 24"><path d="M3 18V7M3 12h18v6M21 18v-4"/><path d="M7 12V9h5v3"/></svg>',
    cook: '<svg viewBox="0 0 24 24"><path d="M5 4v6a2 2 0 0 0 4 0V4M7 12v8"/><path d="M15 4c-1.5 1-2 3-2 5h5c0-2-.5-4-3-5zM15 9v11"/></svg>',
    bath: '<svg viewBox="0 0 24 24"><path d="M4 12h16v3a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4v-3z"/><path d="M7 12V6a2 2 0 0 1 3.5-1.3"/><path d="M7 21l-1 1M18 21l1 1"/></svg>',
    desk: '<svg viewBox="0 0 24 24"><path d="M3 8h18M5 8v11M19 8v11"/><path d="M9 8V6h6v2"/></svg>',
    stairs: '<svg viewBox="0 0 24 24"><path d="M3 20h4v-4h4v-4h4V8h4V4"/></svg>',
    bal: '<svg viewBox="0 0 24 24"><path d="M4 12h16M6 12v8M18 12v8M4 20h16"/><path d="M8 12V6M16 12V6"/></svg>'
  };

  function viewOverview() {
    const h = [];
    h.push(head('PROJECT OVERVIEW', '现代简约住宅', '两层独栋住宅，以简洁体块、浅米白涂料与灰色石材构成现代简约的立面语言。'));
    h.push('<div class="kpis">' +
      '<div class="kpi"><b>216<i>㎡</i></b><span>建筑面积</span></div>' +
      '<div class="kpi"><b>108<i>㎡</i></b><span>单层面积</span></div>' +
      '<div class="kpi"><b>7.2<i>m</i></b><span>檐口高度</span></div></div>');

    h.push('<div class="sec"><div class="sec-h"><h3>空间构成</h3><span class="val">12.0 × 9.0 m</span></div>');
    h.push(roomList([
      { icon: ICON.sofa, n: '一层 · 客厅 / 餐厅', s: '开敞式布局，南向落地玻璃', a: '47.8' },
      { icon: ICON.cook, n: '一层 · 厨房', s: 'L 型操作台，直通餐厅', a: '12.4' },
      { icon: ICON.bed, n: '一层 · 卧室', s: '适老卧室，临近卫生间', a: '15.6' },
      { icon: ICON.bath, n: '一层 · 卫生间', s: '干湿分离，无障碍设计', a: '8.1' },
      { icon: ICON.desk, n: '二层 · 书房 / 次卧', s: '北向书房，南向次卧', a: '27.0' },
      { icon: ICON.bed, n: '二层 · 主卧套房', s: '独立卫浴 + 南向阳台', a: '32.8' },
      { icon: ICON.stairs, n: '二层 · 客厅上空', s: '通高 7.0m，视线通透', a: '12.6' },
      { icon: ICON.bal, n: '二层 · 阳台', s: '玻璃栏板，进深 1.2m', a: '5.0' }
    ]));
    h.push('</div>');

    h.push('<div class="sec"><div class="sec-h"><h3>设计参数</h3></div>' +
      '<div class="chart-box" style="padding:10px 12px">' +
      '<div style="display:grid;grid-template-columns:74px 1fr;gap:5px 10px;font-size:11px">' +
      '<span style="color:var(--dim)">横向轴网</span><span>3600 + 4200 + 4200 = 12000</span>' +
      '<span style="color:var(--dim)">纵向轴网</span><span>4500 + 4500 = 9000</span>' +
      '<span style="color:var(--dim)">层高</span><span>3600 / 3600（两层）</span>' +
      '<span style="color:var(--dim)">屋面</span><span>平屋面，挑檐 600mm</span>' +
      '<span style="color:var(--dim)">结构</span><span>框架结构，外墙 180mm</span>' +
      '</div></div></div>');

    h.push('<div class="sec"><div class="sec-h"><h3>材质配置</h3></div>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">' +
      swatch('#efe7d9', '外墙面涂料', '浅米白') +
      swatch('#8d8d88', '石材', '灰色天然石材') +
      swatch('#a9793f', '木饰面', '浅木色格栅') +
      swatch('#2c3035', '金属窗框', '深灰色氟碳喷涂') +
      '</div></div>');

    h.push('<div class="sec"><div class="sec-h"><h3>设计说明</h3></div>' +
      '<div style="font-size:11px;color:var(--muted);line-height:1.85">' +
      '① 采用现代简约风格，体块错落、层次丰富；<br>' +
      '② 二层局部外挑 350mm，形成立面阴影层次；<br>' +
      '③ 南向大面积玻璃，提升通透感与自然采光；<br>' +
      '④ 石材基座 + 浅色涂料 + 木格栅，质感对比强烈。' +
      '</div></div>');
    return h.join('');
  }
  function swatch(col, name, sub) {
    return '<div style="display:flex;gap:8px;align-items:center;padding:6px 7px;border:1px solid var(--line);border-radius:9px;background:rgba(255,255,255,.02)">' +
      '<i style="width:16px;height:16px;border-radius:4px;background:' + col + ';box-shadow:inset 0 0 0 1px rgba(255,255,255,.14)"></i>' +
      '<div><div style="font-size:10.5px;color:#cfd6dd">' + name + '</div><div style="font-size:9px;color:var(--dim)">' + sub + '</div></div></div>';
  }

  function viewSafety() {
    const S = HV.themes.safety;
    const h = [];
    h.push(head('SAFETY & DURABILITY', '安全耐久', '构件状态实时映射，一键触发火灾 / 燃气 / 故障演练，动态推演疏散路径。'));
    h.push('<div class="kpis">' +
      '<div class="kpi"><b data-v="onl">12</b><span>在线设备</span></div>' +
      '<div class="kpi"><b data-v="risk">0</b><span>异常点位</span></div>' +
      '<div class="kpi"><b data-v="evac">48<i>s</i></b><span>疏散用时</span></div></div>');

    h.push('<div class="sec"><div class="sec-h"><h3>构件状态</h3><span class="val">点击定位</span></div><div class="list">');
    HV.house.comps.forEach(function (c, i) {
      const d = c.data;
      const st = d.status || 'ok';
      h.push('<div class="row" onclick="HV.ui.focusComp(' + i + ')">' +
        '<div class="ico" style="color:' + (st === 'bad' ? 'var(--bad)' : st === 'warn' ? 'var(--warn)' : 'var(--ok)') + '">' + iconFor(d.type) + '</div>' +
        '<div class="tt"><b>' + d.name + '</b><small>' + (d.loc || '') + '</small></div>' +
        '<span class="st ' + st + '">' + STATUS[st] + '</span></div>');
    });
    h.push('</div></div>');

    h.push('<div class="sec"><div class="sec-h"><h3>应急演练</h3><span class="val">' + (S.scene ? S.sceneName : '未启动') + '</span></div>' +
      '<div class="btns">' +
      '<button class="btn ' + (S.scene === 'fire' ? 'danger on' : '') + '" onclick="HV.themes.safety.run(\'fire\')">火灾疏散</button>' +
      '<button class="btn ' + (S.scene === 'gas' ? 'danger on' : '') + '" onclick="HV.themes.safety.run(\'gas\')">燃气泄漏</button>' +
      '<button class="btn ' + (S.scene === 'fault' ? 'danger on' : '') + '" onclick="HV.themes.safety.run(\'fault\')">设备故障</button>' +
      '<button class="btn ' + (S.scene === 'fall' ? 'danger on' : '') + '" onclick="HV.themes.safety.run(\'fall\')">跌倒监测</button>' +
      '<button class="btn" onclick="HV.themes.safety.run(\'call\')">一键呼叫</button>' +
      (S.scene ? '<button class="btn" onclick="HV.themes.safety.run(null)">结束演练</button>' : '') +
      '</div></div>');

    h.push('<div class="sec"><div class="sec-h"><h3>处置过程</h3><span class="val">实时</span></div>' +
      '<div class="log" id="logBox">' + (S.log.length ? S.log.map(function (l) {
        return '<div class="log-item ' + l.k + '"><span class="t">' + l.t + '</span><span class="m">' + l.m + '</span></div>';
      }).join('') : '<div class="log-item"><span class="t">--:--</span><span class="m" style="color:var(--dim)">等待演练指令…</span></div>') +
      '</div></div>');

    h.push('<div class="sec"><div class="sec-h"><h3>状态图例</h3></div>' +
      '<div class="legend"><span><i style="background:#4ecf87"></i>正常</span>' +
      '<span><i style="background:#ffb547"></i>预警</span>' +
      '<span><i style="background:#ff5a52"></i>故障 / 报警</span>' +
      '<span><i style="background:#53f0a5"></i>疏散路径</span></div></div>');
    return h.join('');
  }

  function iconFor(t) {
    const map = {
      sensor: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M4.9 4.9a10 10 0 0 0 0 14.2M19.1 4.9a10 10 0 0 1 0 14.2"/></svg>',
      extinguisher: '<svg viewBox="0 0 24 24"><path d="M9 8h6v13H9z"/><path d="M12 8V5M9 5h6"/></svg>',
      hydrant: '<svg viewBox="0 0 24 24"><path d="M9 21V8h6v13"/><path d="M7 8h10M12 3v5"/></svg>',
      valve: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 9V5M12 15v4M9 12H5M15 12h4"/></svg>',
      light: '<svg viewBox="0 0 24 24"><path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-4 10.5V16h8v-2.5A6 6 0 0 0 12 3z"/></svg>',
      door: '<svg viewBox="0 0 24 24"><path d="M5 21V4h11v17"/><path d="M16 21h3M13 12h.01"/></svg>',
      guard: '<svg viewBox="0 0 24 24"><path d="M3 18h18M5 18v-6M19 18v-6M5 12h14"/></svg>',
      window: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="1"/><path d="M12 4v16M4 12h16"/></svg>',
      power: '<svg viewBox="0 0 24 24"><path d="M13 3 5 14h6l-1 7 8-11h-6z"/></svg>',
      lock: '<svg viewBox="0 0 24 24"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>'
    };
    return map[t] || map.sensor;
  }

  function viewComfort() {
    const C = HV.themes.comfort;
    const h = [];
    h.push(head('COMFORT & DAYLIGHT', '舒适健康', '拖动时间轴改变太阳方位角，实时呈现室内光影；开启门窗观察穿堂气流。'));
    h.push('<div class="kpis">' +
      '<div class="kpi"><b data-v="temp">24.6<i>°C</i></b><span>室内温度</span></div>' +
      '<div class="kpi"><b data-v="hum">52<i>%</i></b><span>相对湿度</span></div>' +
      '<div class="kpi"><b data-v="lux">860<i>lx</i></b><span>客厅照度</span></div></div>');

    h.push('<div class="sec"><div class="sec-h"><h3>日照与采光</h3><span class="val" data-v="sunText">12:00 · 正南</span></div>' +
      '<div class="btns" style="margin-bottom:6px">' + seasonBtns() + '</div>' +
      '<div style="font-size:10px;color:var(--dim);margin-bottom:6px" data-v="seasonInfo"></div>' +
      '<div class="chart-box"><canvas class="chart" data-h="64" id="cSun"></canvas>' +
      '<div style="display:flex;justify-content:space-between;font-size:9px;color:var(--dim);margin-top:-2px"><span>05:00</span><span>太阳高度角</span><span>21:00</span></div></div>' +
      '<div class="chart-box" style="padding:8px 12px;font-size:11px;line-height:1.9;margin-top:6px">' +
      '<div style="display:flex;justify-content:space-between"><span style="color:var(--dim)">南向窗直射（挑檐 / 阳台未遮挡）</span><span class="mono" data-v="southSun">—</span></div>' +
      '<div style="display:flex;justify-content:space-between"><span style="color:var(--dim)">室外温度</span><span class="mono"><span data-v="outT">—</span> °C</span></div>' +
      '<div style="font-size:9.5px;color:var(--dim);line-height:1.5;margin-top:2px">挑檐与阳台夏季挡住高角度直射，冬季低角度阳光可照进室内</div></div>' +
      '<div class="slider-wrap" style="margin-top:8px"><input type="range" min="5" max="21" step="0.1" value="12" id="timeSlider">' +
      '<div style="display:flex;justify-content:space-between;font-size:9.5px;color:var(--dim)"><span>05:00</span><span>13:00</span><span>21:00</span></div></div>' +
      '</div>');

    h.push('<div class="sec"><div class="sec-h"><h3>通风与遮阳</h3></div>' +
      toggleRow('窗扇开启', '形成南北穿堂风，换气次数 6.2 次/h', 'win', C.winOpen) +
      toggleRow('木格栅遮阳', '夏季遮挡 42% 直射得热', 'shade', C.shade) +
      toggleRow('气流可视化', '蓝色粒子表示空气流动路径', 'flow', C.flowOn) +
      '</div>');

    h.push('<div class="sec"><div class="sec-h"><h3>室内热环境（24h）</h3><span class="val">℃</span></div>' +
      '<div class="chart-box"><canvas class="chart" data-h="76" id="cTemp"></canvas></div></div>');

    h.push('<div class="sec"><div class="sec-h"><h3>性能指标</h3></div>' +
      '<div class="chart-box" style="padding:10px 12px;font-size:11px;line-height:2">' +
      '<div style="display:flex;justify-content:space-between"><span style="color:var(--dim)">窗墙面积比</span><span>0.38</span></div>' +
      '<div style="display:flex;justify-content:space-between"><span style="color:var(--dim)">外窗传热系数</span><span>1.8 W/(㎡·K)</span></div>' +
      '<div style="display:flex;justify-content:space-between"><span style="color:var(--dim)">隔声性能</span><span>35 dB</span></div>' +
      '<div style="display:flex;justify-content:space-between"><span style="color:var(--dim)">可开启面积比</span><span>32%</span></div>' +
      '</div></div>');
    return h.join('');
  }

  function viewGreen() {
    const G = HV.themes.green;
    const h = [];
    h.push(head('GREEN & LOW CARBON', '绿色低碳', '光伏发电、雨水回收与能耗监测联动，展示资源与能量的流动路径。'));
    h.push('<div class="kpis">' +
      '<div class="kpi"><b data-v="pv">18.6<i>kWh</i></b><span>今日发电</span></div>' +
      '<div class="kpi"><b data-v="water">0.42<i>t</i></b><span>雨水回用</span></div>' +
      '<div class="kpi"><b data-v="co2">12.4<i>kg</i></b><span>减碳量</span></div></div>');
    h.push('<div class="chart-box" style="padding:8px 12px;font-size:11px;display:flex;justify-content:space-between">' +
      '<span style="color:var(--dim)">当前光伏功率 <b class="mono" data-v="pvNow">0.00</b> kW</span>' +
      '<span style="color:var(--dim)">雨水箱 <b class="mono" data-v="tankPct">62</b>%</span></div>');

    h.push('<div class="sec"><div class="sec-h"><h3>系统开关</h3></div>' +
      toggleRow('屋顶光伏', '15 块 550W 组件，装机 8.25kWp', 'pv', G.pvOn) +
      toggleRow('降雨 / 雨水回收', '雨天光伏出力约 25%；雨水存入 3m³ 水箱，雨停后用于灌溉', 'rain', G.rainOn) +
      toggleRow('节能运行', '空调 26℃ 用电 −18%，照明 −10%，待机 −50%', 'eco', G.eco) +
      '</div>');

    h.push('<div class="sec"><div class="sec-h"><h3>发用电曲线（24h）</h3><span class="val">kW</span></div>' +
      '<div class="chart-box"><canvas class="chart" data-h="80" id="cEnergy"></canvas>' +
      '<div class="legend" style="margin-top:6px;font-size:9.5px"><span><i style="background:#d2ab6c"></i>光伏发电</span><span><i style="background:#57d0c0"></i>家庭用电</span></div></div></div>');

    h.push('<div class="sec"><div class="sec-h"><h3>能耗构成</h3><span class="val" data-v="useDay">今日 14.2 kWh</span></div>' +
      '<div class="chart-box"><canvas class="chart" data-h="58" id="cUse"></canvas>' +
      '<div class="legend" style="margin-top:5px;font-size:9px;gap:8px"><span>空调</span><span>照明</span><span>厨电</span><span>热水</span><span>其他</span></div></div></div>');

    h.push('<div class="sec"><div class="sec-h"><h3>围护结构</h3></div>' +
      '<div class="chart-box" style="padding:10px 12px;font-size:11px;line-height:2">' +
      '<div style="display:flex;justify-content:space-between"><span style="color:var(--dim)">外墙保温</span><span>60mm 岩棉 + 涂料</span></div>' +
      '<div style="display:flex;justify-content:space-between"><span style="color:var(--dim)">屋面保温</span><span>80mm XPS</span></div>' +
      '<div style="display:flex;justify-content:space-between"><span style="color:var(--dim)">玻璃配置</span><span>Low-E 中空 6+12A+6</span></div>' +
      '<div style="display:flex;justify-content:space-between"><span style="color:var(--dim)">年节电量</span><span>约 3,240 kWh</span></div>' +
      '</div></div>');
    return h.join('');
  }

  function viewSmart() {
    const S = HV.themes.smart;
    const h = [];
    h.push(head('SMART LIVING', '智慧人居', '切换生活场景，观察设备联动和室内环境的模拟变化。'));
    h.push('<div class="kpis">' +
      '<div class="kpi"><b data-v="dev">9<i>/9</i></b><span>在线设备</span></div>' +
      '<div class="kpi"><b data-v="scene">' + (S.sceneName || '日常') + '</b><span>当前场景</span></div>' +
      '<div class="kpi"><b data-v="sync">100<i>%</i></b><span>同步率</span></div></div>');

    h.push('<div class="sec"><div class="sec-h"><h3>场景模式</h3></div><div class="btns">' +
      ['home|回家', 'away|离家', 'movie|影音', 'sleep|睡眠', 'guest|会客'].map(function (s) {
        const k = s.split('|');
        return '<button class="btn ' + (S.cur === k[0] ? 'on' : '') + '" onclick="HV.themes.smart.scene(\'' + k[0] + '\')">' + k[1] + '</button>';
      }).join('') + '</div></div>');

    h.push('<div class="sec"><div class="sec-h"><h3>设备控制</h3><span class="val">' + (S.sceneName || '手动') + '</span></div>' +
      toggleRow('智能照明', '12 路调光回路，色温 2700–5000K', 'light', S.light) +
      toggleRow('空调新风', '夏季制冷 26℃ / 冬季制热 20℃ · 新风 60m³/h', 'ac', S.ac) +
      toggleRow('电动窗帘', '日照联动，自动调节开度', 'curtain', S.curtain) +
      toggleRow('安防布防', '门窗磁 + 红外 + 摄像头', 'arm', S.arm) +
      '</div>');

    h.push('<div class="sec"><div class="sec-h"><h3>环境感知</h3><span class="val">模拟数据</span></div>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">' +
      mini('温度', 'temp2', '24.6', '°C') + mini('湿度', 'hum2', '52', '%') +
      mini('CO₂', 'co2v', '620', 'ppm') + mini('PM2.5 均值', 'pm', '—', 'μg/m³') +
      '</div></div>');

    h.push('<div class="sec"><div class="sec-h"><h3>设备健康度</h3></div><div class="list">' +
      ['智能门锁 · 电量 86%', '烟感 5 只 · 心跳正常', '光伏逆变器 · 运行中', '新风机组 · 滤网 72%'].map(function (t) {
        return '<div class="row" style="cursor:default"><div class="ico" style="color:var(--ok)"><svg viewBox="0 0 24 24"><path d="m5 13 4 4L19 7"/></svg></div><div class="tt"><b style="font-weight:400">' + t + '</b></div></div>';
      }).join('') + '</div></div>');
    return h.join('');
  }

  function mini(name, key, val, unit) {
    return '<div class="kpi" style="padding:7px 9px"><b style="font-size:14px"><span data-v="' + key + '">' + val + '</span><i>' + unit + '</i></b><span>' + name + '</span></div>';
  }

  function toggleRow(label, sub, key, on) {
    return '<div class="toggle"><div class="lb">' + label + '<small>' + sub + '</small></div>' +
      '<div class="sw ' + (on ? 'on' : '') + '" onclick="HV.themes.toggle(\'' + key + '\')"></div></div>';
  }

  const VIEWS = { overview: viewOverview, safety: viewSafety, comfort: viewComfort, green: viewGreen, smart: viewSmart, map: function () { return HV.roomMap.panel(); } };

  UI.renderPanel = function (keepScroll) {
    if (!panelBody) return;
    const top = panelBody.scrollTop;
    panelBody.innerHTML = selCard() + (VIEWS[current] ? VIEWS[current]() : '');
    if (keepScroll) panelBody.scrollTop = top;
    UI.afterRender();
  };

  UI.drawCharts = function () {
    const C = HV.themes.comfort, G = HV.themes.green;
    if (current === 'comfort') {
      const cs = document.getElementById('cSun');
      if (cs) lineChart(cs, [{ data: sunCurve(), color: '#e8b46a' }], { marker: (C.hour - 5) / 16 });
      const ct = document.getElementById('cTemp');
      if (ct) lineChart(ct, [{ data: C.tempSeries, color: '#d2ab6c' }, { data: C.outSeries, color: '#5aa9ff', fill: false, width: 1.2 }], { marker: C.hour / 23 });
    }
    if (current === 'green') {
      const ce = document.getElementById('cEnergy');
      const sr = G.series();
      if (ce) lineChart(ce, [
        { data: sr.pv, color: '#d2ab6c' },
        { data: sr.load, color: '#57d0c0', fill: false, width: 1.4 }
      ], { marker: C.hour / 23 });
      const cu = document.getElementById('cUse');
      if (cu) barChart(cu, G.breakdown(), ['#d2ab6c', '#e6c98f', '#57d0c0', '#8fb7c9', '#6d7883']);
    }
  };

  UI.afterRender = function () {
    const C = HV.themes.comfort;
    if (current === 'map') return HV.roomMap.update();
    UI.drawCharts();
    if (current === 'comfort') {
      const sl = document.getElementById('timeSlider');
      if (sl) {
        sl.value = C.hour;
        sl.oninput = function () { C.playing = false; C.setHour(parseFloat(sl.value)); };
      }
    }
    if (HV.themes && HV.themes.UIsetVals && HV.house) HV.themes.UIsetVals();
    UI.pulseT = 0;
  };

  function sunCurve() {
    const a = [];
    for (let i = 0; i <= 32; i++) {
      a.push(Math.max(0, HV.themes.solar(5 + i * 0.5).alt * 180 / Math.PI));
    }
    return a;
  }
  function seasonBtns() {
    const cur = HV.themes.comfort.season;
    return ['winter', 'equinox', 'summer'].map(function (k) {
      return '<button class="btn ' + (cur === k ? 'on' : '') + '" onclick="HV.themes.setSeason(\'' + k + '\')">' + HV.themes.SEASONS[k].name + '</button>';
    }).join('');
  }

  /* ---------------- 底部控制坞 ---------------- */
  UI.buildDock = function () {
    if (!dock) return;
    let h = '';
    if (current === 'overview') {
      h += '<div class="dock-group"><span class="dock-label">视角</span>' +
        camBtn('全景', 'overview') + camBtn('正立面', 'front') + camBtn('入口', 'entry') +
        camBtn('二层', 'f2') + camBtn('俯视', 'top') + '</div>';
      const rooms = [['living', '客厅'], ['dining', '餐厅'], ['kitchen', '厨房'], ['bed1', '一层卧室'],
        ['bath1', '一层卫生间'], ['study', '书房'], ['master', '主卧'], ['bath2', '主卫'], ['terrace', '露台']];
      h += '<div class="dock-group"><span class="dock-label">房间</span>' +
        '<select id="dockRoom" style="background:#1b2126;color:#dfe6ec;border:1px solid #333c44;border-radius:8px;padding:5px 8px;font-size:12px">' +
        '<option value="">进入房间…</option>' +
        rooms.map(function (r) { return '<option value="' + r[0] + '">' + r[1] + '</option>'; }).join('') +
        '</select></div>';
      h += '<div class="dock-group"><span class="dock-label">图层</span>' +
        '<button class="btn ' + (HV.layers.roof ? 'on' : '') + '" onclick="HV.ui.toggleLayer(\'roof\')">屋顶</button>' +
        '<button class="btn ' + (HV.layers.f2 ? 'on' : '') + '" onclick="HV.ui.toggleLayer(\'f2\')">二层</button>' +
        '<button class="btn ' + (HV.layers.cut ? 'on' : '') + '" onclick="HV.ui.toggleLayer(\'cut\')">剖切</button>' +
        '</div>';
    } else if (current === 'safety') {
      h += '<div class="dock-group"><span class="dock-label">演练</span>' +
        '<button class="btn" onclick="HV.themes.safety.run(\'fire\')">火灾</button>' +
        '<button class="btn" onclick="HV.themes.safety.run(\'gas\')">燃气</button>' +
        '<button class="btn" onclick="HV.themes.safety.run(\'fault\')">故障</button>' +
        '<button class="btn" onclick="HV.themes.safety.run(\'fall\')">跌倒</button>' +
        '<button class="btn" onclick="HV.themes.safety.run(\'call\')">呼叫</button>' +
        '<button class="btn" onclick="HV.themes.safety.run(null)">复位</button></div>';
      h += '<div class="dock-group"><button class="btn ' + (HV.layers.cut ? 'on' : '') + '" onclick="HV.ui.toggleLayer(\'cut\')">剖切观察</button></div>';
    } else if (current === 'map') {
      h += timeGroup() + '<div class="dock-group"><button class="btn" onclick="HV.roomMap.frame()">回到俯视</button></div>';
    } else if (current === 'comfort') {
      h += timeGroup();
      h += '<div class="dock-group">' +
        '<button class="btn ' + (HV.themes.comfort.winOpen ? 'on' : '') + '" onclick="HV.themes.toggle(\'win\')">开窗</button>' +
        '<button class="btn ' + (HV.themes.comfort.shade ? 'on' : '') + '" onclick="HV.themes.toggle(\'shade\')">遮阳</button>' +
        '<button class="btn ' + (HV.themes.comfort.flowOn ? 'on' : '') + '" onclick="HV.themes.toggle(\'flow\')">气流</button></div>';
    } else if (current === 'green') {
      h += timeGroup();
      h += '<div class="dock-group"><span class="dock-label">系统</span>' +
        '<button class="btn ' + (HV.themes.green.pvOn ? 'on' : '') + '" onclick="HV.themes.toggle(\'pv\')">光伏</button>' +
        '<button class="btn ' + (HV.themes.green.rainOn ? 'on' : '') + '" onclick="HV.themes.toggle(\'rain\')">雨水</button>' +
        '<button class="btn ' + (HV.themes.green.eco ? 'on' : '') + '" onclick="HV.themes.toggle(\'eco\')">节能</button></div>';
      h += '<div class="dock-group"><span class="mono" style="font-size:11px;color:#f0d3a1">今日发电 <b data-v="pv2">18.6</b> kWh</span></div>';
    } else if (current === 'smart') {
      h += '<div class="dock-group"><span class="dock-label">场景</span>' +
        '<button class="btn ' + (HV.themes.smart.cur === 'home' ? 'on' : '') + '" onclick="HV.themes.smart.scene(\'home\')">回家</button>' +
        '<button class="btn ' + (HV.themes.smart.cur === 'away' ? 'on' : '') + '" onclick="HV.themes.smart.scene(\'away\')">离家</button>' +
        '<button class="btn ' + (HV.themes.smart.cur === 'movie' ? 'on' : '') + '" onclick="HV.themes.smart.scene(\'movie\')">影音</button>' +
        '<button class="btn ' + (HV.themes.smart.cur === 'sleep' ? 'on' : '') + '" onclick="HV.themes.smart.scene(\'sleep\')">睡眠</button>' +
        '<button class="btn ' + (HV.themes.smart.cur === 'guest' ? 'on' : '') + '" onclick="HV.themes.smart.scene(\'guest\')">会客</button></div>';
    }
    dock.innerHTML = h;
    const sel = document.getElementById('dockRoom');
    if (sel) sel.onchange = function () {
      if (sel.value) HV.goCam(sel.value);
      sel.selectedIndex = 0;
      sel.blur();
    };
    const dt = document.getElementById('dockTime');
    if (dt) {
      dt.oninput = function () {
        HV.themes.comfort.playing = false;
        HV.themes.comfort.setHour(parseFloat(dt.value));
        const tx = document.getElementById('dockTimeTxt');
        if (tx) tx.textContent = fmtHour(HV.themes.comfort.hour);
      };
    }
  };
  function timeGroup() {
    const C = HV.themes.comfort;
    return '<div class="dock-group"><span class="dock-label">季节</span>' + seasonBtns() + '</div>' +
      '<div class="dock-group"><span class="dock-label">时间</span>' +
      '<button class="btn ' + (C.playing ? 'on' : '') + '" onclick="HV.themes.playDay()" title="播放一天">' + (C.playing ? '❚❚' : '▶') + '</button>' +
      '<input type="range" min="5" max="21" step="0.1" value="' + C.hour + '" id="dockTime" style="width:150px;margin:0 6px">' +
      '<span class="mono" id="dockTimeTxt" style="font-size:11px;color:#cfd6dd;width:42px">' + fmtHour(C.hour) + '</span></div>';
  }
  function camBtn(label, key) {
    return '<button class="btn" onclick="HV.goCam(\'' + key + '\')">' + label + '</button>';
  }
  function fmtHour(h) {
    const hh = Math.floor(h), mm = Math.round((h - hh) * 60);
    return ('0' + hh).slice(-2) + ':' + ('0' + mm).slice(-2);
  }
  UI.fmtHour = fmtHour;

  UI.toggleLayer = function (k) {
    HV.layers[k] = !HV.layers[k];
    HV.applyLayers();
    UI.buildDock();
    if (k === 'cut') UI.toast(HV.layers.cut ? '剖切模式：已移除屋顶与正立面' : '已恢复完整外观');
  };

  UI.focusComp = function (i) {
    const c = HV.house.comps[i];
    if (!c) return;
    HV.select(c.obj, c.data);
  };

  /* ---------------- 切换主题 ---------------- */
  UI.setTheme = function (name) {
    if (current === 'map' && name === 'map') return HV.roomMap.frame();
    const beforeMap = name === 'map' ? { ...HV.layers } : null;
    const restore = current === 'map' ? HV.roomMap.leave() : null;
    current = name;
    document.getElementById('btnWalk').disabled = name === 'map';
    document.querySelectorAll('.rail-btn[data-theme]').forEach(function (b) {
      b.classList.toggle('active', b.dataset.theme === name);
    });
    HV.themes.activate(name);
    if (beforeMap) HV.roomMap.enter(beforeMap);
    if (restore) {
      Object.assign(HV.layers, restore);
      HV.applyLayers();
    }
    UI.renderPanel();
    UI.buildDock();
    UI.setThemeLabel(name);
  };
  UI.setThemeLabel = function (name) {
    const map = { overview: '项目概览', safety: '安全耐久', comfort: '舒适健康', green: '绿色低碳', smart: '智慧人居', map: '楼层分布' };
    const p = document.getElementById('panel');
    if (p) p.classList.remove('hide');
    HV.ui.toast('已切换至「' + map[name] + '」');
  };

  /* ---------------- 数值刷新 ---------------- */
  UI.setVals = function (obj) {
    for (const k in obj) {
      const els = panelBody.querySelectorAll('[data-v="' + k + '"]');
      for (let i = 0; i < els.length; i++) els[i].innerHTML = obj[k];
      const d2 = document.querySelectorAll('[data-v="' + k + '"]');
      for (let i = 0; i < d2.length; i++) if (!panelBody.contains(d2[i])) d2[i].innerHTML = obj[k];
    }
  };

  /* ---------------- 初始化 ---------------- */
  UI.init = function () {
    ensureHi();
    document.querySelectorAll('.rail-btn[data-theme]').forEach(function (b) {
      b.addEventListener('click', function () { UI.setTheme(b.dataset.theme); });
    });
    const tour = document.getElementById('btnTour');
    if (tour) {
      tour.addEventListener('click', function () {
        HV.walk.exit();
        HV.app.controls.autoRotate = !HV.app.controls.autoRotate;
        tour.classList.toggle('active', HV.app.controls.autoRotate);
        UI.toast(HV.app.controls.autoRotate ? '自动环绕已开启' : '自动环绕已关闭');
      });
    }
    UI.buildDock();
    UI.renderPanel();
    document.addEventListener('keydown', function (e) {
      if (e.key === '1') UI.setTheme('overview');
      if (e.key === '2') UI.setTheme('safety');
      if (e.key === '3') UI.setTheme('comfort');
      if (e.key === '4') UI.setTheme('green');
      if (e.key === '5') UI.setTheme('smart');
      if (e.key === '6') UI.setTheme('map');
      if (e.key === 'Escape') HV.select(null);
    });
  };
})();
