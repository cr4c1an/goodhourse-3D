import * as T from 'three';
import { seeded } from './landscape';

// 地面各块共用世界原点和物理尺寸。木纹沿进深方向，地砖在门洞处连续。
export function surfaceUV(o: T.Mesh) {
  const name = (o.material as T.Material).name;
  const { position, uv, normal } = o.geometry.attributes;
  if (name==='wood_WEB' || o.userData.name==='mesh_5570') {
    // 木材贴图有 12 块板。立面的一条实体格栅只取其中一根，避免远景出现条纹干涉。
    const e = o.matrixWorld.elements;
    if (o.userData.name==='mesh_5570') {
      const p = new T.Vector3();
      for (let i=0; i<position.count; i++) {
        p.fromBufferAttribute(position,i).applyMatrix4(o.matrixWorld);
        uv.setXY(i,(p.x+9.1)/1.5,(p.z+.6)/2.2);
      }
    } else {
      o.geometry.computeBoundingBox();
      const size = o.geometry.boundingBox.getSize(new T.Vector3()).multiply(new T.Vector3().setFromMatrixScale(o.matrixWorld));
      if (Math.max(size.x,size.z)<.15) {
        const plank = Math.abs(Math.round(e[12]*23+e[14]*17))%12;
        for (let i=0; i<uv.count; i++) uv.setX(i,(plank+.14+.76*uv.getX(i))/12);
      }
    }
    return;
  }
  const terrace = HV.perf.studio && name==='roofDeck_WEB';
  if (!terrace && !/^floor(Wood|Tile|Bath)_WEB/.test(name)) return;
  const p = new T.Vector3(), n = new T.Vector3();
  const wood = name.startsWith('floorWood');
  const u = wood ? 2.64 : terrace || name.startsWith('floorTile') ? 4.8 : 1.2;
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position,i).applyMatrix4(o.matrixWorld);
    n.fromBufferAttribute(normal,i).transformDirection(o.matrixWorld);
    uv.setXY(i,(Math.abs(n.z)>.5 ? p.y : p.z)/u,
      (Math.abs(n.x)>.5 ? p.y : p.x)/(wood ? 1.65 : u));
  }
}

// 茶几陶碗内保留原有植被节点和碗沿，按叶序展开多肉的三圈叶片。
function rosette(mesh:T.Mesh) {
  const geometry = new T.BufferGeometry(), positions = [], colors = [], indices = [];
  const base = new T.Color(0x384729), tip = new T.Color(0xacc27e), c = new T.Color();
  for (let i=0;i<27;i++) {
    const f = i/26, angle = i*2.39996;
    const dx = Math.cos(angle), dz = Math.sin(angle);
    const start = positions.length/3;
    for (let k=0;k<=5;k++) {
      const t = k/5;
      const radius = (.012+.036*f)*t;
      const height = (.058-.041*f)*t+.006*t*t;
      const width = (.006+.006*f)*Math.pow(Math.sin(t*Math.PI),.72);
      for (const j of [-1,0,1]) {
        positions.push(radius*dx+j*width*dz,height+Math.abs(j)*width*.26,radius*dz-j*width*dx);
        c.copy(base).lerp(tip,t*(.83+.15*Math.sin(i*4)));
        colors.push(c.r,c.g,c.b);
      }
      if (k===5) continue;
      const a = start+3*k;
      indices.push(a,a+3,a+1,a+1,a+3,a+4,a+1,a+4,a+2,a+2,a+4,a+5);
    }
  }
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  mesh.scale.setScalar(1);
  mesh.geometry = geometry;
  mesh.material = new T.MeshStandardMaterial({name:'leaf_a_WEB',vertexColors:true,side:T.DoubleSide,roughness:.46});
}

// 近景室内叶片有卷边和中脉。沿用原有长宽、叶柄和材质批次。
export function indoorLeaves(root: T.Group) {
  if (HV.quality.detail<2) return;
  const size = 128, pixels = new Uint8Array(size*size*4), random = seeded(208);
  for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
    const u = Math.abs((x+.5)/64-1), v = y/128;
    const vein = v*10-1.4*u-.13*Math.sin(u*Math.PI);
    const line = Math.max(0,1-18*Math.abs(vein-Math.round(vein)));
    const light = 139+55*v+44*u+62*line+random()*11;
    const i = 4*(y*size+x);
    pixels[i] = Math.min(255,u<.032 ? 255 : light);
    pixels[i+1] = Math.min(255,u<.032 ? 249 : light*.89+23);
    pixels[i+2] = Math.min(255,light*.73);
    pixels[i+3] = 255;
  }
  const texture = new T.DataTexture(pixels,size,size);
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.magFilter = T.LinearFilter;
  texture.generateMipmaps = texture.needsUpdate = true;
  const shapes = new Map<T.BufferGeometry,T.BufferGeometry>();
  root.traverse((o: T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>) => {
    if (!o.isMesh || !/^leaf_[abc]_/.test(o.name)) return;
    if (o.name==='leaf_a_2841') {
      if (HV.perf.studio) rosette(o);
      return;
    }
    const src = o.geometry;
    if (!shapes.has(src)) {
      src.computeBoundingBox();
      const {x:w,y:h} = src.boundingBox.getSize(new T.Vector3());
      const g = new T.PlaneGeometry(1,1,w>.035 ? 4 : 2,w>.035 ? 8 : 5);
      const p = g.attributes.position;
      for (let i=0;i<p.count;i++) {
        const u = p.getX(i)*2, t = p.getY(i)+.5;
        const shape = Math.pow(Math.max(.0001,Math.sin(Math.PI*Math.pow(t,.88))),.79);
        const curl = .17*w*Math.abs(u)*shape - h*t*t*.27;
        p.setXYZ(i,.5*w*u*shape,h*t,curl+u*t*w*.12);
      }
      g.computeVertexNormals();
      shapes.set(src,g);
    }
    o.geometry = shapes.get(src);
    const m = o.material;
    if (m.map===texture) return;
    m.map = texture;
    m.alphaTest = 0;
    m.side = T.DoubleSide;
    m.roughness = .49;
    m.color.multiplyScalar(1.52);
  });
}

// 每个面的边缘加一圈圆角，按原面的两个 UV 插值，不能跨光照图块插值。
// 只处理室内近看的标准盒体，不增加墙体、远景和活动窗扇的面数。
const cells = [];
for (let f = 0; f < 6; f++) for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) {
  const k = 16*f + 4*y + x;
  cells.push(k,k+4,k+1,k+4,k+5,k+1);
}
export function roundEdges(o: T.Mesh) {
  const g = o.geometry, src = g.attributes as Record<string,T.BufferAttribute>, name = (o.material as T.Material).name;
  const book = HV.perf.studio && name.startsWith('book_');
  const extrusion = HV.perf.studio && /^(metal|metalLight|wood|woodPlain|woodDark)_WEB/.test(name);
  if (HV.quality.detail < 2 || src.position.count !== 24 || g.index?.count !== 36 ||
      !book && !extrusion && !/^(wood_(oak|smoked|walnut)|metal_(black|brass|steel)|frame_|fab_linen|ceramic_|screen_tv|stone_marble)/.test(name)) return;
  const world = new T.Vector3().setFromMatrixScale(o.matrixWorld);
  g.computeBoundingBox();
  const size = g.boundingBox.getSize(new T.Vector3()).multiply(world);
  const radius = Math.min(book ? .0014 : extrusion ? .0022 : name.startsWith('fab') ? .015 : name.startsWith('wood') ? .0055 : .003,
    Math.min(size.x,size.y,size.z)*.18);
  const p = new T.Vector3(), n = new T.Vector3(), du = new T.Vector3(), dv = new T.Vector3();
  const result = new T.BufferGeometry();
  for (const [key,a] of Object.entries(src)) {
    const array = new (a.array.constructor as any)(96*a.itemSize);
    result.setAttribute(key, new T.BufferAttribute(array,a.itemSize,a.normalized));
  }
  if (HV.perf.studio) result.setAttribute('bakedNormal',new T.BufferAttribute(new Float32Array(96*3),3));
  const dst = result.attributes as Record<string,T.BufferAttribute>;
  for (let i=0; i<24; i+=4) {
    const a = new T.Vector3().fromBufferAttribute(src.position,i);
    du.fromBufferAttribute(src.position,i+1).sub(a).multiply(world);
    dv.fromBufferAttribute(src.position,i+2).sub(a).multiply(world);
    const w = du.length(), h = dv.length();
    du.normalize();
    dv.normalize();
    const face = new T.Vector3().fromBufferAttribute(src.normal,i);
    for (let y=0; y<4; y++) for (let x=0; x<4; x++) {
      const k = i*4+y*4+x;
      const sx = x===0 ? -1 : x===3 ? 1 : 0;
      const sy = y===0 ? -1 : y===3 ? 1 : 0;
      n.copy(face).addScaledVector(du,sx).addScaledVector(dv,sy).normalize();
      const u = (x<2 ? radius : w-radius) + radius*n.dot(du);
      const v = (y<2 ? radius : h-radius) + radius*n.dot(dv);
      p.copy(du).multiplyScalar(u).addScaledVector(dv,v)
        .addScaledVector(face,radius*(n.dot(face)-1)).divide(world).add(a);
      dst.position.setXYZ(k,p.x,p.y,p.z);
      n.multiply(world).normalize();
      dst.normal.setXYZ(k,n.x,n.y,n.z);
      for (const key of ['uv','uv2']) {
        const attr = src[key], s = attr.getX(i), t = attr.getY(i);
        dst[key].setXY(k,s+(attr.getX(i+1)-s)*u/w+(attr.getX(i+2)-s)*v/h,
          t+(attr.getY(i+1)-t)*u/w+(attr.getY(i+2)-t)*v/h);
      }
      dst.bakedNormal?.copyAt(k,src.normal,i);
      dst.roomLamp.copyAt(k,src.roomLamp,i);
      dst.sunTransfer.copyAt(k,src.sunTransfer,i);
    }
  }
  result.setIndex(cells);
  o.geometry = result;
}

type Finish = 'plaster' | 'brick' | 'oak' | 'cloth' | 'tile' | 'timber';
const textures = new Map<Finish,T.DataTexture>();

// RG 为切线法线，B 为粗糙度扰动，A 为纤维或木纹的反照率变化。
// 用一张可平铺的 mip 纹理，让远景自然滤掉高频纹理。
function relief(kind: Finish) {
  if (textures.has(kind)) return textures.get(kind);
  const n = kind === 'brick' || kind === 'tile' ? 512 : 256;
  const random = seeded(53), height = new Float32Array(n*n), pixels = new Uint8Array(4*n*n);
  const grain = new Float32Array(n);
  for (let i = 0; i < n; i++) grain[i] = random()-.5;
  function joint(x: number, size: number, depth: number) {
    const s = x/size;
    return depth * Math.max(0, 1 - Math.abs(s - Math.round(s))*size/2.4);
  }
  for (let y=0; y<n; y++) for (let x=0; x<n; x++) {
    const k = y*n+x;
    const noise = random()-.5;
    let h = .35*noise, variation = noise;
    if (kind==='brick' || kind==='tile') {
      const brick = kind==='brick';
      const row = brick ? 128 : 512;
      const stagger = brick && (Math.floor(y/row)%2===0) ? 128 : 0;
      h = .07*noise - Math.max(joint(x+stagger,brick ? 256 : row,1.8),joint(y,row,1.8));
    } else if (kind==='oak') {
      const bend = 2*Math.sin((x+y)*Math.PI/128)+Math.sin((x*3+y)*Math.PI/128);
      const line = grain[(y+Math.round(bend)+n)%n];
      variation = line*.8+noise*.24;
      h = variation*.43;
    } else if (kind==='timber') {
      h = .06*noise - joint(x,256/12,1.6);
      variation = .6*grain[x]+.3*noise;
    } else if (kind==='cloth') {
      const warp = Math.cos(x*Math.PI*.5), weft = Math.cos(y*Math.PI*.5);
      h = noise*.21 + .1*(warp+weft) + ((x^y)&4 ? warp : weft)*.12;
      variation = h;
    }
    height[k] = h;
    pixels[4*k+2] = 128 + variation*146;
    pixels[4*k+3] = 128 + variation*112;
  }
  const slope = (d: number) => 128+Math.round(125*d/Math.sqrt(1+d*d));
  for (let y=0; y<n; y++) for (let x=0; x<n; x++) {
    const i = 4*(y*n+x);
    pixels[i] = slope(height[y*n+(x+n-1)%n]-height[y*n+(x+1)%n]);
    pixels[i+1] = slope(height[((y+n-1)%n)*n+x]-height[((y+1)%n)*n+x]);
  }
  const tex = new T.DataTexture(pixels,n,n);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.magFilter = T.LinearFilter;
  tex.anisotropy = 2;
  tex.generateMipmaps = tex.needsUpdate = true;
  textures.set(kind,tex);
  return tex;
}

function limestone() {
  const n = 256, r = seeded(742), data = new Uint8Array(4*n*n);
  for (let y=0; y<n; y++) for (let x=0; x<n; x++) {
    const i = 4*(y*n+x);
    const a = Math.sin(x*.044+y*.065+Math.sin(y*.08));
    const stone = 215 + 2*a + (r()-.5)*7 + 2*Math.cos(x*.05-y*.016);
    const value = Math.min(x,y,n-1-x,n-1-y)===0 ? 164 : stone;
    data[i] = value;
    data[i+1] = value-2;
    data[i+2] = value-7;
    data[i+3] = 255;
  }
  const tile = new T.DataTexture(data,n,n);
  tile.encoding = T.sRGBEncoding;
  tile.wrapS = tile.wrapT = T.RepeatWrapping;
  tile.generateMipmaps = tile.needsUpdate = true;
  tile.magFilter = T.LinearFilter;
  tile.minFilter = T.LinearMipmapLinearFilter;
  tile.anisotropy = 4;
  return tile;
}

// 室外平台的木板带窄缝、错位端头和顺纹色差，避免照搬带圆弧明暗的立面格栅。
function decking() {
  const n = 512, r = seeded(261), data = new Uint8Array(n*n*4);
  const planks = Array.from({length:12},() => [r()*n, (r()-.5)*24, r()*Math.PI*2]);
  for (let y=0;y<n;y++) for (let x=0;x<n;x++) {
    const k = x*12/n, a = Math.floor(k);
    const [joint,color,phase] = planks[a];
    const s = y*Math.PI*2/n;
    const f = x + Math.sin(s+phase)*.79 + Math.cos(3*s)*.37;
    const grain = Math.sin(f*2.4)+Math.cos(f*.58+phase)+Math.sin(1.4*f+.5*Math.cos(4*s));
    const edge = Math.min((k-a)*n/12, (1+a-k)*n/12, Math.abs(y-joint));
    const b = color+grain*3.5+10*(r()-.5);
    const m = edge<.65 ? .44 : edge<1.3 ? .83 : 1;
    const i = 4*(y*n+x);
    data[i] = (151+b)*m;
    data[i+1] = (112+b*.91)*m;
    data[i+2] = (82+b*.76)*m;
    data[i+3] = 255;
  }
  const map = new T.DataTexture(data,n,n);
  map.encoding = T.sRGBEncoding;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.anisotropy = 4;
  map.generateMipmaps = map.needsUpdate = true;
  return map;
}

// 门扇和柜体原件只带木色。用周期年轮和局部弯曲生成纵向木纹，保留各自的染色。
let veneer:T.Texture;
function woodGrain() {
  if (veneer) return veneer;
  const n = 512, r = seeded(673), t = Math.PI*2/n;
  const pixels = new Uint8Array(4*n*n);
  const fibres = Float32Array.from({length:n},()=>r()-.5);
  for (let j=0;j<n;j++) for (let i=0;i<n;i++) {
    const x = i*t, y = j*t;
    const u = x+.045*Math.sin(y+2*x)+.026*Math.sin(2*y-3*x)+.008*Math.cos(4*y+x);
    const ring = 26*u+1.7*Math.sin(5*u)+.8*Math.sin(11*u+y)+.4*Math.sin(9*u-y);
    const pore = fibres[(Math.round(u/t)+n)%n];
    const shade = 216+12*Math.sin(4*u)+26*pore+13*Math.cos(ring)
      -47*Math.pow(.5+.5*Math.sin(ring*2+Math.sin(9*u)),9)+19*(r()-.5);
    const k = 4*(j*n+i);
    pixels[k] = Math.min(255,shade+4);
    pixels[k+1] = Math.min(255,shade);
    pixels[k+2] = Math.min(255,shade-3);
    pixels[k+3] = 255;
  }
  veneer = new T.DataTexture(pixels,n,n);
  veneer.anisotropy = 8;
  veneer.wrapS = veneer.wrapT = T.RepeatWrapping;
  veneer.generateMipmaps = veneer.needsUpdate = true;
  veneer.minFilter = T.LinearMipmapLinearFilter;
  veneer.magFilter = T.LinearFilter;
  return veneer;
}

export function finish(m: T.MeshStandardMaterial) {
  const name = m.name;
  if (HV.perf.studio && /^(woodPlain|woodDark|wood_smoked)_WEB/.test(name) && !m.userData.deck) {
    m.map = woodGrain();
    m.color.multiplyScalar(1.18);
    m.roughness = .58;
  }
  if (m.userData.deck) {
    m.map = decking();
    m.color.setScalar(1);
  }
  const terrace = HV.perf.studio && name==='roofDeck_WEB';
  if (terrace || /^floor(Tile|Bath)/.test(name)) {
    m.map = limestone();
    m.map.repeat.setScalar(terrace || name.startsWith('floorTile') ? 8 : 4);
  }
  if (/^floorWood/.test(name)) {
    m.map.repeat.set(1,1);
    m.color.setRGB(.85,.75,.61);
    m.roughness = .39;
  }
  if (/^floorTile/.test(name)) m.roughness = .3;
  if (/^stone_WEB/.test(name)) m.color.multiplyScalar(1.08);
  if (/^stucco/.test(name)) m.color.multiplyScalar(.83);
  if (/^fab_(linen|boucle|rug)/.test(name)) {
    // 原底纹自带较强的明暗织线，缩小后以细纤维为主。
    if (m.map) m.map.repeat.set(2.4,2.4);
  }
  if (HV.quality.detail < 2 || !m.isMeshStandardMaterial) return;

  function coat(kind: Finish, strength: number, repeat: number) {
    m.normalMap = relief(kind);
    m.normalScale.setScalar(strength);
    m.userData.detailRepeat = repeat;
  }
  if (/^stone_WEB/.test(name)) coat('brick',.6,1);
  else if (m.userData.deck || /^wood_WEB/.test(name)) coat('timber',.46,1);
  else if (terrace || /^floor(Tile|Bath)/.test(name)) coat('tile',.32,1);
  else if (/^(wood_|floorWood|woodPlain|woodDark)/.test(name)) coat('oak',.24,2);
  else if (/^(fab_|leather_)/.test(name)) coat('cloth',.45,1.6);
  else if (/^(stucco|wallIn|slab|concrete)/.test(name)) coat('plaster',.18,3);
}

export function shadeFinish(shader, m: T.MeshStandardMaterial) {
  if (!m.normalMap) return;
  shader.uniforms.finishScale = { value:m.userData.detailRepeat };
  const normal = T.ShaderChunk.normal_fragment_maps.replace(
    'vec3 mapN = texture2D( normalMap, vUv ).xyz * 2.0 - 1.0;', `
    vec4 grain = texture2D(normalMap, vUv*finishScale);
    vec3 mapN = vec3(grain.xy*2.-1.,1.);
    roughnessFactor *= .84+.32*grain.z;
    diffuseColor.rgb *= .86+.28*grain.a;
    ${m.userData.drape && !window.HVBounce?.directions ? `
      vec3 quiltNormal = normal * mat3(viewMatrix);
      diffuseColor.rgb *= clamp(1.+dot(quiltNormal,vec3(.25,0.,.54)),.64,1.25);
    ` : ''}
  `);
  shader.fragmentShader = 'uniform float finishScale;\n' + shader.fragmentShader
    .replace('#include <normal_fragment_maps>',normal);
}
