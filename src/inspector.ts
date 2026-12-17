import { sectionGeometry, type Axis, type Surface } from './section';
import { daylight } from './daylight';
import { mobility } from './mobility';
import { setupImporter } from './importer';

export const el = (id: string) => document.getElementById(id);
const input = (id: string) => el(id) as HTMLInputElement;
const titles = { sun: '采光', section: '剖面', access: '通行', service: '运维', import: '导入' };
type Tab = keyof typeof titles;

export function view() {
  const { camera, controls } = HV.app;
  return { p: camera.position.toArray(), t: controls.target.toArray(), fov: camera.fov,
    rotate: controls.autoRotate, layers: { ...HV.layers }, walk: HV.walk.active, grounded: HV.walk.grounded };
}
export function restoreView(saved: ReturnType<typeof view>) {
  Object.assign(HV.layers, saved.layers);
  HV.applyLayers();
  HV.app.controls.autoRotate = saved.rotate;
  el('btnTour').classList.toggle('active', saved.rotate);
  HV.flyTo(saved.p, saved.t, .45, saved.fov, () => { if (saved.walk) HV.walk.enter(saved.grounded); });
  HV.ui.buildDock();
}
export function cutFloor(level: number, court = false) {
  Object.assign(HV.layers, { roof: false, cut: true, f2: level === 2, labels: false });
  HV.applyLayers();
  const w = Math.max(450, innerWidth - el('panel').offsetWidth - 140);
  const scale = Math.max(15.8 / w, (court ? 20 : 12) / Math.max(360, innerHeight - 189));
  const x = scale * (el('panel').offsetWidth - 78) / 2;
  const d = innerHeight * scale / (2 * Math.tan(17 * Math.PI / 180));
  const y = (level - 1) * 3.6, z = court ? 4.3 : 0;
  HV.flyTo([x, y + d * .96, d * .28 + z], [x, y, z], .65, 34);
  HV.ui.buildDock();
}
export function inspector(geometry: import('three').BufferGeometry) {
  const panel = el('lab');
  panel.innerHTML = `
  <div class="panel-inner">
    <div class="lab-row"><b class="p-title">建筑工具</b><button class="p-close" id="labClose" aria-label="关闭工具">×</button></div>
    <div class="map-choice">${Object.keys(titles).map(k => '<button class="btn" data-tab="' + k + '">' + titles[k] + '</button>').join('')}</div>
    <section data-page="sun">
      <div class="lab-row"><select id="sunFloor" aria-label="采光楼层"><option value="1">一层</option><option value="2">二层</option></select>
        <select id="sampleRoom" aria-label="采光房间"></select>
        <select id="period" aria-label="时间范围"><option value="now">当前直射</option><option value="day">日累计</option></select></div>
      <div class="lab-row"><button class="btn" data-season="winter">冬至</button><button class="btn" data-season="equinox">春秋分</button>
        <button class="btn" data-season="summer">夏至</button><button class="btn" id="shadeSun">遮阳帘</button></div>
      <input id="sunHour" aria-label="日照时刻" type="range" min="5" max="21" step=".0833333333">
      <output id="sunNumbers"></output>
      <div class="map-scale" style="background:linear-gradient(90deg,#2266aa,#ffbd4e)"></div>
      <div class="lab-key"><span>阴影</span><span id="sunMax">直射</span></div>
      <div id="sunChart"></div>
      <div class="lab-key"><span style="color:#7dbeff">● 冬至</span><span style="color:#65d1c2">● 春秋分</span><span style="color:#ffbe67">● 夏至</span></div>
      <p class="p-desc">晴空几何直射面积比。按北京纬度，在离地 0.8 m 的工作面向太阳发射射线。计入建筑板件和遮阳帘，忽略天气、家具、树木和玻璃透射损失。当前值按 5 分钟取整，日累计每半小时采样一次。</p>
      <div class="lab-row"><button class="btn" id="airToggle">开窗通风</button><button class="btn" id="airSave">记录对照</button></div>
      <output id="airNow"></output><output id="airBefore"></output>
    </section>
    <section data-page="section" hidden>
      <p class="p-desc">沿坐标轴连续剖开住宅。金色表示静态建筑板件与裁剪面的交线所围区域。</p>
      <div class="lab-row"><select id="axis" aria-label="剖切轴"><option value="">完整建筑</option><option value="x">X · 东西</option><option value="y">Y · 高度</option><option value="z">Z · 南北</option></select>
        <button class="btn" id="reverse">反向</button><span id="offsetLabel"></span></div>
      <input id="offset" aria-label="剖切位置" type="range" step=".05" disabled>
      <div class="lab-row"><button class="btn" id="slice1">一层剖面</button><button class="btn" id="slice2">二层剖面</button><button class="btn" id="whole">恢复整栋</button></div>
      <div class="sec-h"><h3>渲染通道</h3></div>
      <div id="channels" class="lab-row">${Object.entries({pbr:'材质',normal:'法线',wire:'线框',uv:'UV2',ao:'环境遮蔽',sky:'天空漫反射',lamp:'室内光'}).map(([k,v])=>'<button class="btn" data-view="'+k+'">'+v+'</button>').join('')}</div>
      <p class="p-desc">UV2 显示光照图坐标。环境遮蔽、天空漫反射与室内光显示烘焙值，室内光合并了每个面的两路主要灯光。深灰色物件未参与烘焙。</p>
    </section>
    <section data-page="access" hidden>
      <div class="lab-row"><button id="fromCourt" class="btn">前庭 → 卧室</button><button id="fromBed" class="btn">卧室 → 卫生间</button></div>
      <div class="lab-row"><button class="btn" id="toLiving">卫生间 → 客厅</button><button class="btn" id="seat">收起淋浴座椅</button></div>
      <output id="routeStatus"></output>
      <div class="lab-row"><button class="btn" id="block">在玄关放置长凳</button><button class="btn" id="walkHere">入口步行</button></div>
      <p class="p-desc">轮椅宽 0.69 m，按 0.72 m 直径检查平面通行。入口坡道 1∶12，卧室和卫生间门洞均为 1 m。终点圆环直径 1.5 m，橙色表示周边净空不足。结果为几何估算，不作为无障碍合规结论。</p>
      <div class="lab-row"><select id="doorName" aria-label="门扇"></select><button id="doorState" class="btn">开关</button><button id="doorLock" class="btn">锁定</button></div>
      <p class="p-desc">R 操作最近的门。锁定门扇或放置长凳会触发正在进行的疏散路线重算。</p>
      <button class="btn" id="clearPath">重置门与障碍物</button>
    </section>
    <section data-page="service" hidden>
      <h3>庭院灌溉泵 P-01</h3>
      <p class="p-desc">东侧庭院 · 模拟温升与泵的启停联锁。雨天和低水位自动暂停灌溉。检修记录随模拟时间回放。</p>
      <output id="pumpReadout"></output>
      <div class="lab-row"><button class="btn" id="locate">设备定位</button><button class="btn" id="startPump">试运行</button><button class="btn" id="isolate">隔离设备</button></div>
      <div class="lab-row"><button class="btn" data-fault="1">温升预警</button><button class="btn" data-fault="2">故障停机</button><button class="btn" data-fault="0">检修复位</button></div>
    </section>
    <section data-page="import" id="importer" hidden></section>
  </div>`;
  const section = sectionGeometry(geometry), sun = daylight(geometry), access = mobility();
  setupImporter(el('importer'));
  const doors = HV.spatial.doors;
  doors.forEach((door, i) => (el('doorName') as HTMLSelectElement).add(new Option(door.name, String(i))));
  let sign = 1, active: Tab, saved: ReturnType<typeof view>;
  function slice() {
    const axis = input('axis').value as Axis;
    const x = +input('offset').value;
    el('offsetLabel').textContent = axis ? x.toFixed(2) + ' m' : '';
    section.slice(axis || null, x, sign);
    input('offset').disabled = !axis;
  }
  function axis(name: string, value = name === 'y' ? 2 : 0) {
    input('axis').value = name;
    const [min, max] = { x: [-6.5,6.5], y: [-.5,8.5], z: [-5.5,6] }[name] || [0,0];
    Object.assign(input('offset'), { min, max, value });
    sign = 1;
    slice();
  }
  function surface(mode: Surface) {
    section.surface(mode);
    panel.querySelectorAll<HTMLElement>('[data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === mode));
  }
  function applySun() {
    const level = +input('sunFloor').value;
    const day = input('period').value === 'day';
    el('sunMax').textContent = day ? '6 h 及以上' : '直射';
    sun.show(level, day);
    cutFloor(level);
  }
  function close(restore = true) {
    if (!active) return;
    if (active === 'section') { axis(''); surface('pbr'); }
    if (active === 'access') access.clear();
    if (active === 'service') { HV.pump.isolate(false); HV.select(null); }
    sun.hide();
    panel.hidden = true;
    document.body.classList.remove('in-lab');
    el('toolsButton').classList.remove('on');
    if (restore) restoreView(saved);
    active = null;
  }
  function open(tab: Tab = 'section') {
    if (HV.themes.active === 'map') HV.ui.setTheme('overview');
    if (active) close(true);
    else saved = view();
    active = tab;
    panel.hidden = false;
    document.body.classList.add('in-lab');
    el('toolsButton').classList.add('on');
    HV.app.controls.autoRotate = false;
    el('btnTour').classList.remove('active');
    panel.querySelectorAll<HTMLElement>('[data-page]').forEach(p => p.hidden = p.dataset.page !== tab);
    panel.querySelectorAll<HTMLElement>('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    if (tab === 'sun') applySun();
    if (tab === 'section') {
      Object.assign(HV.layers, { roof: true, f2: true, cut: false });
      HV.applyLayers();
      surface('pbr');
    }
    if (tab === 'service') HV.pump.focus();
    update();
  }
  const door = () => +input('doorName').value;
  const change = patch => HV.sim.dispatch({ type: 'device', patch });
  panel.onclick = event => {
    const b = (event.target as HTMLElement).closest('button');
    if (!b) return;
    const { tab, season, view, fault } = b.dataset;
    if (tab) open(tab as Tab);
    if (season) change({ season });
    if (view) surface(view as Surface);
    if (fault) HV.pump.set(+fault);
    update();
  };
  function air() {
    const { devices: d, environment: e } = HV.sim.state;
    return (d.winOpen ? '开窗' : '关窗') + ' · ' + e.ach.toFixed(1) + ' 次/h · ' + e.temp.toFixed(1) + ' ℃ · CO₂ ' + Math.round(e.co2) + ' ppm';
  }
  document.querySelectorAll('[data-theme]').forEach(b => b.addEventListener('click', () => close(), true));
  el('toolsButton').onclick = () => active ? close() : open();
  el('labClose').onclick = () => close();
  input('axis').onchange = () => axis(input('axis').value);
  input('offset').oninput = slice;
  el('reverse').onclick = () => { sign *= -1; slice(); };
  el('slice1').onclick = () => { axis('y', 1.6); HV.goCam('top'); };
  el('slice2').onclick = () => { axis('y', 5.2); HV.goCam('top'); };
  el('whole').onclick = () => { axis(''); surface('pbr'); HV.goCam('overview'); };
  input('sunFloor').onchange = input('period').onchange = applySun;
  input('sampleRoom').onchange = sun.update;
  input('sunHour').oninput = () => {
    HV.themes.comfort.playing = false;
    HV.sim.seek(+input('sunHour').value);
    sun.update();
  };
  el('shadeSun').onclick = () => HV.themes.toggle('shade');
  el('airSave').onclick = () => el('airBefore').textContent = '对照 · ' + air();
  el('airToggle').onclick = () => {
    if (HV.themes.active !== 'comfort') HV.ui.setTheme('comfort');
    const on = !HV.sim.state.devices.winOpen;
    change({ winOpen: on, flowOn: on });
  };
  el('fromCourt').onclick = () => { cutFloor(1,true); access.plan(); };
  el('fromBed').onclick = () => { cutFloor(1); access.plan('BEDROOM1','BATH1'); };
  el('toLiving').onclick = () => { cutFloor(1); access.plan('BATH1','LIVING'); };
  el('seat').onclick = () => { HV.spatial.toggleSeat(); HV.goCam('bath1'); };
  el('block').onclick = access.obstacle;
  el('walkHere').onclick = () => { close(false); HV.walk.exit(); HV.flyTo([-1.6,1.05,12],[-1.6,1.3,5],.65,65,() => HV.walk.enter(true)); };
  el('doorState').onclick = () => HV.spatial.toggleDoor(door());
  el('doorLock').onclick = () => HV.spatial.lockDoor(door(), !doors[door()].locked);
  el('clearPath').onclick = () => { access.clear(); HV.spatial.reset(); HV.themes.safety.replan(); };
  el('isolate').onclick = () => HV.pump.isolate(!HV.pump.isolated);
  el('locate').onclick = HV.pump.focus;
  el('startPump').onclick = () => change({ irrigation: true, rainOn: false });
  function update() {
    if (active === 'sun') {
      const { devices, hour } = HV.sim.state;
      input('sunHour').value = String(hour);
      panel.querySelectorAll<HTMLElement>('[data-season]').forEach(b => b.classList.toggle('on', b.dataset.season === devices.season));
      el('shadeSun').classList.toggle('on', devices.shade);
      el('airToggle').textContent = devices.winOpen ? '关闭窗户' : '开窗通风';
      el('airNow').textContent = air();
      sun.update();
    }
    if (active === 'access') {
      const d = doors[door()];
      el('seat').textContent = HV.spatial.seatDown ? '收起淋浴座椅' : '展开淋浴座椅';
      el('doorState').textContent = d.open ? '关闭' : '打开';
      el('doorLock').textContent = d.locked ? '解锁' : '锁定';
      el('block').textContent = HV.spatial.obstacle ? '移开长凳' : '在玄关放置长凳';
      el('routeStatus').textContent = access.status();
    }
  }
  return { open, close, update, sun, access, ...section, get active() { return active; }, get origin() { return active && saved; } };
}
