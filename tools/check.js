/* 无需浏览器，校验运行资源、模型与语义表是否仍为同一版本。 */
const fs = require('fs');
const path = require('path');
const assert = require('node:assert/strict');
const { Script } = require('node:vm');
const { ROOT, runtimeFiles } = require('./project');
const inlineModels = require('./embed-assets');
const files = require('../src/assets');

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
