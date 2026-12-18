import * as T from 'three';
import { seeded } from './landscape';
import { filterSun } from './sun-shadow';

// 幕墙窗框距玻璃边约 10 mm。压条在玻璃两侧各有一道斜肩，四角斜接。
// 坐标留在窗扇局部空间中，沿用原来的开窗转轴与楼层可见性。
function seal(w:number,h:number) {
  const section = [[-.004,-.008],[-.004,.008],[-.001,.012],[.003,.012],
    [.006,.017],[.012,.017],[.012,-.017],[.006,-.017],[.003,-.012],[-.001,-.012]];
  const corners = [[-1,-1],[1,-1],[1,1],[-1,1]];
  const xyz = [], indices = [];
  for (let edge=0;edge<4;edge++) {
    const first = xyz.length/3;
    for (const [d,z] of section) {
      const i = xyz.length/3;
      const j = i+2===first+2*section.length ? first : i+2;
      for (const [x,y] of [corners[edge],corners[(edge+1)%4]]) xyz.push(x*(w/2+d),y*(h/2+d),z);
      indices.push(i,j,i+1,j,j+1,i+1);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function cells() {
  const canvas = document.createElement('canvas');
  canvas.width = 1536;
  canvas.height = 768;
  const g = canvas.getContext('2d'), r = seeded(613);
  g.fillStyle = '#69757e';
  g.fillRect(0,0,1536,768);
  for (let row=0;row<6;row++) for (let col=0;col<12;col++) {
    g.save();
    g.translate(128*col,128*row);
    g.beginPath();
    g.moveTo(9,1);
    for (const [x,y] of [[119,1],[127,9],[127,119],[119,127],[9,127],[1,119],[1,9]]) g.lineTo(x,y);
    g.closePath();
    g.clip();
    g.fillStyle = 'hsl('+(211+7*r())+',42%,'+(12+3*r())+'%)';
    g.fillRect(0,0,128,128);
    g.fillStyle = 'rgba(141,178,212,.24)';
    for (let y=2;y<127;y+=4) g.fillRect(0,y,128,.65);
    g.fillStyle = '#566b81';
    for (let x=16;x<128;x+=32) g.fillRect(x,0,1.4,128);
    g.restore();
  }
  const map = new T.CanvasTexture(canvas);
  map.encoding = T.sRGBEncoding;
  map.anisotropy = 8;
  return map;
}

function laminate(m:T.MeshStandardMaterial) {
  m.map = cells();
  m.color.setScalar(1);
  m.roughness = .24;
  m.envMapIntensity = .09;
  m.onBeforeCompile = shader=>{
    filterSun(shader);
    const sky = HV.app.skyUniforms;
    Object.assign(shader.uniforms,{pvSky:sky.topColor,pvHorizon:sky.midColor});
    shader.fragmentShader = 'uniform vec3 pvSky,pvHorizon;\n'+shader.fragmentShader.replace('#include <output_fragment>',`
      vec3 view = normalize(vViewPosition);
      vec3 skyRay = inverseTransformDirection(reflect(-view,normal),viewMatrix);
      float f = pow(1.-clamp(dot(normal,view),0.,1.),5.);
      outgoingLight += mix(pvHorizon,pvSky,max(0.,skyRay.y))*(.039+.39*f)*smoothstep(.0,.2,skyRay.y);
      #include <output_fragment>
    `);
  };
}

export function facade(root:T.Group) {
  const gasket = new T.MeshStandardMaterial({name:'WindowGasket',color:0x202327,roughness:.52,metalness:.28});
  gasket.onBeforeCompile = filterSun;
  const trim = new Map<string,T.BufferGeometry>();
  const modules = new Set<T.MeshStandardMaterial>();
  root.traverse((o:T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>)=>{
    if (!o.isMesh) return;
    const m = o.material, g = o.geometry;
    if (m.name==='pv_WEB') {
      if (!modules.has(m)) { modules.add(m); laminate(m); }
      // 电池片只在朝阳一面。保留原始三角形供光伏发电量计算。
      const {normal,uv} = g.attributes;
      for (let i=0;i<normal.count;i++) if (normal.getY(i)<.9) uv.setXY(i,.044,.041);
    }
    if (m.name!=='glass_WEB') return;
    g.computeBoundingBox();
    const {x,y} = g.boundingBox.getSize(new T.Vector3());
    const size = x+'x'+y;
    if (!trim.has(size)) trim.set(size,seal(x,y));
    const bead = new T.Mesh(trim.get(size),gasket);
    bead.name = 'WindowSeal';
    bead.castShadow = bead.receiveShadow = true;
    o.add(bead);
  });
}
