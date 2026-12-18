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
  // 减少的只是索引。两套几何共用顶点和包围体，拾取、烘焙与通道检查始终用原网格。
  const levels = items.filter(i=>i.mesh.geometry.userData.coarse).map(({mesh,box})=>{
    const fine = mesh.geometry;
    const {indices,error} = fine.userData.coarse;
    const coarse = new T.BufferGeometry().setIndex(indices);
    for (const name in fine.attributes) coarse.setAttribute(name,fine.attributes[name]);
    coarse.boundingSphere = fine.boundingSphere;
    coarse.boundingBox = fine.boundingBox;
    return {mesh,fine,coarse,sphere:box.getBoundingSphere(new T.Sphere()),
      gap:error*mesh.matrixWorld.getMaxScaleOnAxis(),far:false};
  });
  const clip = new T.Frustum(), vp = new T.Matrix4(), last = new T.Matrix4();
  const hidden: T.Mesh[] = [], solids: Panel[] = [];
  const corner = new T.Vector3();
  let walls = false, blocked = 0, active = false;
  const forward = new T.Vector3();
  // 物体最靠近相机的点也要满足误差限制。斜视场角按画面四角取上界。
  function detail(camera:T.PerspectiveCamera) {
    const p = camera.projectionMatrix.elements;
    const focal = renderer.domElement.height*.5*p[5]*Math.hypot(1,1/p[0],1/p[5]);
    const eye = camera.position.dot(camera.getWorldDirection(forward));
    for (const o of levels) {
      if (!o.mesh.layers.isEnabled(0)) continue;
      const depth = forward.dot(o.sphere.center)-eye-o.sphere.radius;
      o.far = o.gap*focal < depth*(o.far ? .8 : .62);
      if (o.far) o.mesh.geometry = o.coarse;
    }
  }

  // r147 先记录颜色通道的可见对象与几何引用，然后才绘制太阳阴影。
  // 这时恢复镜头外的投影物，阴影精度仅取决于光源空间每纹素的实际尺寸。
  const map = renderer.shadowMap;
  if (HV.perf.studio) {
    const render = map.render.bind(map);
    map.render = (lights,world,view) => {
      if (active && map.needsUpdate && world===scene) {
        for (const mesh of hidden) mesh.layers.enable(0);
        const {camera:c,mapSize} = HV.app.sun.shadow;
        const texel = Math.min((c.right-c.left)/mapSize.x,(c.top-c.bottom)/mapSize.y);
        for (const o of levels) o.mesh.geometry = o.gap<.75*texel ? o.coarse : o.fine;
      }
      render(lights,world,view);
    };
  }

  function update(camera: T.PerspectiveCamera) {
    if (!HV.perf.studio && map.needsUpdate) return;
    active = true;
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
    if (levels.length && camera===HV.app.camera && HV.inspector.isPBR()) detail(camera);
  }
  function restore() {
    if (!active) return;
    active = false;
    for (const mesh of hidden) mesh.layers.enable(0);
    for (const o of levels) o.mesh.geometry = o.fine;
  }
  return { update, restore, get hidden() { return hidden.length; }, get blocked() { return blocked; } };
}
