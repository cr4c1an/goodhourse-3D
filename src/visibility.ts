import * as T from 'three';

type Axis = 'x' | 'y' | 'z';
type Panel = { box: T.Box3, axis: Axis, u: Axis, v: Axis, depth: number };
type Item = { mesh: T.Mesh, box: T.Box3 };

// 从眼点将包围盒投到一块实墙的中面。两个深度端面的投影都在墙内时，
// 凸包内的每个点都不可见。每块板独立判断，不跨越门窗、楼梯洞口。
function covered(b: T.Box3, eye: T.Vector3, panel: Panel) {
  const { axis, depth, u, v, box } = panel;
  const origin = eye[axis], delta = depth - origin;
  if (delta > 0 ? b.min[axis] <= box.max[axis] : b.max[axis] >= box.min[axis]) return false;
  const t0 = delta / (b.min[axis] - origin), t1 = delta / (b.max[axis] - origin);
  return fits(b, eye, box, u, t0, t1) && fits(b, eye, box, v, t0, t1);
}

function fits(b: T.Box3, eye: T.Vector3, wall: T.Box3, axis: Axis, t0: number, t1: number) {
  const p = eye[axis], lo = b.min[axis] - p, hi = b.max[axis] - p;
  return p + Math.min(lo * t0, lo * t1) > wall.min[axis] + .01 &&
    p + Math.max(hi * t0, hi * t1) < wall.max[axis] - .01;
}

export function cameraCulling(house, dynamic: Set<T.Object3D>) {
  const items: Item[] = [], panels: Panel[] = [];
  const { scene, renderer } = HV.app;
  const bounds = (o: T.Mesh) => {
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    return o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
  };
  // 共面校正阶段已筛出轴对齐的实心矩形。等通道改造完成后再量最终位置。
  for (const mesh of house.solidPanels) {
    const box = bounds(mesh), size = box.getSize(new T.Vector3());
    const [axis, u, v] = (['x', 'y', 'z'] as Axis[]).sort((a,b) => size[a] - size[b]);
    if (size[u] * size[v] < 3 || size[u] < .6) continue;
    panels.push({ box, axis, u, v, depth: (box.min[axis] + box.max[axis]) * .5 });
  }
  function collect(o) {
    if (dynamic.has(o) && o !== house.devices.pv) return;
    if (o.isMesh && o.layers.mask === 1 && !o.isInstancedMesh && !o.isSkinnedMesh) {
      items.push({ mesh: o, box: bounds(o) });
    }
    o.children.forEach(collect);
  }
  collect(house.root);
  for (const mesh of scene.children) {
    if (mesh.userData.gardenTile) items.push({ mesh, box: bounds(mesh) });
  }
  const clip = new T.Frustum(), vp = new T.Matrix4(), last = new T.Matrix4();
  const hidden: T.Mesh[] = [], solids: Panel[] = [];
  const corner = new T.Vector3();
  let walls = false, blocked = 0;
  function update(camera: T.PerspectiveCamera) {
    // r147 阴影通道也读取主相机的图层。阴影更新帧让两个视锥各自裁剪。
    if (renderer.shadowMap.needsUpdate) return;
    const { g1, g2, gRoof, gFacade } = house.groups;
    const opaque = g1.visible && g2.visible && gRoof.visible && gFacade.visible &&
      !renderer.localClippingEnabled && HV.inspector.active !== 'section';
    vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (opaque !== walls || !vp.equals(last)) {
      walls = opaque;
      last.copy(vp);
      clip.setFromProjectionMatrix(vp);
      const near = clip.planes[5], n = near.normal;
      solids.length = hidden.length = blocked = 0;
      if (walls) for (const panel of panels) {
        const { min, max } = panel.box;
        corner.set(n.x > 0 ? min.x : max.x, n.y > 0 ? min.y : max.y, n.z > 0 ? min.z : max.z);
        if (near.distanceToPoint(corner) > .01 && clip.intersectsBox(panel.box)) solids.push(panel);
      }
      for (const { mesh, box } of items) {
        if (!clip.intersectsBox(box)) { hidden.push(mesh); continue; }
        for (const panel of solids) {
          if (!covered(box, camera.position, panel)) continue;
          hidden.push(mesh);
          blocked++;
          break;
        }
      }
    }
    for (const mesh of hidden) mesh.layers.disable(0);
  }
  function restore() {
    for (const mesh of hidden) mesh.layers.enable(0);
  }
  return { update, restore, get hidden() { return hidden.length; }, get blocked() { return blocked; } };
}
