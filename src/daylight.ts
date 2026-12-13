import * as T from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import * as echarts from 'echarts/core';
import { LineChart } from 'echarts/charts';
import { GridComponent, TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';

echarts.use([LineChart, GridComponent, TooltipComponent, CanvasRenderer]);

type Zone = { name: string, id: string, floor: number, x0: number, x1: number, z0: number, z1: number };
type Sample = { zone: Zone, point: T.Vector3, dx: number, dz: number };
type Season = 'summer' | 'winter' | 'equinox';

export function daylight(geometry: T.BufferGeometry) {
  const samples: Sample[] = [];
  const ray = new T.Ray();
  const cache = new Map<string, Uint8Array>();
  let bvh: MeshBVH;
  let grid: T.InstancedMesh;
  let chart: echarts.ECharts;
  let floor = 1, cumulative = false, shown = false, last = '', chartKey = '';

  // 计算的是建筑壳体对工作面的几何遮挡。关闭可视图层不改变计算边界。
  function init() {
    bvh = new MeshBVH(geometry);
    for (const zone of HV.roomData.zones as Zone[]) {
      const { x0, x1, z0, z1 } = zone;
      const nx = Math.ceil((x1 - x0) / .4), nz = Math.ceil((z1 - z0) / .4);
      const dx = (x1 - x0) / nx, dz = (z1 - z0) / nz;
      for (let i = 0; i < nx; i++) {
        for (let j = 0; j < nz; j++) {
          const point = new T.Vector3(x0 + (i + .5) * dx, (zone.floor - 1) * 3.6 + .8, z0 + (j + .5) * dz);
          samples.push({ zone, point, dx, dz });
        }
      }
    }
    grid = new T.InstancedMesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: .78, toneMapped: false }), samples.length);
    grid.visible = false;
    grid.frustumCulled = false;
    grid.name = 'SunExposure';
    HV.app.scene.add(grid);
  }
  function exposed(hour: number, season: Season, shade: boolean): Uint8Array {
    const key = [season, hour, shade].join('/');
    if (cache.has(key)) return cache.get(key);
    // 遮阳只会减少直射点，复用同一时刻的建筑遮挡结果。
    const open = shade && exposed(hour, season, false);
    const { alt, az } = HV.sim.solar(hour, season);
    ray.direction.set(-Math.sin(az) * Math.cos(alt), Math.sin(alt), Math.cos(az) * Math.cos(alt));
    const hit = new Uint8Array(samples.length);
    if (alt > 0) samples.forEach(({ point }, i) => {
      ray.origin.copy(point);
      if (open ? !open[i] : bvh.raycastFirst(ray, T.DoubleSide)) return;
      if (shade && HV.themes.comfort.blinds.some(({ g, west }) => {
        const { width, height } = g.children[0].geometry.parameters;
        const axis = west ? 'x' : 'z', along = west ? 'z' : 'x';
        const t = (g.position[axis] - point[axis]) / ray.direction[axis];
        const y = g.position.y - (point.y + ray.direction.y * t);
        return t > 0 && y >= 0 && y <= height && Math.abs(point[along] + ray.direction[along] * t - g.position[along]) < width / 2;
      })) return;
      hit[i] = 1;
    });
    cache.set(key, hit);
    return hit;
  }
  function daily(season: Season, shade: boolean) {
    const key = [season, 'day', shade].join('/');
    if (cache.has(key)) return cache.get(key);
    const total = new Uint8Array(samples.length);
    for (let t = 5.25; t < 21; t += .5) {
      exposed(t, season, shade).forEach((v, i) => { total[i] += v; });
    }
    cache.set(key, total);
    return total;
  }
  function mean(data: Uint8Array, room = '') {
    let area = 0, sum = 0;
    samples.forEach(({ zone, dx, dz }, i) => {
      if (zone.floor !== floor || (room && room !== zone.id)) return;
      area += dx * dz;
      sum += data[i] * dx * dz;
    });
    return sum / area;
  }
  function curves(shade: boolean, room: string) {
    const hours = Array.from({ length: 32 }, (_, i) => i * .5 + 5.25);
    const colors = ['#7dbeff', '#65d1c2', '#ffbe67'];
    const seasons: Season[] = ['winter', 'equinox', 'summer'];
    const series = seasons.map((season, i) => ({
      type: 'line', showSymbol: false, name: HV.sim.seasons[season].name, color: colors[i],
      data: hours.map(t => +(100 * mean(exposed(t, season, shade), room)).toFixed(1))
    }));
    chart.setOption({
      animation: false, grid: { left: 34, top: 16, right: 12, bottom: 24 },
      xAxis: { type: 'category', data: hours.map(h => HV.ui.fmtHour(h)), axisLabel: { color: '#b7c1cc', fontSize: 10 } },
      yAxis: { type: 'value', splitNumber: 3, axisLabel: { formatter: '{value}%', color: '#b7c1cc', fontSize: 10 },
        splitLine: { lineStyle: { color: '#ffffff19' } } },
      tooltip: { trigger: 'axis', confine: true, valueFormatter: (v: number) => v + '%' }, series
    });
  }
  function update() {
    if (!shown) return;
    const { hour, devices: { season, shade } } = HV.sim.state;
    const t = Math.round(hour * 12) / 12;
    const room = (document.getElementById('sampleRoom') as HTMLSelectElement).value;
    const key = [floor, cumulative, season, shade, t, room].join('/');
    if (key === last) return;
    last = key;
    const now = exposed(t, season, shade), day = daily(season, shade);
    const mat = new T.Matrix4(), cool = new T.Color(0x2266aa), gold = new T.Color(0xffbd4e), tint = cool.clone();
    grid.count = 0;
    samples.forEach(({ zone, dx, dz, point: p }, i) => {
      if (zone.floor !== floor || (room && room !== zone.id)) return;
      mat.makeScale(dx * .97, 1, dz * .97).setPosition(p.x, p.y, p.z);
      grid.setMatrixAt(grid.count, mat);
      grid.setColorAt(grid.count++, tint.copy(cool).lerp(gold, cumulative ? Math.min(1, day[i] / 12) : now[i]));
    });
    grid.instanceMatrix.needsUpdate = grid.instanceColor.needsUpdate = true;
    document.getElementById('sunNumbers').textContent = HV.ui.fmtHour(t) + ' · 直射 ' +
      (mean(now, room) * 100).toFixed(1) + '% · 日均 ' + (mean(day, room) / 2).toFixed(2) + ' h/点';
    if (chartKey !== [floor, shade, room].join('/')) {
      chartKey = [floor, shade, room].join('/');
      curves(shade, room);
    }
  }
  // 导览前两段的空闲帧内分批准备三季曲线。直接点播时仍可同步计算未命中的样本。
  let requested = false;
  function prepare() {
    if (requested || !window.requestIdleCallback) return;
    requested = true;
    let i = 0;
    const seasons: Season[] = ['winter', 'equinox', 'summer'];
    function batch(deadline: IdleDeadline) {
      if (!bvh) init();
      const end = Math.min(i + (deadline.didTimeout ? 1 : 2), 192);
      while (i < end && (deadline.didTimeout || deadline.timeRemaining() > 2)) {
        exposed(5.25 + (i % 32) * .5, seasons[Math.floor(i / 32) % 3], i >= 96);
        i++;
      }
      if (i < 192) requestIdleCallback(batch, { timeout: 150 });
    }
    requestIdleCallback(batch, { timeout: 150 });
  }
  function show(level: number, hours: boolean) {
    if (!bvh) init();
    if (!chart) {
      chart = echarts.init(document.getElementById('sunChart'));
      new ResizeObserver(() => chart.resize()).observe(document.getElementById('sunChart'));
    }
    if (level !== floor || !shown) {
      const select = document.getElementById('sampleRoom') as HTMLSelectElement;
      select.replaceChildren(new Option('整层', ''));
      for (const z of HV.roomData.zones) if (z.floor === level) select.add(new Option(z.name, z.id));
    }
    floor = level;
    cumulative = hours;
    grid.visible = shown = true;
    last = '';
    chart.resize();
    update();
  }
  function hide() { if (grid) grid.visible = shown = false; }
  return { show, hide, update, prepare, get visible() { return shown; }, exposed, daily, mean };
}
