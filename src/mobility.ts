import * as T from 'three';

// 路径用弧长推进，驻留时在转向点旋转。门宽校验沿用导航层的 0.36 m 半径。
export function mobility() {
  const spatial = HV.spatial, chair: T.Group = HV.residents.wheelchair;
  const line = new T.Group();
  HV.app.scene.add(line);
  const material = new T.MeshBasicMaterial({ color: 0x29cbbb, transparent: true, opacity: .94, toneMapped: false });
  const ring = new T.Mesh(new T.RingGeometry(.70, .75, 48).rotateX(-Math.PI / 2), material.clone());
  HV.app.scene.add(ring);
  ring.visible = false;
  let path: T.Vector3[] = [], k = 1, metres = 0, total = 0, running = false;
  let start = '', end = '', radius = 0;
  function clear() {
    running = chair.visible = ring.visible = false;
    for (const o of line.children as T.Mesh[]) o.geometry.dispose();
    line.clear();
    path = [];
    metres = total = 0;
    start = '';
  }
  function plan(a = 'COURT', b = 'BEDROOM1', origin?: number[]) {
    clear();
    start = a;
    end = b;
    const route = spatial.route(origin || spatial.points[a], spatial.points[b], true);
    if (!route.length) return false;
    spatial.openPath(route);
    path = route.map(p => new T.Vector3().fromArray(p));
    k = 1;
    metres = total = 0;
    for (let i = 1; i < path.length; i++) {
      const p = path[i - 1], q = path[i];
      const d = p.distanceTo(q);
      if (d < .001) continue;
      total += d;
      const stripe = new T.Mesh(new T.BoxGeometry(.1, .012, d), material);
      stripe.position.lerpVectors(p, q, .5);
      stripe.lookAt(q);
      stripe.position.y += .07;
      line.add(stripe);
    }
    const last = path.at(-1);
    ring.position.copy(last);
    ring.position.y += .068;
    // 圆盘周界加上导航半径，近似评估终点转向余量，不据此作规范判定。
    radius = .36;
    for (let r = .05; r <= .45; r += .05) {
      let free = true;
      for (let i = 0; i < 24; i++) {
        const angle = i * Math.PI / 12;
        if (spatial.blocked([last.x + r * Math.cos(angle), last.y, last.z + r * Math.sin(angle)], true)) free = false;
      }
      if (!free) break;
      radius += .05;
    }
    ring.material.color.setHex(radius < .75 ? 0xff964f : 0x34d798);
    ring.visible = chair.visible = true;
    chair.position.copy(path[0]);
    if (path.length > 1) chair.rotation.y = heading();
    running = total > 0;
    HV.perf.invalidate();
    return true;
  }
  function heading() {
    const target = path[k], p = chair.position;
    return Math.atan2(target.x - p.x, target.z - p.z);
  }
  function frame(dt: number) {
    if (!running) return;
    const angle = heading() - chair.rotation.y;
    const turn = Math.atan2(Math.sin(angle), Math.cos(angle));
    chair.rotation.y += T.MathUtils.clamp(turn, -dt * 3, dt * 3);
    if (Math.abs(turn) > .12) return;
    const distance = chair.position.distanceTo(path[k]);
    const step = Math.min(distance, dt * 1.05);
    if (distance > 0) chair.position.lerp(path[k], step / distance);
    metres += step;
    if (distance <= step && ++k === path.length) running = false;
    HV.perf.invalidate();
  }
  function replan() {
    if (start && (running || path.length === 0)) {
      plan(start, end, chair.position.toArray());
    }
  }
  function obstacle() {
    const on = spatial.toggleObstacle();
    if (start) plan(start, end);
    return on;
  }
  function status() {
    if (!start) return '模型宽度 0.69 m · 校验直径 0.72 m';
    if (!path.length) return '当前不可达 · 请移开障碍物或检查门锁';
    return (running ? '行进 ' : '已到达 ') + metres.toFixed(1) + ' / ' + total.toFixed(1) +
      ' m · 终点净空直径约 ' + (radius * 2).toFixed(2) + ' m';
  }
  return { plan, frame, clear, replan, obstacle, status, get running() { return running; }, get length() { return total; }, get clearance() { return radius * 2; } };
}
