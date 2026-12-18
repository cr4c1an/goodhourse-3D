import * as T from 'three';

// 只投影人物，墙体和家具间的遮挡已经在灯光图中。R 记录轮廓覆盖率，
// G 记录灯到轮廓的轴向距离，两者的 mip 比值给出平均遮挡深度。
const fixture = {value:new T.Vector4(0,0,0,-1)};
const texture = {value:null as T.Texture};
const power = {value:0};

export function receivePeople(shader) {
  Object.assign(shader.uniforms,{hvFixture:fixture,hvActors:texture,hvWatts:power});
  const common = 'uniform vec4 hvFixture; varying vec3 hvFromLamp; varying vec2 hvCircuit;\n';
  shader.vertexShader = common+shader.vertexShader.replace('#include <worldpos_vertex>',`
    #include <worldpos_vertex>
    hvFromLamp = (modelMatrix*vec4(transformed,1.)).xyz-hvFixture.xyz;
    vec2 pair = vec2(int(mod(id,16.)),int(mod(id/16.,16.)));
    hvCircuit = vec2(1.)-step(vec2(.5),abs(pair-hvFixture.w));
  `);
  shader.fragmentShader = common+`
    uniform sampler2D hvActors;
    uniform float hvWatts;
    float hvPeople(vec2 energy, vec3 normal) {
      float share = dot(energy,hvCircuit);
      float h = -hvFromLamp.y;
      if (share<=0. || h<.18 || h>3.4) return 0.;
      // 垂直朝下，水平半视野的正切为 1.5。只减去当前回路的直射分量。
      vec2 uv = .5+hvFromLamp.xz*vec2(1.,-1.)/(3.*h);
      if (any(greaterThan(abs(uv-.5),vec2(.49)))) return 0.;
      vec2 block = textureLod(hvActors,uv,3.9).rg;
      if (block.x<=.001) return 0.;
      float z = 4.*block.y/block.x;
      if (z>=h) return 0.;
      // 灯盘半径 21 cm。鞋底是窄影，肩和头的半影更宽。
      float radius = .21*(h-z)/(3.*h*z);
      float lod = log2(max(1.,radius*512.));
      vec2 dx = vec2(.56,.21)*radius, dy = vec2(-dx.y,dx.x);
      vec2 avg = textureLod(hvActors,uv+dx,lod).rg + textureLod(hvActors,uv-dx,lod).rg
               + textureLod(hvActors,uv+dy,lod).rg + textureLod(hvActors,uv-dy,lod).rg;
      float shadow = .25*avg.x*smoothstep(.002,.054,h-4.*avg.y/max(.001,avg.x));
      float r2 = dot(hvFromLamp,hvFromLamp);
      float cosTheta = max(0.,dot(normal,-hvFromLamp)*inversesqrt(r2));
      float falloff = max(0.,1.-r2/49.);
      float direct = hvWatts*cosTheta*falloff*falloff/(r2+.13);
      return shadow*min(.75*share,direct);
    }
  `+shader.fragmentShader.replace('float skyLight = energy.x;',`
    if (hvWatts>0.) lightPower -= hvPeople(4.*energy.yz*hvLevel,geometryNormal*mat3(viewMatrix));
    float skyLight = energy.x;`);
}

export function peopleShadow() {
  const {renderer,scene,people} = HV.app;
  const target = new T.WebGLRenderTarget(512,512,{minFilter:T.LinearMipmapLinearFilter});
  target.texture.generateMipmaps = true;
  texture.value = target.texture;
  const camera = new T.PerspectiveCamera(2*Math.atan(1.5)*180/Math.PI,1,.14,3.4);
  camera.rotation.x = -Math.PI/2;
  camera.layers.set(3);
  const silhouette = new T.MeshBasicMaterial();
  silhouette.onBeforeCompile = shader => {
    shader.fragmentShader = 'void main(){ gl_FragColor = vec4(1.,.25/gl_FragCoord.w,0.,1.); }';
  };
  const clear = new T.Color();
  let previous, revision = -1, count = 0, time = 0;
  const stats = {calls:0, triangles:0, update, get count(){return count;}, get lamp(){return fixture.value.w;}};

  function update(lamps) {
    stats.calls = stats.triangles = 0;
    let chosen;
    power.value = 0;
    if (HV.interior.visible && !renderer.localClippingEnabled && !HV.inspector.active) {
      chosen = lamps.find(l=>people.some(p=>{
        const foot = p.root.position, h = l.world.y-foot.y;
        const x = l.world.x-foot.x, z = l.world.z-foot.z;
        return p.root.visible && h>2.4 && h<3.4 && x*x+z*z<9;
      }));
    }
    if (!chosen) { previous = null; fixture.value.w = -1; return; }
    power.value = chosen.light.intensity;
    const {x,y,z} = chosen.world;
    fixture.value.set(x,y,z,HV.house.lamps.indexOf(chosen));
    const now = performance.now();
    if (chosen===previous && revision===HV.perf.revision &&
        (now-time<60 || !people.some(p=>p.isDrill && p.root.visible))) return;
    time = now;
    previous = chosen;
    revision = HV.perf.revision;
    count++;
    camera.position.copy(chosen.world);
    const refresh = renderer.shadowMap.needsUpdate, alpha = renderer.getClearAlpha();
    renderer.getClearColor(clear);
    renderer.setClearColor(0,0);
    renderer.shadowMap.needsUpdate = false;
    scene.overrideMaterial = silhouette;
    renderer.setRenderTarget(target);
    renderer.render(scene,camera);
    stats.calls = renderer.info.render.calls;
    stats.triangles = renderer.info.render.triangles;
    scene.overrideMaterial = null;
    renderer.shadowMap.needsUpdate = refresh;
    renderer.setClearColor(clear,alpha);
    renderer.setRenderTarget(null);
  }
  return stats;
}
