import * as T from 'three';
import { mergeBufferGeometries as merge } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// 铭牌、表盘和消火栓标识共用一张图集，原构件继续负责拾取、剖切和设备状态。
function enamel() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const c = canvas.getContext('2d');
  const stamp = (s:string,x:number,y:number,size:number,color:string) => {
    c.font = 'bold '+size+'px "Segoe UI","Microsoft YaHei",sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = color;
    c.fillText(s,x,y);
  };
  const ink='#212928', dark='#91251d', white='#fcf8e7';
  c.fillStyle = white;
  c.fillRect(0,0,1024,512);
  c.fillStyle = dark;
  c.fillRect(15,15,482,115);
  stamp('干粉灭火器',256,71,76,white);
  stamp('MFZ / ABC4',256,190,65,ink);
  for (let i=0;i<3;i++) {
    const x = 46+146*i;
    c.fillStyle = ['#215748','#b63928','#324f83'][i];
    c.fillRect(x,248,128,117);
    stamp('ABC'[i],x+64,305,83,white);
  }
  stamp('4 kg',256,423,58,ink);
  c.fillStyle = dark;
  c.fillRect(16,479,480,11);
  c.fillRect(512,256,512,256);
  stamp('消 火 栓',768,320,79,white);
  stamp('DN 100',768,433,110,white);

  c.translate(768,128);
  c.scale(2,1);
  for (let i=0;i<36;i++) {
    c.beginPath();
    c.arc(0,0,91,2.3+i*.13,2.43+i*.13);
    c.lineWidth = 23;
    c.strokeStyle = i<11 ? '#d73721' : i<23 ? '#307b42' : '#e5af36';
    c.stroke();
    c.rotate(2.3+i*.13);
    c.fillStyle = ink;
    c.fillRect(74,-1, i%3===0 ? 28 : 12,2);
    c.rotate(-2.3-i*.13);
  }
  stamp('MPa',0,52,24,ink);
  c.fillRect(-4,-87,8,101);
  c.beginPath();
  c.arc(0,0,13,0,2*Math.PI);
  c.fill();
  const map = new T.CanvasTexture(canvas);
  map.encoding = T.sRGBEncoding;
  map.anisotropy = 8;
  return new T.MeshStandardMaterial({map,roughness:.4});
}

function turned(profile:number[][]) {
  const shape = new T.LatheGeometry(profile.map(([x,y])=>new T.Vector2(x,y)),48);
  shape.normalizeNormals();
  return shape;
}
function tube(points:number[][],r:number) {
  const curve = new T.CatmullRomCurve3(points.map(([x,y,z])=>new T.Vector3(x,y,z)));
  return new T.TubeGeometry(curve,24,r,8);
}
function drum(r:number,h:number,y:number,sides=24) {
  return new T.CylinderGeometry(r,r,h,sides).translate(0,y,0);
}

function portable(component, find, plate:T.Material) {
  const red = new T.MeshStandardMaterial({color:0xc7271a,roughness:.32,metalness:.12});
  const black = new T.MeshStandardMaterial({color:0x242627,roughness:.56});
  const chrome = new T.MeshStandardMaterial({color:0xb1ac98,metalness:.68,roughness:.28});
  const bottle = merge([
    turned([[0,.012],[.075,.012],[.086,.019],[.09,.036],[.09,.431],[.089,.444],
      [.085,.457],[.074,.471],[.053,.484],[.033,.493],[.033,.502],[0,.502]]),
    new T.BoxGeometry(.154,.011,.028).rotateZ(.13).translate(.049,.593,0)
  ]).translate(0,-.25,0);
  const trim = merge([
    drum(.094,.028,.014,48),drum(.091,.019,.204,48),
    new T.BoxGeometry(.165,.014,.031).rotateZ(-.18).translate(.05,.551,0),
    tube([[-.027,.546,0],[-.101,.552,0],[-.138,.512,0],[-.129,.372,.004],[-.106,.23,.016]],.011),
    new T.CylinderGeometry(.015,.01,.104,16).rotateZ(.092).translate(-.101,.187,.016),
    drum(.013,.011,0).rotateX(Math.PI/2).translate(0,.541,.044)
  ]);
  const head = merge([
    // 八角接头的对边净距要大于瓶口直径 66 mm。
    drum(.037,.021,.508,8),drum(.026,.064,.548),
    new T.BoxGeometry(.033,.021,.021).translate(-.007,.581,0),
    drum(.007,.035,0).rotateX(Math.PI/2).translate(-.009,.589,0),
    drum(.013,.059,0).rotateZ(Math.PI/2).translate(-.035,.546,0),
    drum(.024,.025,0).rotateX(Math.PI/2).translate(0,.541,.038),
    new T.TorusGeometry(.019,.003,6,20).translate(-.038,.572,.022),
    drum(.004,.051,0).rotateX(Math.PI/2).translate(-.017,.572,0)
  ]).translate(0,-.55,0);
  const label = new T.CylinderGeometry(.0907,.0907,.157,32,1,true,-.87,1.74).translate(0,.317,0);
  const dial = new T.CircleGeometry(.0205,24).translate(0,.541,.051);
  const a = label.attributes.uv, b = dial.attributes.uv;
  for (let i=0;i<a.count;i++) a.setX(i,.493*a.getX(i)+.003);
  for (let i=0;i<b.count;i++) b.setXY(i,.5+.5*b.getX(i),.5+.5*b.getY(i));
  const marks = merge([label,dial]);
  for (const [id,n] of [['HVC007',2719],['HVC008',2725]] as const) {
    const {obj} = component(id);
    Object.assign(find('mesh_'+n),{geometry:bottle,material:red});
    Object.assign(find('mesh_'+(n+2)),{geometry:head,material:chrome});
    Object.assign(obj.getObjectByName('ExtinguisherTrim'),{geometry:trim,material:black});
    Object.assign(obj.getObjectByName('ExtinguisherBand'),{geometry:marks,material:plate});
  }
}

function hydrant(component, find, plate:T.Material) {
  const {obj,data} = component('HVC009');
  const body = obj.getObjectByName('HydrantBody'), trim = obj.getObjectByName('HydrantTrim');
  const cast:T.BufferGeometry[] = [body.geometry], iron:T.BufferGeometry[] = [trim.geometry];
  const cap = find('mesh_6210');
  cap.geometry = merge([
    turned([[0,-.05],[.112,-.05],[.118,-.045],[.118,-.032],[.11,-.021],
      [.087,-.009],[.05,.0],[0,.0]]),
    drum(.036,.055,.021,6)
  ]);
  cap.material = body.material;
  for (let k=0;k<8;k++) {
    const a = k*Math.PI/4, x = Math.cos(a), z = Math.sin(a);
    iron.push(drum(.011,.021,.064,6).translate(.132*x,0,.132*z),
      drum(.009,.017,.808,6).translate(.11*x,0,.11*z));
  }
  for (const side of [-1,1]) {
    cast.push(drum(.082,.02,0,40).rotateZ(Math.PI/2).translate(.145*side,.61,0));
    iron.push(drum(.059,.012,0).rotateZ(Math.PI/2).translate(.205*side,.61,0),
      drum(.026,.028,0,6).rotateZ(Math.PI/2).translate(.219*side,.61,0));
    for (let j=0;j<12;j++) iron.push(new T.BoxGeometry(.037,.013,.012)
      .translate(0,.079,0).rotateX(j*Math.PI/6).translate(.178*side,.61,0));
    iron.push(drum(.007,.023,0,12).rotateX(Math.PI/2).translate(.072*side,.418,.101));
    const leash = new T.CatmullRomCurve3([
      new T.Vector3(.174*side,.54,.037),new T.Vector3(.161*side,.398,.069),
      new T.Vector3(.115*side,.374,.072),new T.Vector3(.072*side,.418,.108)
    ]);
    const count = Math.ceil(leash.getLength()/.017);
    for (let i=0;i<=count;i++) {
      const p = leash.getPointAt(i/count), tangent = leash.getTangentAt(i/count);
      const ring = new T.TorusGeometry(.0077,.0018,4,10).scale(.82,1.59,1).rotateY(i%2*Math.PI/2);
      ring.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),tangent));
      iron.push(ring.translate(p.x,p.y,p.z));
    }
  }
  body.geometry = merge(cast);
  trim.geometry = merge(iron);
  const badge = new T.CylinderGeometry(.0956,.0956,.085,24,1,true,-.82,1.64);
  const uv = badge.attributes.uv;
  for (let i=0;i<uv.count;i++) uv.setXY(i,.504+.492*uv.getX(i),.005+.49*uv.getY(i));
  const mark = new T.Mesh(badge,plate);
  mark.name = 'HydrantBadge';
  mark.receiveShadow = true;
  mark.userData.comp = data;
  mark.position.y = .26;
  obj.add(mark);
}

// 阀杆伸出阀体端面，原手柄的局部 Z 轴仍是安全演练的旋转轴。
function valve(find) {
  const coupling = find('mesh_2713');
  coupling.geometry = merge([
    drum(.031,.125,-.027,32),drum(.048,.022,-.068,6),drum(.042,.036,-.03,32),
    drum(.038,.018,.009,6),drum(.024,.023,.031,24),drum(.013,.057,.067),
    drum(.015,.01,.097,6)
  ]);
  coupling.material = new T.MeshStandardMaterial({color:0xb89552,metalness:.58,roughness:.34});
  const handle = find('mesh_2715');
  handle.position.z = .08;
  handle.scale.set(1.22,.85,.68);
  handle.material = new T.MeshStandardMaterial({color:0xcd3923,roughness:.36});
}

export function equipment(component,find) {
  const plate = enamel();
  portable(component,find,plate);
  hydrant(component,find,plate);
  valve(find);
}
