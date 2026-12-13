import { el, view, restoreView, cutFloor } from './inspector';
import { cinema, readings } from './cinema';

type Theme = 'safety' | 'comfort' | 'green' | 'smart';
type Scene = {
  id: string, title: string, theme: Theme, hour: number, duration: number,
  steps: [number, string, () => void][]
};

function chapters(): Scene[] {
  const { sim, spatial, themes, inspector, pump } = HV;
  const { smart, safety } = themes;
  const set = patch => sim.dispatch({ type: 'device', patch });
  const day = (key: string, h: number) => { set({ season: key }); sim.seek(h); };
  const play = (speed: number) => { themes.comfort.speed = speed; themes.comfort.playing = true; };
  const stop = () => { themes.comfort.playing = false; };
  return [
    { id: 'access', title: '无障碍入户', theme: 'comfort', hour: 7.6, duration: 35, steps: [
      [0, '从前庭出发，沿 1∶12 坡道进入一层卧室。', () => {
        inspector.open('access'); cutFloor(1, true); inspector.access.plan();
      }],
      [7, '玄关加一张长凳，检查轮椅还能否通过。', () => inspector.access.obstacle()],
      [10, '移开长凳，重新计算整条轮椅路线。', () => inspector.access.obstacle()],
      [27, '从卧室转向卫生间，观察门洞和终点净空。', () => {
        cutFloor(1); inspector.access.plan('BEDROOM1','BATH1');
      }]
    ] },
    { id: 'call', title: '长者一键求助', theme: 'safety', hour: 8, duration: 14, steps: [
      [0, '卧室呼叫器发出求助，查看服务台接收记录。', () => themes.call(0)],
      [2.4, '物业终端显示呼叫房间与设备编号。', () => HV.hub.showDesk()],
      [4, '服务台确认，设备状态灯恢复绿色。', () => safety.acknowledge()],
      [7, '在卫生间再次触发，核对房间与人员位置。', () => themes.call(1)],
      [11, '应答第二次呼叫，核对本次演练日志。', () => safety.acknowledge()]
    ] },
    { id: 'daylight', title: '采光与通风', theme: 'comfort', hour: 9.5, duration: 22, steps: [
      [0, '冬至上午，蓝色为阴影，金色为室内直射区。', () => {
        day('winter', 9.5); inspector.open('sun'); el('airSave').click();
      }],
      [4, '比较同一时刻的夏至阳光和挑檐遮挡。', () => day('summer', 9.5)],
      [8, '切到春秋分并放下遮阳帘，观察采光面积。', () => { day('equinox', 11); set({ shade: true }); }],
      [12, '打开窗扇。流线示意通风方向，数值来自换气模型。', () => {
        set({ shade: false });
        el('airSave').click();
        set({ winOpen: true, opening: 1, flowOn: true }); play(.25);
      }],
      [18, '返回室内看窗扇和流线，比较关窗前后的换气量。', () => {
        stop(); inspector.close(false); Object.assign(HV.layers, { roof: true, f2: true, cut: false }); HV.applyLayers(); HV.goCam('living');
      }]
    ] },
    { id: 'energy', title: '光伏与储能', theme: 'green', hour: 6.5, duration: 20, steps: [
      [0, '跟随太阳观察屋顶发电、家庭负荷和电池充电。', () => {
        day('summer', 6.5); HV.goCam('f2'); play(2);
      }],
      [6, '正午切换降雨，比较发电量与电网流向。', () => { stop(); sim.seek(12.5); set({ rainOn: true }); }],
      [10, '雨停后进入傍晚，太阳落下，储能转为供电。', () => {
        set({ rainOn: false }); sim.seek(17.5); play(1);
      }],
      [16, '断开电池，对比电网购电功率。', () => { stop(); set({ batteryOn: false }); }]
    ] },
    { id: 'water', title: '雨水收集与灌溉', theme: 'green', hour: 14, duration: 15, steps: [
      [0, '屋面集水，经雨管和过滤器流向东侧地下蓄水池。', () => {
        set({ rainOn: true, rainRate: 10 }); HV.goCam('harvest'); play(.5);
      }],
      [4, '剖开地面与池壁，观察地下蓄水和溢流。', () => {
        themes.toggle('tank'); HV.goCam('underground');
      }],
      [8, '停雨后启动庭院灌溉，核对水量变化。', () => {
        set({ rainOn: false, irrigation: true }); HV.flyTo([13,4,13],[7,0,5],1,42);
      }]
    ] },
    { id: 'service', title: '灌溉泵巡检', theme: 'smart', hour: 16, duration: 16, steps: [
      [0, '定位东侧水泵，读取试运行流量。', () => {
        inspector.open('service'); set({ rainOn: false, irrigation: true });
      }],
      [4, '模拟温升，设备进入预警状态。', () => { sim.seek(16.1); pump.set(1); }],
      [8, '模拟停机，观察水流和泵功率归零。', () => { sim.seek(16.2); pump.set(2); }],
      [12, '复位并恢复供水，核对巡检记录。', () => { sim.seek(16.3); pump.set(0); }]
    ] },
    { id: 'lights', title: '人在灯亮', theme: 'smart', hour: 19.08, duration: 22, steps: [
      [0, '黄昏回家，比较走廊、餐厅和客厅的人数与灯光。', () => {
        day('winter', 19.08); cutFloor(1); smart.scene('home'); play(.1);
      }],
      [7, '进入客厅。自动照明依照在室人数和日光调节。', () => {
        stop(); sim.seek(19.95);
        Object.assign(HV.layers, { roof: true, cut: false, f2: true }); HV.applyLayers(); HV.goCam('living');
      }],
      [12, '切换影音，观察窗帘、色温和灯光功率。', () => smart.scene('movie')],
      [17, '恢复回家模式，交还传感器自动调光。', () => smart.scene('home')]
    ] },
    { id: 'fire', title: '动态疏散演练', theme: 'safety', hour: 20.7, duration: 33, steps: [
      [0, '模拟厨房事件，观察主卧至院内集合点的路线。', () => {
        safety.source = 'KITCHEN'; safety.startRoom = 'MASTER'; safety.run('fire');
      }],
      [2, '在玄关放置长凳，观察路线改走侧门。', () => spatial.toggleObstacle()],
      [7, '跟随人物到一层，核对门扇、路线和预计用时。', () => {
        HV.layers.f2 = false; HV.applyLayers(); HV.flyTo([2.5,18,17],[0,0,3],1,46);
      }],
      [28, '查看演练记录。可自行切换起点或调整障碍物。', () => HV.goCam('entry')]
    ] }
  ];
}

export function tour() {
  const scenes = chapters(), director = cinema();
  const stage = document.body;
  const metrics = el('guideMetrics'), clock = el('chapterClock');
  let nextReading = 0;
  function presentation(on: boolean) {
    stage.classList.toggle('presenting', on);
    if (on) stage.dataset.chapter = current.id;
    else delete stage.dataset.chapter;
    nextReading = 0;
  }
  function frame() {
    if (!current || manual) return;
    director.direct(current.id, time, current.duration);
    if (time < nextReading) return;
    nextReading = time + .125;
    clock.textContent = HV.ui.fmtHour(HV.sim.state.hour);
    const rows = readings(current.id);
    if (metrics.childElementCount !== rows.length) {
      metrics.innerHTML = rows.map(() => '<div><small></small><b></b></div>').join('');
    }
    rows.forEach(([label, value], i) => {
      const row = metrics.children[i];
      if (row.firstChild.textContent !== label) row.firstChild.textContent = label;
      if (row.lastChild.textContent !== value) row.lastChild.textContent = value;
    });
  }
  const floor = el('sunFloor') as HTMLSelectElement, period = el('period') as HTMLSelectElement;
  const menu = el('guideMenu'), player = el('guidePlayer'), play = el('playChapter');
  const labels = { safety:'安全', comfort:'舒适', green:'绿色', smart:'智慧' };
  const { sim, inspector, spatial, themes, ui } = HV;
  let current: Scene, time = 0, step = 0, paused = false, all = false, manual = false;
  let saved: ReturnType<typeof capture>;
  let wasPlaying = false;
  function capture() {
    return { view: inspector.origin || view(), mapOrigin: HV.roomMap.origin, sim: sim.snapshot(), space: spatial.snapshot(), theme: themes.active,
      floor: floor.value, period: period.value, air: el('airBefore').textContent,
      tankCut: themes.green.tankCut, call: themes.safety.callIndex, source: themes.safety.source,
      start: themes.safety.startRoom };
  }
  function clean() {
    inspector.close(false);
    inspector.access.clear();
    themes.safety.reset();
    if (themes.active === 'map') ui.setTheme('overview');
    themes.green.tankCut = false;
    HV.walk.exit();
    HV.app.controls.autoRotate = false;
    el('btnTour').classList.remove('active');
    HV.select(null);
  }
  function exit() {
    menu.hidden = player.hidden = true;
    if (!current) return;
    clean();
    presentation(false);
    current = null;
    paused = manual = all = false;
    Object.assign(themes.safety, { callIndex: saved.call, source: saved.source, startRoom: saved.start });
    floor.value = saved.floor;
    period.value = saved.period;
    el('airBefore').textContent = saved.air;
    themes.green.tankCut = saved.tankCut;
    sim.restore(saved.sim);
    ui.setTheme(saved.theme, saved.mapOrigin);
    spatial.restore(saved.space);
    restoreView(saved.view);
    ui.renderPanel();
  }
  function load(id: string, continuous = false) {
    const next = scenes.find(s => s.id === id);
    if (!next) throw Error('没有该演示 ' + id);
    if (!current) {
      themes.safety.reset();
      saved = capture();
    }
    clean();
    current = next;
    presentation(true);
    if (id === 'daylight') { floor.value = '1'; period.value = 'now'; }
    if (continuous) inspector.sun.prepare();
    all = continuous;
    step = time = 0;
    paused = manual = false;
    menu.hidden = true;
    player.hidden = false;
    el('chapterName').textContent = next.title;
    el('chapterNo').textContent = '0' + (scenes.indexOf(current) + 1) + ' / 08  ·  ' + labels[next.theme];
    el('chapterMode').textContent = '自由操作';
    el('chapterMode').hidden = false;
    play.textContent = '暂停';
    Object.assign(HV.layers, { roof: true, f2: true, cut: false, labels: true });
    HV.applyLayers();
    spatial.reset();
    sim.reset();
    sim.seek(current.hour);
    ui.setTheme(current.theme);
    tick(0);
  }
  function liveDrill() { return ['access','call','fire'].includes(current.id); }
  function pause() {
    if (!current) return;
    if (time >= current.duration) return load(current.id, all);
    if (manual) {
      if (liveDrill() || themes.active !== current.theme || HV.inspector.active !== activeTab) return load(current.id, all);
      HV.walk.exit();
      HV.app.controls.autoRotate = false;
      if (wasPlaying) themes.comfort.playing = true;
      presentation(true);
      el('chapterMode').hidden = false;
      el('chapterText').textContent = current.steps[step - 1][1];
    }
    manual = false;
    paused = !paused;
    play.textContent = paused ? '继续' : '暂停';
  }
  let activeTab;
  function takeover() {
    if (!current || manual || stage.classList.contains('testing')) return;
    activeTab = inspector.active;
    wasPlaying = themes.comfort.playing;
    HV.cancelFlight();
    presentation(false);
    el('chapterMode').hidden = true;
    paused = manual = true;
    play.textContent = liveDrill() ? '重播本段' : '继续';
    themes.comfort.playing = false;
    el('chapterText').textContent = liveDrill() ? '自由操作中。人物和设备仍在运行，返回导览会重播本段。' :
      '自由操作中。切换模块或工具后，继续将重播本段。';
  }
  function tick(dt: number) {
    if (!current || paused) return;
    time += dt;
    while (step < current.steps.length && time >= current.steps[step][0]) {
      const [, text, action] = current.steps[step++];
      el('chapterText').textContent = text;
      action();
    }
    el('chapterProgress').style.width = Math.min(100, time * 100 / current.duration) + '%';
    if (time < current.duration) return;
    if (all && current !== scenes.at(-1)) return advance(1);
    paused = true;
    play.textContent = '重播';
    el('chapterText').textContent = all ? '八段演示已结束，可退出并恢复原场景。' : '本段结束，可自由操作或进入下一段。';
  }
  function advance(n: number) { load(scenes[(scenes.indexOf(current) + n + scenes.length) % scenes.length].id, all); }
  el('chapterList').innerHTML = scenes.map((c, i) =>
    '<button data-chapter="' + c.id + '"><small>0' + (i + 1) + '　' + labels[c.theme] + '</small>' + c.title + '</button>').join('');
  menu.onclick = e => {
    const button = (e.target as HTMLElement).closest('button');
    if (button?.dataset.chapter) load(button.dataset.chapter);
  };
  el('guideButton').onclick = () => { menu.hidden = !menu.hidden; if (current && !paused) pause(); };
  el('guideClose').onclick = () => { menu.hidden = true; };
  el('allChapters').onclick = () => load(scenes[0].id, true);
  el('endGuide').onclick = exit;
  el('restartChapter').onclick = () => load(current.id, all);
  el('prevChapter').onclick = () => advance(-1);
  el('nextChapter').onclick = () => advance(1);
  play.onclick = pause;
  el('chapterMode').onclick = takeover;
  el('chapterMenu').onclick = () => el('guideButton').click();
  HV.app.renderer.domElement.addEventListener('wheel', takeover, { passive: true });
  document.addEventListener('pointerdown', e => {
    if (!(e.target as HTMLElement).closest('#guidePlayer,#guideMenu,#guideButton,#lab')) takeover();
  }, true);
  // 等控件处理完本次点击再收起导览布局，避免按下瞬间按钮移位。
  el('lab').addEventListener('click', e => {
    if (e.isTrusted && (e.target as HTMLElement).closest('button,input,select')) takeover();
  });
  window.addEventListener('keydown', e => {
    if (document.querySelector('dialog:modal') || el('gallery').classList.contains('open')) return;
    if (stage.classList.contains('testing')) {
      e.stopPropagation();
      if (!e.ctrlKey && !e.metaKey && !e.altKey) e.preventDefault();
      if (e.key === 'Escape') exit();
      return;
    }
    if (e.repeat || e.altKey || e.ctrlKey || e.metaKey || (e.target as HTMLElement).matches('input,textarea,select')) return;
    if (current && !manual && /^Arrow(Left|Right)$/.test(e.key)) {
      e.preventDefault();
      advance(e.key === 'ArrowLeft' ? -1 : 1);
    } else if (e.key === 'Escape') {
      if (!menu.hidden) menu.hidden = true;
      else if (current) exit();
      else inspector.close();
    } else if (e.code === 'KeyH') document.body.classList.toggle('uncluttered');
    else if (current && e.code === 'Space') { e.preventDefault(); pause(); }
    else if (/^(Key[WASDFRQE]|Digit[1-6])$/.test(e.code)) takeover();
  }, true);
  sim.loadScenario = load;
  sim.resetScenario = () => current ? load(current.id, all) : themes.resetVisuals();
  return { scenes, load, exit, pause, tick, takeover, frame, get id() { return current?.id; },
    get interrupted() { return !current || !all || manual; },
    get finished() { return current === scenes.at(-1) && time >= current.duration; },
    get frozen() { return paused && !manual; }, get time() { return time; } };
}
