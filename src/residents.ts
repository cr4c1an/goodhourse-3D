/* 居民日程、空间移动和分区灯控共用同一条时间线，时间单位为分钟。 */
import * as T from 'three';
import { mergeBufferGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createPerson, loadPeople } from './person';

const HV = window.HV;
const family = [
  { name: '林先生', avatar: 'male', h: 1.74 },
  { name: '陈女士', avatar: 'female', h: 1.64 },
  { name: '小林', avatar: 'young', h: 1.79 }
] as const;
// 三个坐垫朝向电视。过道和疏散仍使用沙发前的可通行落脚点。
const sofa = [[-5.08, 0, 2.26], [-5.11, 0, 1.72], [-5.07, 0, 2.81]];

type Visit = { from: number, to: number, room: string, point: number[], face: number };
type Trip = {
  from: number, to: number, path: number[][], lengths: number[], length: number,
  departure: number, arrival: number, samples: number[][]
};
type Segment = Visit | Trip;
type Plan = Segment[][];
const days: Plan = [], standard: Plan = [];
const residents: ReturnType<typeof createPerson>[] = [];
let hidden: number | null = null;
let chair: ReturnType<typeof makeWheelchair>;
const lerp = T.MathUtils.lerp;
const blocked = (p: number[]) => HV.spatial.blocked(p, false, true);

// 热图坐标可能落在家具上。寻找邻近且可从房门走到的点，给同时停留的人留出空间。
function locate(visit: Visit, previous: Visit[]): Visit {
  const {room, from, to} = visit;
  const zone = HV.roomData.zones.find(r => r.id === room);
  const [x, , z] = visit.point, anchor = HV.spatial.points[room];
  const occupied = previous.filter(p => p.room === room && p.from < to && p.to > from);
  const candidates = [];
  for (let i = zone.x0 + .3; i < zone.x1 - .25; i += .2) {
    for (let j = zone.z0 + .3; j < zone.z1 - .25; j += .2) {
      const point = [i, anchor[1], j];
      if (HV.spatial.blocked(point) || occupied.some(p => Math.hypot(i - p.point[0], j - p.point[2]) < .72)) continue;
      candidates.push({ point, distance: Math.hypot(x - i, z - j) });
    }
  }
  candidates.sort((a, b) => a.distance - b.distance);
  const point = candidates.find(c => blocked(anchor) || HV.spatial.route(anchor, c.point).length)?.point ?? anchor;
  const face = Math.atan2((zone.x0 + zone.x1) / 2 - point[0], (zone.z0 + zone.z1) / 2 - point[2]);
  return { from, to, room, point, face };
}

function travel(a: Visit, b: Visit, placed: Visit[]): Trip | null {
  const avoid = placed.filter(p => p.from < b.from && p.to > a.to).map(p => [...p.point, .27]);
  let path = HV.spatial.route(a.point, b.point, false, avoid);
  if (!path.length) path = HV.spatial.route(a.point, b.point);
  const lengths = [0], samples: number[][] = [];
  for (let k = 1; k < path.length; k++) {
    const [x, y, z] = path[k], [u, v, w] = path[k - 1];
    const d = Math.hypot(x - u, y - v, z - w);
    lengths.push(lengths[k - 1] + d);
    // 10 cm 导航网格。采样点只生成一次，改锁或挪动家具时检查经过的路径。
    const steps = Math.ceil(d * 25);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      samples.push([lerp(u, x, t), lerp(v, y, t), lerp(w, z, t)]);
    }
    samples.push(path[k]);
  }
  const length = lengths.at(-1);
  if (!length) return null;
  return { from: a.to, to: b.from, path, lengths, length, departure: a.face, arrival: b.face, samples };
}

function schedule() {
  const placed: Visit[] = [];
  const plans: Visit[][] = [];
  for (const [index, routine] of HV.roomData.routines.entries()) {
    const stops: Visit[] = [];
    for (const [from, to, room, u, v] of routine) {
      const last = stops.at(-1);
      const zone = HV.roomData.zones.find(r => r.id === room);
      const point = [lerp(zone.x0, zone.x1, u), (zone.floor - 1) * 3.6, lerp(zone.z0, zone.z1, v)];
      if (last && from - last.to >= 30) {
        const court = index === 0 ? HV.spatial.points.COURT : HV.spatial.points.EXIT;
        stops.push({ from: last.to + 5, to: from - 5, room: 'COURT', point: court, face: Math.PI });
      }
      stops.push(locate({from, to, room, point, face: 0}, placed));
    }
    plans.push(stops);
    placed.push(...stops);
  }
  // 先放好所有人再规划路线，避免前一个人的路穿过后一个人的落脚点。
  for (const stops of plans) {
    const day: Segment[] = [stops[0]];
    for (let i = 1; i < stops.length; i++) {
      day.push(travel(stops[i - 1], stops[i], placed), stops[i]);
    }
    standard.push(day);
  }
  days.push(...standard);
}

// 锁门和移动家具是整日空间方案。保留原始作息，永远从它重建，避免解锁时丢掉被跳过的行程。
const variants: { locks: boolean[], bench: boolean, bounds: number[], plan: Plan }[] = [];
const visits = (day: Segment[]) => day.filter((s): s is Visit => 'room' in s);
const same = <V>(a: V[], b: V[]) => a.length === b.length && a.every((v, i) => v === b[i]);
function detour() {
  const plan: Plan = [];
  const placed = standard.map(visits);
  for (const [i, day] of standard.entries()) {
    const others = placed.filter((_, j) => j !== i).flat();
    let last = day[0] as Visit;
    const result: Segment[] = [last];
    for (let k = 1; k < day.length; k += 2) {
      const original = day[k] as Trip;
      let next = day[k + 1] as Visit;
      if (blocked(next.point) && next.room !== 'COURT') next = locate(next, others);
      const reusable = last.point === (day[k - 1] as Visit).point && next === day[k + 1] && !original.samples.some(blocked);
      const trip = reusable ? original : travel(last, next, others);
      if (trip) {
        result.push(trip, next);
        last = next;
      } else {
        // 只有一条出口且已上锁时在原地等候。下一段仍从这里出发，热图记录实际停留。
        last = { ...last, to: next.to };
        result[result.length - 1] = last;
      }
    }
    placed[i] = visits(result);
    plan.push(same(result, day) ? day : result);
  }
  // 封路会令一些人多留在房间。检查新增的停留，必要时将其他人的路线绕过该点。
  const changed = placed.map((stops, i) => stops.filter(s => !standard[i].includes(s)));
  for (const [i, day] of plan.entries()) {
    const extra = changed.filter((_, j) => j !== i).flat();
    if (!extra.length) continue;
    const others = placed.filter((_, j) => j !== i).flat();
    for (let k = 1; k < day.length; k += 2) {
      const trip = day[k] as Trip;
      if (!extra.some(stay => crosses(trip, stay))) continue;
      const alternative = travel(day[k - 1] as Visit, day[k + 1] as Visit, others);
      if (!alternative) continue;
      if (plan[i] === standard[i]) plan[i] = day.slice();
      plan[i][k] = alternative;
    }
  }
  return plan;
}

function crosses(trip: Trip, stay: Visit) {
  if (stay.from >= trip.to || stay.to <= trip.from) return false;
  const [x, y, z] = stay.point;
  return trip.samples.some(([u, v, w]) => Math.hypot(x - u, y - v, z - w) < .45);
}

function unobstructed(plan: Plan, [x0, z0, x1, z1]: number[]) {
  // 导入控件连续缩放时，只需检查膨胀后的矩形，避免频繁触发寻路和能量积分。
  const overlaps = ([x,y,z]: number[]) => y < 1 && x >= x0 - .23 && x <= x1 + .23 && z >= z0 - .23 && z <= z1 + .23;
  return plan.every(day => day.every(slot => 'room' in slot ? !overlaps(slot.point) : !slot.samples.some(overlaps)));
}

function replan() {
  if (!days.length) return;
  const { doors, obstacle: bench, imported: bounds = [] } = HV.spatial;
  const locks = doors.map(d => d.locked);
  const matching = variants.filter(v => v.bench === bench && same(v.locks, locks));
  const base = !bench && !locks.includes(true) ? standard : matching.find(v => !v.bounds.length)?.plan;
  let next = base && (!bounds.length || unobstructed(base, bounds))
    ? base : matching.find(v => same(v.bounds, bounds))?.plan;
  if (!next) {
    next = detour();
    variants.unshift({locks, bench, bounds, plan: next});
    if (variants.length > 6) variants.pop();
  }
  if (same(days, next)) return;
  days.splice(0, days.length, ...next);
  lastEvents = null;
  previousMinute = -1;
  HV.sim.refreshFrom(0);
  sync(true);
}

function along(slot: Trip, distance: number) {
  const { path, lengths } = slot;
  let k = 1;
  while (lengths[k] <= distance && k < path.length - 1) k++;
  const a = path[k - 1], b = path[k], t = (distance - lengths[k - 1]) / (lengths[k] - lengths[k - 1]);
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

function angle(a: number, b: number, t: number) {
  return a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
}

function sample(day: Segment[], minute: number, pose = false) {
  const slot = day.find(s => minute < s.to) ?? day.at(-1);
  if ('room' in slot) return { point: slot.point, face: slot.face, room: slot.room, distance: 0, weight: 0, trip: null };
  const distance = (minute - slot.from) / (slot.to - slot.from) * slot.length;
  const point = along(slot, distance);
  const room = point[2] > 4.5 || point[0] < -6.2 ? 'COURT' : point[1] < 1.8 ? 'ENTRY' : 'CORRIDOR';
  let face = 0, weight = 0;
  if (pose) {
    // 身体面向前后各半步的合成方向，拐弯时平滑转身。位置严格沿可通行折线移动。
    const a = along(slot, Math.max(0, distance - .32));
    const b = along(slot, Math.min(slot.length, distance + .32));
    const start = T.MathUtils.smoothstep(distance, 0, .4);
    const end = T.MathUtils.smoothstep(slot.length - distance, 0, .4);
    face = angle(slot.departure, Math.atan2(b[0] - a[0], b[2] - a[2]), start);
    face = angle(slot.arrival, face, end);
    weight = start * end;
  }
  return { point, face, room, distance, weight, trip: slot };
}

function now() { return HV.themes.comfort.hour * 60; }

// 影音开关只切分客厅停留时段，不修改寻路线段。热图按各次实际坐下的分钟数累计。
let lastEvents: Simulation['state']['events'], furnished: Plan;
function activity() {
  const events = HV.sim.state?.events;
  if (!events?.length) return days;
  if (lastEvents === events) return furnished;
  lastEvents = events;
  const changes = events.filter((e, i) => (e.devices.cur === 'movie') !== (events[i - 1]?.devices.cur === 'movie'));
  if (!changes.length) return furnished = days;
  furnished = days.map((day, i) => day.flatMap<Segment>(slot => {
    if (!('room' in slot) || slot.room !== 'LIVING') return [slot];
    const parts: Visit[] = [];
    let from = slot.from;
    for (let j = 0; j < changes.length; j += 2) {
      const start = Math.max(slot.from, changes[j].hour * 60);
      const end = Math.min(slot.to, (changes[j + 1]?.hour ?? 21) * 60);
      if (start >= end) continue;
      if (from < start) parts.push({...slot, from, to: start});
      parts.push({...slot, from: start, to: end, point: sofa[i], face: Math.PI / 2});
      from = end;
    }
    if (from < slot.to) parts.push({...slot, from});
    return parts;
  }));
  return furnished;
}

function positions(minute = now()) {
  const plan = demonstrating() ? days : activity();
  return plan.map((day, index) => {
    const { point, room } = sample(day, minute);
    return { index, ...family[index], room, position: point.slice() };
  });
}

function occupancy(minute = now()) {
  const count: Record<string, number> = {};
  for (const day of days) {
    const {room} = sample(day, minute);
    count[room] = (count[room] ?? 0) + 1;
  }
  return count;
}

const masked = new Set<number>();
function demonstrating() { return chair.root.visible || HV.themes.safety.scene; }

function show() {
  if (!demonstrating()) masked.clear();
  residents.forEach((p, i) => {
    const pos = p.root.position;
    // 演示期间为轮椅和救援人员让出空间，避免与暂停的住户模型重叠。
    const nearChair = chair.root.visible && chair.root.position.distanceToSquared(pos) < .81;
    const nearActor = HV.app.people.some(a => a.isDrill && a.root.visible && a.root.position.distanceToSquared(pos) < .36);
    p.root.visible = !nearChair && !nearActor && !masked.has(i) && i !== hidden && (pos.y < 3 || HV.layers.f2);
  });
}

function hide(index: number | null = null) {
  hidden = index;
  show();
}

function init() {
  schedule();
  for (const member of family) {
    const p = createPerson(member);
    p.root.name = member.name;
    HV.app.scene.add(p.root);
    HV.app.people.push(p);
    residents.push(p);
  }
  chair = makeWheelchair();
  HV.app.scene.add(chair.root);
  update(0);
}

let previousMinute = -1, previousMovie = false;
const lastTrip: Trip[] = [];
function sync(replanned = false) {
  const minute = now();
  const movie = HV.sim.state?.devices.cur === 'movie';
  if (minute !== previousMinute || movie !== previousMovie) {
    residents.forEach((p, i) => {
      const {point, face, distance, weight, trip, room} = sample(days[i], minute, true);
      const seated = movie && room === 'LIVING';
      if (replanned && demonstrating() && p.root.position.distanceToSquared(new T.Vector3().fromArray(seated ? sofa[i] : point)) > .01) {
        masked.add(i);
      }
      if (seated) {
        p.sitOnSofa(sofa[i]);
        lastTrip[i] = null;
        return;
      }
      p.place(point[0], point[1], point[2], face);
      p.schedulePose(minute / 30 + i * .63, distance, weight, trip ? minute - trip.from : 0);
      if (trip && trip !== lastTrip[i] && !demonstrating()) HV.spatial.openPath(trip.path);
      lastTrip[i] = trip;
    });
    previousMinute = minute;
    previousMovie = movie;
  }
  show();
}

function update(dt: number) {
  sync();
  for (const p of HV.app.people) {
    p.update(dt);
    // 缓存待机姿态的阴影。移动、传送和角色切换才触发刷新。
    const { position, visible } = p.root;
    if (visible !== p.wasVisible || (visible && position.distanceToSquared(p.shadowAt) > .0025)) {
      p.wasVisible = visible;
      p.shadowAt = position.clone();
      HV.perf.invalidate();
    }
  }
  if (chair.root.visible) chair.update(dt);
}

// 后轮半径 30 cm、轮距 57 cm。以接地点位移驱动轮辐，自转时内外轮反向。
function makeWheelchair() {
  const root = new T.Group();
  root.name = 'Wheelchair';
  root.visible = false;
  const rider = createPerson({ avatar: 'elder', h: 1.60, style: 'sit' });
  rider.place(0, .064, -.06);
  root.add(rider.root);
  const steel = new T.MeshStandardMaterial({ color: 0xb9cbd3, metalness: .7, roughness: .31 });
  const fabric = new T.MeshStandardMaterial({ color: 0x245870, roughness: .9 });
  const rubber = new T.MeshStandardMaterial({ color: 0x212527, roughness: .85 });
  const tube = (radius, length) => new T.CylinderGeometry(radius, radius, length, 10);
  const ring = (radius, width) => new T.TorusGeometry(radius, width, 8, 40).rotateY(Math.PI / 2);
  const seat = new T.BoxGeometry(.445, .065, .425).translate(0, .502, .084);
  const back = new T.BoxGeometry(.445, .42, .045).rotateX(-.09).translate(0, .731, -.145);
  root.add(new T.Mesh(mergeBufferGeometries([seat, back]), fabric));
  const frame = [], pads = [], wheels: T.Group[] = [];
  for (const side of [-1, 1]) {
    const x = side * .223;
    frame.push(tube(.016, .84).translate(x, .565, -.13),
      tube(.016, .57).rotateX(Math.PI / 2).translate(x, .47, .07),
      tube(.014, .16).rotateX(Math.PI / 2).translate(x, .97, -.21),
      tube(.012, .32).translate(x, .555, .185),
      tube(.014, .36).translate(x, .29, .282),
      tube(.012, .48).rotateZ(side * .22).translate(x * .76, .30, .345));
    pads.push(new T.BoxGeometry(.055, .041, .35).translate(x, .714, .076),
      new T.BoxGeometry(.145, .022, .19).translate(side * .085, .050, .39),
      tube(.02, .13).rotateX(Math.PI / 2).translate(x, .97, -.24),
      ring(.064, .018).translate(x, .082, .282));
    const wheel = new T.Group(), spokes = [ring(.249, .009).translate(.038 * side, 0, 0),
      tube(.038, .095).rotateZ(Math.PI / 2)];
    for (let k = 0; k < 12; k++) spokes.push(tube(.0026, .568).rotateX(Math.PI * k / 12));
    wheel.add(new T.Mesh(mergeBufferGeometries(spokes), steel), new T.Mesh(ring(.28, .02), rubber));
    wheel.position.set(side * .285, .3, -.09);
    wheels.push(wheel);
    root.add(wheel);
  }
  root.add(new T.Mesh(mergeBufferGeometries(frame), steel), new T.Mesh(mergeBufferGeometries(pads), rubber));
  const last = new T.Vector3();
  let angle = 0;
  return { root, update(dt: number) {
    const a = root.rotation.y, d = (root.position.x - last.x) * Math.sin(a) + (root.position.z - last.z) * Math.cos(a);
    for (const wheel of wheels) wheel.rotation.x += (d - wheel.position.x * (a - angle)) / .3;
    angle = a;
    last.copy(root.position);
    rider.update(dt, HV.app.camera.position.distanceTo(root.position));
  }};
}

HV.residents = { get days() { return activity(); }, replan, load: loadPeople, init, update, positions, occupancy, hide,
  get wheelchair() { return chair.root; } };
