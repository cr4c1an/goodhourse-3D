/* 无需浏览器或显卡。以固定作息验证模拟时间轴、能量守恒、雨水回用和感应照明。 */
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');
const { transformSync } = require('esbuild');
const window = {};
for (const name of ['rooms', 'room-data', 'simulation']) {
  const source = readFileSync(join(__dirname, '..', 'src', name + '.ts'), 'utf8');
  runInNewContext(transformSync(source, { loader: 'ts' }).code, { window, structuredClone });
}
const { HV } = window;
const { sim } = HV;
HV.residents = {
  days: [],
  occupancy(minute) {
    if (minute >= 1200 && minute < 1201) return { ENTRY: 1 };
    return { LIVING: 2 };
  }
};
const change = patch => sim.dispatch({ type: 'device', patch });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + ' ≠ ' + b);
function balance(e) {
  assert.ok(e.reference >= e.use - 1e-8 && e.referenceNow >= e.loadNow - 1e-8);
  near(e.gridNow + e.pvNow, e.loadNow + e.batteryNow);
  near(e.gen + e.bought + 4, e.use + e.sold + e.losses + e.battery);
  near(e.loads.reduce((a, b) => a + b, 0), e.use);
  near(1.86 + e.collected, e.water + e.tank + e.overflow);
  assert.ok(e.tank >= .9 - 1e-8 && e.tank <= 3 && e.battery >= 0 && e.battery <= e.capacity);
}

// 底栏“播放一天”沿用启动时的天气。拖动时间轴仍能查看曾经的降雨和设备记录。
sim.reset();
sim.playDay(5);
assert.equal(sim.step(32).energy.collected, 0);
sim.seek(8 + 51 / 60);
change({ rainOn: true });
sim.seek(9);
change({ winOpen: true });
sim.seek(10);
change({ rainOn: false });
const recorded = sim.seek(21).energy;
near(recorded.collected, 1.38);
assert.equal(sim.playDay().hour, 5);
sim.step(8);
assert.ok(!sim.state.devices.rainOn && sim.state.devices.winOpen);
assert.equal(sim.state.energy.collected, 0);
sim.dispatch({ type: 'play', playing: false });
const paused = sim.snapshot();
sim.reset();
sim.restore(paused);
sim.playDay();
assert.equal(sim.step(2).energy.collected, 0);
assert.equal(sim.seek(9).devices.rainOn, true);
near(sim.seek(21).energy.gen, recorded.gen);
near(sim.state.energy.collected, recorded.collected);
change({ rainOn: true, rainRate: 10 });
assert.equal(sim.playDay().hour, 5);
near(sim.step(12).energy.collected, 4.8);
assert.ok(sim.state.devices.rainOn && sim.state.devices.winOpen);
change({ rainOn: false });
assert.equal(sim.state.energy.rainNow, 0);
near(sim.step(2).energy.collected, 4.8);
balance(sim.state.energy);
console.log('通过 · 普通播放沿用晴雨与雨强、暂停还原、设备回放、手动停雨和原始天气记录');

sim.reset();
const dawn = sim.seek(5).energy;
assert.ok(dawn.batteryNow < 0 && dawn.pvNow === 0);
const morning = sim.seek(9).energy;
assert.ok(morning.batteryNow > 0);
const noon = sim.seek(12).energy;
assert.ok(noon.gridNow < 0 && noon.pvNow > noon.loadNow);
const night = sim.seek(21).energy;
assert.ok(night.gen > 25);
near(change({ pvOn: false }).energy.gen, night.gen);
for (const e of [dawn, morning, noon, night]) balance(e);

const first = sim.seek(9.125).energy;
near(change({ pvOn: false }).energy.gen, first.gen);
near(sim.seek(11.125).energy.gen, first.gen);
assert.equal(change({ batteryOn: false }).energy.batteryNow, 0);
const sunny = change({ pvOn: true }).energy;
const rainy = change({ rainOn: true, rainRate: 15, irrigation: true }).energy;
near(rainy.pvNow, sunny.pvNow * .25);
assert.equal(rainy.irrigating, false);
const full = sim.seek(13.125).energy;
near(full.tank, 3);
near(full.collected, 2.4);
assert.ok(full.overflow > 0);
change({ rainOn: false });
near(sim.seek(14.125).energy.water, .75);
const running = sim.state.energy;
near(running.pumpNow, .15);
const fault = change({ pumpFault: 2 }).energy;
near(fault.waterNow, 0);
near(running.loadNow - fault.loadNow, .15);
change({ pumpOn: false, pumpFault: 0 });
near(sim.seek(15.125).energy.water, .75);
change({ pumpOn: true });
const empty = sim.seek(20).energy;
near(empty.tank, .9);
assert.equal(empty.irrigating, false);
for (const e of [first, sunny, rainy, full, empty]) balance(e);

const saved = sim.snapshot();
sim.seek(10);
sim.dispatch({ type: 'speed', speed: 2 });
near(sim.step(10).energy.gen, empty.gen);
change({ eco: false });
sim.seek(9);
change({ ac: false });
assert.equal(sim.seek(20).events.length, 1);
assert.equal(sim.state.devices.pvOn, true);
assert.equal(sim.state.energy.collected, 0);
near(sim.restore(saved).energy.gen, empty.gen);
near(sim.state.energy.water, empty.water);
near(sim.state.energy.use, empty.use);
near(sim.state.energy.battery, empty.battery);

assert.ok(sim.state.lights.hall > 0 && sim.state.lights.living === 0);
assert.ok(sim.seek(20.1).lights.living > 0);
assert.equal(change({ light: false }).lights.living, 0);
assert.ok(sim.seek(12).lights.living > 0); // 雨天需要补光
sim.reset();
assert.equal(sim.seek(12).lights.living, 0);
const direct = sim.state.environment.lux;
const lightsOff = sim.state.energy.loadNow;
const manual = change({ overrides: { living: .5 } });
assert.equal(manual.lights.living, .5);
assert.equal(manual.lights.dining, 0);
near(manual.energy.loadNow - lightsOff, .016);
assert.equal(change({ overrides: {} }).lights.living, 0);
assert.ok(change({ shade: true }).environment.lux < direct);
change({ winOpen: true, flowOn: true });
assert.ok(change({ opening: .5 }).environment.ach < 6.2);
const locked = change({ arm: true });
assert.ok(!locked.devices.winOpen && !locked.devices.flowOn);
assert.ok(sim.dayInfo('summer').len > sim.dayInfo('winter').len);

HV.residents.days.push([{ from: 420, to: 450, room: 'KITCHEN', point: [3.4, 0, -2.75] }]);
const [point] = HV.roomData.visits('KITCHEN', 300, 450);
const room = HV.ROOMS.KITCHEN;
near(point.x * (room.x1 - room.x0) + room.x0, 3.4);
near(point.z * (room.z1 - room.z0) + room.z0, -2.75);
assert.equal(point.minutes, 30);
sim.reset();
sim.seek(5);
const early = sim.state.energy;
change({ eco: false, pvOn: false, batteryOn: false });
sim.seek(17);
const normal = sim.state.energy;
near(normal.loadNow, normal.referenceNow);
near(normal.use - early.use, normal.reference - early.reference);
near(normal.bought - early.bought, normal.use - early.use);
sim.seek(5);
change({ eco: true, pvOn: true, batteryOn: true });
sim.seek(17);
const green = sim.state.energy;
near(green.reference, normal.reference);
assert.ok(green.use < normal.use && green.bought < normal.bought);
console.log('通过 · 同天气、同作息、同设备需求的普通与节能方案对照');
console.log('通过 · 时间回放与分支、实时及累计电量平衡、雨水守恒、光照和作息联动');
