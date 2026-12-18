import * as T from 'three';

// 反射相机直视平面。将实体边框用作离轴透视的近裁面，相机只画穿过这块平面的射线。
// 相同眼点下旋转主相机无需更新，纹理坐标直接按平面的两条切向量计算。
const map = { value:null as T.Texture };
const kind = { value:0 }, mip = { value:0 };
const plane = { value:new T.Vector4() };
const u = { value:new T.Vector4() }, v = { value:new T.Vector4() };

export function usePlanar(shader) {
  Object.assign(shader.uniforms,{
    hvFlat:map, hvKind:kind, hvMip:mip, hvPlane:plane, hvU:u, hvV:v
  });
  shader.fragmentShader = `
    uniform sampler2D hvFlat;
    uniform int hvKind;
    uniform float hvMip;
    uniform vec4 hvPlane,hvU,hvV;
    float hvDistance(vec3 point) {
      return abs(dot(hvPlane,vec4(point,1.)));
    }
    vec3 hvPlanar(vec3 point,vec2 slope,float blur) {
      vec4 p = vec4(point,1.);
      float lod = blur+hvMip*smoothstep(.8,2.,blur);
      return textureLod(hvFlat,vec2(dot(p,hvU),dot(p,hvV))+slope,lod).rgb;
    }
  `+shader.fragmentShader;
}

const X = new T.Vector3(1,0,0), Y = new T.Vector3(0,1,0), Z = new T.Vector3(0,0,1);

function panel(type: number, box: T.Box3, normal: T.Vector3) {
  const up = normal===Y ? Z.clone().negate() : Y;
  const right = new T.Vector3().crossVectors(normal,up);
  const size = box.getSize(new T.Vector3());
  const center = box.getCenter(new T.Vector3());
  return { type, box, center, normal, right, up, width:Math.abs(right.dot(size)), height:Math.abs(up.dot(size)) };
}

// 同一片地板总是以高 mip 级别读回。近处镜柜、池面和玻璃则保留高频细节。
// 估算整块平面在画布上的跨度，切换尺寸时留出余量，避免环绕时在阈值两边跳。
export function reflectionSize(type:number, pixels:number, canvasHeight:number, previous:number) {
  if (type===3) return canvasHeight<1320 ? 512 : 1024;
  if (type!==1 && pixels<(previous===512 ? 830 : 700)) return 512;
  if (type!==5 && canvasHeight>=1320 && pixels>(previous===2048 ? 1200 : 1450)) return 2048;
  return 1024;
}

export function createPlanar() {
  const { scene, renderer }: {scene:T.Scene,renderer:T.WebGLRenderer} = HV.app;
  const bounds = (name: string) => new T.Box3().setFromObject(HV.house.root.getObjectByName(name));
  const mirror1 = panel(1,bounds('mirror_3627'),Z.clone().negate());
  const dressing = panel(1,bounds('mirror_5080'),X);
  const mirror2 = panel(1,bounds('mirror_5226'),X);
  const water = panel(2,new T.Box3().setFromObject(HV.site.getObjectByName('POOL_water')),Y);
  const forecourt = panel(5,new T.Box3().setFromObject(HV.site.getObjectByName('CTX_FORECOURT')),Y);
  const area = (...p:number[]) => new T.Box3(new T.Vector3().fromArray(p),new T.Vector3().fromArray(p,3));
  const ground = panel(3,area(-6,.02,-4.5,6,.02,4.5),Y);
  const upper = panel(3,area(-6,3.62,-4.5,6,3.62,4.85),Y);
  const south = panel(4,area(-6,0,4.53,6,7,4.53),Z);
  const north = panel(4,area(-6,0,-4.5,6,7,-4.5),Z.clone().negate());
  const east = panel(4,area(6.09,0,-4.5,6.09,7,4.5),X);
  const west = panel(4,area(-6.065,0,-4.5,-6.065,7,4.5),X.clone().negate());

  const frustum = new T.Frustum(), vp = new T.Matrix4(), offset = new T.Vector3();
  function select(camera:T.PerspectiveCamera) {
    if (renderer.localClippingEnabled || HV.inspector.active || HV.layers.cut || !HV.house.root.visible) return;
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    const eye = camera.position, {x,y,z} = eye;
    if (Math.abs(x)<6 && Math.abs(z)<4.5 && y>0 && y<7) {
      if (y>3.6 && !HV.layers.f2) return;
      if (x>1.85) {
        const mirror = y<3.6 ? z> -1.55 && z<.46 && mirror1 :
          z<-.4 ? mirror2 : z<2.95 && dressing;
        if (mirror && frustum.intersectsBox(mirror.box)) return mirror;
      }
      const floor = y>3.6 ? upper : ground;
      if (frustum.intersectsBox(floor.box)) return floor;
      return;
    }
    if (y>-.34 && eye.distanceToSquared(water.center)<144 && frustum.intersectsBox(water.box)) return water;
    if (HV.app.rain.amount.value && y>-.34 && y<5 && z>7 && Math.abs(x)<9 &&
        frustum.intersectsBox(forecourt.box)) return forecourt;
    if (eye.lengthSq()>36*36) return;
    const side = Math.abs(z)-4.5>Math.abs(x)-6 ? (z>0 ? south : north) : (x>0 ? east : west);
    if (frustum.intersectsBox(side.box)) return side;
  }

  const camera = new T.PerspectiveCamera(54,1,.1,400);
  const targets = new Map<number,T.WebGLRenderTarget>();
  let size = 0;
  const last = new T.Vector3();
  const levels = HV.lighting.levels.value as Float32Array;
  const previous = levels.slice(), tint = new T.Color();
  let surface:ReturnType<typeof panel>, revision = -1, light = -1, time = 0, count = 0;
  let shadow:T.WebGLRenderTarget;

  function update(view:T.PerspectiveCamera) {
    const next = select(view);
    const sun = HV.app.sun.shadow;
    // 切换阴影分辨率的第一帧先让主视图建立完整的深度附件。
    if (!next || sun.map!==shadow) {
      shadow = sun.map;
      kind.value = 0;
      surface = null;
      return 0;
    }
    const { normal, center, width, height, up, right, type } = next;
    const distance = offset.subVectors(view.position,center).dot(normal);
    if (distance < .055) { kind.value=0; surface=null; return 0; }
    const canvas = renderer.domElement.height;
    const pixels = .5*canvas*view.projectionMatrix.elements[5]*Math.max(width,height)/offset.length();
    const resolution = reflectionSize(type,pixels,canvas,next===surface ? size : 0);
    const now = performance.now();
    const moved = view.position.distanceToSquared(last);
    // 开关灯后亮度还会渐变一段时间。反射跟着电路的实际值走，不额外触发太阳投影。
    const still = moved<1e-8 && revision===HV.perf.revision && light===HV.perf.shadowPasses &&
      tint.equals(HV.lighting.lampColor.value) && !levels.some((v,i)=>Math.abs(v-previous[i])>.016);
    const interval = type===1 && HV.perf.p95<22 ? 0 : [0,30,47,64,64,64][type];
    const refresh = renderer.shadowMap.needsUpdate;
    if (next===surface && resolution===size) {
      if (still || (moved<.25 && now-time<interval)) return 0;
      // 本帧太阳图尚未刷新，优先把模糊反射放到下一帧，减少两次重绘重叠。
      if (type>=3 && moved<.25 && refresh && now-time<86) return 0;
    }
    if (!targets.has(resolution)) {
      const buffer = new T.WebGLRenderTarget(resolution,resolution,{type:T.HalfFloatType,minFilter:T.LinearMipmapLinearFilter});
      buffer.texture.generateMipmaps = true;
      targets.set(resolution,buffer);
    }
    size = resolution;
    const target = targets.get(size);
    mip.value = Math.log2(size/1024);
    time = now;
    surface = next;
    last.copy(view.position);
    previous.set(levels);
    tint.copy(HV.lighting.lampColor.value);
    revision = HV.perf.revision;
    count++;

    camera.position.copy(view.position).addScaledVector(normal,-2*distance);
    camera.up.copy(up);
    camera.lookAt(offset.copy(camera.position).add(normal));
    camera.updateMatrixWorld();
    offset.subVectors(center,camera.position);
    const x = offset.dot(right), y = offset.dot(up);
    camera.near = distance+(type===4 ? .09 : .002);
    const s = camera.near/distance;
    camera.projectionMatrix.makePerspective((x-width/2)*s,(x+width/2)*s,(y+height/2)*s,(y-height/2)*s,camera.near,camera.far);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();

    // 使用已有的太阳深度图，避免反射视锥剔掉主画面的投影物。反射中只采探针。
    // 同帧主视图稍后才写入新投影，静止后补取最后一次阴影。
    light = HV.perf.shadowPasses - Number(refresh);
    renderer.shadowMap.needsUpdate = false;
    kind.value = 0;
    map.value = null;
    HV.updateTrees(camera);
    HV.batches.culling.update(camera);
    renderer.setRenderTarget(target);
    renderer.render(scene,camera);
    HV.batches.culling.restore();
    renderer.shadowMap.needsUpdate = refresh;
    map.value = target.texture;
    kind.value = type;
    plane.value.set(normal.x,normal.y,normal.z,-normal.dot(center));
    u.value.set(right.x,right.y,right.z,width*.5-right.dot(center)).divideScalar(width);
    v.value.set(up.x,up.y,up.z,height*.5-up.dot(center)).divideScalar(height);
    return renderer.info.render.calls;
  }
  return {update, get count(){return count;}, get type(){return kind.value;}, get size(){return kind.value ? size : 0;}};
}
