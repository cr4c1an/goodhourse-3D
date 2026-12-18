import * as T from 'three';
import { filterSun } from './sun-shadow';
import { usePlanar } from './planar';
import { glassRain, rainRipples } from './wet';
import { refraction } from './pool';
import zones from './probes.json';

// 每个探针的中心、包围盒半长和控制灯号均在 probes.json，以米为单位。
const centers = zones.map(p => new T.Vector4(p[0],p[1],p[2],0));
const halves = zones.map(p => new T.Vector3().fromArray(p,3));
const atlas = { value:null as T.Texture };
const ambient = { value:new T.Color() };
const indoor = { value:0 };
const tint = { value:new T.Color() };
let enabled = false;

const sample = `
  varying vec3 hvP, hvView;
  uniform vec4 hvRooms[12];
  uniform vec3 hvBoxes[12];
  uniform vec3 hvAmbient, hvLampTint;
  uniform float hvInside;
  uniform sampler2D hvAtlas;

  int hvRoom(vec3 p) {
    if (abs(p.x)>6.25 || abs(p.z)>5. || p.y>7.1) return 0;
    if (p.y<3.55) {
      if (p.x< -1.45) return p.z>.38 ? 1 : 2;
      if (p.x>1.8) return p.z< -1.54 ? 3 : (p.z>.6 ? 4 : 5);
    } else {
      if (p.x< -2.35) return p.z>.2 ? 8 : 7;
      if (p.x>1.8) return p.z> -.5 ? 9 : 10;
    }
    return 6;
  }
  // 将反射线投到房间边界，再从采样中心指向交点，减轻平移时窗框倒影滑动。
  vec3 hvRead(int id, vec3 p, vec3 r, float blur) {
    vec4 room = hvRooms[id];
    if (id!=0) {
      vec3 h = hvBoxes[id];
      vec3 local = clamp(p-room.xyz,-.995*h,.995*h);
      vec3 t = (h-sign(r)*local)/max(abs(r),vec3(.0001));
      r = local + min(t.x,min(t.y,t.z))*r;
    }
    vec2 oct = r.xz/dot(abs(r),vec3(1.));
    if (r.y<0.) oct = (1.-abs(oct.yx))*sign(oct);
    vec2 tile = vec2(mod(float(id),4.),floor(float(id)*.25));
    vec2 uv = (tile+.5+oct*.458333)/vec2(4.,6.);
    #ifdef GL_EXT_shader_texture_lod
      vec3 sky = texture2DLodEXT(hvAtlas,uv,blur).rgb;
      vec3 lit = texture2DLodEXT(hvAtlas,uv+vec2(0.,.5),blur).rgb;
    #elif __VERSION__ >= 300
      vec3 sky = textureLod(hvAtlas,uv,blur).rgb;
      vec3 lit = textureLod(hvAtlas,uv+vec2(0.,.5),blur).rgb;
    #else
      vec3 sky = texture2D(hvAtlas,uv,blur*.5).rgb;
      vec3 lit = texture2D(hvAtlas,uv+vec2(0.,.5),blur*.5).rgb;
    #endif
    return 4.*(sky*sky*hvAmbient + lit*lit*hvLampTint*room.w);
  }
`;

function useProbe(shader) {
  Object.assign(shader.uniforms, {
    hvAtlas:atlas, hvRooms:{ value:centers }, hvBoxes:{ value:halves },
    hvAmbient:ambient, hvInside:indoor, hvLampTint:tint
  });
  // r147 不会给无 envMap 的 Basic / Lambert 材质上传 cameraPosition。
  // 从视空间反转旋转即可得到世界视线，归一化留到片元插值之后。
  shader.vertexShader = 'varying vec3 hvP, hvView;\n'+shader.vertexShader.replace(
    '#include <worldpos_vertex>', `
      #include <worldpos_vertex>
      hvP = (modelMatrix*vec4(transformed,1.)).xyz;
      hvView = -mvPosition.xyz*mat3(viewMatrix);
    `);
  shader.fragmentShader = sample+shader.fragmentShader;
}

// 将反射送入原 PBR 的环境高光项，保留粗糙度、金属度和菲涅耳项。
export function polish(m) {
  if (!enabled || HV.quality.detail<1 || !m.isMeshStandardMaterial || m.roughness>.57 ||
      !/^(floor|stone_(marble|quartz)|metal_|mirror|ceramic_|wood_(oak|walnut)|screen_tv)/.test(m.name)) return;
  const metal = m.metalness > .2;
  const floor = m.name.startsWith('floor');
  const mirror = HV.perf.studio && m.name==='mirror_WEB';
  const before = m.onBeforeCompile;
  m.onBeforeCompile = shader => {
    before(shader);
    useProbe(shader);
    if (HV.perf.studio && (floor || mirror)) usePlanar(shader);
    if (mirror) shader.fragmentShader = shader.fragmentShader.replace('#include <output_fragment>',`
      if (hvKind==1 && hvDistance(hvP)<.01) {
        outgoingLight = hvPlanar(hvP,vec2(0.),.3)*vec3(.89,.94,.93)+outgoingLight*.035;
      }
      #include <output_fragment>
    `);
    shader.fragmentShader = shader.fragmentShader.replace(
      'radiance += getIBLRadiance( geometry.viewDir, geometry.normal, material.roughness );', `
        vec3 viewRay = reflect(-geometry.viewDir, geometry.normal);
        vec3 ray = inverseTransformDirection(viewRay, viewMatrix);
        int id = hvRoom(hvP);
        float blur = min(4.6,material.roughness*9.);
        vec3 room = hvRead(id,hvP,ray,blur);
        ${floor ? `
          // 西侧客餐厅共用一片地板，仅在两探针交界处采第二次。
          if (id==1 || id==2) {
            float z = abs(hvP.z-.38);
            if (z<.92) room = mix(hvRead(3-id,hvP,ray,blur),room,.5+.5*smoothstep(0.,.92,z));
          }
        ` : ''}
        ${floor && HV.perf.studio ? `
          if (hvKind==3 && hvDistance(hvP)<.006) {
            vec3 ns = inverseTransformDirection(geometry.normal,viewMatrix);
            vec2 bump = ns.xz*vec2(-.013,-.017);
            vec3 live = hvPlanar(hvP,bump,material.roughness*8.8);
            room = mix(room,live*.55,.88);
          }
        ` : ''}
        radiance += room * mix(4.25,1.45,metalnessFactor);
        ${metal ? 'radiance += getIBLRadiance(geometry.viewDir,geometry.normal,material.roughness)*(.54*metalnessFactor);' : ''}
      `).replace('clearcoatRadiance += getIBLRadiance( geometry.viewDir, geometry.clearcoatNormal, material.clearcoatRoughness );',
        'clearcoatRadiance += radiance * .45;');
  };
  m.customProgramCacheKey = () => mirror ? 'HV_Mirror' : floor ? 'HV_Floor' : metal ? 'HV_Metal' : 'HV_Polish';
}

function glazing(m: T.Material) {
  // 平板玻璃的入射与出射方向平行。利用已有背景颜色，避免透射预处理重复绘制整栋住宅。
  const frosted = /frost/i.test(m.name);
  const glass = new T.MeshBasicMaterial({ name:m.name, transparent:true, depthWrite:false, side:m.side });
  glass.onBeforeCompile = shader => {
    useProbe(shader);
    if (HV.perf.studio) usePlanar(shader);
    Object.assign(shader.uniforms, {
      hvSunDir:HV.app.skyUniforms.sunDir, hvSunPower:HV.app.skyUniforms.sunPower,
      hvSunColor:HV.app.skyUniforms.sunColor,
      hvHaze:{ value:frosted ? .53 : /tint/i.test(m.name) ? .17 : 0 }
    });
    shader.vertexShader = 'varying vec3 hvN;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n hvN=mat3(modelMatrix)*normal;');
    shader.fragmentShader = `
      varying vec3 hvN;
      uniform vec3 hvSunDir, hvSunColor;
      uniform float hvSunPower, hvHaze;
    `+shader.fragmentShader.replace('#include <output_fragment>',`
      vec3 v = normalize(hvView);
      vec3 n = normalize(hvN);
      float cosine = abs(dot(n,v));
      float f = pow(1.-min(1.,cosine),4.);
      vec3 r = reflect(-v,n);
      float blur = .6+hvHaze*7.;
      vec3 image = vec3(0.);
      if (hvInside<1.) image += hvRead(0,hvP,r,blur)*(1.-hvInside)*1.65;
      if (hvInside>0.) image += hvRead(hvRoom(hvP),hvP,r,blur)*hvInside;
      ${HV.perf.studio ? `
        if (hvKind==4 && abs(dot(hvPlane.xyz,normalize(hvN)))>.999 && hvDistance(hvP)<.09) {
          vec3 outside = hvPlanar(hvP,vec2(0.),.65+hvHaze*8.);
          image = mix(image,outside, .89*(1.-hvInside));
        }
      ` : ''}
      float sunDot = max(0.,dot(hvSunDir,r));
      float glint = (1.-hvInside) * hvSunPower * pow(sunDot,350.);
      float brightness = hvAmbient.g;
      float opacity = mix(.18+.105*brightness,.24-.18*brightness,hvInside);
      diffuseColor.a = min(.94,opacity+f*.69+hvHaze+glint*.32);
      outgoingLight = image*vec3(.77,.96,1.1) + hvSunColor*glint*2.;
      outgoingLight += vec3(.045,.074,.105)*brightness*(1.-hvInside);
      outgoingLight += vec3(.36,.41,.44)*hvHaze*(.06+brightness);
      #include <output_fragment>
    `);
    if (HV.perf.studio) glassRain(shader);
  };
  glass.customProgramCacheKey = () => 'HV_Window';
  return glass;
}

// 池底用已有网格。只在水面像素取样庭院探针，涟漪跟随模拟时刻，暂停和回放可复现。
function poolWater() {
  const sky = HV.app.skyUniforms;
  const refract = HV.perf.studio && refraction();
  const m = new T.MeshLambertMaterial({name:'PBR_WATER',transparent:true,depthWrite:false,color:0x338e92});
  m.onBeforeCompile = shader => {
    useProbe(shader);
    if (HV.perf.studio) usePlanar(shader);
    filterSun(shader);
    if (HV.perf.studio) rainRipples(shader);
    Object.assign(shader.uniforms,{
      hvSunDir:sky.sunDir, hvSunPower:sky.sunPower, hvSunColor:sky.sunColor,
      hvHour:sky.hour, hvRain:sky.rain
    });
    shader.fragmentShader = `
      uniform vec3 hvSunDir, hvSunColor;
      uniform float hvSunPower, hvHour, hvRain;
    `+shader.fragmentShader.replace('#include <normal_fragment_maps>',`
      vec2 q = hvP.xz;
      vec4 phase = q.x * vec4(5.3,-12.9,16.1,39.1) + q.y * vec4(11.5,5.2,-39.4,14.8);
      phase += sin(phase.yxwz*.41 + hvHour*1.37)*1.15;
      vec4 wave = sin(phase + hvHour*vec4(3.,5.,-6.,7.));
      vec2 slope = vec2(wave.x+wave.z*.5+wave.w*.44, wave.y+wave.w*.5-wave.z*.42);
      vec3 wn = normalize(vec3(slope.x*(.022+.036*hvRain),1.,slope.y*(.028+.05*hvRain)));
      ${HV.perf.studio ? 'if (rainRate>0.) { wn.xz += hvRipple(q)*.085; wn=normalize(wn); }' : ''}
      normal = mat3(viewMatrix)*wn;
    `).replace('#include <output_fragment>',`
      vec3 view = normalize(hvView);
      vec3 ray = reflect(-view,wn);
      float f = .09+.89*pow(1.-clamp(dot(wn,view),0.,1.),4.);
      float sun = smoothstep(.0,.035,reflectedLight.directDiffuse.g);
      float spark = sun * hvSunPower * pow(max(0.,dot(ray,hvSunDir)),520.);
      vec3 pool = outgoingLight*(1.+.16*wave.z*wave.w)+vec3(.01,.085,.10)*hvAmbient;
      vec3 reflected = hvRead(11,hvP,ray,.6+hvRain)*1.45;
      ${HV.perf.studio ? `
        if (hvKind==2) {
          vec2 waveUV = -wn.xz*(.24+.19*(1.-f));
          reflected = hvPlanar(hvP,waveUV,.75+hvRain);
          f = .16+.82*pow(1.-clamp(dot(wn,view),0.,1.),3.);
        }
      ` : ''}
      outgoingLight = mix(pool,reflected,f)+hvSunColor*spark*6.;
      diffuseColor.a = min(1.,.68+.45*f+spark);
      #include <output_fragment>
    `);
    if (refract) refract(shader);
  };
  m.customProgramCacheKey = () => 'HV_Pool';
  return m;
}

export async function loadProbes(house) {
  if (new URLSearchParams(location.search).has('probes')) return;
  atlas.value = await new T.TextureLoader().loadAsync(window.HVReflections);
  atlas.value.flipY = false;
  enabled = true;
  if (HV.quality.detail >= 1) {
    const water = HV.site.getObjectByName('POOL_water');
    water.material = poolWater();
    water.castShadow = false;
    water.receiveShadow = true;
  }
  const panes = new Map();
  house.root.traverse(o => {
    if (!o.isMesh || !/^glass/i.test(o.material.name)) return;
    if (!panes.has(o.material)) panes.set(o.material,glazing(o.material));
    o.material = panes.get(o.material);
  });
}

export function setProbes(day: number, inside: number, lamps: Float32Array, shade: number) {
  const { skyUniforms } = HV.app;
  indoor.value = inside;
  ambient.value.setRGB(.84,.98,1.08).lerp(skyUniforms.sunColor.value,.22);
  ambient.value.multiplyScalar(day*(1-.64*shade*inside));
  tint.value.setHex(0xffffff).lerp(HV.lighting.lampColor.value,.55);
  for (let i=0; i<zones.length; i++) {
    const room = zones[i][6];
    centers[i].w = room<0 ? 1-skyUniforms.daylight.value : lamps[room];
  }
}
