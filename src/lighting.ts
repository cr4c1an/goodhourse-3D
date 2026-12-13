/* 静态建筑采样 Cycles 光照，室内动态灯和演练灯共用固定的实时灯池。 */
(function () {
  const T = THREE, HV = window.HV;
  const data = window.HVLightmap;
  const sky = { value: 1 };
  const diffuseTint = { value: new T.Color() };
  const lampColor = { value: new T.Color(0xffe8c8) };
  const levels = { value: new Float32Array(data.lamps.length) };
  const pool = [], candidates = [], reflections = [];
  const warm = new T.Color(0xffe8c8);
  const state = { sky, levels, lampColor, pool, bound: 0, active: 0, bind, init, update, frame };
  HV.lighting = state;

  // RGB 分别存平方根编码的 AO、天空漫反射和室内灯光。保留实时太阳与高光。
  function shade(shader) {
    shader.uniforms.daylight = sky;
    shader.uniforms.diffuseTint = diffuseTint;
    shader.uniforms.lampLevels = levels;
    shader.uniforms.lampColor = lampColor;
    shader.vertexShader = 'attribute float roomLamp; uniform float lampLevels[' + data.lamps.length + ']; varying float powerK;\n' +
      shader.vertexShader.replace('#include <uv2_vertex>',
        '#include <uv2_vertex>\n powerK = lampLevels[int(roomLamp + 0.5)];');
    const maps = T.ShaderChunk.lights_fragment_maps.replace(
      'irradiance += lightMapIrradiance;',
      `vec3 baked = lightMapIrradiance * lightMapIrradiance;
       irradiance += diffuseTint * (daylight * (.17 + 1.57 * baked.g));
       irradiance += lampColor * (powerK * 12. * baked.b);`);
    shader.fragmentShader = 'uniform float daylight; uniform vec3 diffuseTint; uniform vec3 lampColor; varying float powerK;\n' +
      shader.fragmentShader.replace('#include <lights_fragment_maps>', maps)
        .replace('#include <aomap_fragment>',
          '#include <aomap_fragment>\n reflectedLight.indirectDiffuse *= .58 + .42 * baked.r;');
  }

  async function bind(house) {
    const atlas = await new T.TextureLoader().loadAsync(data.image);
    atlas.name = 'Cycles · AO / Sky / Lamps';
    atlas.minFilter = T.LinearFilter;
    atlas.generateMipmaps = false;
    const materials = new Map();
    house.root.traverse(o => {
      if (!o.isMesh) return;
      const bytes = data.uv[o.userData.name];
      if (!bytes) return;
      const packed = new Uint16Array(Uint8Array.from(atob(bytes), c => c.charCodeAt(0)).buffer);
      const n = o.geometry.attributes.position.count;
      if (n * 3 !== packed.length) throw Error('光照图与模型不匹配 ' + o.name);
      const uv = new T.BufferAttribute(new Float32Array(n * 2), 2);
      const rooms = new T.BufferAttribute(new Float32Array(n), 1);
      for (let i = 0; i < n; i++) {
        uv.setXY(i, packed[i * 3] / 65535, packed[i * 3 + 1] / 65535);
        rooms.setX(i, packed[i * 3 + 2]);
      }
      // 相同几何的不同实例有独立图集坐标，不能改写共享缓冲。
      o.geometry = o.geometry.clone();
      o.geometry.setAttribute('uv2', uv);
      o.geometry.setAttribute('roomLamp', rooms);
      if (!materials.has(o.material)) {
        const m = o.material.clone();
        // 外墙的浅色底图叠加天空漫反射后容易过曝，保留石材分缝与抹灰纹理。
        if (/^stone_WEB/.test(m.name)) m.color.multiplyScalar(.58);
        if (/^stucco/.test(m.name)) m.color.multiplyScalar(.7);
        m.lightMap = atlas;
        m.onBeforeCompile = shade;
        m.customProgramCacheKey = () => 'HV_Cycles';
        materials.set(o.material, m);
      }
      o.material = materials.get(o.material);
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

  function init() {
    skipDarkLights();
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
      lamp.accents.push(o.material);
    });
    app.fire.light.visible = false;
    const seen = new Set();
    app.scene.traverse(o => {
      const m = o.material;
      if (!m || !m.isMeshStandardMaterial || seen.has(m)) return;
      seen.add(m);
      reflections.push([m, m.envMapIntensity]);
    });
  }

  const neutral = new T.Color(0xf3f6ff);
  function update(day) {
    const { sun, hemi, ambient, renderer } = HV.app;
    sun.color.lerp(warm, .11);
    hemi.intensity *= .94 - .21 * day;
    ambient.intensity *= 1 - .48 * day;
    renderer.toneMappingExposure = .87;
    diffuseTint.value.copy(neutral).lerp(hemi.color, .22);
    sky.value = .065 + .935 * day;
    for (const [m, strength] of reflections) {
      m.envMapIntensity = strength * (.07 + .54 * day);
    }
  }

  function frame() {
    const { camera, fire } = HV.app;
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

    candidates.length = 0;
    const pos = camera.position;
    const nearby = Math.abs(pos.x) < 9 && Math.abs(pos.z) < 8 && pos.y < 9;
    HV.house.lamps.forEach((l, i) => {
      const k = l.light.intensity / l.base;
      levels.value[i] = !HV.layers.f2 && l.world.y > 4 ? 0 : k;
      for (const m of l.accents) {
        m.emissive.copy(lampColor.value);
        m.emissiveIntensity = levels.value[i];
      }
      if (!nearby || k < .01 || !l.group.visible || !l.group.parent.visible || HV.inspector.clipped(l.world)) return;
      const d2 = pos.distanceToSquared(l.world);
      if (d2 > 54) return;
      l.score = l.light.intensity / (1 + d2) * (l.chosen ? 1.18 : 1);
      l.chosen = false;
      candidates.push(l);
    });
    candidates.sort((a, b) => b.score - a.score);
    for (const l of candidates) {
      if (used === pool.length) break;
      l.chosen = true;
      assign(l.light, l.world, .55 * Math.min(1, (54 - pos.distanceToSquared(l.world)) / 15));
    }
    state.active = used;
    while (used < pool.length) pool[used++].intensity = 0;
  }
})();
