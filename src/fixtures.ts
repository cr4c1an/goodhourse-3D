import * as T from 'three';
import { equipment } from './equipment';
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

// 把手安装在活动扇边梃上。平开窗朝室内，推拉窗装在两扇错开后的自由侧。
export function fitHandles(house) {
  function pull(sliding:boolean) {
    const y = sliding ? .175 : .061, z = sliding ? .025 : .0275;
    const r = sliding ? .012 : .009, reach = sliding ? .084 : .069;
    const parts:T.BufferGeometry[] = [-1,1].map(s=>new T.CylinderGeometry(r*1.78,r*1.78,.008,16)
      .rotateX(Math.PI/2).translate(0,s*y,z+.004));
    const path = new T.CatmullRomCurve3([
      [y,z+.006],[y,reach-.014],[y-.012,reach],[-y+.012,reach],[-y,reach-.014],[-y,z+.006]
    ].map(([h,d])=>new T.Vector3(0,h,d)));
    parts.push(new T.TubeGeometry(path,24,r,8));
    return merge(parts);
  }
  const short = pull(false), tall = pull(true);
  for (const w of house.windows) {
    const sliding = w.kind==='slide';
    let handle:T.Mesh;
    (w.hinge || w.panel).traverse(o=>{
      if (o.material?.name==='metalLight_WEB') handle = o;
    });
    if (!handle) continue;
    if (sliding && !w.delta) {
      const moving = house.windows.find(a=>a.delta && a.panel.parent===w.panel.parent);
      moving.panel.add(handle);
    }
    const panel = handle.parent;
    const center = panel.getWorldPosition(new T.Vector3());
    const axis = new T.Vector3(0,0,1).transformDirection(panel.matrixWorld);
    const side = sliding ? Math.sign(panel.position.z) : center.dot(axis)>0 ? -1 : 1;
    const uprights = panel.children.filter((o:T.Mesh<T.BufferGeometry,T.Material>)=>o.material?.name==='metal_WEB' &&
      Math.abs(o.position.y)<.01);
    const x = uprights.map(o=>o.position.x);
    handle.position.set(sliding && side<0 ? Math.max(...x) : Math.min(...x),-.02,0);
    handle.rotation.y = side<0 ? Math.PI : 0;
    handle.geometry = sliding ? tall : short;
  }
}

function fireEquipment(component, find, lawn: number) {
  // 精简版 GLB 的消火栓只剩顶盖。沿用其构件节点，补齐地脚至盖底的外形。
  const { obj, data } = component('HVC009');
  const cap = bounds(find('mesh_6210')).min.y - obj.position.y;
  obj.position.y = lawn;
  const profile = [[0, 0], [.145, 0], [.15, .005], [.15, .049], [.144, .055], [.115, .055], [.095, .09],
    [.095, .395], [.1, .40], [.117, .40], [.12, .403], [.12, .432], [.117, .435], [.105, .435],
    [.105, .74], [.124, .765], [.124, .794], [.118, .80], [.10, .80], [.095, .805],
    [.095, cap-.004], [.095, cap], [0, cap]];
  const red = new T.MeshStandardMaterial({ color: 0xc8352c, roughness: .42 });
  add(obj, 'HydrantBody', merge([
    new T.LatheGeometry(profile.map(([r, y]) => new T.Vector2(r, y)), 32),
    cylinder(.071, .32, 0).rotateZ(Math.PI / 2).translate(0, .61, 0)
  ]), red, data);
  // 取箍带的内切半径检查包覆，24 边形的边中点也要在筒身外侧。
  add(obj, 'HydrantTrim', merge([cylinder(.122, .012, .418), ...[-1, 1].map(side =>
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

// 水槽已有不锈钢槽壁、槽底和排水口。台面与柜身按槽壁内侧留孔，否则会把盆腔填平。
function openSink(find) {
  const wall = n => bounds(find('metal_steel_'+n)).getCenter(new T.Vector3());
  const left = wall(3493).x, right = wall(3495).x;
  const back = wall(3497).z, front = wall(3499).z;
  for (const name of ['stone_quartz_3489','wood_smoked_3467']) {
    const slab = find(name), { min,max } = bounds(slab);
    const p = slab.getWorldPosition(new T.Vector3());
    const strip = (x0,x1,z0,z1) => new T.BoxGeometry(x1-x0,max.y-min.y,z1-z0)
      .translate((x0+x1)/2-p.x,0,(z0+z1)/2-p.z);
    slab.geometry = merge([
      strip(min.x,left,min.z,max.z),strip(right,max.x,min.z,max.z),
      strip(left,right,min.z,back),strip(left,right,front,max.z)
    ]);
  }
  find('metal_steel_3501').position.y += .009;
  // 把罐子和盖子成对放回案板，避免台面开孔后陈设悬在水槽上。
  find('FUR_KITCHEN_DECOR_01').position.x += .11;
  for (let i=0; i<3; i++) {
    for (const obj of [find('ceramic_white_'+(3583+i*4)),find('wood_oak_'+(3585+i*4))]) {
      obj.position.x = (i-1)*.119;
      obj.position.y += .022;
    }
  }
  find('ceramic_black_3595').position.x += .34;
}

// 原模型的盘子和洗手盆只有外壳，俯视会看见台面。用闭合剖面保留现有外径和落点。
function porcelain(find) {
  const turn = (points: number[][]) => {
    const g = new T.LatheGeometry(points.map(([r,y]) => new T.Vector2(r,y)),32);
    g.normalizeNormals();
    return g;
  };
  const plate = turn([[0,0],[.082,0],[.098,.001],[.128,.012],[.13,.015],[.128,.017],
    [.121,.016],[.096,.007],[.073,.005],[0,.005]]);
  for (let id=3293; id<=3333; id+=8) find('ceramic_white_'+id).geometry = plate;
  const basin = turn([[0,0],[.117,0],[.16,.016],[.192,.056],[.205,.109],[.205,.116],
    [.201,.118],[.194,.118],[.19,.113],[.178,.067],[.151,.033],[.107,.014],[.02,.009],[0,.009]]);
  for (const id of [3611,5210]) {
    const bowl = find('ceramic_white_'+id);
    bowl.geometry = basin;
    add(bowl,'BasinDrain',cylinder(.024,.003,.011),metal);
  }
}

// 原来的餐椅靠背只有一层开口圆柱面，内侧不可见，底端与座框也没有搭接。
function diningChairs(find) {
  function curved(width: number,h: number,thickness: number) {
    const g = new T.BoxGeometry(width,h,thickness,16,1,1);
    const { position:p,normal:n } = g.attributes;
    for (let i=0; i<p.count; i++) {
      const a = p.getX(i)/.24, r = .24-p.getZ(i);
      const s = Math.sin(a), c = Math.cos(a);
      p.setXYZ(i,r*s,p.getY(i),-r*c);
      n.setXYZ(i,n.getX(i)*c-n.getZ(i)*s,n.getY(i),n.getX(i)*s+n.getZ(i)*c);
    }
    return g;
  }
  const pad = curved(.43,.373,.032);
  const rail = merge([curved(.458,.027,.043), ...[-1,1].map(side =>
    new T.BoxGeometry(.025,.465,.03).translate(side*.188,-.219,-.149))]);
  for (let n=3175; n<=3275; n+=20) {
    const back = find('leather_cognac_'+n);
    back.geometry = pad;
    back.position.y = .67;
    find('wood_oak_'+(n+2)).geometry = rail;
  }
}

// 保留原有花盆和叶片，每枝从盆土内的一点长到对应叶柄，按枝条分配叶片高度。
function houseplants(find) {
  const up = new T.Vector3(0,1,0);
  for (const room of ['LIVING','BED1','CORRIDOR','DINING','STUDY']) {
    const plant = find('DEC_'+room+'_PLANT_01');
    const byId = (a,b) => Number(a.name.split('_').pop())-Number(b.name.split('_').pop());
    const stems = plant.children.filter(o => o.name.startsWith('stem_')).sort(byId);
    const leaves = plant.children.filter(o => o.name.startsWith('leaf_')).sort(byId);
    const ground = plant.children.find(o => o.name.startsWith('soil_')).position.y;
    const small = leaves.length>20, tree = room==='STUDY';
    const group = small ? 7 : 1;
    function stem(o, root: T.Vector3, tip: T.Vector3, radius: number) {
      const axis = tip.clone().sub(root);
      o.geometry = new T.CylinderGeometry(.58*radius,radius,axis.length(),7);
      o.position.lerpVectors(root,tip,.5);
      o.rotation.set(0,0,0);
      o.quaternion.setFromUnitVectors(up,axis.normalize());
    }
    if (tree) stem(stems[0],new T.Vector3(0,ground,0),new T.Vector3(0,ground+.9,0),.023);
    for (let j=0; j<leaves.length/group; j++) {
      const a = j*2.4;
      const r = (small ? .14 : .215) + Math.sin(5*j)*.07;
      const root = new T.Vector3(0,ground+(tree ? .36+j*.115 : 0),0);
      const height = tree ? .07 : (small ? .56 : .62)+.17*Math.sin(j*3.82);
      const tip = new T.Vector3(r*Math.cos(a),root.y+height,r*Math.sin(a));
      stem(stems[j+Number(tree)],root,tip,small ? .0065 : .009);
      for (let k=0; k<group; k++) {
        const leaf = leaves[j*group+k];
        leaf.position.lerpVectors(root,tip,small ? .45+.55*k/6 : 1);
        leaf.rotation.set(.78+.41*Math.cos(j+2*k),a+k*2.4,.15*Math.sin(k));
        leaf.scale.setScalar(small ? 1.42 : 1.14);
        leaf.material.side = T.DoubleSide;
      }
    }
  }
}

// 花瓶内的枝条按瓶口高度生长，每片叶的基点都留在枝条上。
function vases(find) {
  const up = new T.Vector3(0,1,0);
  for (const name of ['DEC_DINING_VASE_01','DEC_MASTER_VASE_01','grp_3341','grp_2901']) {
    const vase = find(name);
    const stems = vase.children.filter(o => o.name.startsWith('stem_'));
    const leaves = vase.children.filter(o => o.name.startsWith('leaf_'));
    const bowl = vase.children.find(o => o.name.startsWith('ceramic_'));
    bowl.geometry.computeBoundingBox();
    const h = bowl.geometry.boundingBox.max.y;
    const base = new T.Vector3(0,h-.018,0);
    for (let j=0;j<stems.length;j++) {
      const stem = stems[j], leaf = leaves[j];
      const a = j*2.4 + h*9, radius = h*(j===0 ? .16 : .45);
      const tip = new T.Vector3(Math.sin(a)*radius, h*(2.08-.18*(j%3)), Math.cos(a)*radius);
      const axis = tip.clone().sub(base);
      stem.geometry = new T.CylinderGeometry(.0019,.0036,axis.length(),6);
      stem.position.lerpVectors(base,tip,.5);
      stem.quaternion.setFromUnitVectors(up,axis.normalize());
      for (let k=0;k<3;k++) {
        const blade = k ? new T.Mesh(leaf.geometry,leaf.material) : leaf;
        blade.position.lerpVectors(base,tip,1-.28*k);
        blade.rotation.set(.66+.22*k,a+k*2.4,.15*Math.cos(j+k),'YXZ');
        const scale = (h+.8)*(1.02-.12*k);
        blade.scale.set(1.38*scale,scale,scale);
        if (k) {
          blade.name = leaf.name+'_'+k;
          blade.castShadow = blade.receiveShadow = true;
          blade.userData.comp = leaf.userData.comp;
          vase.add(blade);
        }
      }
    }
  }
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
  if (HV.perf.studio) equipment(component, find);
  yard(find, site, lawn);
  // 东侧屋面板原来穿出白色顶棚 15 mm。上表面、水箱和屋顶收边保持原位。
  const roof = find('mesh_1485');
  extendBase(roof, bounds(find('mesh_1489')).min.y+.01);
  roof.updateMatrixWorld(true);
  mounts(house, component, find);
  plumbing(find, component);
  openSink(find);
  porcelain(find);
  diningChairs(find);
  houseplants(find);
  vases(find);
  site.updateMatrixWorld(true);
  house.root.updateMatrixWorld(true);
}
