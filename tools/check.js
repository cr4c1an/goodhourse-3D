/* 无需浏览器，校验运行资源、模型与语义表是否仍为同一版本。 */
const fs = require('fs');
const path = require('path');
const assert = require('node:assert/strict');
const { Script, createContext } = require('node:vm');
const { ROOT, runtimeFiles } = require('./project');
const inlineModels = require('./embed-assets');
const files = require('../src/assets.json');
require('./test-resolution.cjs');

function gltf(file) {
  const buf = fs.readFileSync(path.join(ROOT, file));
  assert.equal(buf.toString('ascii', 0, 4), 'glTF', file);
  assert.equal(buf.readUInt32LE(8), buf.length, file + ' 长度异常');
  return JSON.parse(buf.toString('utf8', 20, 20 + buf.readUInt32LE(12)));
}

for (const dir of ['tools', 'src']) {
  for (const file of fs.readdirSync(path.join(ROOT, dir))) {
    if (!file.endsWith('.js')) continue;
    const filename = path.join(dir, file);
    new Script(fs.readFileSync(path.join(ROOT, filename), 'utf8'), { filename });
  }
}
// 不启动浏览器即可验证作息区间、楼层划分和环境参数联动。
const context = createContext({ window: {} });
for (const name of ['rooms.ts', 'room-data.ts']) {
  new Script(require('esbuild').transformSync(fs.readFileSync(path.join(ROOT, 'src', name), 'utf8'), { loader: 'ts' }).code).runInContext(context);
}
const { zones, read } = context.window.HV.roomData;
const kitchen = zones.find(z => z.id === 'KITCHEN');
const c = { hour: 7.5, temp: 24, hum: 50, dayFactor: 0.4, opening: 1, winOpen: false };
const closed = read(kitchen, c, false, 300);
assert.equal(closed.activity, 30);
assert.equal(read(kitchen, c, false, 440).activity, 10);
assert.equal(read(kitchen, c, false, 450).activity, 0);
assert.ok(read(kitchen, { ...c, winOpen: true }, false, 300).pm < closed.pm);
for (const z of zones) {
  assert.ok(z.x1 > z.x0 && z.z1 > z.z0);
  const activity = from => read(z, { ...c, hour: 21 }, false, from).activity;
  assert.equal(activity(300), activity(450) + read(z, c, false, 300).activity);
}
require('./bundle').bundle();
const runtime = runtimeFiles();
const offline = inlineModels();
for (const file of runtime) {
  const src = path.join(ROOT, file);
  fs.accessSync(src);
  if (file in offline) {
    const same = fs.readFileSync(src, 'utf8').replace(/\r\n/g, '\n') === offline[file];
    assert.ok(same, file + ' 已过期，请执行 node tools/embed-assets.js');
  }
}
const house = gltf(files.house);
gltf(files.site);
const meta = JSON.parse(fs.readFileSync(path.join(ROOT, files.meta), 'utf8'));
const baked = JSON.parse(fs.readFileSync(path.join(ROOT, 'models/lightmap.js'), 'utf8').split(' = ')[1].trim().slice(0, -1));
assert.equal(baked.bytes, fs.statSync(path.join(ROOT, files.house)).size);
assert.deepEqual(baked.lamps, meta.lamps.map(l => l.room));
assert.equal(baked.shell.length, 472);
assert.ok(baked.shell.every(name => baked.uv[name]));
assert.ok(baked.grid.every(name => baked.shell.includes(name)));
for (const data of Object.values(baked.uv)) {
  const buffer = Buffer.from(data, 'base64');
  assert.equal(buffer.length % 10, 0);
  for (let i = 4; i < buffer.length; i += 10) {
    assert.ok((buffer[i]&15) <= meta.lamps.length && (buffer[i]>>4) <= meta.lamps.length);
  }
}
const png = Buffer.from(baked.image.split(',')[1], 'base64');
assert.equal(png.readUInt32BE(16), baked.size);
assert.equal(png.readUInt32BE(20), baked.size);
assert.equal(png[25], 6, '光照图必须保留第二路灯光使用的透明度通道');
const bounce = fs.readFileSync(path.join(ROOT,files.bounce),'utf8');
const extra = JSON.parse(bounce.split(' = ')[1].trim().slice(0,-1));
if (baked.backend==='OptiX + CUDA') {
  assert.equal(baked.budget.length,baked.passes+1);
  assert.equal(baked.budget[0],baked.samples);
  assert.equal(Object.keys(extra.directions).length,Object.keys(baked.uv).length);
  for (const [name,uv] of Object.entries(baked.uv)) {
    const bytes=Buffer.from(extra.directions[name],'base64');
    assert.equal(bytes.length,Buffer.from(uv,'base64').length/10*4,name+' 的入射方向和顶点数不一致');
  }
}
for (const url of [extra.sun, extra.chroma]) {
  const image = Buffer.from(url.split(',')[1],'base64');
  assert.equal(image.readUInt32BE(16),baked.size);
  assert.equal(image.readUInt32BE(20),baked.size);
  assert.equal(image[25],6,'日照和反射色必须保留各自的四个通道');
}
const probes = require('../src/probes.json');
assert.equal(probes.length, 12);
for (const zone of probes) assert.ok(zone.length === 7 && zone[6] >= -1 && zone[6] < baked.lamps.length);
const reflections = fs.readFileSync(path.join(ROOT,'models/reflections.js'),'utf8');
assert.ok(reflections.startsWith('window.HVReflections = "data:image/jpeg;base64,/9j/'));
console.log('通过 ·', Object.keys(baked.uv).length, '个光照图节点，尺寸', baked.size, '与', probes.length, '组昼夜反射');
const keys = new Set(house.nodes.map(n => (n.name || '').slice(0, 6)));
const furniture = new Set(house.nodes.map(n => n.name));
function check(name) {
  assert.ok(keys.has(name.slice(0, 6)), '模型缺少语义节点 ' + name);
}
for (const item of [...meta.windows, ...meta.doors, ...meta.comps, ...meta.lamps]) {
  check(item.node);
  if (item.dot) check(item.dot);
}
check(meta.pv);
for (const f of meta.furniture) assert.ok(furniture.has(f.id), '模型缺少家具 ' + f.id);
console.log('通过 · ' + runtime.size + ' 个运行资源，住宅、场地与内嵌副本一致，' + meta.furniture.length + ' 件家具');
