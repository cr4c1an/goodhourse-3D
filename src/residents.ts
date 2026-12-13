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

type Visit = { from: number, to: number, room: string, point: number[], face: number };
type Trip = { from: number, to: number, path: number[][], lengths: number[], length: number };
type Segment = Visit | Trip;
const days: Segment[][] = [];
const residents: ReturnType<typeof createPerson>[] = [];
let hidden: number | null = null;
let chair: ReturnType<typeof makeWheelchair>;

// 热图坐标可能落在家具上。按原始热图坐标找最近可站立并且能从房门走到的点。
function locate([from, to, room, u, v], previous: Visit[]): Visit {
  const zone = HV.roomData.zones.find(r => r.id === room);
  const x = T.MathUtils.lerp(zone.x0, zone.x1, u), z = T.MathUtils.lerp(zone.z0, zone.z1, v);
  const anchor = HV.spatial.points[room];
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
  const point = candidates.find(c => HV.spatial.route(anchor, c.point).length)?.point ?? anchor;
  const face = Math.atan2((zone.x0 + zone.x1) / 2 - point[0], (zone.z0 + zone.z1) / 2 - point[2]);
  return { from, to, room, point, face };
}

function travel(a: Visit, b: Visit, placed: Visit[]): Segment {
  const avoid = placed.filter(p => p.from < b.from && p.to > a.to).map(p => [...p.point, .27]);
  let path = HV.spatial.route(a.point, b.point, false, avoid);
  if (!path.length) path = HV.spatial.route(a.point, b.point);
  const lengths = [0];
  for (let k = 1; k < path.length; k++) {
    const [x, y, z] = path[k], prev = path[k - 1];
    lengths.push(lengths[k - 1] + Math.hypot(x - prev[0], y - prev[1], z - prev[2]));
  }
  const length = lengths.at(-1);
  if (!length) return { ...a, from: a.to, to: b.from };
  return { from: a.to, to: b.from, path, lengths, length };
}

function schedule() {
  const placed: Visit[] = [];
  const plans: Visit[][] = [];
  for (const [index, routine] of HV.roomData.routines.entries()) {
    const stops: Visit[] = [];
    for (const row of routine) {
      const last = stops.at(-1);
      const visit = locate(row, placed);
      if (last && visit.from - last.to >= 30) {
        const point = index === 0 ? HV.spatial.points.COURT : HV.spatial.points.EXIT;
        stops.push({ from: last.to + 5, to: visit.from - 5, room: 'COURT', point, face: Math.PI });
      }
      stops.push(visit);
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
    days.push(day);
  }
}

function sample(day: Segment[], minute: number) {
  const slot = day.find(s => minute < s.to) ?? day.at(-1);
  if ('room' in slot) return { point: slot.point, face: slot.face, room: slot.room, walking: false };
  const distance = (minute - slot.from) / (slot.to - slot.from) * slot.length;
  let k = 1;
  while (slot.lengths[k] <= distance && k < slot.path.length - 1) k++;
  const start = slot.path[k - 1], end = slot.path[k];
  const t = (distance - slot.lengths[k - 1]) / (slot.lengths[k] - slot.lengths[k - 1]);
  const point = start.map((p, i) => T.MathUtils.lerp(p, end[i], t));
  const face = Math.atan2(end[0] - start[0], end[2] - start[2]);
  const room = point[2] > 4.5 ? 'COURT' : point[1] < 1.8 ? 'ENTRY' : 'CORRIDOR';
  return { point, face, room, walking: true };
}

function now() { return HV.themes.comfort.hour * 60; }

function positions(minute = now()) {
  return days.map((day, index) => {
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

function show() {
  residents.forEach((p, i) => { p.root.visible = i !== hidden && (p.root.position.y < 3 || HV.layers.f2); });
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

let previousMinute = -1;
function update(dt: number) {
  const minute = now();
  const playing = HV.themes.comfort.playing;
  if (minute !== previousMinute || !playing && residents.some(p => p.state.style === 'walk')) {
    residents.forEach((p, i) => {
      const {point, face, walking} = sample(days[i], minute);
      p.place(point[0], point[1], point[2], face);
      const moving = walking && playing;
      p.setPose(moving ? 'walk' : 'idle');
      if (moving) HV.spatial.openPath([point, point]);
    });
    previousMinute = minute;
  }
  show();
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

HV.residents = { days, load: loadPeople, init, update, positions, occupancy, hide,
  get wheelchair() { return chair.root; } };
