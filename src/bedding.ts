import * as T from 'three';

// 沿布面分格。每次切割同时内插两套烘焙数据，接缝两边保持各自的 UV 岛。
// 与均分三角形不同，窄包边只增加长度方向的点，不会沿厚度生成数十排顶点。
function strips(face:number[][], axis:number, width:number, emit:(f:number[][])=>void) {
  const coords = face.map(v=>v[axis]);
  const hi = Math.max(...coords), lo = Math.min(...coords);
  for (let at=(Math.floor(lo/width)+1)*width;at<hi-1e-6;at+=width) {
    const a = [], b = [];
    let u = face[face.length-1];
    for (const v of face) {
      if ((v[axis]-at)*(u[axis]-at)<0) {
        const t = (at-u[axis])/(v[axis]-u[axis]);
        const p = u.map((x,j)=>x+(v[j]-x)*t);
        a.push(p);
        b.push(p);
      }
      if (v[axis]<=at) a.push(v);
      if (v[axis]>=at) b.push(v);
      u = v;
    }
    emit(a);
    face = b;
  }
  emit(face);
}

// 两层被芯、床尾搭毯与包边共用床自身的坐标。接近两侧时褶皱变窄，下垂部分逐渐收平。
function fold(x:number,z:number) {
  const u = x+.021*Math.sin(5*z+2*x)+.007*Math.sin(13*z-8*x);
  const v = z+.015*Math.cos(7*x+3*z)+.011*Math.sin(3*x-6*z);
  const edge = T.MathUtils.smoothstep(Math.abs(x),.44,.95);
  const warp = Math.sin(16*u+2.3*v+.4)*Math.cos(4*v-.9*x);
  const seam = Math.sin(Math.PI*u/.46)**2*Math.sin(Math.PI*v/.38)**2;
  const puff = .023*Math.pow(.016+seam,.32);
  const curl = .007*Math.sin(31*u+5*v)+.0038*Math.sin(61*u-9*v);
  const lift = .006+.011*warp+.005*Math.cos(11*v+4*u)+curl*(.36+.68*edge)+puff;
  return {u,v,lift};
}

export function bedding(o:T.Mesh<T.BufferGeometry,T.Material>) {
  if (!/^FUR_(BED1|MASTER)_BED_/.test(o.parent.name) ||
      !/^(fab_linen_(370[579]|494[68]|4950)|fab_rug_(wool|dark)_\d+)$/.test(o.name)) return false;
  const geo = o.geometry;
  const {position:p,normal:n,uv2:light,sunTransfer:sun,roomLamp:room} = geo.attributes;
  const blanket = o.material.name.startsWith('fab_rug');
  const data = Array.from({length:p.count},(_,i)=>[
    p.getX(i),p.getY(i),p.getZ(i),n.getX(i),n.getY(i),n.getZ(i),light.getX(i),light.getY(i),
    sun.array[4*i],sun.array[4*i+1],sun.array[4*i+2],sun.array[4*i+3],room.getX(i)
  ]);
  const vertices=[], normals=[], rest=[], uv=[], baked=[], solar=[], lamps=[], indices=[];
  const dir = new T.Vector3();
  function patch(f:number[][]) {
    const start = vertices.length/3;
    for (const [x,y,z,nx,ny,nz,s,t,r,g,b,a,l] of f) {
      const u = x+o.position.x, v = z+o.position.z;
      const w = T.MathUtils.smoothstep(y+o.position.y,.36,.519);
      const {lift,u:weft,v:warp} = fold(u,v);
      vertices.push(x,y+w*lift,z);
      const dx = (fold(u+.003,v).lift-lift)/.003;
      const dz = (fold(u,v+.003).lift-lift)/.003;
      dir.set(nx-ny*w*dx,ny,nz-ny*w*dz).normalize();
      normals.push(dir.x,dir.y,dir.z);
      rest.push(nx,ny,nz);
      uv.push(weft/.46,blanket ? .5+z/.457 : warp/.38);
      baked.push(s,t);
      solar.push(Math.round(r),Math.round(g),Math.round(b),Math.round(a));
      lamps.push(l);
    }
    for (let j=2;j<f.length;j++) indices.push(start,start+j-1,start+j);
  }
  for (let i=0;i<geo.index.count;i+=3) {
    const face = [0,1,2].map(j=>data[geo.index.getX(i+j)]);
    strips(face,0,.032,f=>strips(f,2,.04,patch));
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  g.setAttribute('bakedNormal',new T.Float32BufferAttribute(rest,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setAttribute('uv2',new T.Float32BufferAttribute(baked,2));
  g.setAttribute('sunTransfer',new T.Uint8BufferAttribute(solar,4,true));
  g.setAttribute('roomLamp',new T.Float32BufferAttribute(lamps,1));
  o.geometry = g.setIndex(indices);
  return true;
}
