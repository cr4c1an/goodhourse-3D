import * as T from 'three';

// 小于指甲的叶片只查一次太阳深度，亮度由向阳面、叶尖透光和根部遮挡决定。
// 草叶与绿篱外层共用这套光照，都不进入太阳投影通道。
function greenery(grass:boolean) {
  const {sun,skyUniforms:sky} = HV.app;
  return new T.ShaderMaterial({
    side:T.DoubleSide, vertexColors:true,
    uniforms:{
      depthMap:HV.perf.depth, toSun:{value:sun.shadow.matrix}, day:sky.daylight, rain:sky.rain,
      sunDir:sky.sunDir, tint:sky.sunColor, power:sky.sunPower
    },
    vertexShader:`
      uniform mat4 toSun;
      uniform vec3 sunDir;
      varying vec3 blade, shadowUV;
      varying float wrap;
      void main(){
        vec3 local = position;
        ${grass ? '' : `
          // 同一组索引里按空间交错排叶片，较远的叶片先缩入灌木再从提交范围中移除。
          float leaf = float(gl_VertexID / 5);
          float limit = leaf<56. ? 26. : leaf<132. ? 14. : 7.5;
          float d = distance(cameraPosition,instanceMatrix[3].xyz);
          local *= 1.-.46*smoothstep(.76*limit,limit,d);
        `}
        vec4 world = instanceMatrix*vec4(local,1.);
        vec3 view = cameraPosition-world.xyz;
        blade = color;
        #ifdef USE_INSTANCING_COLOR
          blade *= instanceColor;
        #endif
        ${grass ? `
          float height = instanceMatrix[1].y;
          world.y -= position.y*height*smoothstep(3.6,7.4,length(view));
          blade *= .49+height*.55;
          wrap = max(.08,sunDir.y)*1.35+.08;
        ` : `
          vec3 outward = normalize(mat3(instanceMatrix)*position+vec3(0.,.22,0.));
          wrap = .22+max(0.,dot(outward,sunDir))*.97;
        `}
        wrap += .25*max(0.,dot(normalize(-view),sunDir));
        shadowUV = (toSun*vec4(world.xyz+vec3(0.,.011,0.),1.)).xyz;
        gl_Position = projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader:`
      varying vec3 blade, shadowUV;
      varying float wrap;
      uniform highp sampler2DShadow depthMap;
      uniform vec3 tint;
      uniform float day, rain, power;
      void main(){
        float sun = power>0. ? texture(depthMap,shadowUV) : 0.;
        vec3 ambient = vec3(.063,.095,.152)+vec3(.37,.4,.45)*day;
        vec3 radiance = mix(ambient,ambient*.67,rain)+sun*tint*wrap*power;
        gl_FragColor = vec4(blade*radiance,1.);
      }`
  });
}

function blades(random:()=>number) {
  const xyz = [], rgb = [], indices = [];
  for (let i=0;i<6;i++) {
    const theta = i*2.4, dx = Math.cos(theta), dz = Math.sin(theta);
    const length = .035+.036*random(), reach = .012+random()*.028;
    const shift = .005+.017*random();
    const first = xyz.length/3;
    for (const [t,w] of [[0,-.004],[0,.004],[.55,-.003],[.55,.003],[1,0]]) {
      const r = shift+t*t*reach;
      xyz.push(r*dx-w*dz,length*t,r*dz+w*dx);
      rgb.push(.036+.082*t,.066+.134*t,.016+.037*t);
    }
    for (const j of [0,1,2,2,1,3,2,3,4]) indices.push(first+j);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  return geometry.setIndex(indices);
}

// 草皮标高 -0.5 m。让开建筑、步道、池岸、木平台、设备基座和雨水池检修洞。
function planted(x:number,z:number) {
  if (Math.abs(x)<6.18 && Math.abs(z)<4.78) return false;
  if (Math.abs(x)<3.76 && z>5.28 || Math.abs(x)<2.52 && z>4.5) return false;
  if (x< -7.33 && z> -2.46 && z<5.47 || x< -6 && z>-.66 && z<3.86) return false;
  if (x>6.1 && x<7.82 && z> -2.6 && z<3.8) return false;
  if (x>7.16 && x<11.74 && z>1.68 && z<5.32) return false;
  return true;
}

export function lawn(scene:T.Scene,random:()=>number) {
  const shape = blades(random), material = greenery(true);
  const tiles:T.InstancedMesh[] = [];
  const matrix = new T.Matrix4();
  // 每块共用同一丛草的 30 个顶点，位置、大小和朝向独立。
  for (let x=-14;x<14;x+=4) for (let z=-7;z<13;z+=4) {
    const instances = [];
    for (let i=0;i<44;i++) for (let j=0;j<44;j++) {
      const px = x+(i+random())/11, pz = z+(j+random())/11;
      if (planted(px,pz)) instances.push(px,pz);
    }
    if (!instances.length) continue;
    const geometry = new T.BufferGeometry().setIndex(shape.index);
    for (const key in shape.attributes) geometry.setAttribute(key,shape.attributes[key]);
    geometry.boundingBox = new T.Box3(new T.Vector3(x-.1,-.51,z-.1),new T.Vector3(x+4.1,-.38,z+4.1));
    geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new T.Sphere());
    const tile = new T.InstancedMesh(geometry,material,instances.length/2);
    tile.name = 'LawnBlades';
    tile.userData.gardenTile = true;
    tile.matrixAutoUpdate = false;
    tile.frustumCulled = true;
    tile.renderOrder = 82;
    for (let i=0;i<tile.count;i++) {
      const height = .62+.62*random();
      matrix.makeRotationY(random()*Math.PI*2).scale(new T.Vector3(1,height,1));
      matrix.setPosition(instances[2*i],-.503,instances[2*i+1]);
      tile.setMatrixAt(i,matrix);
    }
    tiles.push(tile);
    scene.add(tile);
  }
  return (camera:T.PerspectiveCamera) => {
    for (const tile of tiles) {
      tile.visible = camera===HV.app.camera && tile.geometry.boundingBox.distanceToPoint(camera.position)<7.6;
    }
  };
}

// 观赏草随叶长下垂，穗子沿茎延伸。全院复用一丛的顶点。
export function sedge() {
  const xyz = [], rgb = [], indices = [];
  for (let i=0;i<17;i++) {
    const a = i*2.4, dx = Math.sin(a), dz = Math.cos(a), start = xyz.length/3;
    const reach = .16+.62*i/16, h = 1.-.56*reach;
    for (let k=0;k<=3;k++) {
      const t = k/3, x = .07+reach*t*t;
      const w = .027*(1.-.93*t*t);
      for (const side of [-1,1]) {
        xyz.push(x*dx+w*dz*side,h*t*(1.+reach*(1.-t)),x*dz-w*dx*side);
        rgb.push(.27+.79*t,.34+.67*t,.21+.39*t);
      }
      const j = start+k*2;
      if (k<3) indices.push(j,j+1,j+2,j+1,j+3,j+2);
    }
    if (i<5) {
      const j = xyz.length/3;
      for (const [length,y,w] of [[0,-.04,0],[.05,.055,-.042],[.05,.055,.042],[.14,.22,0]]) {
        const x = .07+reach+length;
        xyz.push(x*dx+w*dz,h+y,x*dz-w*dx);
        rgb.push(1.18+y,.86+.75*y,.52+y);
      }
      indices.push(j,j+1,j+2,j+1,j+3,j+2);
    }
  }
  const shape = new T.BufferGeometry();
  shape.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  shape.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  shape.setIndex(indices);
  shape.computeVertexNormals();
  return shape;
}

// 叶片根部埋入原有灌木体积。保留底层承接阴影，细叶沿灌木表面向上展开。
export function hedgeLeaves(base:T.InstancedMesh,random:()=>number) {
  const xyz = [], rgb = [], indices = [];
  for (let i=0;i<265;i++) {
    const k = (i*101)%265;
    const y = (k+.5)/210-.28, a = k*2.39996;
    const h = Math.sqrt(1-y*y), x = Math.cos(a), z = Math.sin(a);
    const length = .16+.15*random(), width = .044+.041*random();
    const gain = (.73+.47*random())*(.85+.28*y);
    const first = xyz.length/3;
    for (const [t,w,lift] of [[0,0,0],[.52,-1,.026],[.52,0,0],[.52,1,.026],[1,0,.044]]) {
      const radius = h*(.89+t*length)+.05*t;
      xyz.push(x*radius-z*w*width,y*(.89+t*length)+t*.095+lift,z*radius+x*w*width);
      rgb.push(gain*(.28+.86*t),gain*(.36+.65*t),gain*(.31+.37*t));
    }
    for (const j of [0,1,2,0,2,3,1,4,2,2,4,3]) indices.push(first+j);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  geometry.setIndex(indices);
  const foliage = new T.InstancedMesh(geometry,greenery(false),base.count);
  foliage.instanceMatrix = base.instanceMatrix;
  foliage.instanceColor = base.instanceColor;
  foliage.name = 'HedgeTips';
  return foliage;
}
