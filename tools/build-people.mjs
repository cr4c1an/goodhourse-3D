/* 从本地 Microsoft Rocketbox 目录生成离线 glTF 包，见 assets/people/README.md。 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import * as T from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

const source = path.resolve(process.argv[2], 'Assets');
const roles = {
  male: 'Male_Adult_02', female: 'Female_Adult_05', young: 'Male_Adult_09',
  elder: 'Female_Adult_14', helper: 'Male_Adult_08'
};

const manager = new T.LoadingManager();
manager.addHandler(/\.tga$/i, {
  setPath() {},
  load(filename) {
    const texture = new T.Texture();
    texture.file = filename;
    return texture;
  }
});
globalThis.FileReader = class {
  async readAsDataURL(blob) {
    this.result = 'data:application/octet-stream;base64,' + Buffer.from(await blob.arrayBuffer()).toString('base64');
    this.onloadend();
  }
};

function load(file) {
  const b = fs.readFileSync(path.join(source, file));
  return new FBXLoader(manager).parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), '');
}

// 通过属性排序对 FBX 展开的三角形顶点去重，同材质的索引排在一起。
function indexed(g) {
  g.deleteAttribute('color');
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; ++i) uv.setY(i, 1 - uv.getY(i));
  function compare(i, j) {
    for (const a of attrs) {
      for (let k = 0; k < a.itemSize; k++) {
        const diff = a.array[i * a.itemSize + k] - a.array[j * a.itemSize + k];
        if (diff) return diff;
      }
    }
    return 0;
  }
  const attrs = Object.values(g.attributes);
  const order = Array.from({length: uv.count}, (_, i) => i).sort(compare);
  const ids = [], unique = [], out = new T.BufferGeometry();
  for (const i of order) {
    if (!unique.length || compare(i, unique.at(-1))) unique.push(i);
    ids[i] = unique.length - 1;
  }
  for (const [name, a] of Object.entries(g.attributes)) {
    const array = new a.array.constructor(unique.length * a.itemSize);
    unique.forEach((i, j) => array.set(a.array.subarray(i * a.itemSize, (i + 1) * a.itemSize), j * a.itemSize));
    out.setAttribute(name, new T.BufferAttribute(array, a.itemSize));
  }
  const indices = [];
  for (let mat = 0; mat < 3; mat++) {
    const start = indices.length;
    for (const group of g.groups) {
      if (group.materialIndex === mat) indices.push(...ids.slice(group.start, group.start + group.count));
    }
    out.addGroup(start, indices.length - start, mat);
  }
  out.setIndex(indices);
  return out;
}

// 远景共用属性缓冲和骨架，按空间格折叠索引。遇到 UV 断缝时保留原顶点。
function simplify(g) {
  const low = new T.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) low.setAttribute(name, a);
  const {position, uv} = g.attributes;
  const points = [];
  function seam(i, j) {
    return position.getX(i) === position.getX(j) && position.getY(i) === position.getY(j) &&
      position.getZ(i) === position.getZ(j);
  }
  const ids = [];
  for (let i = 0; i < position.count; i++) {
    const p = new T.Vector3().fromBufferAttribute(position, i);
    ids[i] = i;
    // 顶点已经按位置排序。同位置拥有不同法线、纹理坐标的点不能单独挪动。
    if (seam(i, i - 1) || seam(i, i + 1)) continue;
    const size = p.z > 150 ? 1.2 : 3.4;
    const cell = p.clone().divideScalar(size).round();
    points.push({i, cell, error: p.distanceToSquared(cell.clone().multiplyScalar(size))});
  }
  points.sort((a, b) => a.cell.x - b.cell.x || a.cell.y - b.cell.y || a.cell.z - b.cell.z || a.error - b.error);
  let first;
  for (const v of points) {
    if (!first || !v.cell.equals(first.cell)) first = v;
    const d = Math.hypot(uv.getX(v.i) - uv.getX(first.i), uv.getY(v.i) - uv.getY(first.i));
    ids[v.i] = d < .045 ? first.i : v.i;
  }
  const index = [];
  for (const group of g.groups) {
    const start = index.length;
    for (let k = group.start; k < group.start + group.count; k += 3) {
      const a = ids[g.index.array[k]], b = ids[g.index.array[k+1]], c = ids[g.index.array[k+2]];
      if (a !== b && b !== c && c !== a) index.push(a, b, c);
    }
    low.addGroup(start, index.length - start, group.materialIndex);
  }
  low.setIndex(index);
  return low;
}

function motion(sex, name, filename) {
  const folder = name === 'idle' || name === 'sit' ? 'static' : 'xy';
  const [clip] = load('Animations/all_animations_max_motextr_' + folder + '/' + sex + '_' + filename + '.max.fbx').animations;
  clip.name = name;
  clip.tracks = clip.tracks.filter(t => t.name === 'Bip01.position' ||
    (t.name.endsWith('.quaternion') && t.name.startsWith('Bip01') && !/Finger|Footsteps|Nub/.test(t.name)));
  const root = clip.tracks.find(t => t.name === 'Bip01.position');
  const stride = root.values.at(-1) - root.values[2];
  for (let k = 0; k < root.times.length; k++) root.values[3*k+2] -= stride * root.times[k] / clip.duration;
  return {clip: clip.optimize(), stride};
}

async function convert(id) {
  const dir = 'Avatars/Adults/' + id;
  const scene = load(dir + '/Export/' + id + '.fbx');
  const model = scene.children.find(n => n.isSkinnedMesh);
  scene.remove(...scene.children.filter(n => n.isLight));
  model.geometry = indexed(model.geometry);
  const textures = model.material.map(m => path.join(source, dir, 'Textures', m.map.file));
  model.material = model.material.map(m => new T.MeshStandardMaterial({ name: m.name, roughness: .84,
    alphaTest: m.name.includes('opacity') ? .4 : 0, side: m.name.includes('opacity') ? T.DoubleSide : T.FrontSide }));
  const far = model.clone();
  far.geometry = simplify(model.geometry);
  model.name = 'High';
  far.name = 'Low';
  scene.add(far);
  const sex = id[0].toLowerCase();
  const motions = [motion(sex, 'idle', 'idle_breathe_01'), motion(sex, 'walk', 'walk_neutral'), motion(sex, 'run', 'run_neutral')];
  if (id === roles.elder) motions.push(motion(sex, 'sit', 'sit_chair_breathe_01'));
  scene.traverse(o => { o.userData = {}; });
  for (const {clip} of motions) clip.tracks = clip.tracks.filter(t => scene.getObjectByName(t.name.split('.')[0]));
  const json = await new GLTFExporter().parseAsync(scene, {animations: motions.map(m => m.clip)});
  json.asset.copyright = 'Copyright (c) 2020 Microsoft — MIT';
  json.asset.extras = { source: id, strides: Object.fromEntries(motions.map(m => [m.clip.name, m.stride])) };
  const maps = execFileSync(process.env.PYTHON || 'python', ['assets/people/textures.py', ...textures],
    { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }).trim().split(/\r?\n/);
  json.images = maps.map(uri => ({uri}));
  json.textures = maps.map((_, source) => ({source}));
  json.materials.forEach((m, index) => { m.pbrMetallicRoughness.baseColorTexture = {index}; });
  console.log(id, model.geometry.index.count / 3, '→', far.geometry.index.count / 3, '三角形');
  return json;
}

const people = {};
for (const [role, id] of Object.entries(roles)) people[role] = await convert(id);
const license = fs.readFileSync('assets/people/LICENSE.md', 'utf8');
fs.writeFileSync('models/people.js', '/* Microsoft Rocketbox — https://github.com/microsoft/Microsoft-Rocketbox\n' +
  license + '*/\nwindow.HV_PEOPLE=' + JSON.stringify(people) + ';\n');
