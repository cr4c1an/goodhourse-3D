/* 五种居民原型共用几何和贴图。每人单独持有骨架及动画混合器。 */
import * as T from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';

type Role = 'male' | 'female' | 'young' | 'elder' | 'helper';
type Pose = 'idle' | 'walk' | 'run' | 'sit';
type Options = {
  avatar?: Role, h?: number, female?: boolean, style?: Pose,
  shirt?: number, pants?: number, skin?: number, hair?: number, shoes?: number
};
interface Prototype {
  scene: T.Group;
  animations: T.AnimationClip[];
  strides: Record<Pose, number>;
}

declare global {
  interface Window {
    HV_PEOPLE: Record<Role, { asset: { extras: { strides: Prototype['strides'] } } }>;
  }
}

const models: Partial<Record<Role, Prototype>> = {};

export async function loadPeople() {
  const loader = new window.THREE.GLTFLoader();
  await Promise.all((Object.keys(window.HV_PEOPLE) as Role[]).map(async role => {
    const gltf = window.HV_PEOPLE[role];
    const { scene, animations } = await loader.parseAsync(gltf, '');
    models[role] = { scene, animations, strides: gltf.asset.extras.strides };
  }));
}

// 旧接口的配色作为贴图色调使用，保留面部和衣褶的明暗。
function tint(mesh: T.SkinnedMesh, opts: Options) {
  const material = mesh.material as T.MeshStandardMaterial;
  const tone = material.name.endsWith('_head') ? opts.skin : material.name.endsWith('_opacity') ? opts.hair : undefined;
  if (tone !== undefined) {
    const tinted = material.clone();
    tinted.color.setHex(tone).lerp(white, .65);
    if (material.alphaTest) tinted.emissive.setHex(tone).multiplyScalar(.12);
    mesh.material = tinted;
    return;
  }
  if (!material.name.endsWith('_body') || !opts.shirt && !opts.pants && !opts.shoes) return;
  const g = mesh.geometry, pos = g.attributes.position;
  const colors = new T.BufferAttribute(new Float32Array(3 * pos.count), 3);
  const c = new T.Color();
  for (let i = 0; i < pos.count; i++) {
    const h = pos.getZ(i);
    const color = h < 11 ? opts.shoes : h < 93 && Math.abs(pos.getX(i)) < 30 ? opts.pants : opts.shirt;
    c.setHex(color ?? 0xffffff).lerp(white, .6);
    colors.setXYZ(i, c.r, c.g, c.b);
  }
  const geometry = new T.BufferGeometry();
  geometry.setIndex(g.index);
  for (const [name, a] of Object.entries(g.attributes)) geometry.setAttribute(name, a);
  geometry.setAttribute('color', colors);
  mesh.geometry = geometry;
  mesh.material = material.clone();
  mesh.material.vertexColors = true;
}
const white = new T.Color(0xffffff);

export function createPerson(opts: Options = {}) {
  const avatar = opts.avatar ?? (opts.female ? 'female' : 'male');
  const model = models[avatar];
  const root = new T.Group(), figure = clone(model.scene);
  const high = figure.getObjectByName('High'), low = figure.getObjectByName('Low');
  const height = opts.h ?? 1.72;
  const bounds = new T.Box3().setFromObject(figure);
  const scale = height / (bounds.max.y - bounds.min.y);
  figure.scale.setScalar(scale);
  figure.position.y = -bounds.min.y * scale;
  root.add(figure);
  let skeleton: T.Skeleton;
  figure.traverse(o => {
    if (!(o instanceof T.SkinnedMesh)) return;
    // 三个材质及两级网格使用同一套逆绑定矩阵。
    skeleton ??= o.skeleton;
    o.skeleton = skeleton;
    o.castShadow = o.receiveShadow = true;
    if (HV.perf.studio) o.layers.enable(3);
    tint(o, opts);
  });
  low.visible = false;
  const mixer = new T.AnimationMixer(figure);
  const actions = Object.fromEntries(model.animations.map(c => [c.name, mixer.clipAction(c)]));
  const state = {
    style: opts.style ?? 'idle', speed: 0, path: null as T.Vector3[] | null,
    seg: 0, face: 0, targetFace: 0, onDone: null as (() => void) | null
  };
  let action = actions[state.style].play(), elapsed = 0, scheduled = false;
  mixer.update(0);
  const standing = figure.position.y;
  const world = (joint: T.Object3D) => joint.getWorldPosition(new T.Vector3());
  const rotation = (joint: T.Object3D) => joint.getWorldQuaternion(new T.Quaternion());
  const legs = ['L', 'R'].map(side => {
    const [hip, knee, ankle] = ['Thigh', 'Calf', 'Foot'].map(name => figure.getObjectByName('Bip01_' + side + '_' + name));
    return { hip, knee, ankle, flat: rotation(ankle) };
  });

  // 同一套骨架可复用坐姿。按实际腿长解两段逆运动学，脚踝落在沙发与茶几间的空地。
  function sitOnSofa(point: number[]) {
    if (state.style === 'sit') return;
    place(0, 0, 0, 0);
    scheduled = true;
    state.style = 'sit';
    mixer.stopAllAction();
    actions.sit ??= mixer.clipAction(models.elder.animations.find(c => c.name === 'sit'));
    actions.sit.reset().play();
    mixer.update(0);
    // 坐垫上沿 0.55 m，坐骨中心高出约 15 cm。
    figure.position.y += .697 - world(figure.getObjectByName('Bip01_Pelvis')).y;
    function rotate(joint: T.Object3D, q: T.Quaternion) {
      joint.quaternion.copy(rotation(joint.parent).invert().multiply(q));
    }
    function aim(bone: T.Object3D, end: T.Object3D, target: T.Vector3) {
      const start = world(bone);
      const delta = new T.Quaternion().setFromUnitVectors(world(end).sub(start).normalize(), target.sub(start).normalize());
      rotate(bone, delta.multiply(rotation(bone)));
    }
    legs.forEach(({hip, knee, ankle, flat}, side) => {
      const end = new T.Vector3(side ? -.11 : .11, .12, side ? .329 : .323);
      const start = world(hip), mid = world(knee), axis = end.clone().sub(start);
      const d = axis.length();
      const along = (mid.distanceToSquared(start) - mid.distanceToSquared(world(ankle)) + d*d) / (2*d);
      const across = Math.sqrt(mid.distanceToSquared(start) - along*along);
      const forward = new T.Vector3(0, axis.z, -axis.y).normalize();
      aim(hip, knee, start.addScaledVector(axis, along/d).addScaledVector(forward, across));
      aim(knee, ankle, end);
      rotate(ankle, flat);
    });
    const head = figure.getObjectByName('Bip01_Head');
    const yaw = Math.atan2(point[2] - 2, -1.98 - point[0]);
    rotate(head, new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0), yaw).multiply(rotation(head)));
    place(point[0], point[1], point[2], Math.PI / 2);
  }

  function setPose(style: Pose) {
    scheduled = false;
    state.style = style;
    const next = actions[style];
    if (next !== action) {
      next.reset().play().crossFadeFrom(action, .16, false);
      action = next;
    }
    const stride = model.strides[style] * scale;
    action.timeScale = state.speed && stride > 0 ? action.getClip().duration * state.speed / stride : 1;
  }

  // 日常作息按模拟时钟采样，拖回同一时刻仍是同一只脚着地。演练按真实速度走 walkTo。
  function schedulePose(seconds: number, distance: number, weight: number, minutes: number) {
    if (state.style === 'sit') {
      actions.sit.stop();
      figure.position.y = standing;
    }
    scheduled = true;
    state.style = weight > 0 ? 'walk' : 'idle';
    const {idle, walk} = actions;
    idle.play().setEffectiveWeight(1 - weight);
    idle.time = seconds % idle.getClip().duration;
    const duration = walk.getClip().duration;
    walk.play().setEffectiveWeight(weight);
    // 全天快放时几分钟内已跨越数十米，限制步频以免逐帧交替左右腿。
    walk.time = Math.min(distance * duration / (model.strides.walk * scale), minutes / 8) % duration;
    mixer.update(0);
  }

  function place(x: number, y: number, z: number, face?: number) {
    root.position.set(x, y, z);
    if (face !== undefined) root.rotation.y = state.face = state.targetFace = face;
  }

  function walkTo(points: number[][], speed = 1.1, onDone?: () => void) {
    state.path = points.map(p => p.length === 2 ? new T.Vector3(p[0], 0, p[1]) : new T.Vector3().fromArray(p));
    state.seg = 0;
    state.speed = speed;
    state.onDone = onDone;
    root.position.copy(state.path[0]);
    setPose(speed >= 1.85 ? 'run' : 'walk');
  }

  function stop() {
    state.path = state.onDone = null;
    state.speed = 0;
    setPose('idle');
  }

  // 一帧可能越过多个短路径段，不能在每个拐点丢弃余下的步长。
  const delta = new T.Vector3();
  function update(dt: number, distance?: number) {
    let step = state.speed * dt;
    while (state.path) {
      const b = state.path[state.seg + 1];
      if (!b) {
        const done = state.onDone;
        stop();
        done?.();
        break;
      }
      delta.subVectors(b, root.position);
      const length = delta.length();
      if (delta.x || delta.z) state.targetFace = Math.atan2(delta.x, delta.z);
      if (step < length) {
        const after = state.path[state.seg + 2];
        if (after && length < .32) {
          const next = Math.atan2(after.x - b.x, after.z - b.z) - state.targetFace;
          state.targetFace += Math.atan2(Math.sin(next), Math.cos(next)) * .5 * (1 - length / .32);
        }
        root.position.addScaledVector(delta, step / length);
        break;
      }
      root.position.copy(b);
      state.seg++;
      step -= length;
    }
    const turn = state.targetFace - state.face;
    state.face += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 13));
    root.rotation.y = state.face;
    if (!root.visible) return;
    const d = distance ?? window.HV.app.camera.position.distanceTo(root.position);
    low.visible = d > (low.visible ? 11 : 13);
    high.visible = !low.visible;
    if (scheduled) return;
    elapsed += dt;
    if (low.visible && elapsed < 1 / 15) return;
    mixer.update(elapsed);
    elapsed = 0;
  }
  return { root, height, state, avatar, mixer, setPose, schedulePose, sitOnSofa, walkTo, stop, place, update };
}

window.HV.createPerson = createPerson;
