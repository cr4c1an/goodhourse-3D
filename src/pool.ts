import * as T from 'three';
import { seeded } from './landscape';

// R 为一米内 16×16 块马赛克的明暗。G 为平行光穿过周期波面后的落点密度，
// 按双线性权重分给相邻四个纹素，池面只需在两个尺度上平移取样。
function tiles() {
  const n = 256, random = seeded(731), density = new Float32Array(n*n);
  const data = new Uint8Array(n*n*2);
  const values = Float32Array.from({length:256},()=>.62+.32*random());
  const sine = Float32Array.from({length:n*2},(_,i)=>Math.sin(i*Math.PI/n));
  for (let y=0;y<2*n;y++) for (let x=0;x<2*n;x++) {
    const a = sine[(6*x+3*y)%512], b = sine[(7*y+512*4-4*x)%512];
    const c = sine[(11*x+512*6-6*y)%512], d = sine[(12*y+5*x)%512];
    const px = x*.5+5.2*a-3.1*b+2.4*c+1.6*d, py = y*.5+2.6*a+5.4*b-1.3*c+3.8*d;
    const i = Math.floor(px), j = Math.floor(py), u = px-i, v = py-j;
    for (let k=0;k<2;k++) for (let l=0;l<2;l++) {
      density[((j+k+n)%n)*n+(i+l+n)%n]+=(k?v:1-v)*(l?u:1-u);
    }
  }
  for (let y=0;y<n;y++) for (let x=0;x<n;x++) {
    const k = y*n+x;
    const tile = values[(y>>4)*16+(x>>4)];
    data[k*2] = 255*(x%16 && y%16 ? tile+(random()-.5)*.06 : .47);
    data[k*2+1] = 255*density[k]/(density[k]+8);
  }
  const t = new T.DataTexture(data,n,n,T.RGFormat);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.generateMipmaps = t.needsUpdate = true;
  t.minFilter = T.LinearMipmapLinearFilter;
  t.magFilter = T.LinearFilter;
  t.anisotropy = 4;
  return t;
}

// 池内净空由现有四片池壁的内表面和池底标高确定。
// 从水面按折射率 1.333 追到最近的壁面，避免玻璃式半透明叠出两套砖缝。
export function refraction() {
  const bounds = (part:string) => new T.Box3().setFromObject(HV.site.getObjectByName('POOL_'+part));
  const bottom = bounds('bottom').max.y;
  const west = bounds('wall_w').max.x, east = bounds('wall_e').min.x;
  const north = bounds('wall_n').max.z, south = bounds('wall_s').min.z;
  const uniforms = {
    hvTiles:{value:tiles()}, hvMin:{value:new T.Vector3(west,bottom,north)},
    hvMax:{value:new T.Vector3(east,bottom,south)}
  };
  return shader => {
    Object.assign(shader.uniforms,uniforms);
    shader.fragmentShader = `
      uniform sampler2D hvTiles;
      uniform vec3 hvMin,hvMax;
    ` + shader.fragmentShader.replace('#include <output_fragment>',`
      if (view.y>0.) {
        vec3 d = refract(-view,wn,.7502);
        vec3 farEdge = mix(hvMin,hvMax,step(0.,d));
        vec3 time = abs(farEdge-hvP)/max(abs(d),vec3(.0001));
        float path = min(time.y,min(time.x,time.z));
        vec3 hit = hvP+path*d;
        vec2 uv = time.y==path ? hit.xz : (time.x==path ? hit.zy:hit.xy);
        float tile = texture2D(hvTiles,uv).r;
        vec2 drift = vec2(sin(hvHour*1.87),cos(hvHour*2.37))*.084;
        vec2 caustic = hit.xz+hit.y*hvSunDir.xz*.67;
        float ca = texture2D(hvTiles,caustic*.63+drift).g;
        float cb = texture2D(hvTiles,caustic.yx*.79-drift).g;
        float focus = .58+min(ca,cb)*.62+max(ca,cb)*1.36;
        vec3 fill = hvAmbient*vec3(.13,.26,.31);
        vec3 direct = hvSunColor*hvSunPower*sun*mix(focus,1.,hvRain)*vec3(.54,.69,.67);
        vec3 transmittance = exp(-path*vec3(1.27,.51,.42));
        vec3 bed = (fill+direct)*tile*transmittance;
        vec3 water = bed+hvAmbient*vec3(.012,.105,.135)*(1.-transmittance);
        outgoingLight = mix(water,reflected,f)+hvSunColor*spark*6.;
        diffuseColor.a = 1.;
      }
      #include <output_fragment>
    `);
  };
}
