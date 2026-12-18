import * as T from 'three';

// 极致档从同一张太阳阴影图的颜色附件估算遮挡物距离。对近距离的接触边和
// 远距离的窗影、树影分别滤波。采样固定在光源空间，镜头移动时不重新随机化。
const disk = (length:number) => Array.from({length},(_,i) => {
  const a = 2.399963*i, r = Math.sqrt((i+.5)/length);
  const x = (r*Math.cos(a)).toFixed(5), y = (r*Math.sin(a)).toFixed(5);
  return 'texture(hvDepth,vec3(p.xy+vec2('+x+','+y+')*stepUV,p.z))';
}).join('+\n');

function penumbra(studio:boolean) {
  const taps = studio ? 20 : 8;
  return `
  uniform vec2 hvSunRadius;
  vec2 hvGap(sampler2D blockers,vec3 p,vec2 duv) {
    float gap = p.z-unpackRGBAToDepth(textureLod(blockers,p.xy+duv,0.));
    float weight = smoothstep(.3,.9,hvSunRadius.x*gap);
    return vec2(gap,1.)*weight;
  }
  float hvSoft(sampler2D blockers,vec3 p,vec2 size,float bias,float sharp) {
    // 当一个屏幕像素已覆盖整个半影，基础滤波就足够。大片亮区和暗区先检查对角两点。
    float footprint = length(fwidth(p.xy*size));
    if (footprint>=5.5) return sharp;
    vec2 a = vec2(2.35,1.65)/size, b = vec2(-1.65,2.35)/size;
    vec2 sums = hvGap(blockers,p,a)+hvGap(blockers,p,-a);
    if ((sharp==1. && sums.y==0.) || (sharp==0. && sums.y==2.)) return sharp;
    sums += hvGap(blockers,p,vec2(0.))+hvGap(blockers,p,b)+hvGap(blockers,p,-b);
    ${studio ? `
      // 只在不确定的轮廓上扩大遮挡搜索。远树与窗框用不同的半影视角。
      vec2 c = vec2(5.,-.83)/size, d = vec2(.83,5.)/size;
      sums += hvGap(blockers,p,c)+hvGap(blockers,p,-c)+hvGap(blockers,p,d)+hvGap(blockers,p,-d);
    ` : ''}
    vec2 radius = min(vec2(${studio ? '7.5' : '4.6'}),hvSunRadius*sums.x/max(.5,sums.y));
    float r = max(radius.x,radius.y);
    if (r<=1.) return sharp;
    vec2 stepUV = radius/size;
    p.z += bias*.38*r;
    float blur = ${disk(taps)};
    float blend = .9*smoothstep(1.,2.6,r)*(1.-smoothstep(2.7,5.5,footprint));
    return mix(sharp,blur*${1/taps},blend);
  }
`;
}

// r147 默认手动解包 RGBA 并逐点比较。WebGL 2 可以同时读取这张图的深度附件，
// 硬件一次做四个相邻的深度比较，四次双线性采样得到连续的 3×3 帐篷滤波。
// 其他材质及 WebGL 1 沿用原生阴影贴图，两种路径共享同一次投影。
export function filterSun(shader) {
  const depth = HV.perf.depth;
  if (!depth.value) return;
  const soft = HV.quality.detail===3;
  shader.uniforms.hvDepth = depth;
  if (soft) shader.uniforms.hvSunRadius = HV.perf.sunRadius;
  const filter = `
    uniform highp sampler2DShadow hvDepth;
    ${soft ? penumbra(HV.perf.studio) : ''}
    float hvShadow(sampler2D blockers,vec2 size,float bias,float radius,vec4 coord) {
      vec3 p = coord.xyz/coord.w;
      p.z += bias;
      if (any(lessThan(p,vec3(0.))) || any(greaterThan(p,vec3(1.)))) return 1.;
      vec2 uv = p.xy*size-.5;
      vec2 f = fract(uv), center = floor(uv)+.5;
      vec2 w = 3.-2.*f, v = 1.+2.*f;
      vec2 a = (center-1.+(2.-f)/w)/size;
      vec2 b = (center+1.+f/v)/size;
      float sharp = .0625 * (
        w.x*w.y*texture(hvDepth,vec3(a,p.z)) +
        v.x*w.y*texture(hvDepth,vec3(b.x,a.y,p.z)) +
        w.x*v.y*texture(hvDepth,vec3(a.x,b.y,p.z)) +
        v.x*v.y*texture(hvDepth,vec3(b,p.z)));
      return ${soft ? 'hvSoft(blockers,p,size,bias,sharp)' : 'sharp'};
    }
  `;
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <packing>','#include <packing>\n'+filter)
    .replace('#include <lights_fragment_begin>',T.ShaderChunk.lights_fragment_begin)
    .replace('getShadow( directionalShadowMap[ i ],','hvShadow( directionalShadowMap[ i ],');
}
