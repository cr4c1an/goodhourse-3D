import * as T from 'three';

// 四种树形共一张图集。RG 是树冠局部朝向，B 是叶簇受天空照亮的比例，
// 透明处保持零值，远处采样后用覆盖率还原朝向，不产生黑边。
function canopy(r:()=>number) {
  const n = 1024, data = new Uint8Array(n*n*4);
  for (let kind=0;kind<4;kind++) {
    const offset = (kind&1)*512+(kind>>1)*512*n;
    function stamp(x:number,y:number,width:number,height:number,nx:number,ny:number,v:number) {
      const red = 127+125*nx, green = 127+125*ny;
      for (let j=Math.ceil(y-height);j<=y+height;j++) {
        if (j<1 || j>510) continue;
        const dx = width*Math.sqrt(1-((j-y)/height)**2);
        for (let i=Math.max(1,Math.ceil(x-dx));i<=Math.min(510,x+dx);i++) {
          let k = 4*(offset+j*n+i);
          data[k++] = red;
          data[k++] = green;
          data[k++] = v;
          data[k] = 255;
        }
      }
    }
    const pine = kind===2, count = pine ? 139 : 109;
    const lean = 24*r()-12;
    for (let y=0;y<442;y+=2) stamp(256+y/442*lean,y,9-y/55,2,0,.25,0);
    const crowns = [];
    for (let i=0;i<count;i++) {
      const a = i*2.39996, k = (i+.5)/count;
      const d = pine ? .44*(1.-k) : .34*Math.pow(Math.sin(k*Math.PI),kind===1 ? .26:.48);
      const reach = d*(.63+.42*r()), u = Math.cos(a), w = Math.sin(a);
      const x = 256+lean*k+500*u*reach, y = 122+327*k+31*(r()-.5)+18*u;
      const radius = (pine ? 19+21*(1-k):27+20*r())*(kind===3 ? .81:1);
      crowns.push({x,y,radius,u,w,k});
      const trunk = 256+lean*k;
      for (let j=0;j<=48;j++) {
        const t = j/48;
        stamp(trunk+(x-trunk)*t,y-(pine ? 24:83)*(1.-t*t),4-3*t,3,0,.24,0);
      }
    }
    crowns.sort((a,b)=>a.w-b.w);
    for (const {x,y,radius,u,w,k} of crowns) {
      for (let i=0;i<22;i++) {
        const a = r()*Math.PI*2, d = Math.sqrt(r());
        const cx = Math.cos(a)*d, cy = Math.sin(a)*d;
        const light = .34+.36*k+.12*cy+.12*r()+.08*w;
        for (let j=0;j<23;j++) {
          const px = x+radius*(cx+.74*(r()-.5));
          const py = y+radius*(cy+.74*(r()-.5))*(pine ? .64 : 1);
          stamp(px,py,1.4+3.2*r(),1.2+3.6*r(),.47*u+.44*cx,.38*k+.53*cy,240*light*(.57+.44*r()));
        }
      }
    }
  }
  const tex = new T.DataTexture(data,n,n);
  tex.generateMipmaps = tex.needsUpdate = true;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.magFilter = T.LinearFilter;
  return tex;
}

// 沿外围错开四排树，从室内移动至院中时，近树和远树有各自的视差。
export function woodland(scene:T.Scene,r:()=>number) {
  const sky = HV.app.skyUniforms;
  const mat = new T.MeshBasicMaterial({map:canopy(r),alphaToCoverage:true,blending:T.NoBlending,side:T.DoubleSide});
  mat.onBeforeCompile = shader=>{
    Object.assign(shader.uniforms,{forestSun:sky.sunDir,forestTint:sky.sunColor,forestPower:sky.sunPower});
    shader.vertexShader = 'varying vec3 treeSun; uniform vec3 forestSun;\n'+shader.vertexShader.replace('#include <uv_vertex>',`
      #include <uv_vertex>
      float id = mod(float(gl_InstanceID),4.);
      vUv = .5*(vUv+vec2(mod(id,2.),floor(id*.5)));
      treeSun = vec3(dot(normalize(instanceMatrix[0].xyz),forestSun),forestSun.y,dot(instanceMatrix[2].xyz,forestSun));
    `);
    shader.fragmentShader = `
      varying vec3 treeSun;
      uniform float forestPower;
      uniform vec3 forestTint;
    `+shader.fragmentShader.replace('#include <map_fragment>',`
      vec4 foliage = texture2D(map,vUv);
      float edge = clamp(.55*fwidth(foliage.a),.06,.26);
      diffuseColor.a = smoothstep(.36-edge,.36+edge,foliage.a);
      if (diffuseColor.a==0.) discard;
      vec3 crown = foliage.rgb/foliage.a;
      vec2 xy = crown.rg*2.-1.;
      vec3 treeNormal = vec3(xy,sqrt(max(0.,1.-dot(xy,xy))));
      float sun = max(.0,.25+.75*dot(treeSun,treeNormal));
      float openSky = crown.b;
      vec3 fill = vec3(.42,.48,.6)+forestTint*forestPower*(.19+.75*sun);
      diffuseColor.rgb *= mix(vec3(.21,.15,.13),fill*(.18+1.6*openSky*openSky),smoothstep(.01,.15,openSky));
    `);
  };
  const rows = [[124,27,2.3],[89,32,5.4],[104,45,6.35],[122,60,7.8]];
  const plane = new T.PlaneGeometry(1,1).translate(0,.5,0);
  const mesh = new T.InstancedMesh(plane,mat,rows.reduce((n,row)=>n+row[0],0));
  mesh.name = 'Woodland';
  mesh.renderOrder = 800;
  mesh.frustumCulled = false;
  const o = new T.Object3D(), tint = new T.Color();
  let i = 0;
  for (const [count,ring,size] of rows) {
    for (let j=0;j<count;j++) {
      const a = 2*Math.PI*(j+.62*r())/count;
      const scrub = ring<30;
      const radius = ring+9*r()+(Math.cos(a)>.28 ? 5:0);
      const h = size*(.58+.66*r()+.09*Math.sin(9*a));
      o.position.set(radius*Math.sin(a),scrub ? -.55-.27*h : -.62,radius*Math.cos(a));
      o.rotation.set(0,a+Math.PI+.45*(r()-.5),0);
      o.scale.set(h*(scrub ? 1.3+.92*r() : i%4===2 ? .55:.88+.52*r()),h,1);
      o.updateMatrix();
      mesh.setMatrixAt(i,o.matrix);
      tint.setHSL(.201+.063*r(),.2+.18*r(),(scrub ? .142:.178)+.116*r());
      mesh.setColorAt(i++,tint);
    }
  }
  scene.add(mesh);
  return mat;
}
