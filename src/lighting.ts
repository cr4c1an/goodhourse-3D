import { loadProbes, polish, setProbes } from './reflections';
import { filterSun } from './sun-shadow';
import { peopleShadow, receivePeople } from './people-shadow';
import { facade } from './envelope';
import { refine, seams } from './upholstery';
import { bedding } from './bedding';
import { bookUV, rugUV, printFinish, shadeCloth, quilt } from './prints';
import { paths, pavingUV, paving, damp } from './paving';
import { finish, indoorLeaves, surfaceUV, roundEdges, shadeFinish } from './finishes';

/* 建筑和陈设共享静态漫反射传输图，室内动态灯和演练灯共用固定的实时灯池。 */
(function () {
  const T = THREE, HV = window.HV;
  const data = window.HVLightmap;
  const sky = { value: 1 };
  const diffuseTint = { value: new T.Color() };
  const lampColor = { value: new T.Color(0xffe8c8) };
  const levels = { value: new Float32Array(data.lamps.length) };
  const pool = [], candidates = [], reflections = [];
  const warm = new T.Color(0xffe8c8);
  const state = { sky, levels, lampColor, pool, bound: 0, active: 0, bind, init, update, frame, panels,
    projector:null as ReturnType<typeof peopleShadow> };
  HV.lighting = state;

  const solar = { value: new T.Vector4() };
  const bounce = { value:null as import('three').Texture };
  const chroma = { value:null as import('three').Texture };
  const sunTint = { value: new T.Color() };
  const porch = { value: 0 };
  const live = { value: 0 };
  const shades = { value: 0 };

  // 普通档用四个顶点字节存各时段的日照反弹量。超精细档从图集读取这些量，
  // 原来的四个字节改存两组入射方向，在顶点着色器解码后再插值。
  const incoming = `
    varying vec4 hvDayDir, hvLampDir;
    vec3 hvDirection(vec2 packedUV) {
      vec2 uv = 2.*packedUV-1.;
      vec3 d = vec3(uv.x,1.-abs(uv.x)-abs(uv.y),uv.y);
      if (d.y<0.) d.xz = (1.-abs(d.zx))*sign(d.xz);
      return mat3(viewMatrix)*normalize(d);
    }`;

  // 软垫、床品和倒角在展开之后细分。根据新旧法线之差和两组入射方向校正照度，
  // 只算一次，写到超精细档里已经空出的 roomLamp 高位。低 8 位仍是两路灯号。
  function bendLight(o) {
    const g = o.geometry;
    const {bakedNormal,normal,sunTransfer,roomLamp} = g.attributes;
    if (!bakedNormal) return;
    const matrix = new T.Matrix3().getNormalMatrix(o.matrixWorld);
    const delta = new T.Vector3(), base = new T.Vector3(), wi = new T.Vector3();
    const bytes = sunTransfer.array;
    function gain(j:number) {
      const x = bytes[j]*(2/255)-1, z = bytes[j+1]*(2/255)-1, y = 1-Math.abs(x)-Math.abs(z);
      if (y<0) wi.set((1-Math.abs(z))*Math.sign(x),y,(1-Math.abs(x))*Math.sign(z));
      else wi.set(x,y,z);
      return Math.round(T.MathUtils.clamp(64+72*delta.dot(wi.normalize()),35,94));
    }
    for (let i=0;i<normal.count;i++) {
      base.fromBufferAttribute(bakedNormal,i).applyNormalMatrix(matrix);
      delta.fromBufferAttribute(normal,i).applyNormalMatrix(matrix).sub(base);
      roomLamp.setX(i,(roomLamp.getX(i)&255)+256*gain(i*4)+32768*gain(i*4+2));
    }
    g.deleteAttribute('bakedNormal');
  }

  function directional() {
    return HV.perf.studio && !!window.HVBounce?.directions;
  }
  function shade(shader) {
    const directions = directional();
    Object.assign(shader.uniforms, {
      daylight:sky, diffuseTint, lampLevels:levels, lampColor,
      hvPorch:porch, hvSun:solar, hvSunTint:sunTint, hvLive:live, hvShade:shades
    });
    if (HV.perf.studio) Object.assign(shader.uniforms,{hvBounceMap:bounce,hvChroma:chroma});
    shader.vertexShader = `
      attribute float roomLamp;
      attribute vec4 sunTransfer;
      uniform float lampLevels[` + data.lamps.length + `];
      uniform vec4 hvSun;
      uniform float hvPorch;
      float level(int i) {
        if (i == 12) return hvPorch;
        return lampLevels[i];
      }
      varying vec2 hvLevel;
      ${directions ? incoming : 'varying vec3 hvBounce;'}
    ` + shader.vertexShader.replace('#include <uv2_vertex>', `
      #include <uv2_vertex>
      float id = roomLamp + .5;
      hvLevel = vec2(level(int(mod(id,16.))),level(int(mod(id/16.,16.))));
      ${directions ? `
      hvDayDir = vec4(hvDirection(sunTransfer.xy),floor(mod(id/256.,128.))/64.);
      hvLampDir = vec4(hvDirection(sunTransfer.zw),floor(id/32768.)/64.);
      ` : `
      vec2 tint = vec2(floor(mod(id/256.,16.)),floor(id/4096.));
      // 被遮住的顶点没有可用的天空色，低能量归一化会把它错误编码为纯绿色。
      if (tint.x+tint.y<12.) tint = vec2(8.);
      hvBounce = vec3(clamp(tint,5.,11.),2.*dot(sunTransfer*sunTransfer,hvSun));
      `}
    `);
    const chunks = T.ShaderChunk;
    // 静态表面的室内灯已经包含可见性，保留火焰与应急灯的实时直射。
    const begin = chunks.lights_fragment_begin
      .replace('if (any(notEqual(pointLight.color', 'if (UNROLLED_LOOP_INDEX < hvLive && any(notEqual(pointLight.color')
      // 背向太阳的漫反射与标准材质直射项为零，跳过该面的软阴影搜索。
      .replace('if (any(notEqual(directionalLight.color',
        'if (dot(geometry.normal,directionalLight.direction)>0. && any(notEqual(directionalLight.color');
    const maps = chunks.lights_fragment_maps
      .replace('iblIrradiance += getIBLIrradiance( geometry.normal );','')
      .replace('irradiance += lightMapIrradiance;', `
        vec4 ls = vec4(lightMapTexel.rgb, (1.-lightMapTexel.a)/.64);
        float ao = ls.r;
        vec3 energy = ls.gba*ls.gba;
        float lightPower = 4.*dot(energy.yz,hvLevel);
        float skyLight = energy.x;
        float outdoor = smoothstep(.19,.54,skyLight);
        float shadeGain = 1.-hvShade*(1.-outdoor);
        // 由烘焙可见性控制暗角，减少室内常量底光对弱光区域的冲淡。
        vec3 lamps = lampColor * (lightPower * 1.88 + .26*sqrt(lightPower));
        vec3 soft = diffuseTint * daylight * (${directions ? '.038*ao + skyLight*8.35/(1.+7.6*skyLight)' :
          '.14*ao + skyLight*7./(1.+8.6*skyLight)'});
        ${HV.perf.studio ? `
          vec4 bleed = (texture2D(hvChroma,vUv2)*255.-128.)/56.;
          if (hvSunTint.r>0.) {
            vec4 incoming = texture2D(hvBounceMap,vUv2);
            incoming.a = 1.-incoming.a;
            float wallBounce = 2.*dot(incoming*incoming,hvSun);
            soft += hvSunTint*wallBounce*mix(3.6,1.,outdoor);
          }
          soft *= hvBleed(bleed.rg*.96);
          lamps *= hvBleed(bleed.ba*.86);
          ${directions ? `
          // 小尺度法线只对已烘焙的几何照度做相对修正，避免再乘一次余弦。
          soft *= hvDayDir.w;
          lamps *= hvLampDir.w;
          #ifdef USE_NORMALMAP
            vec3 relief = normal-geometryNormal;
            soft *= clamp(1.+1.65*dot(relief,hvDayDir.xyz),.56,1.42);
            lamps *= clamp(1.+1.57*dot(relief,hvLampDir.xyz),.52,1.48);
          #endif
          #ifdef STANDARD
            // 面灯与窗口给木作、石材和织物补宽高光。入射方向的长度会抑制分散光的高光。
            vec3 rv = reflect(-geometry.viewDir,normal);
            vec2 gloss = max(vec2(0.),vec2(dot(rv,hvDayDir.xyz),dot(rv,hvLampDir.xyz)));
            float spread = .052+.58*material.roughness*material.roughness;
            vec2 lobe = spread/(1.-gloss+spread);
            lobe *= lobe;
            reflectedLight.indirectSpecular += material.specularColor*(.46*ao/(spread+.08))*
              (soft*shadeGain*lobe.x+lamps*lobe.y);
          #endif
          ` : ''}
        ` : `
          vec3 tint = vec3(.2+.1*hvBounce.x,1.,.2+.1*hvBounce.y);
          soft += hvSunTint * (skyLight * min(hvBounce.z,1.3));
          soft *= mix(vec3(1.),tint,.56);
        `}
        soft *= shadeGain;
        irradiance = PI * (soft + lamps) * (.36+.64*sqrt(ao));
      `);
    shader.fragmentShader = `
      ${HV.perf.studio ? `
        uniform vec4 hvSun;
        uniform sampler2D hvBounceMap,hvChroma;
        // 反射色只影响色度。回路功率、时刻和遮阳仍在每帧单独计算。
        vec3 hvBleed(vec2 rb) {
          return 1.+vec3(rb.x,-dot(rb,vec2(.22,.08))/.7,rb.y);
        }
      ` : ''}
      uniform float daylight;
      uniform float hvShade;
      uniform int hvLive;
      uniform vec3 diffuseTint, lampColor, hvSunTint;
      varying vec2 hvLevel;
      ${directions ? 'varying vec4 hvDayDir, hvLampDir;' : 'varying vec3 hvBounce;'}
    ` + shader.fragmentShader
      .replace('#include <lights_fragment_begin>',begin)
      .replace('#include <lights_fragment_maps>',maps)
      .replace('#include <aomap_fragment>',`
        #include <aomap_fragment>
        reflectedLight.indirectSpecular *= ao * (.3+.7*smoothstep(.0,.4,skyLight+lightPower));
      `);
    if (HV.perf.studio) receivePeople(shader);
    filterSun(shader);
  }

  // 一块楼板可能跨多个房间。按水平跨度分回路，块内再布置间接光采样点。
  // 烘焙器与浏览器共用同一划分，实际剖切和日照查询仍使用原板件。
  function panels(o) {
    const source = o.geometry, p = source.attributes.position;
    if (p.count !== 24) return source;
    const point = i => new T.Vector3().fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld);
    const faces = [];
    for (let k = 0; k < 24; k += 4) {
      const pt = point(k);
      const count = j => {
        const d = point(j).sub(pt);
        const horizontal = Math.hypot(d.x,d.z);
        const zones = horizontal > 3.8 ? Math.ceil(horizontal / 2.35) : 1;
        const step = d.length()/zones;
        const samples = step > 1.35 ? Math.ceil(step / .85) : 1;
        return [zones,samples];
      };
      faces.push([...count(k+1),...count(k+2)]);
    }
    if (faces.every(([u,s,v,t]) => u*v*s*t === 1)) return source;
    const g = new T.BufferGeometry(), indices = [], out = { position:[], normal:[], uv:[] };
    function corner(i,u,v) {
      for (const key in out) {
        const {array,itemSize} = source.attributes[key];
        for (let j = 0; j < itemSize; j++) {
          const a = i*itemSize+j;
          const start = array[a]*(1-u) + array[a+itemSize]*u;
          const end = array[a+2*itemSize]*(1-u) + array[a+3*itemSize]*u;
          out[key].push(start*(1-v)+end*v);
        }
      }
    }
    faces.forEach(([nx,s,ny,t],i) => {
      for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
        const j = out.position.length / 3;
        for (let v = 0; v <= t; v++) for (let u = 0; u <= s; u++) {
          corner(i*4,(x+u/s)/nx,(y+v/t)/ny);
          if (u===s || v===t) continue;
          const a = j+v*(s+1)+u, b = a+s+1;
          indices.push(a,b,a+1,b,b+1,a+1);
        }
      }
    });
    for (const key in out) g.setAttribute(key,new T.Float32BufferAttribute(out[key],source.attributes[key].itemSize));
    g.setIndex(indices);
    return g;
  }

  function decode(bytes) {
    return new Uint16Array(Uint8Array.from(atob(bytes), c => c.charCodeAt(0)).buffer);
  }

  // UV 岛的接缝需要共享位置、不同光照坐标。保留索引供静态合批和拾取使用。
  function unwrap(geometry, seams, n) {
    const g = geometry.clone();
    if (!seams) return g;
    const copies = [], words = decode(seams);
    const base = g.attributes.position.count;
    for (let i = 0; i < words.length;) {
      const stop = i + words[i++] + 1;
      const id = base + copies.length;
      copies.push(words[i++]);
      while (i < stop) g.index.setX(words[i++], id);
    }
    for (const key in g.attributes) {
      const a = g.attributes[key];
      const dest = new T.BufferAttribute(new a.array.constructor(n * a.itemSize), a.itemSize, a.normalized);
      dest.array.set(a.array);
      copies.forEach((id, j) => dest.copyAt(base+j, a, id));
      g.setAttribute(key,dest);
    }
    return g;
  }

  async function readAtlas(url:string,name:string) {
    // Alpha 也是光照数据，不能让浏览器先用它乘 RGB。
    const blob = await (await fetch(url)).blob();
    const { renderer } = HV.app;
    const size = Math.min(renderer.capabilities.maxTextureSize,data.size);
    const atlas = new T.Texture();
    atlas.name = name;
    atlas.minFilter = T.LinearFilter;
    atlas.generateMipmaps = false;
    // 6144² RGBA 每张解码后占 144 MiB。上传完只保留 PNG，设备恢复时按需重建。
    async function upload() {
      const image = await createImageBitmap(blob, {
        imageOrientation:'flipY', premultiplyAlpha:'none', colorSpaceConversion:'none',
        resizeWidth:size, resizeHeight:size
      });
      atlas.image = image;
      atlas.needsUpdate = true;
      renderer.initTexture(atlas);
      image.close();
      atlas.image = null;
    }
    await upload();
    renderer.domElement.addEventListener('webglcontextrestored',upload);
    return atlas;
  }

  // file:// 下通过经典脚本读取，仅超精细档加载两张附加图。
  async function sunlight(primary) {
    const script = document.createElement('script');
    script.src = HV.assets.bounce;
    await new Promise<void>((resolve,reject) => {
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('太阳反弹光图集加载失败'));
      document.head.appendChild(script);
    });
    // 下载脚本和主图解码可以并行，三张大图依次上传，降低启动峰值。
    await primary;
    bounce.value = await readAtlas(window.HVBounce.sun,'住宅 · 四向太阳反弹光');
    chroma.value = await readAtlas(window.HVBounce.chroma,'住宅 · 自然光与室内灯反射色');
  }

  async function bind(house) {
    indoorLeaves(house.root);
    const primary = readAtlas(data.image,'住宅 · 遮挡 / 天光 / 双路室内灯');
    const [atlas] = await Promise.all([primary, loadProbes(house), HV.perf.studio && sunlight(primary)]);
    if (HV.perf.studio) {
      paths();
      facade(house.root);
    }
    const materials = new Map(), fabric = new Map(), rugs = new Map(), folds = new Map(), grid = new Set(data.grid);
    house.root.traverse(o => {
      if (!o.isMesh) return;
      const name = o.userData.name;
      const bytes = data.uv[name];
      if (!bytes) return;
      const packed = decode(bytes), n = packed.length / 5;
      const uv = new T.BufferAttribute(new Float32Array(n * 2), 2);
      const rooms = new T.BufferAttribute(new Float32Array(n), 1);
      const transfer = new T.BufferAttribute(new Uint8Array(n * 4), 4, true);
      const raw = new Uint8Array(packed.buffer);
      const field = directional() && window.HVBounce.directions[name];
      if (field) transfer.array.set(Uint8Array.from(atob(field), c => c.charCodeAt(0)));
      for (let i = 0; i < n; i++) {
        uv.setXY(i, packed[i*5]/65535, packed[i*5+1]/65535);
        const id = packed[i*5+2];
        rooms.setX(i, field ? (id & 255)+256*64+32768*64 : id);
        if (!field) transfer.array.set(raw.subarray(i*10+6,i*10+10), i*4);
      }
      const source = grid.has(name) ? panels(o) : o.geometry;
      o.geometry = unwrap(source, data.seams[name], n);
      o.geometry.setAttribute('uv2', uv);
      o.geometry.setAttribute('roomLamp', rooms);
      o.geometry.setAttribute('sunTransfer', transfer);
      if (name === 'mesh_5570') {
        o.material = o.material.clone();
        o.material.userData.deck = true;
      }
      surfaceUV(o);
      const paved = HV.perf.studio && o.material.name==='pave_WEB';
      if (paved) pavingUV(o);
      if (HV.perf.studio && o.material.name.startsWith('book_')) bookUV(o);
      const padded = HV.perf.studio && refine(o);
      const cloth = HV.perf.studio && bedding(o);
      roundEdges(o);
      if (field) bendLight(o);
      else o.geometry.deleteAttribute('bakedNormal');
      const rug = HV.perf.studio && rugUV(o);
      const variants = padded ? fabric : cloth ? folds : rug ? rugs : materials;
      if (!variants.has(o.material)) {
        const m = o.material.clone();
        finish(m);
        if (cloth) quilt(m);
        else if (HV.perf.studio) printFinish(m,rug);
        if (paved) paving(m,true);
        if (m.isMeshLambertMaterial) m.emissive.set(0);
        const matte = m.roughness >= .6 && m.metalness < .1;
        if (matte && m.isMeshPhysicalMaterial) m.clearcoat = m.sheen = 0;
        m.lightMap = atlas;
        m.onBeforeCompile = shader => {
          shade(shader);
          if (paved) damp(shader);
          else shadeFinish(shader,m);
          if (padded) seams(shader);
          // 墙体、织物保留直射高光和织纹，粗糙表面无需再查室内环境镜面项。
          if (matte) shader.fragmentShader = shader.fragmentShader.replace(
            '#include <lights_fragment_end>', 'RE_IndirectDiffuse( irradiance, geometry, material, reflectedLight );');
        };
        m.customProgramCacheKey = () => paved ? 'HV_Stairs' : padded ? 'HV_Cushion' : cloth ? 'HV_Duvet' : matte ? 'HV_Matte' : 'HV_Transport';
        polish(m);
        variants.set(o.material, m);
      }
      o.material = variants.get(o.material);
      state.bound++;
    });
    if (state.bound !== Object.keys(data.uv).length) throw Error('光照图节点与住宅版本不一致');
  }

  // 固定灯池保证切换房间时不重编译着色器。r147 仍会为零强度灯计算整套 BRDF，
  // 在展开循环内用每次绘制一致的灯色跳过它，夜间也不再采样太阳阴影。
  function skipDarkLights() {
    const chunks = T.ShaderChunk;
    for (const light of ['pointLight', 'directionalLight']) {
      const start = light + ' = ' + light + 's[ i ];';
      const end = 'RE_Direct( directLight, geometry, material, reflectedLight );';
      const source = chunks.lights_fragment_begin;
      const from = source.indexOf(start), to = source.indexOf(end, from);
      if (from < 0 || to < 0) continue;
      const a = from + start.length, b = to + end.length;
      chunks.lights_fragment_begin = source.slice(0, a) +
        '\nif (any(notEqual(' + light + '.color, vec3(0.0)))) {\n' +
        source.slice(a, b) + '\n}\n' + source.slice(b);
    }
  }

  // 可开启的门不能烘进墙面。由门扇实时位置和法线计算筒灯照度，沿用门廊回路。
  function lightDoors() {
    const copies = new Map();
    for (const { hinge } of HV.house.doors) hinge.traverse(o => {
      if (!o.isMesh || !o.material.name.startsWith('wood')) return;
      if (!copies.has(o.material)) {
        const m = o.material.clone();
        finish(m);
        m.onBeforeCompile = shader => {
          shadeFinish(shader,m);
          filterSun(shader);
          shader.uniforms.hvPorch = porch;
          shader.vertexShader = 'varying vec3 doorPoint;\n'+shader.vertexShader.replace(
            '#include <worldpos_vertex>', '#include <worldpos_vertex>\n doorPoint=(modelMatrix*vec4(transformed,1.)).xyz;');
          shader.fragmentShader = `
            varying vec3 doorPoint;
            uniform float hvPorch;
            float downlight(vec3 source, vec3 n) {
              vec3 d = source - doorPoint;
              float r2 = dot(d,d);
              return max(dot(n,d),0.)*max(d.y,0.) / ((.12+r2)*(.32+r2));
            }
          ` + shader.fragmentShader.replace('#include <output_fragment>',`
            vec3 n = inverseTransformDirection(normal,viewMatrix);
            float pool = downlight(vec3(-1.05,2.74,4.28),n) + downlight(vec3(0.,2.74,4.28),n)
              + downlight(vec3(1.05,2.74,4.28),n) + downlight(vec3(-6.6,2.26,3.95),n);
            outgoingLight += vec3(1.,.68,.4)*diffuseColor.rgb*hvPorch*(.09+pool*1.58);
            #include <output_fragment>
          `);
        };
        m.customProgramCacheKey = () => 'HV_Door';
        copies.set(o.material,m);
      }
      o.material = copies.get(o.material);
    });
  }

  function init() {
    if (HV.perf.studio) state.projector = peopleShadow();
    skipDarkLights();
    lightDoors();
    const app = HV.app;
    for (let i = 0; i < HV.quality.lights; i++) {
      const light = new T.PointLight(0xffffff, 0);
      light.name = 'local_' + i;
      app.scene.add(light);
      pool.push(light);
    }
    // 原始灯具保留位置和亮度作为控制量，渲染器只处理灯池。
    HV.house.lamps.forEach(l => {
      l.light.visible = false;
      l.accents = [];
      l.world = l.light.getWorldPosition(new T.Vector3());
      l.world.y -= .19;
    });
    // GLB 里台灯和落地灯的发光材质原先常亮，交给最近的室内灯具控制。
    const center = new T.Vector3();
    HV.house.root.traverse(o => {
      if (!o.isMesh || !/^lamp_(bulb|shade)_/.test(o.material.name)) return;
      new T.Box3().setFromObject(o).getCenter(center);
      const lamp = HV.house.lamps.reduce((a, b) =>
        a.world.distanceToSquared(center) < b.world.distanceToSquared(center) ? a : b);
      o.material = o.material.clone();
      if (HV.perf.studio && o.material.name.startsWith('lamp_shade')) {
        o.material.map = o.material.emissiveMap = shadeCloth();
      }
      lamp.accents.push(o.material);
    });
    app.fire.light.visible = false;
    const seen = new Set();
    app.scene.traverse(o => {
      const m = o.material;
      if (!m || !m.isMeshStandardMaterial || seen.has(m)) return;
      seen.add(m);
      reflections.push([m,m.envMapIntensity]);
    });
  }

  const neutral = new T.Color(0xf3f6ff);
  function update(day) {
    const { sun, hemi, ambient } = HV.app;
    sun.color.lerp(warm, .105);
    hemi.intensity *= .65;
    ambient.intensity *= .82 - .35 * day;
    diffuseTint.value.setHex(0x9fbde8).lerp(neutral,day).lerp(hemi.color,.16);
    sky.value = .155 + .845 * day;
    if (HV.perf.studio) {
      sky.value += .092*(1-day);
      hemi.intensity *= 1+.52*(1-day);
      ambient.intensity *= 1+.24*(1-day);
    }
    const dir = sun.position.clone().normalize(), basis = solar.value;
    const high = T.MathUtils.smoothstep(dir.y,.52,.95);
    const side = Math.max(.001,Math.abs(dir.x)+Math.max(0,dir.z));
    basis.set(Math.max(dir.x,0),Math.max(dir.z,0),Math.max(-dir.x,0),0).multiplyScalar((1-high)/side);
    basis.w = high;
    sunTint.value.copy(sun.color).multiplyScalar(sun.intensity*1.1);
    for (const [m, strength] of reflections) {
      m.envMapIntensity = strength * (.035 + .29 * day);
    }
  }

  function frame() {
    const { camera, fire, renderer } = HV.app;
    const { x,y,z } = camera.position;
    const edge = Math.max(Math.abs(x)-6,Math.abs(z)-4.5,y-7);
    const inside = 1 - T.MathUtils.smoothstep(edge,-.55,1.3);
    const twilight = 1 - HV.app.skyUniforms.daylight.value;
    renderer.toneMappingExposure = .75 + inside*.5 + twilight*.13;
    if (HV.perf.studio) renderer.toneMappingExposure += .066*inside*(1-twilight) + .29*twilight*(1-inside);
    porch.value = HV.house.porchLights.some(l => l.visible) ? Math.max(0,1 - (1-twilight)/.23) : 0;
    shades.value = .61 * HV.themes.comfort.blinds[0].k;
    // 全屋调色开关共用一个色温，局部实时灯和烘焙层必须同色。
    lampColor.value.copy(HV.house.lamps[0].light.color);
    let used = 0;
    function assign(light, pos, k) {
      if (used === pool.length) return;
      const target = pool[used++];
      target.color.copy(light.color);
      target.intensity = light.intensity * k;
      target.position.copy(pos);
      target.distance = light.distance;
      target.decay = light.decay;
    }
    if (fire.light.intensity > 0) assign(fire.light, fire.light.position, 1);
    const emergency = HV.themes.safety.emLight;
    if (emergency && emergency.visible) assign(emergency, emergency.position, 1);

    live.value = used;
    candidates.length = 0;
    const pos = camera.position;
    const nearby = Math.abs(pos.x) < 9 && Math.abs(pos.z) < 8 && pos.y < 9;
    HV.house.lamps.forEach((l, i) => {
      const k = l.light.intensity / l.base;
      levels.value[i] = !HV.layers.f2 && l.world.y > 4 ? 0 : k;
      for (const m of l.accents) {
        m.emissive.copy(lampColor.value);
        m.emissiveIntensity = levels.value[i] * (HV.perf.studio ? (m.name.startsWith('lamp_bulb') ? 3.4 : 1.55) : 1);
      }
      if (!nearby || k < .01 || !l.group.visible || !l.group.parent.visible || HV.inspector.clipped(l.world)) return;
      const d2 = pos.distanceToSquared(l.world);
      if (d2 > 54) return;
      l.score = l.light.intensity / (1 + d2) * (l.chosen ? 1.18 : 1);
      l.chosen = false;
      candidates.push(l);
    });
    setProbes(sky.value,inside,levels.value,shades.value);
    candidates.sort((a, b) => b.score - a.score);
    state.projector?.update(candidates);
    for (const l of candidates) {
      if (used === pool.length) break;
      l.chosen = true;
      assign(l.light, l.world, .55 * Math.min(1, (54 - pos.distanceToSquared(l.world)) / 15));
    }
    state.active = used;
    while (used < pool.length) pool[used++].intensity = 0;
  }
})();
