import * as T from 'three';
import { mergeBufferGeometries as merge } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const bounds = (o: T.Object3D) => new T.Box3().setFromObject(o);
const metal = new T.MeshStandardMaterial({ color: 0x33383d, metalness: .45, roughness: .47 });
const stone = new T.MeshStandardMaterial({ color: 0xbdb8ae, roughness: .89 });

function add(parent: T.Object3D, name: string, shape: T.BufferGeometry, material: T.Material, data?) {
  const part = new T.Mesh(shape, material);
  part.name = name;
  part.castShadow = part.receiveShadow = true;
  if (data) part.userData.comp = data;
  parent.add(part);
}

function cylinder(r: number, h: number, y: number) {
  return new T.CylinderGeometry(r, r, h, 24).translate(0, y, 0);
}

function fireEquipment(component, find, lawn: number) {
  // 精简版 GLB 的消火栓只剩顶盖。沿用其构件节点，补齐地脚至盖底的外形。
  const { obj, data } = component('HVC009');
  const cap = bounds(find('mesh_6210')).min.y - obj.position.y;
  obj.position.y = lawn;
  const profile = [[0, 0], [.15, 0], [.15, .055], [.115, .055], [.095, .09],
    [.095, .40], [.12, .40], [.12, .435], [.105, .435], [.105, .74],
    [.124, .765], [.124, .80], [.095, .80], [.095, cap], [0, cap]];
  const red = new T.MeshStandardMaterial({ color: 0xc8352c, roughness: .42 });
  add(obj, 'HydrantBody', merge([
    new T.LatheGeometry(profile.map(([r, y]) => new T.Vector2(r, y)), 32),
    cylinder(.071, .32, 0).rotateZ(Math.PI / 2).translate(0, .61, 0)
  ]), red, data);
  add(obj, 'HydrantTrim', merge([cylinder(.121, .012, .418), ...[-1, 1].map(side =>
    cylinder(.079, .05, 0).rotateZ(Math.PI / 2).translate(.176 * side, .61, 0)
  )]), metal, data);

  // 玄关靠墙，厨房移出地柜。两只都落在本房间完成面上。
  const grip = merge([cylinder(.094, .028, .014),
    new T.BoxGeometry(.18, .024, .04).translate(.035, .587, 0)]);
  const stripe = cylinder(.091, .09, .32);
  for (const [id, floor, x, z] of [
    ['HVC007', 'mesh_0023', 2.09, 3.54],
    ['HVC008', 'mesh_0027', 2.28, -4.22]
  ] as const) {
    const c = component(id);
    c.obj.position.set(x, bounds(find(floor)).max.y, z);
    add(c.obj, 'ExtinguisherTrim', grip, metal, c.data);
    add(c.obj, 'ExtinguisherBand', stripe, stone, c.data);
  }
}

// 只向下延伸居中的直立构件，顶面仍与原铺装、踏步或上部零件对齐。
function extendBase(mesh: T.Mesh, bottom: number) {
  const { min, max } = bounds(mesh);
  mesh.scale.y *= (max.y - bottom) / (max.y - min.y);
  mesh.position.y += (bottom - min.y) / 2;
}

function yard(find, site: T.Group, lawn: number) {
  // 门柱已移除，旧场地仍留下了一块没有支撑的白色门牌。
  if (!site.getObjectByName('CTX_PIER_L')) site.getObjectByName('CTX_NUMBER')?.removeFromParent();
  const surface = (name: string) => bounds(site.getObjectByName(name));
  const paving = surface('CTX_FORECOURT').max.y;
  for (const n of [6192, 6196, 6200]) {
    const post = find('mesh_' + n);
    const dy = (n === 6196 ? paving : lawn) - bounds(post).min.y;
    post.position.y += dy;
    find('mesh_' + (n + 2)).position.y += dy;
  }
  for (const n of [6230, 6240, 6250, 6260]) {
    find('grp_' + n).position.y = n === 6260 ? lawn : paving;
    const post = find('mesh_' + (n + 4));
    post.scale.y *= .73 / .72;
    post.position.y += .005;
  }
  for (const name of ['mesh_0003', 'mesh_5570', 'stone_2274', 'stone_2276', 'stone_2278']) {
    extendBase(find(name), lawn);
  }
  extendBase(find('mesh_5564'), paving);
  for (const side of ['n', 's', 'e', 'w']) {
    extendBase(site.getObjectByName('BED_side_E_' + side) as T.Mesh, lawn);
    extendBase(site.getObjectByName('POOL_coping_' + side) as T.Mesh, surface('CTX_POOLTERRACE').max.y);
  }

  // 场地铺装是单面片。只补四周的立面，泳池内部保留开口。
  const skirts = ['CTX_FORECOURT', 'CTX_FC_EDGE_L', 'CTX_FC_EDGE_R', 'CTX_POOLTERRACE'].flatMap(name => {
    const { min, max } = surface(name);
    const x = (min.x + max.x) / 2, z = (min.z + max.z) / 2;
    const h = max.y - lawn, y = lawn + h / 2;
    return [
      new T.PlaneGeometry(max.x - min.x, h).translate(x, y, max.z),
      new T.PlaneGeometry(max.x - min.x, h).rotateY(Math.PI).translate(x, y, min.z),
      new T.PlaneGeometry(max.z - min.z, h).rotateY(Math.PI / 2).translate(max.x, y, z),
      new T.PlaneGeometry(max.z - min.z, h).rotateY(-Math.PI / 2).translate(min.x, y, z)
    ];
  });
  add(site, 'PavingEdges', merge(skirts), stone);
}

function mounts(house, component, find) {
  const { g1, g2, gRoof, gFacade } = house.groups;
  const ray = new T.Raycaster(new T.Vector3(), new T.Vector3(0, 1, 0), 0, .2);
  // 记录实际吊点。屋面有高差，按楼层标高判断会留下部分灯盘。
  type Mount = { obj: T.Object3D, support: T.Group, point: T.Vector3, seat?: T.Matrix4 };
  const mounted: Mount[] = [];
  function hang(obj: T.Object3D, support = obj.position.y < 4 ? g2 : gRoof) {
    ray.ray.origin.copy(obj.position);
    const { point } = ray.intersectObject(support)[0];
    const item: Mount = { obj, support, point };
    mounted.push(item);
    return item;
  }

  // 顶灯保持原有烘焙位置，安装座只绘制仍与楼板相连的实例。
  const seats = new T.InstancedMesh(new T.CylinderGeometry(.122, .122, 1, 24), stone, house.lamps.length);
  seats.name = 'LampMounts';
  seats.castShadow = seats.receiveShadow = true;
  g1.add(seats);
  for (const { group } of house.lamps) {
    const mount = hang(group);
    const { x, y, z } = mount.point, top = bounds(group).max.y;
    mount.seat = new T.Matrix4().makeScale(1, y - top, 1).setPosition(x, (y + top) / 2, z);
    if (group.name.startsWith('HVL001')) {
      mounted.push({ obj: find('DEC_DINING_PENDANT_01'), support: mount.support, point: mount.point });
    }
  }
  for (const id of ['HVC000', 'HVC001', 'HVC002', 'HVC003', 'HVC004']) {
    const { obj } = component(id);
    if (id !== 'HVC000') obj.position.x += .42; // 避开相邻灯盘
    obj.position.y += hang(obj).point.y - bounds(obj).max.y;
  }
  house.porchLights = [6212, 6218, 6224].map(n => find('grp_' + n));
  for (const lamp of house.porchLights) hang(lamp, gFacade);
  house.mounted = mounted.map(m => m.obj);
  const inside = new T.Vector3();
  house.updateMounts = (clipped: (p: T.Vector3) => boolean) => {
    seats.count = 0;
    for (const { obj, support, point, seat } of mounted) {
      // 检查板内 1 mm，剖面恰好贴着板底时不留下失去支撑的灯具。
      inside.copy(point).y += .001;
      obj.visible = support.visible && !clipped(inside);
      if (obj.visible && seat) seats.setMatrixAt(seats.count++, seat);
    }
    seats.instanceMatrix.needsUpdate = true;
    house.updatePorchLights?.(clipped);
  };
  house.updateMounts(() => false);
  const gas = component('HVC005').obj;
  gas.position.set(2.15, 2.4, bounds(find('mesh_0363')).min.z - .025);
  gas.rotation.y = Math.PI;
  const tank = find('mesh_1813');
  const top = bounds(find('mesh_1485')).max.y, h = bounds(tank).min.y - top;
  add(gRoof, 'TankBase', cylinder(.46, h, top + h / 2).translate(tank.position.x, 0, tank.position.z), stone);
}

function plumbing(find, component) {
  // 三只水龙头共用一段半圆弯管。入口对准立柱，出口朝向水盆。
  const arch = new T.TorusGeometry(.075, .018, 8, 24, Math.PI);
  for (const n of [3503, 3617, 5216]) {
    const chrome = (i: number) => find('metal_chrome_' + (n + i));
    const stem = chrome(0), bend = chrome(2);
    stem.parent.position.z = n === 3503 ? -4.355 : -.224;
    stem.scale.y = .18 / .14;
    stem.position.y = .09;
    bend.geometry = arch;
    bend.rotation.set(0, -Math.PI / 2, 0);
    bend.position.set(0, .18, .075);
    chrome(4).position.set(0, .155, .15);
    chrome(6).position.x = .036;
  }
  const hood = find('FUR_KITCHEN_HOOD_01');
  hood.position.z += bounds(find('mesh_0217')).max.z - bounds(hood).min.z;
  find('metal_steel_3535').position.set(0, .275, -.1);

  // 阀门的旧位置嵌在隔墙里，补上与后墙相连的安装座。
  const valve = component('HVC006');
  valve.obj.position.x = 1.97;
  add(valve.obj, 'ValveMount', cylinder(.065, .024, 0).rotateX(Math.PI / 2)
    .translate(0, 0, -.098), metal, valve.data);
}

// 在通行图、拾取和渲染批次创建前执行一次；不在逐帧更新中查询场景。
export function fitFixtures(house, site: T.Group) {
  const find = (name: string) => house.root.getObjectByName(name);
  const component = (id: string) => house.comps.find(c => c.obj.name.startsWith(id));
  const lawn = bounds(site.getObjectByName('SITE_lawn_right')).max.y;
  fireEquipment(component, find, lawn);
  yard(find, site, lawn);
  mounts(house, component, find);
  plumbing(find, component);
  site.updateMatrixWorld(true);
  house.root.updateMatrixWorld(true);
}
