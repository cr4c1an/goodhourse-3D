/* 楼层分布视图。每个房间一张贴图，轨迹热点在房间边界截断。 */
(function () {
  const HV = window.HV, T = THREE;
  const colors = ['#326cd3', '#21c6ce', '#f2de75', '#f79045', '#e34950'];
  const metrics: Record<string, [string, string, number, number]> = {
    temp: ['温度', '°C', 17, 29],
    humidity: ['湿度', '%', 35, 65],
    pm: ['PM2.5', 'μg/m³', 5, 35],
    activity: ['活动', '人·分', 0, 120]
  };
  const surfaces = [];
  let metric = 'temp', floor = 1, saved = null, since = 300;
  const clamp = v => Math.max(0, Math.min(1, v));

  function color(v) {
    const t = clamp(v) * (colors.length - 1);
    const i = Math.min(colors.length - 2, Math.floor(t));
    return '#' + new T.Color(colors[i]).lerp(new T.Color(colors[i + 1]), t - i).getHexString();
  }
  const palette = Array.from({ length: 256 }, (_, i) => parseInt(color(i / 255).slice(1), 16));

  function init() {
    HV.roomData.zones.forEach(function (zone) {
      const { x0, x1, z0, z1 } = zone;
      const y = zone.floor === 1 ? 0 : HV.house.size.F2;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 96;
      const ctx = canvas.getContext('2d');
      const texture = new T.CanvasTexture(canvas);
      texture.encoding = T.sRGBEncoding;
      const mat = new T.MeshBasicMaterial({
        map: texture, transparent: true, opacity: 0.73, depthWrite: false,
        toneMapped: false, fog: false, polygonOffset: true, polygonOffsetFactor: -1
      });
      const plane = new T.Mesh(new T.PlaneGeometry(x1 - x0, z1 - z0), mat);
      plane.rotation.x = -Math.PI / 2;
      plane.position.set((x0 + x1) / 2, y + 0.085, (z0 + z1) / 2);
      HV.app.scene.add(plane);
      const label = HV.app.addLabel('', [plane.position.x, y + 0.75, plane.position.z], 'room map-tag');
      const mask = new Uint8Array(96 * 96);
      for (let j = 0; j < 96; j++) {
        for (let i = 0; i < 96; i++) {
          const p = [x0 + (i + .5) / 96 * (x1 - x0), y, z0 + (j + .5) / 96 * (z1 - z0)];
          mask[j * 96 + i] = HV.spatial.blocked(p) ? 0 : 255;
        }
      }
      surfaces.push({ zone, label, plane, ctx, texture, mask, image: ctx.createImageData(96, 96) });
    });
  }

  function paint(item, data, ratio) {
    const { ctx, image, texture } = item;
    if (metric !== 'activity') {
      ctx.fillStyle = color(ratio);
      ctx.fillRect(0, 0, 96, 96);
    } else {
      // 用各停留点的人·分钟数加权。色标固定，切换楼层时仍可对比。
      for (let y = 0, i = 0; y < 96; y++) {
        for (let x = 0; x < 96; x++, i += 4) {
          let heat = 0;
          for (const p of data.points) {
            const dx = (x + 0.5) / 96 - p.x, dz = (y + 0.5) / 96 - p.z;
            heat += p.minutes * Math.exp(-16 * (dx * dx + dz * dz));
          }
          const rgb = palette[Math.round(clamp(heat / metrics.activity[3]) * 255)];
          image.data[i] = rgb >> 16;
          image.data[i + 1] = (rgb >> 8) & 255;
          image.data[i + 2] = rgb & 255;
          image.data[i + 3] = item.mask[i / 4];
        }
      }
      ctx.putImageData(image, 0, 0);
    }
    texture.needsUpdate = true;
  }

  function update() {
    if (!saved) return;
    const container = document.getElementById('mapValues');
    if (!container) return;
    const C = HV.themes.comfort;
    const minute = Math.round(C.hour * 60);
    since = Math.min(since, minute);
    if (container.dataset.minute === String(minute)) return;
    container.dataset.minute = String(minute);
    const [, unit, low, high] = metrics[metric];
    const values = [];
    for (const item of surfaces) {
      const { zone, label, plane } = item;
      plane.visible = label.on = zone.floor === floor;
      if (!plane.visible) continue;
      const d = HV.roomData.read(zone, C, HV.themes.smart.ac, since);
      const value = d[metric], ratio = clamp((value - low) / (high - low));
      paint(item, d, ratio);
      const text = value.toFixed(metric === 'temp' ? 1 : 0);
      const tint = color(ratio);
      label.el.style.setProperty('--tint', tint);
      label.el.innerHTML = '<span>' + zone.name + '</span><b>' + text + ' ' + unit + '</b>';
      values.push({ zone, value, text, tint, ratio });
    }
    const maxTotal = Math.max(1, ...values.map(v => v.value));
    container.innerHTML = values.map(function (v) {
      return '<div class="map-row"><span>' + v.zone.name + '</span><div><i style="width:' +
        ((metric === 'activity' ? v.value / maxTotal : v.ratio) * 100) + '%;background:' + v.tint + '"></i></div><b>' + v.text + ' ' + unit + '</b></div>';
    }).join('');
    const peak = values.reduce((a, b) => a.value >= b.value ? a : b);
    const active = metric === 'activity';
    const title = active && !peak.value ? '暂无活动记录' :
      (active ? '停留最久' : '本层最高') + ' · ' + peak.zone.name + '　' + peak.text + ' ' + unit;
    const advice = {
      KITCHEN: '优先保持餐厨通道畅通', DINING: '餐桌周边预留通行空间', LIVING: '沙发与走廊间避免放置散凳',
      STUDY: '书桌侧重采光与新风', BATH1: '检查扶手和轮椅回转空间', BATH2: '注意干湿分区与通风'
    };
    document.getElementById('mapSummary').textContent = title + (active && peak.value ?
      '。' + (advice[peak.zone.id] || '保持床边至门口的通行净空') + '。' : '');
    if (active) {
      document.getElementById('mapRange').textContent = HV.ui.fmtHour(since / 60) + ' – ' + HV.ui.fmtHour(minute / 60);
    }
  }

  function frame() {
    const h = floor === 1 ? 0 : HV.house.size.F2;
    // 给右侧面板留出宽度，确保 16:9 与 16:10 均能看到整层。
    const side = document.getElementById('panel').offsetWidth;
    const width = Math.max(480, innerWidth - side - 150);
    const scale = Math.max(16.5 / width, 12.8 / Math.max(360, innerHeight - 180));
    const x = scale * (side - 74) / 2;
    const distance = innerHeight * scale / (2 * Math.tan(17 * Math.PI / 180));
    HV.flyTo([x, h + distance * 0.99, distance * 0.14], [x, h, 0], 0.72, 34);
  }

  function showFloor(n) {
    floor = n;
    Object.assign(HV.layers, { roof: false, cut: true, f2: n === 2, labels: true });
    HV.applyLayers();
    frame();
  }

  function enter(layers, origin) {
    if (!surfaces.length) init();
    const { camera, controls } = HV.app;
    saved = origin || {
      layers, p: camera.position.toArray(), t: controls.target.toArray(),
      fov: camera.fov, rotate: controls.autoRotate
    };
    controls.autoRotate = false;
    document.getElementById('btnTour').classList.remove('active');
    showFloor(floor);
  }

  function leave() {
    surfaces.forEach(function (item) { item.plane.visible = item.label.on = false; });
    const layers = saved.layers;
    HV.app.controls.autoRotate = saved.rotate;
    document.getElementById('btnTour').classList.toggle('active', saved.rotate);
    HV.flyTo(saved.p, saved.t, 0.72, saved.fov);
    saved = null;
    return layers;
  }

  function button(text, key, on) {
    return '<button class="btn' + (on ? ' on' : '') + '" data-map="' + key + '">' + text + '</button>';
  }

  function panel() {
    const [name, unit, lo, hi] = metrics[metric];
    const active = metric === 'activity';
    const C = HV.themes.comfort;
    return '<div class="p-eyebrow">SPATIAL ANALYSIS</div><h2 class="p-title">楼层分布</h2>' +
      '<div class="map-choice">' + button('一层', '1', floor === 1) + button('二层', '2', floor === 2) + '</div>' +
      '<div class="map-choice">' + Object.keys(metrics).map(k => button(metrics[k][0], k, k === metric)).join('') + '</div>' +
      '<div class="map-key"><div>' + name + ' · ' + unit + '<span>模拟数据</span></div>' +
      '<div class="map-scale" style="background:linear-gradient(90deg,' + colors.join(',') + ')"></div>' +
      '<div>' + lo + '<span>' + hi + '+</span></div></div>' +
      '<div id="mapValues"></div><div id="mapSummary"></div>' +
      (active ?
        '<div class="map-range">三口之家 <b id="mapRange"></b></div><div class="map-choice">' +
        button('从当前计时', 'reset', false) + button('从清晨回放', 'replay', false) + '</div>' +
        '<p class="p-desc">按三人作息累计室内停留，1 人停留 1 分钟计 1 人·分。色斑表示局部停留强度，标签为房间合计。外出和通行时间不计入。</p>' :
        '<div class="map-choice">' + button('开窗', 'win', C.winOpen) + button('遮阳', 'shade', C.shade) +
        button('空调新风', 'ac', HV.themes.smart.ac) + '</div>' +
        '<p class="p-desc">拖动时间轴或切换设备，比较各房间的变化。按日照、通风和模拟作息估算，色块代表房间均值。楼梯与过道不参与计算。</p>');
  }

  document.getElementById('panelBody').addEventListener('click', function (event) {
    const key = (event.target as HTMLElement).dataset.map;
    if (!key) return;
    if (metrics[key]) metric = key;
    else if (key === '1' || key === '2') showFloor(Number(key));
    else if (key === 'reset') since = Math.round(HV.themes.comfort.hour * 60);
    else if (key === 'replay') {
      since = 300;
      HV.themes.comfort.setHour(5);
      if (!HV.themes.comfort.playing) HV.themes.playDay();
    } else return HV.themes.toggle(key);
    HV.ui.renderPanel(true);
  });
  window.addEventListener('resize', function () { if (saved) frame(); });
  HV.roomMap = { enter, leave, update, panel, frame, get origin() { return saved; } };
})();
