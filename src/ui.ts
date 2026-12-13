/* ============================================================
   ui.ts  —  界面、图表、选择与提示
   ============================================================ */
(function () {
  const T = THREE;
  const HV = (window.HV = window.HV || {});
  const UI: Record<string, any> = (HV.ui = {});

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
      const floorDevice = data.type === 'hydrant' || data.type === 'extinguisher';
      const anchor = floorDevice ? HV.house.comps.find(c => c.data === data).obj : selected.obj;
      anchor.getWorldPosition(p);
      const pump = data.type === 'pump';
      beam.visible = !pump;
      ring.material.depthTest = pump;
      if (pump) p.y = -.47;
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

  function floorArea(...keys: string[]) {
    return keys.reduce((total, id) => {
      const { x0, x1, z0, z1 } = HV.ROOMS[id];
      return total + (x1 - x0) * (z1 - z0);
    }, 0).toFixed(1);
  }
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
      { icon: ICON.cook, n: '一层 · 厨房', s: 'L 型操作台，直通餐厅', a: floorArea('KITCHEN') },
      { icon: ICON.bed, n: '一层 · 卧室', s: '适老卧室，临近卫生间', a: floorArea('BEDROOM1') },
      { icon: ICON.bath, n: '一层 · 卫生间', s: '干湿分离，无障碍设计', a: floorArea('BATH1') },
      { icon: ICON.desk, n: '二层 · 书房 / 次卧', s: '北向书房，南向次卧', a: floorArea('STUDY', 'BEDROOM2') },
      { icon: ICON.bed, n: '二层 · 主卧套房', s: '独立卫浴 + 南向阳台', a: floorArea('MASTER', 'BATH2') },
      { icon: ICON.stairs, n: '二层 · 客厅上空', s: '通高 7.0m，视线通透', a: '12.6' },
      { icon: ICON.bal, n: '二层 · 阳台', s: '玻璃栏板，南向露台', a: floorArea('TERRACE') }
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

  const selectStyle = 'background:#1b2126;color:#dfe6ec;border:1px solid #333c44;border-radius:8px;padding:5px 8px;font-size:12px';
  function choice(label, items, value, action, id = '') {
    return '<label style="display:inline-flex;align-items:center;gap:5px;font-size:11px">' + (id ? '' : label) +
      '<select aria-label="' + label + '" style="' + selectStyle + '" onchange="' + action + '" ' + id + '>' +
      items.map(([key, title]) => '<option value="' + key + '"' + (key === value ? ' selected' : '') + '>' + title + '</option>').join('') +
      '</select></label>';
  }
  function rows(items) {
    return '<div class="chart-box" style="padding:8px 12px;font-size:11px;line-height:2">' +
      items.map(([name, key, color]) => '<div style="display:flex;justify-content:space-between;gap:8px">' +
        '<span style="color:' + (color || 'var(--dim)') + '">' + name + '</span>' +
        '<span class="mono" data-v="' + key + '">—</span></div>').join('') + '</div>';
  }
  function adjust(label, key, min, max, step, unit, factor = 1) {
    const value = HV.sim.state.devices[key] * factor;
    return '<label class="slider-wrap" style="display:block;margin:6px 0;font-size:11px">' + label +
      ' <b data-reading="' + key + '">' + Math.round(value) + '</b>' + unit + '<input type="range" data-setting="' + key +
      '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + value + '" data-factor="' + factor +
      '" oninput="HV.themes.smart.set(this.dataset.setting, Number(this.value)/Number(this.dataset.factor))"></label>';
  }

  function viewSafety() {
    const S = HV.themes.safety;
    const h = [];
    h.push(head('SAFETY & DURABILITY', '安全耐久', '课堂演练。路线、报警和服务台回执均为模拟，未连接真实设备或外部服务。'));
    h.push('<div class="kpis">' +
      '<div class="kpi"><b data-v="onl">—</b><span>监测点位</span></div>' +
      '<div class="kpi"><b data-v="risk">—</b><span>异常点位</span></div>' +
      '<div class="kpi"><b data-v="evac">—</b><span data-v="evacLabel">预计用时</span></div></div>');

    const rooms = [['auto', '当前住户'], ['ENTRY', '玄关'],
      ...HV.roomData.zones.map(z => [z.id, z.label])];
    h.push('<div class="sec"><div class="sec-h"><h3>疏散演练</h3></div><div class="btns">' +
      choice('起火点', [['KITCHEN', '厨房'], ['LIVING', '客厅']], S.source, 'HV.themes.safety.source=this.value') +
      choice('起点', rooms, S.startRoom, 'HV.themes.safety.startRoom=this.value') +
      '<button class="btn ' + (S.scene === 'fire' ? 'danger on' : '') + '" onclick="HV.themes.safety.run(\'fire\')">' +
      (S.scene === 'fire' ? '重新演练' : '火灾疏散') + '</button></div></div>');
    h.push('<div class="sec"><div class="sec-h"><h3>一键呼叫</h3><span class="val" data-v="callStatus"></span></div>' +
      '<div class="btns">' + S.calls.map(({ data }, i) => '<button class="btn" onclick="HV.themes.call(' + i + ')">' +
        data.loc + ' · ' + data.id + '</button>').join('') +
      '<button class="btn" onclick="HV.hub.toggleSound();HV.ui.renderPanel(true)">' + (HV.hub.sound ? '关闭提示音' : '开启提示音') + '</button>' +
      (S.scene === 'call' ? '<button class="btn" onclick="HV.hub.showDesk()">物业终端</button><button class="btn on" onclick="HV.themes.safety.acknowledge()">模拟应答</button>' : '') +
      '</div></div>');
    h.push('<div class="sec"><div class="sec-h"><h3>演练记录</h3><span class="val" data-v="drill"></span></div>' +
      '<div class="log" id="logBox">' + (S.log.length ? S.log.map(function (l) {
        return '<div class="log-item ' + l.k + '"><span class="t">' + l.t + '</span><span class="m">' + l.m + '</span></div>';
      }).join('') : '<div class="log-item"><span class="t">--:--</span><span class="m">等待演练指令</span></div>') +
      '</div><div class="btns" style="margin-top:8px">' +
      '<button class="btn" onclick="HV.themes.safety.run(\'gas\')">燃气泄漏</button>' +
      '<button class="btn" onclick="HV.themes.safety.run(\'fault\')">设备故障</button>' +
      '<button class="btn" onclick="HV.themes.safety.run(\'fall\')">跌倒监测</button>' +
      (S.scene ? '<button class="btn" onclick="HV.themes.safety.run(null)">结束演练</button>' : '') +
      '</div></div>');

    h.push('<div class="sec"><div class="sec-h"><h3>构件状态</h3><span class="val">点击定位</span></div><div class="list">');
    HV.house.comps.forEach(function (c, i) {
      const d = c.data;
      const st = d.status || 'ok';
      h.push('<div class="row" onclick="HV.ui.focusComp(' + i + ')">' +
        '<div class="ico">' + iconFor(d.type) + '</div>' +
        '<div class="tt"><b>' + d.name + '</b><small>' + (d.loc || '') + '</small></div>' +
        '<span id="compState' + i + '" class="st ' + st + '">' + STATUS[st] + '</span></div>');
    });
    h.push('</div></div>');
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
      toggleRow('窗扇开启', '模拟换气次数 <b data-v="ach"></b> 次/h', 'win', C.winOpen) +
      adjust('窗扇开度', 'opening', 10, 100, 10, '%', 100) +
      toggleRow('电动遮阳', '演示参数 · 降低 42% 直射得热', 'shade', C.shade) +
      toggleRow('气流可视化', '蓝色粒子表示空气流动路径', 'flow', C.flowOn) +
      '</div>');

    h.push('<div class="sec"><div class="sec-h"><h3>室内热环境（24h）</h3><span class="val">℃</span></div>' +
      '<div class="chart-box"><canvas class="chart" data-h="76" id="cTemp"></canvas></div></div>');

    h.push('<p class="p-desc">室温由室外温度、采光、住户、空调和开窗状态估算。曲线中当前时刻之后为预测值。</p>');
    return h.join('');
  }

  function viewGreen() {
    const G = HV.themes.green;
    const h = [];
    h.push(head('GREEN & LOW CARBON', '绿色低碳', '拖动时间轴或播放一天。开关从操作时刻生效，回拨后修改将覆盖之后的操作。'));
    h.push('<div class="kpis">' +
      '<div class="kpi"><b data-v="pv">—</b><span>今日发电</span></div>' +
      '<div class="kpi"><b data-v="water">—</b><span>雨水回用</span></div>' +
      '<div class="kpi"><b data-v="co2">—</b><span>等效减碳估算</span></div></div>');
    h.push('<div class="btns" style="margin-top:8px">' + camBtn('逆变器与储能', 'storage') + camBtn('雨水管线', 'harvest') + '</div>');
    h.push('<details class="compare-use"><summary>同条件对照 <span data-v="savedUse"></span></summary>' +
      '<div class="compare-row"><span>零时至今</span><span>普通方案</span><span>当前方案</span></div>' +
      '<div class="compare-row"><span>用电 kWh</span><b data-v="ordinary"></b><b data-v="actualUse"></b></div>' +
      '<div class="compare-row"><span>购电 kWh</span><b data-v="ordinary"></b><b data-v="purchased"></b></div>' +
      '<div class="compare-row"><span>负荷 kW</span><b data-v="refPower"></b><b data-v="loadPower"></b></div>' +
      '<p>天气、作息和用电设备相同。普通方案只用市电，温控 22–24 ℃，待机 110 W。当前方案按操作历史累计，电池初始 4 kWh。购电差包含光伏和储能的贡献。</p></details>');
    h.push('<div class="sec"><div class="sec-h"><h3>实时电力流向</h3><span class="val">模拟值</span></div>' +
      rows([
        ['光伏发电 · kW', 'pvNow', '#ffcc4d'], ['阵列直射采样占比', 'pvClear'], ['家庭负荷', 'load', '#39e6b4'],
        ['储能功率', 'battery', '#cc8aff'], ['储能余量', 'soc'], ['电网交换', 'grid', '#ff855c'],
        ['累计购电 / 售电', 'trade']
      ]) +
      toggleRow('屋顶光伏', '8.25 kWp · 效率 80% · 按倾角与屋面遮挡估算', 'pv', G.pvOn) +
      toggleRow('储能调度', '优先自用，余电充电后上网 · 单向效率 95%', 'battery', G.batteryOn) +
      toggleRow('节能运行', '放宽空调温控区间至 20–26℃，降低待机功耗', 'eco', G.eco) +
      '</div>');

    h.push('<div class="sec"><div class="sec-h"><h3>雨水收集与回用</h3><span class="val" data-v="pump"></span></div>' +
      rows([['蓄水池存量', 'tank', '#60bcff'], ['累计收集 / 溢流', 'harvest']]) +
      toggleRow('降雨', '100 ㎡ 汇水面 · 收集率 80% · 雨天光伏出力约 25%', 'rain', G.rainOn) +
      adjust('降雨强度', 'rainRate', 5, 30, 5, ' mm/h') +
      toggleRow('花园灌溉', '雨停后取水 0.75 m³/h，保留 30% 底水', 'irrigate', G.irrigation) +
      toggleRow('地下剖面', '剖开草坪和池壁，观察地下蓄水量', 'tank', G.tankCut) +
      '</div>');

    h.push('<div class="sec"><div class="sec-h"><h3>发电与用电 · 全天</h3><span class="val">kW</span></div>' +
      '<div class="chart-box"><canvas class="chart" data-h="80" id="cEnergy"></canvas>' +
      '<div class="legend" style="margin-top:6px;font-size:9.5px"><span><i style="background:#d2ab6c"></i>光伏发电</span><span><i style="background:#57d0c0"></i>家庭用电</span></div></div></div>');
    h.push('<div class="sec"><div class="sec-h"><h3>累计用电</h3><span class="val" data-v="useDay"></span></div>' +
      '<div class="chart-box"><canvas class="chart" data-h="58" id="cUse"></canvas>' +
      '<div class="legend" style="margin-top:5px;font-size:9px;gap:8px"><span>空调</span><span>照明</span><span>厨电</span><span>热水</span><span>其他</span></div></div></div>' +
      '<p class="p-desc">从零点累计，初始电量 4 kWh、水量 1.86 m³。虚线右侧为预测值。减碳按发电量乘以假设因子 0.5703 kg/kWh 估算。</p>');
    return h.join('');
  }

  function viewSmart() {
    const S = HV.themes.smart;
    const h = [];
    h.push(head('SMART LIVING', '智慧人居', '住户按作息移动。播放时间轴，观察人员经过走廊或进入房间时的灯光变化。'));
    h.push('<div class="kpis">' +
      '<div class="kpi"><b data-v="dev">—</b><span>正常点位</span></div>' +
      '<div class="kpi"><b data-v="scene">—</b><span>当前场景</span></div>' +
      '<div class="kpi"><b data-v="lit">—</b><span>点亮回路</span></div></div>');
    h.push('<div class="sec"><div class="sec-h"><h3>场景模式</h3></div><div class="btns">' +
      sceneButtons() + '</div></div>');
    h.push('<div class="sec"><div class="sec-h"><h3>感应照明</h3><span class="val">在家 <b data-v="people"></b> 人</span></div>' +
      '<p class="p-desc" data-v="occupied"></p><p class="p-desc" data-v="lamps"></p>' +
      toggleRow('照明总开关', '关闭后所有常规回路熄灭', 'light', S.light) +
      toggleRow('人来灯亮', '日常模式按房间人数及采光调光，关闭后手动控制', 'auto', S.autoLight) +
      adjust('亮度上限', 'brightness', 0, 100, 5, '%', 100) +
      adjust('色温', 'kelvin', 2700, 5000, 100, ' K') +
      '</div>');
    h.push('<div class="sec"><div class="sec-h"><h3>设备控制</h3></div>' +
      toggleRow('空调新风', '控制温度与换气率', 'ac', S.ac) +
      toggleRow('打开窗帘', '与舒适健康面板的遮阳同步', 'curtain', S.curtain) +
      toggleRow('安防布防', '布防时自动关闭外窗', 'arm', S.arm) + '</div>');
    h.push('<div class="sec"><div class="sec-h"><h3>环境感知</h3><span class="val">模拟数据</span></div>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">' +
      mini('温度', 'temp2', '—', '°C') + mini('湿度', 'hum2', '—', '%') +
      mini('CO₂', 'co2v', '—', 'ppm') + mini('PM2.5 均值', 'pm', '—', 'μg/m³') +
      '</div></div>' + rows([['光伏逆变器', 'inverter'], ['空调新风', 'airState']]));
    h.push('<div class="sec"><div class="sec-h"><h3>联动终端</h3></div><div class="btns">' +
      '<button class="btn" onclick="HV.hub.locate(\'hub\')">家庭网关</button>' +
      '<button class="btn" onclick="HV.hub.locate(\'living\')">客厅感应</button>' +
      '<button class="btn" onclick="HV.hub.locate(\'bed1\')">卧室开关</button>' +
      '<button class="btn" onclick="HV.inspector.open(\'service\')">灌溉泵运维</button></div></div>');
    return h.join('');
  }

  function sceneButtons() {
    return Object.entries(HV.themes.smart.sceneNamesRaw).map(([key, label]) => '<button data-scene="' + key + '" class="btn ' +
      (HV.themes.smart.cur === key ? 'on' : '') + '" onclick="HV.themes.smart.scene(\'' + key + '\')">' + label + '</button>').join('');
  }
  function mini(name, key, val, unit) {
    return '<div class="kpi" style="padding:7px 9px"><b style="font-size:14px"><span data-v="' + key + '">' + val + '</span><i>' + unit + '</i></b><span>' + name + '</span></div>';
  }

  function toggleRow(label, sub, key, on) {
    return '<div class="toggle"><div class="lb">' + label + '<small>' + sub + '</small></div>' +
      '<button aria-label="' + label + '" role="switch" aria-checked="' + on + '" data-switch="' + key + '" class="sw ' +
      (on ? 'on' : '') + '" onclick="HV.themes.toggle(\'' + key + '\')"></button></div>';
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
      ], { marker: C.hour / 23.75 });
      const cu = document.getElementById('cUse');
      if (cu) barChart(cu, G.breakdown(), ['#d2ab6c', '#e6c98f', '#57d0c0', '#8fb7c9', '#6d7883']);
    }
  };

  UI.afterRender = function () {
    const C = HV.themes.comfort;
    if (current === 'map') return HV.roomMap.update();
    UI.drawCharts();
    if (current === 'comfort') {
      const sl = document.getElementById('timeSlider') as HTMLInputElement;
      if (sl) {
        sl.value = C.hour;
        sl.oninput = function () { seekFrom(sl); };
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
      return '<button data-season="' + k + '" class="btn ' + (cur === k ? 'on' : '') + '" onclick="HV.themes.setSeason(\'' + k + '\')">' + HV.themes.SEASONS[k].name + '</button>';
    }).join('');
  }

  UI.syncControls = function () {
    const devices = HV.sim.state.devices;
    for (const el of document.querySelectorAll<HTMLElement>('[data-switch]')) {
      const on = HV.themes.checked(el.dataset.switch);
      el.classList.toggle('on', on);
      if (el.getAttribute('role') === 'switch') el.setAttribute('aria-checked', String(on));
    }
    for (const el of document.querySelectorAll<HTMLElement>('[data-scene]')) {
      el.classList.toggle('on', el.dataset.scene === devices.cur);
    }
    for (const el of document.querySelectorAll<HTMLElement>('[data-season]')) {
      el.classList.toggle('on', el.dataset.season === devices.season);
    }
    for (const el of document.querySelectorAll<HTMLInputElement>('[data-setting]')) {
      const key = el.dataset.setting;
      el.value = String(Math.round(devices[key] * Number(el.dataset.factor)));
      document.querySelector('[data-reading="' + key + '"]').textContent = el.value;
    }
    const bindings = { dockSeason: devices.season, dockWeather: Number(devices.rainOn), dockSpeed: HV.sim.state.speed };
    for (const key in bindings) {
      const el = document.getElementById(key) as HTMLSelectElement;
      if (el) el.value = bindings[key];
    }
    if (current === 'map') {
      for (const el of document.querySelectorAll<HTMLElement>('[data-map]')) {
        const k = el.dataset.map;
        if (['win', 'shade', 'ac'].includes(k)) el.classList.toggle('on', HV.themes.checked(k));
      }
      const map = document.getElementById('mapValues');
      if (map) delete map.dataset.minute;
      HV.roomMap.update();
    }
  };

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
      h += '<div class="dock-group"><button class="btn" onclick="HV.roomMap.frame()">回到俯视</button></div>';
    } else if (current === 'comfort') {
      h += '<div class="dock-group">' +
        '<button data-switch="win" class="btn ' + (HV.themes.comfort.winOpen ? 'on' : '') + '" onclick="HV.themes.toggle(\'win\')">开窗</button>' +
        '<button data-switch="shade" class="btn ' + (HV.themes.comfort.shade ? 'on' : '') + '" onclick="HV.themes.toggle(\'shade\')">遮阳</button>' +
        '<button data-switch="flow" class="btn ' + (HV.themes.comfort.flowOn ? 'on' : '') + '" onclick="HV.themes.toggle(\'flow\')">气流</button></div>';
    } else if (current === 'green') {
      h += '<div class="dock-group"><span class="dock-label">系统</span>' +
        '<button data-switch="pv" class="btn ' + (HV.themes.green.pvOn ? 'on' : '') + '" onclick="HV.themes.toggle(\'pv\')">光伏</button>' +
        '<button data-switch="rain" class="btn ' + (HV.themes.green.rainOn ? 'on' : '') + '" onclick="HV.themes.toggle(\'rain\')">雨水</button>' +
        '<button data-switch="eco" class="btn ' + (HV.themes.green.eco ? 'on' : '') + '" onclick="HV.themes.toggle(\'eco\')">节能</button></div>';
    } else if (current === 'smart') {
      h += '<div class="dock-group">' + sceneButtons() + '</div>';
    }
    h += timeGroup();
    dock.innerHTML = h;
    const sel = document.getElementById('dockRoom') as HTMLSelectElement;
    if (sel) sel.onchange = function () {
      if (sel.value) HV.goCam(sel.value);
      sel.selectedIndex = 0;
      sel.blur();
    };
    const dt = document.getElementById('dockTime') as HTMLInputElement;
    if (dt) {
      dt.oninput = function () { seekFrom(dt); };
    }
  }
  function seekFrom(input: HTMLInputElement) {
    const hour = input.valueAsNumber;
    const c = HV.themes.comfort;
    if (c.playing) c.playing = false;
    c.setHour(hour);
  }
  function timeGroup() {
    const C = HV.themes.comfort;
    const select = (id, label, items, value, action) => choice(label, items, value, action, 'id="' + id + '"');
    const seasons = Object.entries(HV.themes.SEASONS).map(([key, value]: [string, any]) => [key, value.name]);
    return '<div class="dock-group">' +
      select('dockSeason', '季节', seasons, C.season, 'HV.themes.setSeason(this.value)') +
      select('dockWeather', '天气', [[0, '晴天'], [1, '雨天']], Number(HV.themes.green.rainOn),
        "HV.themes.smart.set('rainOn',this.value==='1')") +
      '<button class="btn ' + (C.playing ? 'on' : '') + '" id="dockPlay" onclick="HV.themes.playDay()" title="播放或暂停">' + (C.playing ? '❚❚' : '▶') + '</button>' +
      '<input type="range" aria-label="模拟时间" min="5" max="21" step="0.01" value="' + C.hour + '" id="dockTime" style="width:120px;margin:0 4px">' +
      '<span class="mono" id="dockTimeTxt" style="font-size:11px;color:#cfd6dd;width:42px">' + fmtHour(C.hour) + '</span>' +
      select('dockSpeed', '播放速度', [.1, .25, .5, 1, 2, 4].map(x => [x, x + '×']), C.speed,
        'HV.themes.comfort.speed=Number(this.value)') +
      '<button class="btn" onclick="HV.themes.resetVisuals()" title="清除设备操作并恢复初始时间">重置一天</button></div>';
  }
  function camBtn(label, key) {
    return '<button class="btn" onclick="HV.goCam(\'' + key + '\')">' + label + '</button>';
  }
  function fmtHour(h) {
    const minutes = Math.round(h * 60), hh = Math.floor(minutes / 60), mm = minutes % 60;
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
  UI.setTheme = function (name, mapOrigin = null) {
    if (name === 'map') HV.inspector?.close(false);
    if (current === 'map' && name === 'map') return HV.roomMap.frame();
    if (name === 'map' && HV.themes.safety.scene) HV.themes.safety.reset();
    const beforeMap = name === 'map' ? { ...HV.layers } : null;
    const restore = current === 'map' ? HV.roomMap.leave() : null;
    current = name;
    document.querySelector<HTMLButtonElement>('#btnWalk').disabled = name === 'map';
    document.querySelectorAll<HTMLElement>('.rail-btn[data-theme]').forEach(function (b) {
      b.classList.toggle('active', b.dataset.theme === name);
    });
    HV.themes.activate(name);
    if (beforeMap) HV.roomMap.enter(beforeMap, mapOrigin);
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
    for (const el of document.querySelectorAll<HTMLElement>('[data-v]')) {
      const value = obj[el.dataset.v];
      if (value !== undefined && el.innerHTML !== String(value)) el.innerHTML = value;
    }
  };

  /* ---------------- 初始化 ---------------- */
  UI.init = function () {
    ensureHi();
    document.querySelectorAll<HTMLElement>('.rail-btn[data-theme]').forEach(function (b) {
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
      if (document.querySelector('dialog:modal')) return;
      if ((e.target as HTMLElement).matches('input,textarea,select') || document.getElementById('gallery').classList.contains('open')) return;
      if (/^[1-6]$/.test(e.key)) HV.inspector?.close();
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
