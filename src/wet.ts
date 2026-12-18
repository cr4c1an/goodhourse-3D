import * as T from 'three';
import { seeded } from './landscape';

function repeat(pixels:Uint8Array<ArrayBuffer>,n:number) {
  const map = new T.DataTexture(pixels,n,n);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = map.needsUpdate = true;
  return map;
}

// 玻璃上凝结的水珠。沿竖向拉长大滴，在上方留下一道比水珠窄的湿痕。
let drops:T.Texture;
export function glassRain(shader) {
  if (!drops) {
    const n = 512, r = seeded(251), pixels = new Uint8Array(4*n*n);
    for (let i=0;i<1900;i++) {
      const x = r()*n, y = r()*n;
      const w = .61+2.55*r()**4, h = w*(1+.61*r());
      const tail = w>2.65 ? 11+56*r() : 0;
      const bend = r()-.5;
      for (let j=Math.ceil(-h);j<=h+tail;j++) {
        const v = Math.max(-1,Math.min(1,j/h));
        const trail = j>0 && tail>0;
        const a = w*Math.max(Math.sqrt(1-v*v),trail ? .41*(1-j/(h+tail)):0);
        const center = x+(trail ? bend*j*.13*Math.sin(j*.125) : 0);
        for (let k=Math.ceil(center-a);k<=center+a;k++) {
          const t = 4*(((Math.floor(y)+j+n)%n)*n+(k+n)%n);
          const gain = j>h ? .25*(1-j/(h+tail)) : 1;
          pixels[t] = 127*gain*(1+(k-center)/a);
          pixels[t+1] = 127*gain*(1+v);
          pixels[t+2] = 255*gain;
          pixels[t+3] = 255*(j>h ? 0 : gain);
        }
      }
    }
    drops = repeat(pixels,n);
  }
  const rain = HV.app.rain;
  Object.assign(shader.uniforms,{glassDrops:{value:drops},dropTime:rain.elapsed,dropRate:rain.amount});
  shader.fragmentShader = `
    uniform sampler2D glassDrops;
    uniform float dropTime, dropRate;
  `+shader.fragmentShader.replace('float cosine = abs(dot(n,v));',`
    vec3 beads = vec3(0.);
    vec2 uvDrip = vec2(0.);
    bool side = abs(n.x)>abs(n.z);
    if (dropRate>0. && (side ? abs(hvP.x)>5.8 : abs(hvP.z)>4.3) && abs(n.y)<.1) {
      vec2 at = vec2(side ? hvP.z:hvP.x,hvP.y);
      vec3 smallDrops = texture2D(glassDrops,at*1.08).rgb;
      vec3 flow = texture2D(glassDrops,at*.64+vec2(.3,dropTime*(.016+.035*dropRate))).rgb;
      beads = (smallDrops+.57*flow)*min(1.,.45+dropRate);
      uvDrip = beads.xy-.5*beads.z;
      vec3 tilt = side ? vec3(0.,uvDrip.y,uvDrip.x) : vec3(uvDrip,0.);
      n = normalize(n+tilt*.82);
    }
    float cosine = abs(dot(n,v));`)
    .replace('hvPlanar(hvP,vec2(0.),.65','hvPlanar(hvP,.034*uvDrip,.65')
    .replace('opacity+f*.69','opacity+.42*beads.z+f*.69')
    .replace('#include <output_fragment>',`
      outgoingLight += vec3(.62,.76,1.)*(.09*beads.z+.83*abs(uvDrip.y))*(.07+brightness);
      #include <output_fragment>
    `);
}

// 一格一个落点。将中心偏移和起始时刻存在小纹理里，水面、湿石板共用。
let starts:T.Texture;
export function rainRipples(shader) {
  if (!starts) {
    const r = seeded(1023);
    starts = repeat(Uint8Array.from({length:32*32*4},()=>255*r()),32);
    starts.magFilter = starts.minFilter = T.NearestFilter;
    starts.generateMipmaps = false;
  }
  Object.assign(shader.uniforms,{
    rainCells:{value:starts}, rainTime:HV.app.rain.elapsed, rainRate:HV.app.rain.amount
  });
  shader.fragmentShader = `
    uniform sampler2D rainCells;
    uniform float rainTime,rainRate;
    vec2 hvRipple(vec2 point) {
      vec2 p = point*3.3;
      vec4 cell = texture2D(rainCells,(floor(p)+.5)/32.);
      vec2 d = fract(p)-.5-.32*(cell.xy-.5);
      float t = fract(cell.z+rainTime*(1.3+.55*cell.w));
      float r = length(d);
      float phase = t*.32-r;
      float band = max(0.,1.-abs(phase-.064)*9.);
      return d/max(r,.001)*sin(92.*phase)*band*(1.-t)*rainRate;
    }
  `+shader.fragmentShader;
}
