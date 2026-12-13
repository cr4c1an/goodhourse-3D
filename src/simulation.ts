/* 住宅的一天。引擎只处理可序列化状态，渲染层订阅变化。
 * 调时使用小时，step 使用播放秒数，居民表使用分钟，电量用 kWh，水量用 m³。 */
function createSimulation() {
  const HV = window.HV;
  const seasons = {
    winter: { name: '冬至', date: '12 月 22 日', day: 356, tMean: -3, tAmp: 5 },
    equinox: { name: '春秋分', date: '3 月 21 日', day: 80, tMean: 14, tAmp: 6 },
    summer: { name: '夏至', date: '6 月 21 日', day: 172, tMean: 27, tAmp: 5 }
  };
  type Season = keyof typeof seasons;
  type Levels = Record<string, number>;
  const defaults = {
    season: 'equinox' as Season, winOpen: false, flowOn: false, shade: false, arm: false, ac: true,
    cur: 'home', light: true, autoLight: true, brightness: 1, kelvin: 3500, overrides: {} as Levels,
    pvOn: true, batteryOn: true, eco: true, rainOn: false, rainRate: 15, irrigation: false, pumpOn: true, pumpFault: 0, opening: 1
  };
  type Devices = typeof defaults;
  type Action = { type: 'device', patch: Partial<Devices> } | { type: 'seek', hour: number } |
    { type: 'play', playing: boolean } | { type: 'speed', speed: number } | { type: 'reset' };
  type DeviceEvent = { hour: number, devices: Devices };
  interface Timeline {
    hour: number;
    speed: number;
    playing: boolean;
    season: Season;
    events: DeviceEvent[];
    history: DeviceEvent[] | null;
  }
  function initial(): Timeline {
    return { hour: 15.2, speed: 1, playing: false, season: defaults.season, events: [], history: null };
  }

  const rad = Math.PI / 180, latitude = 39.9, lat = latitude * rad;
  function declination(season: Season) {
    return 23.44 * rad * Math.sin(2 * Math.PI * (284 + seasons[season].day) / 365);
  }
  function solar(hour: number, season: Season) {
    const d = declination(season), H = (hour - 12) * 15 * rad;
    const alt = Math.asin(Math.sin(lat) * Math.sin(d) + Math.cos(lat) * Math.cos(d) * Math.cos(H));
    const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(lat) - Math.tan(d) * Math.cos(lat));
    return { alt, az };
  }
  function dayInfo(season: Season) {
    const d = declination(season);
    const half = Math.acos(-Math.tan(lat) * Math.tan(d)) / (15 * rad);
    return { rise: 12 - half, set: 12 + half, len: half * 2, noonAlt: 90 - latitude + d / rad };
  }
  function southSun({ alt, az }) {
    const cos = Math.cos(alt) * Math.cos(az);
    if (alt <= 0 || cos <= 0) return { cos: 0, open: 0 };
    // 0.9m 挑檐 / 2.7m 玻璃高度。
    return { cos, open: Math.max(0, 1 - Math.tan(alt) / Math.cos(az) / 3) };
  }

  const circuits = {
    living: 'LIVING', dining: 'DINING', kitchen: 'KITCHEN', bed1: 'BEDROOM1', bath1: 'BATH1',
    hall: 'ENTRY', study: 'STUDY', bed2: 'BEDROOM2', bed3: 'MASTER', bath2: 'BATH2',
    void: 'ENTRY', corridor: 'CORRIDOR'
  };
  const modes: Record<string, Levels> = {
    home: { living: .85, dining: .7, kitchen: .75, bed1: .5, bath1: .5, hall: .6,
      study: .8, bed2: .5, bed3: .5, bath2: .5, void: .5, corridor: .55 },
    away: {},
    movie: { living: .18, void: .12, hall: .2 },
    sleep: { bed2: .1, bed3: .12, corridor: .15 },
    guest: { living: 1, dining: .9, kitchen: .7, hall: .8, void: .9, bed3: .2 }
  };

  function sample(hour: number, d = devicesAt(hour), tank?: number, hours = 1 / 3600) {
    const weather = d.rainOn ? .25 : 1;
    const sun = solar(hour, d.season);
    const sinAlt = Math.sin(sun.alt), ss = southSun(sun);
    const dayFactor = Math.min(1, Math.max(0, (sinAlt - .02) / .45)) * weather;
    const direct = ss.cos * ss.open * weather * (d.shade ? .58 : 1);
    const { tMean, tAmp } = seasons[d.season];
    const out = tMean + Math.sin((hour - 9) * Math.PI / 12) * tAmp - (d.rainOn ? 2 : 0);
    const occupancy: Levels = HV.residents.occupancy(hour * 60);
    const people = Object.entries(occupancy).reduce((n, [room, count]) => n + (room === 'COURT' ? 0 : count), 0);
    const sunlight = dayFactor * (d.shade ? 380 : 900);
    const lights: Levels = {};
    let lampPower = 0;
    for (const circuit in circuits) {
      const present = occupancy[circuits[circuit]] || 0;
      const gain = d.autoLight ? (present ? Math.max(0, 1 - sunlight / 500) : 0) : 1;
      const scheduled = (modes[d.cur][circuit] || 0) * d.brightness * gain;
      const level = d.light ? (d.overrides[circuit] ?? scheduled) : 0;
      lights[circuit] = level;
      lampPower += .032 * level;
    }
    const lux = 5 + sunlight + lights.living * 420;
    const leakage = d.ac ? .9 : .35;
    const ach = leakage + (d.winOpen ? d.opening * (6.2 - leakage) : 0);
    let temp = 22 + (out - 21) * .3 + dayFactor * .8 + direct * 3.5 + people * .14 + lampPower * 2;
    if (d.winOpen) temp += (out - temp) * .35 * d.opening;
    const airLoad = (lo: number, hi: number) => d.ac ? Math.max(0, temp - hi, lo - temp) : 0;
    const ordinary = airLoad(22, 24);
    const conditioning = d.eco ? airLoad(20, 26) : ordinary;
    if (d.ac) temp += Math.sign(23 - temp) * conditioning * .75;
    const hum = 46 + (d.winOpen ? 6 : 0) + (d.rainOn ? d.winOpen ? 14 : 4 : 0) - (d.ac ? 4 : 0) + people * .9;
    const environment = { out, temp, hum, lux, dayFactor, ach, people };
    // 离线纯数据试算使用无遮挡水平板，住宅内使用实际阵列的受光投影。
    const dni = sun.alt > .02 ? 1.353 * Math.pow(.7, Math.pow(1 / sinAlt, .678)) : 0;
    const array = dni && HV.pv ? HV.pv.incidence(hour, d.season) : { projection: Math.max(0, sinAlt), clear: dni ? 1 : 0 };
    const pvNow = d.pvOn ? 8.25 * .8 * dni * array.projection * weather : 0;
    // 水泵仅在有水流时耗电。最后一段按余量折算运行时间，避免抽到保留水位后仍计费。
    const canPump = d.pumpOn && d.pumpFault !== 2 && d.irrigation && !d.rainOn;
    const waterNow = canPump ? Math.min(.75, Math.max(0, (tank ?? metersAt(hour).tank) - reserve) / hours) : 0;
    const pumpNow = waterNow * .2;
    const loads = [d.ac ? .08 + conditioning * .15 : 0, lampPower,
      occupancy.KITCHEN ? 1.2 : .05, occupancy.BATH1 || occupancy.BATH2 ? 1.3 : .02,
      (d.eco ? .055 : .11) + people * .034 + (d.cur === 'movie' ? .15 : 0) + pumpNow];
    // 同一时刻、天气、人员与设备需求。普通方案收窄温控区间，取消待机节能，全部由电网供电。
    const loadNow = loads.reduce((a, b) => a + b, 0);
    const referenceNow = loadNow + (d.eco ? .055 + .15 * (ordinary - conditioning) : 0);
    return { environment, lights, occupancy, pvClear: array.clear, pvNow, waterNow, pumpNow, loads, loadNow, referenceNow };
  }

  // 储能额定 10 kWh，双向逆变 3 kW，单向效率 95%。正数为充电、购电。
  const capacity = 10, eta = .95, reserve = .9;
  function counters() {
    return {
      gen: 0, use: 0, reference: 0, breakdown: [0, 0, 0, 0, 0], battery: 4, losses: 0, bought: 0, sold: 0,
      water: 0, collected: 0, overflow: 0, tank: 1.86, co2: 620
    };
  }
  type Meters = ReturnType<typeof counters>;
  function flows(m: Meters, d: Devices, { pvNow, loadNow, waterNow, pumpNow }, hours: number) {
    const net = pvNow - loadNow;
    const charge = d.batteryOn ? Math.min(3, Math.max(0, net), (capacity - m.battery) / (eta * hours)) : 0;
    const discharge = d.batteryOn ? Math.min(3, Math.max(0, -net), m.battery * eta / hours) : 0;
    const batteryNow = charge - discharge;
    const gridNow = batteryNow - net;
    const rainNow = d.rainOn ? d.rainRate * .08 : 0; // 100㎡ 汇水面 × 降雨强度 × 80% 收集率
    return { pvNow, loadNow, batteryNow, gridNow, rainNow, waterNow, pumpNow };
  }
  function integrate(m: Meters, from: number, to: number) {
    const h = (from + to) / 2, dt = to - from, d = devicesAt(h);
    const point = sample(h, d, m.tank, dt);
    const f = flows(m, d, point, dt);
    const delta = f.batteryNow * dt * (f.batteryNow > 0 ? eta : 1 / eta);
    m.battery = Math.max(0, Math.min(capacity, m.battery + delta));
    m.losses += f.batteryNow * dt - delta;
    m.bought += Math.max(0, f.gridNow) * dt;
    m.sold += Math.max(0, -f.gridNow) * dt;
    m.gen += f.pvNow * dt;
    m.use += f.loadNow * dt;
    m.reference += point.referenceNow * dt;
    point.loads.forEach((p, i) => { m.breakdown[i] += p * dt; });
    m.collected += f.rainNow * dt;
    m.water += f.waterNow * dt;
    m.tank += (f.rainNow - f.waterNow) * dt;
    m.overflow += Math.max(0, m.tank - 3);
    m.tank = Math.min(3, m.tank);
    const { people, ach } = point.environment;
    const target = 420 + people * 95 / ach;
    m.co2 = target + (m.co2 - target) * Math.exp(-ach * dt);
  }

  const timeline = initial();
  const cache = [counters()];
  let base = { ...defaults };
  function devicesAt(hour: number) {
    for (let i = timeline.events.length - 1; i >= 0; i--) {
      const event = timeline.events[i];
      if (event.hour <= hour) return event.devices;
    }
    return base;
  }
  // 仅缓存整分钟；最后不足一分钟的步长不入缓存，调时和播放的结果与帧率无关。
  function advance(prev: Meters, from: number, to: number) {
    const m = { ...prev, breakdown: prev.breakdown.slice() };
    for (const e of timeline.events) {
      if (e.hour >= to) break;
      if (e.hour > from) {
        integrate(m, from, e.hour);
        from = e.hour;
      }
    }
    if (to > from) integrate(m, from, to);
    return m;
  }
  function metersAt(hour: number): Meters {
    const minute = Math.floor(hour * 60);
    for (let i = cache.length; i <= minute; i++) cache.push(advance(cache[i - 1], (i - 1) / 60, i / 60));
    return advance(cache[minute], minute / 60, hour);
  }
  function read() {
    const { hour } = timeline;
    const meters = metersAt(hour);
    const { co2, breakdown, ...totals } = meters;
    const devices = devicesAt(hour);
    const point = sample(hour, devices, meters.tank);
    const power = flows(meters, devices, point, 1 / 3600);
    const energy = {
      ...totals, ...power, referenceNow: point.referenceNow, pvClear: point.pvClear, capacity, loads: breakdown, tankK: totals.tank / 3,
      irrigating: power.waterNow > 0, co2: totals.gen * .5703
    };
    return { ...timeline, devices, energy, lights: point.lights, occupancy: point.occupancy,
      environment: { ...point.environment, co2 } };
  }
  type HouseState = ReturnType<typeof read>;
  let state: HouseState;
  type Listener = (s: HouseState, changed: boolean) => void;
  const listeners = new Set<Listener>();
  function sync(force = false) {
    const before = state;
    state = read();
    for (const listener of listeners) listener(state, force || before?.devices !== state.devices);
    return state;
  }
  function move(hour: number, changed = false) {
    timeline.hour = Math.min(21, Math.max(5, hour));
    if (timeline.hour === 21) timeline.playing = false;
    return sync(changed);
  }
  function step(seconds: number) {
    return move(timeline.hour + seconds * .5 * timeline.speed);
  }
  // 拖动时间轴查看原始记录。播放中的暂停、继续和导览快照保留临时天气。
  function restoreHistory() {
    if (!timeline.history) return false;
    timeline.events = timeline.history;
    timeline.history = null;
    cache.length = 1;
    return true;
  }
  function seek(hour: number) {
    return move(hour, restoreHistory());
  }
  function playDay(hour = timeline.hour === 21 ? 5 : timeline.hour) {
    const { rainOn, rainRate } = state.devices;
    timeline.playing = true;
    if (timeline.history && hour === timeline.hour) return sync();
    const restored = restoreHistory();
    const start = devicesAt(hour);
    const differs = (d: Devices) => d.rainOn !== rainOn || d.rainRate !== rainRate;
    if (!differs(start) && !timeline.events.some(e => e.hour > hour && differs(e.devices))) return move(hour, restored);
    // 按当前天气播放。保留开窗、用电等设备时间点，沿用同一条水电积分路径。
    timeline.history = timeline.events;
    timeline.events = timeline.history.filter(e => e.hour < hour);
    timeline.events.push({ hour, devices: { ...start, rainOn, rainRate } });
    for (const e of timeline.history) {
      if (e.hour > hour) timeline.events.push({ hour: e.hour, devices: { ...e.devices, rainOn, rainRate } });
    }
    cache.length = Math.min(cache.length, Math.floor(hour * 60) + 1);
    return move(hour, true);
  }
  function snapshot() {
    return structuredClone(timeline);
  }
  function restore(saved: Timeline) {
    Object.assign(timeline, structuredClone(saved));
    base = { ...defaults, season: saved.season };
    cache.length = 1;
    return sync(true);
  }
  function reset() { return restore(initial()); }

  function dispatch(action: Action) {
    if (action.type === 'seek') return seek(action.hour);
    if (action.type === 'reset') return reset();
    if (action.type === 'play') timeline.playing = action.playing;
    if (action.type === 'speed') timeline.speed = action.speed;
    if (action.type === 'device') {
      const { hour } = timeline;
      const { season, ...patch } = action.patch;
      // 季节选的是整天的日期；其它开关只影响操作之后，回拨后修改则丢弃未来分支。
      if (season && season !== timeline.season) {
        timeline.season = season;
        base = { ...defaults, season };
        for (const e of timeline.events) e.devices.season = season;
        for (const e of timeline.history ?? []) e.devices.season = season;
        cache.length = 1;
      }
      if (Object.keys(patch).length) {
        const devices = { ...devicesAt(hour), ...patch };
        if (patch.arm) devices.winOpen = false;
        if (patch.flowOn) devices.winOpen = true;
        if (!devices.winOpen) devices.flowOn = false;
        timeline.history = null;
        timeline.events = timeline.events.filter(e => e.hour < hour);
        timeline.events.push({ hour, devices });
        cache.length = Math.min(cache.length, Math.floor(hour * 60) + 1);
      }
    }
    return sync(action.type === 'device');
  }
  return {
    seasons, latitude, dayInfo, solar, southSun, sample, circuits,
    get state() { return state; },
    subscribe(fn: Listener) {
      listeners.add(fn);
      state ??= read();
      fn(state, true);
      return () => listeners.delete(fn);
    },
    select<T>(selector: (s: HouseState) => T) { return selector(state); },
    refreshFrom(hour: number) {
      cache.length = Math.min(cache.length, Math.floor(hour * 60) + 1);
      return sync(true);
    },
    dispatch, step, seek, playDay, snapshot, restore, reset
  };
}

window.HV.simulation = window.HV.sim = createSimulation();
declare global {
  type Simulation = ReturnType<typeof createSimulation>;
}
