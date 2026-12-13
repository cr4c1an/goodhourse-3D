// CPU 回归。用正式 GLTFLoader 解析住宅和实际顶点，只跳过浏览器图片解码。
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { transformSync } = require('esbuild');

(async () => {
  const T = await import('three');
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  global.window = global.self = global;
  global.THREE = T;
  global.HV = { perf: { invalidate() {} } };
  const source = fs.readFileSync('models/house_optimized.glb');
  const meta = JSON.parse(fs.readFileSync('models/house_meta.json'));
  const loader = new GLTFLoader();
  loader.register(parser => ({
    name: 'geometryOnly',
    beforeRoot() {
      for (const m of parser.json.materials) {
        m.pbrMetallicRoughness = {};
        delete m.normalTexture;
        delete m.emissiveTexture;
        delete m.occlusionTexture;
        delete m.extensions;
      }
    }
  }));
  const { scene: root } = await loader.parseAsync(source.buffer.slice(source.byteOffset, source.byteOffset + source.length), '');
  const find = name => root.getObjectByName(name);
  const nodes = new Map();
  root.traverse(o => { if (o.name.startsWith('HV')) nodes.set(o.name.slice(0, 6), o); });
  const match = name => nodes.get(name.slice(0, 6));
  HV.house = {
    root,
    groups: { g1: find('F1'), g2: find('F2'), gExt: find('EXT'), gStair: find('STAIR'), gRoof: find('ROOF'), gFacade: find('FACADE') },
    comps: meta.comps.map(c => ({ obj: match(c.node) })),
    doors: meta.doors.map(d => ({ ...d, hinge: match(d.node) })),
    windows: meta.windows.map(w => ({ ...w, [w.kind === 'slide' ? 'panel' : 'hinge']: match(w.node) }))
  };
  for (const name of ['surfaces', 'spatial-world']) {
    const code = fs.readFileSync('src/' + name + '.ts', 'utf8');
    new Function(transformSync(code, { loader: 'ts' }).code)();
  }
  HV.correctSurfaces(HV.house);
  const s = HV.spatial, p = s.points;
  s.init(HV.house);
  const eye = point => new T.Vector3(...point).add(new T.Vector3(0, 1.5, 0));
  let checked = 0;
  for (const [a, start] of Object.entries(p)) {
    for (const [b, end] of Object.entries(p)) {
      if (a === b) continue;
      s.reset();
      const path = s.route(start, end);
      const label = a + ' → ' + b;
      assert.ok(path.length > 1, label);
      s.openPath(path);
      s.update(.3);
      const pos = eye(start);
      for (const point of path.slice(1)) {
        const target = eye(point);
        pos.add(s.walk(pos, target.clone().sub(pos)));
        assert.ok(pos.distanceTo(target) < .09, label + ' 无法到达 ' + point);
      }
      checked++;
    }
  }
  s.reset();
  assert.ok(s.blocked([2.3, 0, -.7]));
  const ramp = s.route(p.COURT, p.BEDROOM1, true);
  assert.ok(ramp.some(([x, y]) => x < -.8 && y < 0 && y > -.45));
  assert.ok(s.route(p.BEDROOM1, p.BATH1, true).length);
  assert.equal(s.route(p.ENTRY, p.MASTER, true).length, 0);
  assert.equal(s.route(p.ENTRY, [4.5, 0, 2.5]).length, 0);
  s.setImported(new T.Box3(new T.Vector3(1.5, -.45, 7.2), new T.Vector3(2.1, 1.5, 7.8)));
  assert.ok(s.blocked([1.9, -.45, 7.45]));
  s.setImported();
  assert.ok(!s.blocked([1.9, -.45, 7.45]));
  // 先对实际网格包围盒测量最小间距，再核对 UI 的转向采样和三处轮椅停靠点。
  for (const room of ['BEDROOM1', 'BATH1', 'LIVING']) {
    const [x, y, z] = p[room];
    let margin = Infinity;
    root.traverse(o => {
      if (!o.isMesh || !o.parent.visible || o.isInstancedMesh) return;
      const { min, max } = new T.Box3().setFromObject(o);
      if (max.y <= .1 || min.y >= 1.65) return;
      margin = Math.min(margin, Math.hypot(Math.max(0, min.x - x, x - max.x), Math.max(0, min.z - z, z - max.z)));
    });
    assert.ok(margin >= .75, room + ' 净空半径不足 ' + margin);
    for (let j = 0; j < 72; j++) {
      const a = Math.PI * j / 36;
      assert.ok(!s.blocked([x + .4 * Math.cos(a), y, z + .4 * Math.sin(a)], true), room + ' 无法转向');
    }
    if (room !== 'LIVING') {
      assert.ok(s.route(p[room], p.LIVING, true).length);
      assert.ok(s.route(p.LIVING, p[room], true).length);
    }
  }
  const seat = find('FoldingShowerSeat');
  assert.equal(s.toggleSeat(), false);
  s.update(.6);
  assert.equal(seat.rotation.z, -Math.PI / 2);
  s.reset();
  s.update(.6);
  assert.equal(seat.rotation.z, 0);
  const person = new T.Group();
  person.position.fromArray(p.BEDROOM1);
  HV.app = { people: [{ root: person }] };
  HV.residents = {};
  const state = { devices: { light: true }, environment: { dayFactor: 0 }, lights: { bed1: .5, bath1: 0, hall: .2, living: 0 } };
  HV.sim = { state };
  s.update(.5);
  assert.ok(s.nightLights.find(l => l.room === 'bed1').level > 0);
  assert.equal(s.nightLights.find(l => l.room === 'living').level, 0);
  state.environment.dayFactor = 1;
  s.update(.5);
  assert.ok(s.nightLights.every(l => l.level === 0));
  const before = s.snapshot();
  s.toggleObstacle();
  const diverted = s.route(p.MASTER, p.EXIT);
  assert.ok(diverted.some(([x]) => x < -6));
  assert.ok(s.route([.65, .3, .6], p.EXIT).length);
  s.lockDoor(2, true);
  assert.equal(s.route(p.MASTER, p.EXIT).length, 0);
  s.restore(before);
  assert.deepEqual(s.snapshot(), before);
  console.log('通过 · ' + checked + ' 组双向行走、轮椅通行与转向、折叠座椅、感应地脚灯、楼梯重规划、封路与复位');
})();
