import * as T from 'three';

// 主场景只画一次，直接读多采样解析后的深度。剖切时才启用模板附件。
const vertexShader = `
  varying vec2 p;
  void main() {
    p = uv;
    gl_Position = vec4(position.xy,0.,1.);
  }`;

const depth = `
  uniform sampler2D depthImage;
  uniform vec4 lens;
  uniform vec2 pixel;
  float distanceAt(vec2 uv) {
    return lens.z / (lens.w-texture2D(depthImage,uv).x);
  }
  vec3 pointAt(vec2 uv) {
    return vec3((uv*2.-1.)*lens.xy,-1.) * distanceAt(uv);
  }`;

// 四周各取一次深度，选择与当前表面相连的一侧重建法线，避免把窗框连到远景。
// 在半分辨率搜索 6 个方向的局部地平线，只补光照图难以表现的近距离遮挡。
const contact = depth + `
  uniform highp sampler2DShadow solar;
  uniform mat4 eyeWorld, toSun;
  uniform vec3 sunDirection;
  uniform float haze;

  // 以第一处可见表面和建筑外包围盒为终点。沿视线只积分被太阳实际照到的空气。
  float shafts(vec3 c) {
    if (haze==0.) return 0.;
    vec3 eye = eyeWorld[3].xyz;
    vec3 ray = mat3(eyeWorld)*normalize(c);
    vec3 edge = vec3(6.,3.5,4.5)-sign(ray)*(eye-vec3(0.,3.5,0.));
    vec3 exitAt = edge/max(abs(ray),vec3(1e-5));
    float range = min(length(c),min(exitAt.x,min(exitAt.y,exitAt.z)));
    vec3 stepRay = (toSun*vec4(ray,0.)).xyz*(range/16.);
    float phase = dot(mod(floor(gl_FragCoord.xy),4.),vec2(.25,.0625));
    vec3 point = (toSun*vec4(eye,1.)).xyz+stepRay*(phase+.03125);
    float lit = 0.;
    for (int i=0;i<16;++i) {
      lit += texture(solar,point);
      point += stepRay;
    }
    float toward = max(0.,dot(ray,sunDirection));
    return lit*(range/16.)*haze*(.72+2.55*pow(toward,6.));
  }
  vec3 tangentAt(vec2 uv,vec3 c,vec2 d) {
    vec3 a = c-pointAt(uv-d), b = pointAt(uv+d)-c;
    return abs(a.z)<abs(b.z) ? a : b;
  }
  float horizon(vec3 c,vec3 n,vec2 uv,float bias) {
    vec3 d = pointAt(uv)-c;
    float d2 = dot(d,d);
    float fade = max(0.,1.-d2*11.11);
    return max(0.,(dot(n,d)-bias)*inversesqrt(max(d2,1e-8))-.065)*fade;
  }
  void main() {
    vec2 uv = (floor(p/pixel)+.5)*pixel;
    vec3 c = pointAt(uv);
    float z = -c.z;
    float rays = shafts(c);
    if (z>42.) { gl_FragColor=vec4(1.,z,rays,1.); return; }
    vec3 a = tangentAt(uv,c,vec2(pixel.x,0.));
    vec3 b = tangentAt(uv,c,vec2(0.,pixel.y));
    vec3 n = normalize(cross(a,b));
    float span = min(80.,.13/(z*lens.y*pixel.y));
    float bias = .0022+z*.00038;
    // 固定的 2×2 交错采样。停止镜头后不需要积累历史帧。
    vec2 parity = mod(floor(gl_FragCoord.xy),2.);
    float angle = dot(parity,vec2(.523599,.261799));
    vec2 dir = vec2(cos(angle),sin(angle));
    float occlusion = 0.;
    for (int i=0;i<6;++i) {
      vec2 d = dir*pixel;
      float h = horizon(c,n,uv+d*max(1.5,span*.073),bias);
      h = max(h,horizon(c,n,uv+d*span*.21,bias));
      h = max(h,horizon(c,n,uv+d*span*.46,bias));
      h = max(h,horizon(c,n,uv+d*span*.89,bias));
      occlusion += h;
      dir = mat2(.5,.8660254,-.8660254,.5)*dir;
    }
    float amount = min(.55,occlusion*.17)*(1.-smoothstep(24.,42.,z));
    gl_FragColor = vec4(1.-amount,z,rays,1.);
  }`;

const smoothContact = `
  uniform sampler2D field;
  uniform vec2 halfPixel;
  void main() {
    vec3 c = texture2D(field,p).rgb;
    vec3 sum = vec3(0.);
    float tol = .014 + .006*c.y;
    for (int j=-1;j<=1;++j) for (int i=-1;i<=1;++i) {
      vec3 tap = texture2D(field,p+vec2(i,j)*halfPixel).rgb;
      float d = (tap.y-c.y)/tol;
      float w = float((2-abs(i))*(2-abs(j)))/(1.+d*d);
      sum += vec3(tap.x,1.,tap.z)*w;
    }
    gl_FragColor = vec4(sum.x/sum.y,c.y,sum.z/sum.y,1.);
  }`;

// 在色调映射前分出过亮区域，窄、宽两层散射分别用于小灯和向阳窗口。
const downsample = `
  uniform vec2 stepUV;
  uniform sampler2D image;
  uniform float gain;
  void main() {
    vec2 d = stepUV, e = vec2(d.x,-d.y);
    vec3 col = .25*(texture2D(image,p+d).rgb+texture2D(image,p-d).rgb
                   +texture2D(image,p+e).rgb+texture2D(image,p-e).rgb);
    if (gain>0.) {
      float l = max(col.r,max(col.g,col.b))*gain;
      col = min(col,vec3(7.))*smoothstep(.58,1.56,l);
    }
    gl_FragColor = vec4(col,1.);
  }`;

const glow = `
  uniform sampler2D small, wide;
  uniform vec2 pixel;
  vec3 blur(sampler2D image,vec2 d) {
    vec2 e = vec2(d.x,-d.y);
    return .24*texture2D(image,p).rgb
      +.12*(texture2D(image,p+vec2(d.x,0.)).rgb+texture2D(image,p-vec2(d.x,0.)).rgb
           +texture2D(image,p+vec2(0.,d.y)).rgb+texture2D(image,p-vec2(0.,d.y)).rgb)
      +.07*(texture2D(image,p+d).rgb+texture2D(image,p-d).rgb
           +texture2D(image,p+e).rgb+texture2D(image,p-e).rgb);
  }
  void main() {
    gl_FragColor = vec4(.053*blur(small,pixel*5.5)+.041*blur(wide,pixel*23.),1.);
  }`;

const resolve = depth + `
  #include <tonemapping_pars_fragment>
  uniform sampler2D image, halo, visibility;
  uniform vec2 halfPixel;
  uniform bool diagnostic;
  uniform vec3 sunTint;
  vec3 weighted(vec2 uv,float weight,float z) {
    vec3 s = texture2D(visibility,uv).rgb;
    float k = (s.y-z)/(.012+.004*z);
    return vec3(s.x,1.,s.z)*(weight/(1.+k*k));
  }
  vec2 contactAt(float z) {
    vec2 f = fract(p/halfPixel-.5), a = p-f*halfPixel, b = a+halfPixel;
    vec3 v = weighted(a,(1.-f.x)*(1.-f.y),z)+weighted(b,f.x*f.y,z)
           + weighted(vec2(a.x,b.y),(1.-f.x)*f.y,z)+weighted(vec2(b.x,a.y),f.x*(1.-f.y),z);
    return (v.xz+vec2(.008,0.))/(v.y+.008);
  }
  void main() {
    vec3 c = texture2D(image,p).rgb;
    if (!diagnostic) {
      vec2 v = contactAt(distanceAt(p));
      c *= mix(v.x,1.,smoothstep(.4,1.6,dot(c,vec3(.2126,.7152,.0722))));
      c = ACESFilmicToneMapping(c+sunTint*v.y+texture2D(halo,p).rgb);
    }
    gl_FragColor = vec4(c,1.);
    #include <encodings_fragment>
  }`;

export function createStudio(renderer: T.WebGLRenderer) {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  if (!renderer.capabilities.isWebGL2 || renderer.capabilities.maxTextureSize<5120 ||
      !gl.getExtension('EXT_color_buffer_float') ||
      !gl.getInternalformatParameter(gl.RENDERBUFFER,gl.RGBA16F,gl.SAMPLES).includes(4)) return;

  const depthImage = new T.DepthTexture(1,1,T.UnsignedInt248Type);
  depthImage.format = T.DepthStencilFormat;
  const target = Object.assign(new T.WebGLRenderTarget(1,1,{
    depthTexture:depthImage, stencilBuffer:true, samples:4, type:T.HalfFloatType
  }), {resolveDepthBuffer:true});
  const color = () => new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType, depthBuffer:false});
  const samples = () => new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false,
    magFilter:T.NearestFilter, minFilter:T.NearestFilter});
  const field = samples(), visibility = samples(), small = color(), wide = color(), halo = color();
  const pixel = new T.Vector2(), halfPixel = new T.Vector2(), lens = new T.Vector4();
  const first = new T.Vector2(), second = new T.Vector2();
  const camera = new T.OrthographicCamera(-1,1,1,-1,0,1);
  const plane = new T.PlaneGeometry(2,2);
  const passes = [];
  function pass(fragment: string, inputs, output: T.WebGLRenderTarget) {
    const uniforms = Object.fromEntries(Object.entries(inputs).map(([key,value]) => [key,{value}]));
    const scene = new T.Scene();
    scene.add(new T.Mesh(plane,new T.ShaderMaterial({
      uniforms, vertexShader, fragmentShader:'varying vec2 p;\n'+fragment,
      toneMapped:false, depthTest:false, depthWrite:false, blending:T.NoBlending
    })));
    passes.push({scene,output});
    return uniforms;
  }
  const light = pass(contact,{depthImage,pixel,lens,solar:null,eyeWorld:null,toSun:null,sunDirection:null,haze:0},field);
  pass(smoothContact,{field:field.texture,halfPixel},visibility);
  const bright = pass(downsample,{image:target.texture,stepUV:first,gain:1},small);
  pass(downsample,{image:small.texture,stepUV:second,gain:0},wide);
  pass(glow,{small:small.texture,wide:wide.texture,pixel},halo);
  const final = pass(resolve,{image:target.texture,depthImage,pixel,halfPixel,lens,halo:halo.texture,
    visibility:visibility.texture,sunTint:null,toneMappingExposure:1,diagnostic:false},null);

  let revision = -1, shadow = -1, refreshed = -1;
  const pose = new T.Matrix4(), projection = new T.Matrix4();
  function resize(w: number,h: number) {
    revision = -1;
    target.setSize(w,h);
    for (const t of [field,visibility]) t.setSize(Math.ceil(w/2),Math.ceil(h/2));
    for (const t of [small,halo]) t.setSize(Math.ceil(w/4),Math.ceil(h/4));
    wide.setSize(Math.ceil(w/16),Math.ceil(h/16));
    pixel.set(1/w,1/h);
    halfPixel.set(1/field.width,1/field.height);
    first.copy(pixel);
    second.set(1/small.width,1/small.height);
  }

  // 镜头、几何和太阳深度都不变时，保留上次的遮挡与光束。待机人物的细微
  // 姿态变化最多滞后 100 ms，行走、推门或移动镜头当帧就重算。
  function begin(view:T.PerspectiveCamera) {
    const cut = renderer.localClippingEnabled;
    if (cut !== target.stencilBuffer) {
      target.dispose();
      target.stencilBuffer = cut;
      depthImage.format = cut ? T.DepthStencilFormat : T.DepthFormat;
      depthImage.type = cut ? T.UnsignedInt248Type : T.UnsignedIntType;
      revision = -1;
    }
    const now = performance.now(), perf = HV.perf;
    target.resolveDepthBuffer = revision!==perf.revision || shadow!==perf.shadowPasses ||
      !pose.equals(view.matrixWorld) || !projection.equals(view.projectionMatrix) || now-refreshed>=100;
    if (target.resolveDepthBuffer) {
      pose.copy(view.matrixWorld);
      projection.copy(view.projectionMatrix);
      revision = perf.revision;
      shadow = perf.shadowPasses;
      refreshed = now;
    }
    return target;
  }

  function finish(view: T.PerspectiveCamera) {
    const {near,far,projectionMatrix:{elements:m}} = view;
    lens.set(1/m[0],1/m[5],near*far/(far-near),far/(far-near));
    const diagnostic = !HV.inspector.isPBR() || HV.inspector.sun.visible;
    const {sun,skyUniforms} = HV.app;
    const {x,y,z} = view.position;
    const inside = Math.min(6-Math.abs(x),4.5-Math.abs(z),y,7-y);
    light.solar.value = HV.perf.depth.value;
    light.eyeWorld.value = view.matrixWorld;
    light.toSun.value = sun.shadow.matrix;
    light.sunDirection.value = skyUniforms.sunDir.value;
    light.haze.value = renderer.localClippingEnabled || HV.layers.cut ? 0 :
      .006*sun.intensity*T.MathUtils.smoothstep(inside,.02,.38);
    final.sunTint.value = sun.color;
    final.diagnostic.value = diagnostic;
    final.toneMappingExposure.value = bright.gain.value = renderer.toneMappingExposure;
    if (diagnostic) revision = -1;
    // 画面与照明稳定时，同步复用半分辨率遮挡和两级光晕。灯光渐变和火焰仍逐帧更新。
    const changing = HV.house.lamps.some(l => l.target!==undefined && Math.abs(l.target-l.level)>.001)
      || HV.app.fire.light.intensity>0 || skyUniforms.rain.value>0;
    const firstPass = diagnostic ? passes.length-1 : target.resolveDepthBuffer ? 0 : changing ? 2 : passes.length-1;
    for (let i=firstPass;i<passes.length;i++) {
      renderer.setRenderTarget(passes[i].output);
      renderer.render(passes[i].scene,camera);
    }
    return passes.length-firstPass;
  }
  return {target,resize,begin,finish};
}
