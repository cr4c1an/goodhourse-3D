import * as T from 'three';

// 建模时的 puffGeo 是 20×14 经纬网，由原网格拟合超椭球幂次。
function exponent(points:T.Vector3[]) {
  let lo = 2, hi = 7;
  for (let i=0;i<9;i++) {
    const p = (lo+hi)*.5;
    if (points.reduce((s,v)=>s+norm(v,p),0)>points.length) lo=p;
    else hi=p;
  }
  return (lo+hi)*.5;
}
const norm = (v:T.Vector3,p:number) => Math.abs(v.x)**p+Math.abs(v.y)**p+Math.abs(v.z)**p;

// 在每个 UV 岛内一分为九。软垫回到拟合的超椭球表面，陶瓷保留车削截面和原有的硬边。
export function refine(mesh:T.Mesh<T.BufferGeometry,T.Material>) {
  const src = mesh.geometry, pos = src.attributes.position;
  const padded = src.index?.count===1560 && mesh.material.name.startsWith('fab_');
  const vessel = mesh.material.name.startsWith('ceramic_') && src.index?.count>36 && pos.count>40;
  if (!padded && !vessel) return false;
  src.computeBoundingBox();
  const half = src.boundingBox.getSize(new T.Vector3()).multiplyScalar(.5);
  if (vessel && Math.abs(half.x-half.z)>.04*half.x) return false;
  const q = new T.Vector3(), center = src.boundingBox.getCenter(new T.Vector3());
  const points = Array.from({length:pos.count},(_,i) => {
    const p = new T.Vector3().fromBufferAttribute(pos,i);
    return padded ? p.sub(center).divide(half) : p;
  });
  const power = padded && exponent(points);
  const slope = (x:number) => Math.sign(x)*Math.abs(x)**(power-1);
  const radii = vessel && points.map(p=>Math.hypot(p.x,p.z));
  const original = points.map((_,i)=>new T.Vector3().fromBufferAttribute(src.attributes.normal,i));
  const n = new T.Vector3(), g = new T.BufferGeometry();
  const count = src.index.count/3*10;
  const positions = new T.BufferAttribute(new Float32Array(count*3),3);
  const normals = new T.BufferAttribute(new Float32Array(count*3),3);
  const rest = padded && new T.BufferAttribute(new Float32Array(count*3),3);
  const cut = padded && new T.BufferAttribute(new Float32Array(count*4),4);
  const uv = new T.BufferAttribute(new Float32Array(count*2),2);
  const baked = new T.BufferAttribute(new Float32Array(count*2),2);
  const values = new Uint8Array(count*4);
  const transfer = new T.BufferAttribute(values,4,true);
  const rooms = new T.BufferAttribute(new Float32Array(count),1);
  const {uv2,roomLamp,sunTransfer} = src.attributes;
  const flat = half.y<half.z, pillow = !flat && half.x<=.215;
  const thickness = Math.min(half.y,half.z)*(pillow ? -1 : 1);
  const indices = [], coarse = [], chord = new T.Vector3();
  let k = 0, deviation = 0, corner = 0;
  for (let f=0;f<src.index.count;f+=3) {
    const a = src.index.getX(f), b = src.index.getX(f+1), c = src.index.getX(f+2);
    // 每块的 0、3、9 号点正好是三个原顶点。两档共用法线、滚边和 UV 岛。
    coarse.push(k,k+3,k+9);
    for (let y=0;y<=3;y++) for (let x=0;x<=3-y;x++,k++) {
      const v = y/3, u = x/3, w = 1-u-v;
      q.copy(points[a]).multiplyScalar(w).addScaledVector(points[b],u).addScaledVector(points[c],v);
      chord.copy(q);
      n.copy(original[a]).multiplyScalar(w).addScaledVector(original[b],u).addScaledVector(original[c],v).normalize();
      if (padded) {
        rest.setXYZ(k,n.x,n.y,n.z);
        chord.multiply(half).add(center);
        q.multiplyScalar(norm(q,power)**(-1/power));
        n.set(slope(q.x),slope(q.y),slope(q.z)).divide(half).normalize();
        cut.setXYZW(k,q.x,flat ? q.z:q.y,flat ? q.y:q.z,thickness);
        q.multiply(half).add(center);
      } else {
        const r = Math.hypot(q.x,q.z);
        const scale = r ? (radii[a]*w+radii[b]*u+radii[c]*v)/r : 1;
        q.x *= scale;
        q.z *= scale;
      }
      const gap = q.distanceToSquared(chord);
      deviation = Math.max(deviation,gap);
      if (u===1 || v===1 || w===1) corner = Math.max(corner,gap);
      normals.setXYZ(k,n.x,n.y,n.z);
      positions.setXYZ(k,q.x,q.y,q.z);
      uv.setXY(k,src.attributes.uv.getX(a)*w+src.attributes.uv.getX(b)*u+src.attributes.uv.getX(c)*v,
        src.attributes.uv.getY(a)*w+src.attributes.uv.getY(b)*u+src.attributes.uv.getY(c)*v);
      baked.setXY(k,uv2.getX(a)*w+uv2.getX(b)*u+uv2.getX(c)*v,
        uv2.getY(a)*w+uv2.getY(b)*u+uv2.getY(c)*v);
      rooms.setX(k,roomLamp.getX(a));
      for (let j=0;j<4;j++) {
        const t = sunTransfer.array;
        values[4*k+j] = Math.round(t[4*a+j]*w+t[4*b+j]*u+t[4*c+j]*v);
      }
      if (x+y===3) continue;
      const next = k+4-y;
      indices.push(k,k+1,next);
      if (x+y<2) indices.push(k+1,next+1,next);
    }
  }
  g.setIndex(indices);
  g.userData.coarse = { indices:coarse, error:Math.sqrt(deviation)+Math.sqrt(corner) };
  g.setAttribute('position',positions);
  g.setAttribute('normal',normals);
  g.setAttribute('uv',uv);
  g.setAttribute('uv2',baked);
  g.setAttribute('roomLamp',rooms);
  g.setAttribute('sunTransfer',transfer);
  if (padded) g.setAttribute('cut',cut).setAttribute('bakedNormal',rest);
  mesh.geometry = g;
  return padded;
}

// 织物在三个正交方向投影，避免经纬网极点将纹理挤成条纹。
// 坐垫与靠垫用不同的滚边高度。线宽以米为单位，远处按屏幕足迹淡出。
export function seams(shader) {
  shader.vertexShader = 'attribute vec4 cut; varying vec4 hvCut;\n'+shader.vertexShader
    .replace('#include <begin_vertex>','#include <begin_vertex>\n hvCut = cut;');
  shader.fragmentShader = 'varying vec4 hvCut;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
    vec3 q = hvCut.xyz;
    #ifdef USE_MAP
      vec3 a = q*q;
      a = a*a*a;
      a /= dot(a,vec3(1.));
      vec3 face = q*1.88;
      face.z *= abs(hvCut.w)*3.8;
      vec3 weave = texture2D(map,face.xy).rgb*a.z+texture2D(map,face.yz).rgb*a.x
                 + texture2D(map,face.xz).rgb*a.y;
      diffuseColor.rgb *= weave;
    #endif
    float line = abs(hvCut.w)*(abs(q.z)-(hvCut.w<0. ? .14 : .65));
    float pixel = max(fwidth(line),.0001);
    float rim = 1.-smoothstep(.0006,.0028+pixel*.3,abs(line));
    float groove = 1.-smoothstep(.001,.003+pixel*.3,abs(abs(line)-.0031));
    diffuseColor.rgb *= 1.+(.19*rim-.43*groove)*(1.-smoothstep(.004,.021,pixel));
    if (hvCut.w<0.) {
      float fold = abs(fract(q.x*1.8)-.5);
      float thread = cos((q.y+fold*.44)*45.);
      float stripe = smoothstep(.15,.4,abs(q.x))*(1.-smoothstep(.5,.65,abs(q.x)));
      float fine = 1.-smoothstep(.018,.06,fwidth(q.y));
      float rib = diffuse.r>diffuse.g*1.6 ? .12*cos((abs(q.x)+abs(q.y))*22.) :
        (.16*thread+.09*cos(q.y*87.))*stripe;
      diffuseColor.rgb *= 1.+rib*fine;
    }
  `);
}
