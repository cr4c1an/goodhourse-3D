// 固定帧间隔检查分辨率调整，不依赖 GPU 或实际刷新率。
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { runInNewContext } = require('node:vm');
const { transformSync } = require('esbuild');
const T = require('three');
const { ROOT } = require('./project');
const { code } = transformSync(fs.readFileSync(ROOT + '/src/performance.ts', 'utf8'), { loader: 'ts' });

class Renderer {
  domElement = {};
  shadowMap = {};
  capabilities = { isWebGL2:false, maxTextureSize:16384 };
  info = { render: { calls:0, triangles:0 } };
  render() {}
  setRenderTarget() {}
  constructor({canvas}) { this.gpu=canvas.gpu; this.timer=canvas.timer; }
  getContext() {
    const t=this.timer;
    return {
      getExtension:name=>name==='WEBGL_debug_renderer_info' ? {} : t,
      getParameter:key=>t && key===t.GPU_DISJOINT_EXT ? t.disjoint : this.gpu,
      getContextAttributes:()=>({antialias:true}),
      QUERY_RESULT_AVAILABLE:1,QUERY_RESULT:2,createQuery:()=>({}),
      beginQuery:()=>{assert.ok(!t.active);t.active=true;},
      endQuery:()=>{assert.ok(t.active);t.active=false;t.submitted++;},
      getQueryParameter:(_,key)=>key===1 ? t.available : t.ms*1e6
    };
  }
  setDrawingBufferSize(w, h, s) {
    this.domElement = { width: Math.floor(w * s), height: Math.floor(h * s) };
  }
}

function view(search, devicePixelRatio = 1, gpu = '', hdr = true, timer = null) {
  const HV = { app: { sun: new T.DirectionalLight() }, trees: [] };
  const camera = new T.PerspectiveCamera();
  let now = 1;
  runInNewContext(code, {
    window: { HV, addEventListener() {} }, THREE: { ...T, WebGLRenderer: Renderer },
    document: { body: { dataset: {} }, getElementById: () => ({}), addEventListener() {} },
    location: { search }, URLSearchParams, innerWidth: 1920, innerHeight: 1080, devicePixelRatio,
    performance: { now: () => now }
  });
  const renderer = HV.perf.configure({gpu,timer}, () => hdr && { resize() {}, begin() {}, finish() {return 0;} });
  HV.app.sun.shadow.mapSize.setScalar(HV.quality.shadow);
  function frames(n, dt) {
    for (let i = 0; i < n; i++) {
      now += typeof dt === 'number' ? dt : dt(i);
      camera.position.x += .02;
      HV.perf.frame(camera);
      if (timer) HV.perf.render(null,camera);
      const { width, height } = renderer.domElement;
      assert.ok(width * height <= HV.quality.pixels);
    }
    return renderer.domElement.width;
  }
  return Object.assign(frames,{HV,renderer});
}

for (const [gpu,detail] of [
  ['Intel(R) HD Graphics 520',0], ['Intel(R) UHD Graphics 620',0], ['SwiftShader',0],
  ['Intel(R) UHD Graphics (0x000046A3)',1], ['',1], ['NVIDIA GeForce RTX 4060 Laptop GPU',2], ['NVIDIA GeForce RTX 4070 Laptop GPU',3], ['Apple M4',2]
]) assert.equal(view('',1,gpu).HV.quality.detail,detail,gpu);
assert.equal(view('?quality=low',1,'NVIDIA GeForce RTX 4070').HV.quality.detail,0);

const laptop = 'NVIDIA GeForce RTX 4070 Laptop GPU';
const timer = {GPU_DISJOINT_EXT:3, ms:14, active:false,submitted:0,available:true,disjoint:false};
const rtx = view('',1,laptop,true,timer);
assert.equal(rtx.HV.perf.studio,true);
assert.equal(rtx.HV.perf.shadowSize,6144);
assert.equal(rtx(250,16.667),1920); // 14 ms 时不再加大主画布
assert.equal(rtx.HV.perf.gpuMs,14);
assert.equal(timer.submitted,50);
assert.ok(rtx.HV.perf.gpuWindow>=4);
timer.ms=8;
assert.equal(rtx(245,16.667),2160);
timer.ms=18;
assert.equal(rtx(116,16.667),1920);
timer.disjoint=true;
const windows=rtx.HV.perf.gpuWindow;
assert.equal(rtx(840,16.667),1920);
assert.equal(rtx.HV.perf.gpuWindow,windows);
assert.equal(rtx.HV.perf.gpuMs,0);
timer.available=false;
const wait=timer.submitted;
rtx(60,16.667);
assert.ok(timer.submitted-wait<=1);
assert.equal(view('',1,laptop,false).HV.quality.detail,2);
assert.equal(view('?quality=high',1,laptop).HV.perf.studio,false);
assert.equal(view('?quality=studio&adaptive=0',1,laptop).HV.perf.shadowSize,5120);

const balanced = view('',1,'Intel(R) UHD Graphics');
assert.equal(balanced(160,16.667),1600);
assert.equal(balanced(180,33.333),1120);
const ultra = view('?quality=ultra');
assert.equal(ultra(210, 16.667), 2112);
assert.equal(ultra(210, 16.667), 2400);
assert.equal(ultra(65, 33.333), 1920);
assert.equal(ultra(225, 16.667), 1920);
assert.equal(ultra(420, 16.667), 2112);
assert.equal(view('?quality=ultra')(440, i => i % 10 ? 16.667 : 33.333), 1920);
assert.equal(view('?quality=ultra&adaptive=0')(440, 16.667), 1920);
assert.equal(view('?quality=ultra', 2)(440, 16.667), 2560);
const studio = view('?quality=studio');
assert.equal(studio.HV.perf.studio,true);
assert.equal(studio(600,16.667),2880);
assert.equal(studio(210,16.667),3360);
assert.equal(studio(210,16.667),3840);
assert.equal(studio(55,33.333),3360);
assert.equal(studio(300,41.667),1440);
// 最后一次降级出现在约 28.46 s。第 39.67 s 仍在冷却，第 41.33 s 可回升一级。
assert.equal(studio(500,16.667),1440);
assert.equal(studio(100,16.667),1680);
assert.equal(view('?quality=studio',3)(620,16.667),3840);
assert.equal(view('?quality=studio&adaptive=0')(500,50),1920);
assert.equal(view('?quality=studio',1,'',false).HV.perf.mode,'ultra');
// 估算反射尺寸只依赖机位与画布，直接测边界即可，不分配 4K 显存。
const planar = transformSync(fs.readFileSync(ROOT+'/src/planar.ts','utf8'),{loader:'ts',format:'cjs'});
const ctx = {module:{exports:{}},require};
runInNewContext(planar.code,ctx);
const reflection = ctx.module.exports.reflectionSize;
assert.equal(reflection(1,1750,2160,1024),2048);
assert.equal(reflection(2,1370,1440,2048),2048);
assert.equal(reflection(2,1370,1440,1024),1024);
assert.equal(reflection(3,2700,1080,0),512);
assert.equal(reflection(3,4100,2160,0),1024);
assert.equal(reflection(4,635,1080,1024),512);
assert.equal(reflection(4,813,1080,512),512);
assert.equal(reflection(4,890,1080,512),1024);
assert.equal(reflection(5,1820,1440,1024),1024);

const high = view('?quality=high');
assert.equal(high(160, 16.667), 1920);
assert.equal(high(180, 33.333), 1536);
const cached = view('?quality=high');
const { perf,app } = cached.HV;
cached.renderer.capabilities.isWebGL2 = true;
cached(1,20);
const full = app.sun.shadow.map;
assert.equal(perf.depth.value,full.depthTexture);
assert.equal(full.width,2048);
for (let i=0; i<5; i++) {
  perf.invalidate();
  cached(1,30);
}
assert.equal(perf.depth.value,app.sun.shadow.map.depthTexture);
assert.equal(app.sun.shadow.map.width,1536);
cached(14,20);
assert.equal(app.sun.shadow.map,full);
assert.equal(perf.depth.value,full.depthTexture);
console.log('通过 · 移动分辨率、超采样、慢帧回退、超精细档与降级、高 DPI 像素上限与阴影深度缓存切换');

// 校验同一帧镜头和太阳独立选网格。阴影开始前，r147 已记录颜色通道的几何引用。
const modules = {};
const scene = new T.Scene(), camera = new T.PerspectiveCamera(50,16/9,.03,200);
const renderer = {domElement:{height:1080},shadowMap:{needsUpdate:true,render(){}}};
const sun = new T.DirectionalLight();
sun.shadow.mapSize.setScalar(5120);
const HV = {perf:{studio:true},inspector:{isPBR:()=>true},app:{camera,renderer,sun,scene}};
for (const source of ['visibility','upholstery']) {
  const compiled = transformSync(fs.readFileSync(ROOT+'/src/'+source+'.ts','utf8'),{loader:'ts',format:'cjs'});
  const module = {exports:{}};
  runInNewContext(compiled.code,{module,require,HV});
  Object.assign(modules,module.exports);
}
const shape = new T.CylinderGeometry(.135,.097,.26,20);
shape.setAttribute('uv2',shape.attributes.uv);
shape.setAttribute('sunTransfer',new T.Uint8BufferAttribute(new Uint8Array(shape.attributes.position.count*4),4,true));
shape.setAttribute('roomLamp',new T.Float32BufferAttribute(new Float32Array(shape.attributes.position.count),1));
const jar = new T.Mesh(shape,new T.MeshBasicMaterial());
jar.material.name = 'ceramic_white_WEB';
modules.refine(jar);
const fine = jar.geometry;
assert.equal(fine.index.count,9*shape.index.count);
const other = new T.Mesh(new T.BoxGeometry());
other.position.x = 60;
scene.add(jar,other);
scene.updateMatrixWorld();
const groups = {g1:scene,g2:scene,gRoof:scene,gFacade:scene};
const viewCull = modules.cameraCulling({root:scene,groups,solidPanels:[]},new Set());
function select(z) {
  camera.position.z = z;
  camera.updateMatrixWorld();
  viewCull.update(camera);
  assert.equal(other.layers.mask,0);
  return jar.geometry;
}
const far = select(5);
assert.equal(far.index.count,shape.index.count);
assert.equal(far.attributes.uv2,fine.attributes.uv2);
assert.equal(far.attributes.sunTransfer,fine.attributes.sunTransfer);
renderer.shadowMap.render([sun],scene,camera);
assert.equal(other.layers.mask,1);
assert.equal(jar.geometry,fine);
viewCull.restore();
renderer.domElement.height = 2160;
assert.equal(select(5),fine);
viewCull.restore();
assert.equal(select(1),fine);
sun.shadow.mapSize.setScalar(1024);
renderer.shadowMap.render([sun],scene,camera);
assert.equal(jar.geometry,far);
viewCull.restore();
assert.equal(jar.geometry,fine);
HV.inspector.isPBR = ()=>false;
assert.equal(select(35),fine);
viewCull.restore();
console.log('通过 · 远近网格、4K 恢复、镜头外投影物与独立的太阳精度、光照坐标及通道检查');
