// CPU 回归。用正式 GLTFLoader 解析住宅和实际顶点，只跳过浏览器图片解码。
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { buildSync, transformSync } = require('esbuild');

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
  const yard = fs.readFileSync('models/site_web.glb');
  const { scene: site } = await loader.parseAsync(yard.buffer.slice(yard.byteOffset, yard.byteOffset + yard.length), '');
  const find = name => root.getObjectByName(name);
  const nodes = new Map();
  root.traverse(o => { if (o.name.startsWith('HV')) nodes.set(o.name.slice(0, 6), o); });
  const match = name => nodes.get(name.slice(0, 6));
  HV.house = {
    root,
    groups: { g1: find('F1'), g2: find('F2'), gExt: find('EXT'), gStair: find('STAIR'), gRoof: find('ROOF'), gFacade: find('FACADE') },
    lamps: meta.lamps.map(l => ({ group: match(l.node) })),
    comps: meta.comps.map(c => ({ obj: match(c.node), data: c.data })),
    doors: meta.doors.map(d => ({ ...d, hinge: match(d.node) })),
    windows: meta.windows.map(w => ({ ...w, [w.kind === 'slide' ? 'panel' : 'hinge']: match(w.node) }))
  };
  for (const name of ['surfaces', 'curation', 'spatial-world']) {
    const code = fs.readFileSync('src/' + name + '.ts', 'utf8');
    new Function(transformSync(code, { loader: 'ts' }).code)();
  }
  HV.quality = { detail: 0 };
  HV.curateHouse();
  const fixtures = buildSync({
    entryPoints: ['src/fixtures.ts'], bundle: true, external: ['three'],
    format: 'cjs', platform: 'node', write: false
  });
  const mod = { exports: {} };
  new Function('module', 'require', fixtures.outputFiles[0].text)(mod, require);
  mod.exports.fitFixtures(HV.house, site);
  const s = HV.spatial, p = s.points;
  s.init(HV.house);
  mod.exports.fitHandles(HV.house);
  // 光照映射基于修正后的网格。弯管、楼梯等构件的顶点数会与原始 GLB 不同。
  require('../models/lightmap.js');
  const lighting = buildSync({
    entryPoints:['src/lighting.ts'], bundle:true, external:['three'],
    format:'cjs', platform:'node', write:false
  });
  new Function('require',lighting.outputFiles[0].text)(require);
  const grid = new Set(HVLightmap.grid);
  const parts = new Map();
  root.traverse(o => { if (o.isMesh) parts.set(o.userData.name, o); });
  for (const [name,bytes] of Object.entries(HVLightmap.uv)) {
    const mesh = parts.get(name);
    const source = grid.has(name) ? HV.lighting.panels(mesh) : mesh.geometry;
    let count = source.attributes.position.count;
    const seams = Buffer.from(HVLightmap.seams[name] || '', 'base64');
    for (let j = 0; j < seams.length; j += (1+seams.readUInt16LE(j))*2) {
      assert.ok(seams.readUInt16LE(j+2) < source.attributes.position.count, name);
      count++;
    }
    assert.equal(Buffer.from(bytes, 'base64').length, 10*count, 'UV2 不匹配 ' + name);
  }
  // 量真实网格与所在支撑面的间隙。只验需要接触的零件，壁挂件不可统一落地。
  const box = o => new T.Box3().setFromObject(o, true);
  function touch(a, b, label) {
    assert.ok(Math.abs(a - b) < .0001, label + ' 接缝 ' + ((a - b) * 1000).toFixed(2) + ' mm');
  }
  function onTop(o, support) {
    const b = box(o), base = box(support);
    touch(b.min.y, base.max.y, o.name);
    const center = b.getCenter(new T.Vector3());
    assert.ok(center.x >= base.min.x && center.x <= base.max.x &&
      center.z >= base.min.z && center.z <= base.max.z, o.name + ' 偏离支撑面');
  }
  const lawn = site.getObjectByName('SITE_lawn_right'), paving = site.getObjectByName('CTX_FORECOURT');
  assert.ok(!site.getObjectByName('CTX_NUMBER') || site.getObjectByName('CTX_PIER_L'));
  let handles=0;
  for (const w of HV.house.windows) {
    (w.panel || w.hinge).traverse(o=>{
      if (o.material?.name!=='metalLight_WEB') return;
      if (w.panel) assert.notEqual(w.delta,0,'把手必须跟随活动扇');
      const frame = o.parent.children.find(m=>m.material?.name==='metal_WEB' &&
        Math.abs(m.position.x-o.position.x)<.001 && m.position.y===0);
      const a = box(o), b = box(frame);
      const gap = Math.max(...a.min.clone().sub(b.max).toArray(),...b.min.clone().sub(a.max).toArray());
      touch(gap,0,'窗把手 '+o.name);
      handles++;
    });
  }
  assert.equal(handles,16);
  onTop(find('HydrantBody'), lawn);
  onTop(find('mesh_6210'), find('HydrantBody'));
  assert.equal(find('HydrantBody').userData.comp.type, 'hydrant');
  onTop(match('HVC007'), find('mesh_0023'));
  onTop(match('HVC008'), find('mesh_0027'));
  assert.ok(!box(match('HVC008')).intersectsBox(box(find('FUR_KITCHEN_BASE_01'))));
  assert.ok(!box(match('HVC007')).intersectsBox(box(find('mesh_0391'))));
  for (const n of [6192, 6196, 6200]) onTop(find('mesh_' + n), n === 6196 ? paving : lawn);
  for (const n of [6230, 6240, 6250, 6260]) {
    onTop(find('grp_' + n), n === 6260 ? lawn : paving);
    onTop(find('mesh_' + (n + 6)), find('mesh_' + (n + 4)));
  }
  onTop(find('TankBase'), find('mesh_1485'));
  onTop(find('mesh_1813'), find('TankBase'));
  touch(box(match('HVC010')).max.x, box(find('mesh_0389')).min.x, '应急灯背板');
  touch(box(match('HVC005')).max.z, box(find('mesh_0363')).min.z, '可燃气体探测器背板');
  assert.ok(box(find('mesh_1485')).min.y>box(find('mesh_1489')).min.y,'主卧白色顶棚应露在屋面板下方');
  ['0443', '0435', '0445', '1489', '1489'].forEach((id, i) => {
    const smoke = box(match('HVC00' + i));
    touch(smoke.max.y, box(find('mesh_' + id)).min.y, '烟感 ' + i);
    assert.ok(HV.house.lamps.every(l => !box(l.group).intersectsBox(smoke)));
  });
  for (const n of [3503, 3617, 5216]) {
    const top = box(find('metal_chrome_' + (n + 2))).min.y;
    touch(top, box(find('metal_chrome_' + n)).max.y, '龙头弯管');
    touch(top, box(find('metal_chrome_' + (n + 4))).max.y, '龙头出水口');
  }
  // 从龙头下方垂直向下，第一处接触应在槽底，不能被台面或柜板封死。
  const sinkRay = new T.Raycaster(new T.Vector3(3.14,1.05,-4.1),new T.Vector3(0,-1,0));
  const hits = sinkRay.intersectObjects(['stone_quartz_3489','wood_smoked_3467','metal_steel_3491'].map(find));
  assert.equal(hits[0].object.name,'metal_steel_3491');
  for (let i=0; i<3; i++) onTop(find('ceramic_white_'+(3583+4*i)),find('wood_oak_3579'));
  for (const [top,base] of [[3609,3599],[5208,5198]]) {
    touch(box(find('stone_marble_'+top)).min.y,box(find('wood_oak_v_'+base)).max.y,'洗手台柜体');
  }
  assert.ok(box(find('wood_oak_v_5200')).min.x >= box(find('wood_oak_v_5198')).max.x-.001);
  assert.equal(find('DEC_DINING_PENDANT_01').parent.name, 'FURN1');
  onTop(find('mesh_2661'), find('metal_black_matte_4134'));
  // 白色顶棚底面统一在 6.955 m。剖到板下时不留下东侧原有的两个吊点。
  const mounts = find('LampMounts');
  const pendant = find('DEC_DINING_PENDANT_01');
  for (const [height, count, sensors] of [[2.5,0,0], [3.4,0,0], [3.45,5,3], [6.9,5,3], [6.95,5,3], [6.96,12,5], [7,12,5]]) {
    HV.house.updateMounts(p => p.y > height);
    assert.equal(mounts.count, count);
    assert.equal(HV.house.lamps.filter(l => l.group.visible).length, count);
    assert.equal(pendant.visible, count > 0);
    assert.equal(HV.house.comps.filter(c => /^HVC00[0-4]/.test(c.obj.name) && c.obj.visible).length, sensors);
  }
  assert.ok(find('FUR_LIVING_LAMP_01').visible && find('DEC_BED1_LAMP_01').visible);
  onTop(find('metal_black_matte_2879'), find('mesh_0015'));
  onTop(find('wood_walnut_v_2881'), find('metal_black_matte_2879'));
  for (const id of [4166, 4168, 4170, 4172, 4174]) {
    onTop(find('metal_black_matte_' + id), find('fab_rug_wool_4638'));
  }
  onTop(find('wood_walnut_2827'),find('wood_oak_2805'));
  onTop(find('ceramic_white_2845'),find('wood_walnut_2827'));
  onTop(find('ceramic_black_2839'),find('wood_walnut_2827'));
  assert.ok(!box(find('grp_2817')).intersectsBox(box(find('grp_2825'))),'画册压到托盘');
  assert.ok(!box(find('grp_2843')).intersectsBox(box(find('wood_walnut_2835'))),'蜡烛压到托盘边沿');
  for (const name of ['grp_2817', 'DEC_LIVING_BOOKS_01']) {
    let support = find('wood_oak_2805');
    for (const book of find(name).children.slice().sort((a, b) => a.position.y - b.position.y)) {
      onTop(book, support);
      support = book;
    }
  }
  for (const id of [3293,3301,3309,3317,3325,3333,3611,5210]) {
    const dish = find('ceramic_white_'+id);
    const {position,normal} = dish.geometry.attributes;
    const up = Array.from({length:position.count},(_,i) => i).some(i =>
      Math.hypot(position.getX(i),position.getZ(i)) < .01 && position.getY(i) > .002 && normal.getY(i) > .85);
    assert.ok(up, dish.name+' 缺少朝上的内底');
  }
  console.log('通过 · 消防设备与支撑面、庭院灯、壁挂与吸顶件、龙头、吊线、家具、陈设和瓷器内侧');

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
