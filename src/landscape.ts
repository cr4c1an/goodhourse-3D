/* 场地以米为单位。保留原地坪拓扑，避免破坏雨水池剖切。 */
import * as T from 'three';

const tau = Math.PI * 2;
export function seeded(seed: number) {
  return () => (seed = seed * 16807 % 2147483647) / 2147483647;
}

// 多重采样时让透明纹理的叶缘覆盖部分子样本，远近都保留原来的裁切中心。
// r147 的不透明默认分支会把输出 alpha 写成 1，因此这里单独关闭颜色混合。
export function leafCoverage(material: T.Material) {
  if (HV.perf.aa !== 'MSAA') return;
  material.alphaToCoverage = true;
  material.blending = T.NoBlending;
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <alphatest_fragment>', `
      float edge = clamp(fwidth(diffuseColor.a) * .5, .035, .16);
      diffuseColor.a = smoothstep(alphaTest - edge, alphaTest + edge, diffuseColor.a);
      if (diffuseColor.a == 0.) discard;
    `);
  };
}

// 同一套世界坐标铺设草坪和远景。雨水池镂空后 ShapeGeometry 的默认 UV 也是 (x, -z)。
export function turf() {
  const r = seeded(1327), n = 256, data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const x = i % n * tau / n, y = Math.floor(i / n) * tau / n;
    const moss = Math.sin(x + 2 * y + Math.sin(3 * x)) * 4 + Math.cos(3 * x - y) * 3;
    const grain = (r() - .5) * 21 + 1.8 * Math.sin(7 * x + .2 * Math.cos(y));
    data[4 * i] = 85 + moss * 1.6 + grain;
    data[4 * i + 1] = 108 + moss + grain;
    data[4 * i + 2] = 63 + moss * .5 + grain;
    data[4 * i + 3] = 255;
  }
  const map = new T.DataTexture(data, n, n);
  map.encoding = T.sRGBEncoding;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.repeat.set(1 / 10, 1 / 10);
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = map.needsUpdate = true;
  const material = new T.MeshLambertMaterial({ map, name: 'GardenTurf' });
  return (o: T.Mesh) => {
    const p = o.geometry.attributes.position;
    const uv = new T.BufferAttribute(new Float32Array(2 * p.count), 2);
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), -p.getZ(i));
    o.geometry.setAttribute('uv', uv);
    o.material = material;
    o.castShadow = false;
  };
}

// 两重山脊在最大环绕距离之外。用相同起伏函数闭合首尾，消除方形地面尽头的硬角。
function hills(scene: T.Scene) {
  const position = [], color = [], index = [];
  const c = new T.Color(), r = seeded(421);
  for (const [distance, base, tone] of [[124, 10, 0x93a8ab], [82, 6.5, 0x657f80]]) {
    const n = 560, offset = position.length / 3;
    for (let i = 0; i < n; i++) {
      const a = tau * i / n, x = Math.cos(a), z = Math.sin(a);
      const height = base - 1.8 + 2.25 * Math.sin(4 * a + base) + 1.35 * Math.cos(9 * a - base) +
        .52 * Math.cos(21 * a + base) + .25 * Math.sin(45 * a) + .42 * r();
      const k = offset + 2 * i, next = offset + 2 * ((i + 1) % n);
      position.push(x * (distance - 11), -.68, z * (distance - 11), x * distance, height, z * distance);
      c.setHex(tone).multiplyScalar(.84 + .09 * Math.sin(16 * a) + .06 * r());
      color.push(c.r, c.g, c.b, c.r * 1.15, c.g * 1.15, c.b * 1.15);
      index.push(k, next, k + 1, k + 1, next, next + 1);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(color, 3));
  geo.setIndex(index);
  const mat = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, toneMapped: false });
  const mesh = new T.Mesh(geo, mat);
  mesh.name = 'DistantRidges';
  mesh.renderOrder = 900;
  scene.add(mesh);
  return mat;
}

// 远景林带画在沿庭院外围排布的面片上。低处用密集的林下层衔接草地，上缘留出树梢。
function woodland(scene: T.Scene) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const g = canvas.getContext('2d'), r = seeded(340);
  for (let layer = 0; layer < 3; layer++) {
    for (let i = 0; i < 11; i++) {
      const x = 55 + i * 39 + 15 * r(), h = (130 + 118 * r()) * [1, .68, .35][layer];
      const w = (40 + 24 * r()) * (1 - .12 * layer);
      g.fillStyle = '#414641';
      g.fillRect(x - 2, 256 - h * .68, 4, h * .68);
      for (let j = 0; j < 350; j++) {
        const a = tau * r(), d = Math.sqrt(r()) * (.88 + .11 * Math.sin(7 * a + i));
        const px = x + w * Math.cos(a) * d, py = 256 - h * (.62 + .36 * d * Math.sin(a));
        const bright = 53 + 26 * r() + (256 - py) / 17 - 9 * layer;
        g.fillStyle = 'hsl(90, 8%, ' + bright + '%)';
        g.beginPath();
        g.arc(px, py, 1.4 + r() * 5.2, 0, tau);
        g.fill();
      }
    }
  }
  const haze = g.createLinearGradient(0, 0, 0, 256);
  haze.addColorStop(0, 'rgba(198,204,193,.56)');
  haze.addColorStop(.8, 'rgba(155,166,151,.4)');
  haze.addColorStop(1, 'rgba(105,124,115,.25)');
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = haze;
  g.fillRect(0, 0, 512, 256);
  const map = new T.CanvasTexture(canvas);
  map.encoding = T.sRGBEncoding;
  const mat = new T.MeshBasicMaterial({ map, alphaTest: .42, side: T.DoubleSide, toneMapped: false });
  leafCoverage(mat);
  const trees = new T.InstancedMesh(new T.PlaneGeometry(1, 1).translate(0, .5, 0), mat, 68);
  trees.name = 'Woodland';
  trees.renderOrder = 800;
  const o = new T.Object3D();
  for (let i = 0; i < trees.count; i++) {
    const outer = i >= 28, a = tau * (outer ? (i - 28) / 40 : i / 28);
    const distance = (outer ? 58 : 33) + 6 * r() + (Math.cos(a) > .25 ? 5 : 0);
    o.position.set(distance * Math.sin(a), -.63, distance * Math.cos(a));
    o.rotation.set(0, Math.PI + a, 0);
    o.scale.set(13 + 6 * r(), (outer ? 4.25 : 3.5) + r() * 4.35, 1);
    o.updateMatrix();
    trees.setMatrixAt(i, o.matrix);
    trees.setColorAt(i, new T.Color(outer ? 0x97aea3 : 0x617f66).multiplyScalar(.82 + .36 * r()));
  }
  trees.frustumCulled = false;
  scene.add(trees);
  return mat;
}

// 后院、两侧和前院分别成排，住宅两侧的花境不跨过房屋合批。
function gardenTiles(scene: T.Scene, source: T.InstancedMesh) {
  const tiles = new Map<number, number[]>();
  const matrix = new T.Matrix4(), point = new T.Vector3(), color = new T.Color();
  for (let i = 0; i < source.count; i++) {
    source.getMatrixAt(i, matrix);
    const { x, z } = point.setFromMatrixPosition(matrix);
    const row = z < -4 ? 0 : z < 9 ? 1 : 2;
    const column = x < -8 ? 0 : x > 8 ? 3 : row === 1 && x > 0 ? 2 : 1;
    const key = row * 4 + column;
    if (!tiles.has(key)) tiles.set(key, []);
    tiles.get(key).push(i);
  }

  // r147 的相机与阴影视锥都读取 geometry 的包围球。只分开包围体，顶点缓冲和材质共享。
  const { attributes, index } = source.geometry;
  for (const ids of tiles.values()) {
    const geo = new T.BufferGeometry().setIndex(index);
    for (const name in attributes) geo.setAttribute(name, attributes[name]);
    const mesh = new T.InstancedMesh(geo, source.material, ids.length);
    const box = new T.Box3();
    ids.forEach((id, i) => {
      source.getMatrixAt(id, matrix);
      source.getColorAt(id, color);
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, color);
      for (let j = 0; j < attributes.position.count; j++) {
        box.expandByPoint(point.fromBufferAttribute(attributes.position, j).applyMatrix4(matrix));
      }
    });
    geo.boundingBox = box;
    geo.boundingSphere = box.getBoundingSphere(new T.Sphere());
    mesh.name = source.name;
    mesh.userData.gardenTile = true;
    mesh.castShadow = source.castShadow;
    mesh.receiveShadow = source.receiveShadow;
    mesh.frustumCulled = true;
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);
  }
}

// 屋前与泳池旁是矮灌木和观赏草。外圈高些，沿泵房、检修井和两条通路留出空档。
type Contact = { x: number, y: number, z: number, w: number, d: number };
function borders(scene: T.Scene, contact: Contact[], leaves: T.Texture) {
  const r = seeded(9302), o = new T.Object3D();
  const mound = new T.IcosahedronGeometry(1, 1);
  const p = mound.attributes.position;
  const colors = new T.BufferAttribute(new Float32Array(3 * p.count), 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const scale = 1 + .085 * Math.sin(14 * x + 5 * y) * Math.sin(11 * z);
    p.setXYZ(i, x * scale, y * scale, z * scale);
    const k = .5 + .47 * y;
    colors.setXYZ(i, k * (1 + .16 * y), k, k * .91);
  }
  mound.setAttribute('color', colors);
  const shrubs = new T.InstancedMesh(mound, new T.MeshLambertMaterial({ vertexColors: true }), 280);
  // 轮廓上只用少量叶片，中心由有体积的灌木承接，不依赖透明物体排序。
  const sprays = new T.InstancedMesh(new T.PlaneGeometry(1, 1),
    new T.MeshLambertMaterial({ map: leaves, alphaTest: .24, side: T.DoubleSide }), 1100);
  shrubs.name = 'HedgeBase';
  sprays.name = 'HedgeLeaves';
  leafCoverage(sprays.material as T.Material);
  shrubs.receiveShadow = shrubs.castShadow = true;
  const grass = new T.BufferGeometry(), tips = [], rgb = [];
  for (let j = 0; j < 17; j++) {
    const a = j * 2.4, length = .28 + .7 * r(), height = 1.12 - length * .69;
    const x = Math.sin(a), z = Math.cos(a), w = .035;
    tips.push(x * .1 - z * w, 0, z * .1 + x * w, x * .1 + z * w, 0, z * .1 - x * w,
      x * length, height, z * length);
    rgb.push(.31, .36, .2, .44, .53, .38, 1, 1, .84);
    if (height > .8) {
      const u = x * length, v = z * length;
      tips.push(u - z * .034, height - .04, v + x * .034, u + z * .034, height - .04, v - x * .034,
        u * 1.35, height + .13, v * 1.35);
      rgb.push(.94, .81, .61, 1, .92, .71, 1.6, 1.5, 1.4);
    }
  }
  grass.setAttribute('position', new T.Float32BufferAttribute(tips, 3));
  grass.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
  grass.computeVertexNormals();
  const tufts = new T.InstancedMesh(grass, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }), 420);
  tufts.name = 'Sedge';
  shrubs.count = sprays.count = tufts.count = 0;
  const tint = new T.Color();
  function add(mesh: T.InstancedMesh, color: T.Color) {
    o.updateMatrix();
    mesh.setMatrixAt(mesh.count, o.matrix);
    mesh.setColorAt(mesh.count++, color);
  }
  function bed(x: number, z: number, endX: number, endZ: number, size: number, ground = -.5) {
    const length = Math.hypot(endX - x, endZ - z);
    const n = Math.ceil(length / (size * 1.38));
    for (let j = 0; j <= n; j++) {
      const px = x + (endX - x) * j / n + (r() - .5) * .13;
      const pz = z + (endZ - z) * j / n + (r() - .5) * .13;
      const w = (.8 + r() * .42) * size, h = (.55 + r() * .56) * size;
      const y = ground + h * .45;
      o.position.set(px, y, pz);
      o.rotation.set(0, tau * r(), 0);
      o.scale.set(w, h, w * .88);
      tint.setHex([0x547543, 0x7b9340, 0x3d6546, 0x658347][Math.floor(r() * 4)]);
      add(shrubs, tint);
      contact.push({ x: px, y: ground + .019, z: pz, w: w * 4.6, d: w * 4.6 });
      for (let i = 0; i < 4; i++) {
        const a = tau * (i / 4 + j * .13);
        o.position.set(px + .68 * w * Math.sin(a), y + h * .63, pz + .65 * w * Math.cos(a));
        o.rotation.set(-.52, a, r(), 'YXZ');
        o.scale.set(1.5 * w, 1.25 * h, 1);
        add(sprays, tint.setHex(i % 3 ? 0xe9f4c2 : 0xf6ce80));
      }
      for (let i = 0; i < 2; i++) {
        const a = tau * r();
        o.position.set(px + (w + .05) * Math.sin(a), ground, pz + (w + .05) * Math.cos(a));
        o.rotation.set(0, a, 0);
        o.scale.setScalar(.26 + .23 * r());
        add(tufts, tint.setHex(i ? 0xb9ae65 : 0x89a065));
      }
    }
  }
  bed(-13.5, -7.1, 12.9, -7.1, .68);
  bed(13.15, -6, 13.15, 13.4, .58);
  bed(-14.45, -6.5, -14.45, 12.8, .58);
  for (const side of [-1, 1]) {
    bed(4.8 * side, 13.6, 12.98 * side, 13.6, .49);
    bed(4.2 * side, 5.12, side < 0 ? -5.02 : 5.46, 5.12, .31);
    bed(4.64 * side, 9.75, 4.64 * side, 12.8, .36);
  }
  bed(-12.69, -.5, -12.69, 3.49, .23, -.38);
  bed(7.04, -2.04, 7.04, -.42, .36, -.38);
  bed(-8.9, 11.72, -7.3, 12.34, .41);
  bed(9, 12.59, 10.85, 11.54, .36);
  for (const mesh of [shrubs, sprays, tufts]) gardenTiles(scene, mesh);
}

function lamps(scene: T.Scene, shade: T.Texture) {
  // 暖光叠加到石板，保持实时灯池留给室内。灯帽和杆身仍由原模型提供。
  const spots = [
    [3.1, -.417, 8.6, 2.45], [-3.4, -.417, 8.2, 2.45], [.4, -.417, 11.2, 2.45],
    [-4.6, -.488, 6.6, 2.45], [.6, -.417, 8.2, 1.38]
  ];
  const floor = new T.InstancedMesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ map: shade, color: 0xffad58, transparent: true, depthWrite: false,
      blending: T.AdditiveBlending, toneMapped: false }), spots.length + 3);
  floor.name = 'GardenLightPools';
  const m = new T.Matrix4();
  spots.forEach(([x, y, z, size], i) => {
    floor.setMatrixAt(i, m.makeScale(size, 1, size).setPosition(x, y, z));
  });
  // 门廊筒灯和地上的暖光跟随同一处吊点，庭院灯不受屋顶图层影响。
  const center = new T.Vector3();
  HV.house.updatePorchLights = clipped => {
    floor.count = spots.length;
    for (const lamp of HV.house.porchLights) {
      center.set(lamp.position.x, .031, lamp.position.z);
      if (lamp.visible && !clipped(center)) floor.setMatrixAt(floor.count++, m.makeScale(2.1, 1, 2.1).setPosition(center));
    }
    floor.instanceMatrix.needsUpdate = true;
  };
  floor.frustumCulled = false;
  scene.add(floor);
  return floor;
}

export function landscape(scene: T.Scene, contact: Contact[], leaves: T.Texture, shade: T.Texture) {
  const ridges = hills(scene), forest = woodland(scene), lights = lamps(scene, shade);
  borders(scene, contact, leaves);
  // 三组共享灯罩材质对应庭院灯、矮灯和门廊灯。
  const bulbs = ['mesh_6236', 'mesh_6198', 'mesh_6214'].map(name => HV.house.root.getObjectByName(name).material);
  const twilight = new T.Color();
  return (day: number) => {
    const sky = Math.sqrt(day);
    twilight.setRGB(.025 + sky * .975, .042 + sky * .958, .085 + sky * .915);
    ridges.color.copy(twilight);
    forest.color.copy(twilight);
    lights.visible = day < .23;
    const k = Math.max(0, 1 - day / .23);
    lights.material.opacity = .32 * k;
    for (const bulb of bulbs) bulb.emissiveIntensity = .18 + 2.1 * k;
  };
}
