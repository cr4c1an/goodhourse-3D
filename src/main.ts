import { smartHome } from './smart-home';
import { inspector } from './inspector';
import { tour } from './tour';
import { shell } from './section';
import { photovoltaic } from './photovoltaic';
import { pump } from './service';

/* ============================================================
   main.ts  —  场景、相机、光照、交互
   ============================================================ */
export function start() {
  const T = THREE;
  const HV = (window.HV = window.HV || {});

  const canvas = document.getElementById('scene');
  const renderer = HV.perf.configure(canvas);
  renderer.outputEncoding = T.sRGBEncoding;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;

  const scene = new T.Scene();
  scene.fog = new T.FogExp2(0xcfdae4, 0.009);

  const camera = new T.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 400);
  camera.position.set(19.4, 12.2, 22.6);

  const controls = new T.OrbitControls(camera, canvas);
  controls.target.set(1.6, 3.0, 0.1);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.minDistance = 3;
  controls.maxDistance = 60;
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.autoRotateSpeed = 0.5;
  // 远景提高深度精度，回到室内仍可贴近构件观察。
  controls.addEventListener('change', function () {
    const near = T.MathUtils.clamp((camera.position.length() - 14) * .022, .1, .8);
    if (camera.near === near) return;
    camera.near = near;
    camera.updateProjectionMatrix();
  });
  controls.update();

  /* ---------------- 环境反射 ---------------- */
  (function env() {
    const pmrem = new T.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const re = new THREE.RoomEnvironment();
    const envMap = pmrem.fromScene(re, 0.04).texture;
    scene.environment = envMap;
    pmrem.dispose();
  })();

  /* ---------------- 天空 ---------------- */
  const skyUniforms = {
    topColor: { value: new T.Color(0x4d90cf) },
    midColor: { value: new T.Color(0xbfd8ea) },
    botColor: { value: new T.Color(0xe8eef2) },
    sunDir: { value: new T.Vector3(0.3, 0.8, 0.5) },
    sunColor: { value: new T.Color(0xfff2d8) },
    sunPower: { value: 1.0 }
  };
  const sky = new T.Mesh(
    new T.SphereGeometry(180, 32, 20),
    new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false, uniforms: skyUniforms,
      vertexShader: [
        'varying vec3 vDir;',
        'void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 topColor; uniform vec3 midColor; uniform vec3 botColor;',
        'uniform vec3 sunDir; uniform vec3 sunColor; uniform float sunPower;',
        'varying vec3 vDir;',
        'void main(){',
        '  float h = clamp(vDir.y, -0.2, 1.0);',
        '  vec3 col = mix(botColor, midColor, smoothstep(-0.02, 0.28, h));',
        '  col = mix(col, topColor, smoothstep(0.25, 0.95, h));',
        '  float d = max(dot(normalize(vDir), normalize(sunDir)), 0.0);',
        '  col += sunColor * pow(d, 26.0) * 0.55 * sunPower;',
        '  col += sunColor * pow(d, 4.0) * 0.10 * sunPower;',
        '  col = clamp(col, 0.0, 1.0);',
        '  gl_FragColor = vec4(col, 1.0);',
        '  #include <encodings_fragment>',
        '}'
      ].join('\n')
    })
  );
  sky.frustumCulled = false;
  scene.add(sky);

  // 星空
  const starGeo = new T.BufferGeometry();
  (function () {
    const n = 700, p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const v = new T.Vector3(Math.random() * 2 - 1, Math.random() * 1.2, Math.random() * 2 - 1).normalize().multiplyScalar(150);
      p[i * 3] = v.x; p[i * 3 + 1] = Math.abs(v.y) + 12; p[i * 3 + 2] = v.z;
    }
    starGeo.setAttribute('position', new T.BufferAttribute(p, 3));
  })();
  const stars = new T.Points(starGeo, new T.PointsMaterial({ color: 0xdce8ff, size: 0.9, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false }));
  stars.frustumCulled = false;
  scene.add(stars);

  /* ---------------- 光照 ---------------- */
  const sun = new T.DirectionalLight(0xfff2dc, 3.0);
  sun.position.set(18, 26, 20);
  sun.castShadow = true;
  const resolution = HV.quality.shadow;
  sun.shadow.mapSize.set(resolution, resolution);
  Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 110 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.00016;
  sun.shadow.normalBias = [0.035, 0.021, 0.021, 0.012][HV.quality.detail];
  scene.add(sun);
  scene.add(sun.target);

  const hemi = new T.HemisphereLight(0xd9e7f2, 0x5b5347, 0.30);
  scene.add(hemi);
  const ambient = new T.AmbientLight(0xffffff, 0.05);
  scene.add(ambient);

  /* ---------------- 模型 ---------------- */
  // 单一模型来源：models/house_optimized.glb（Blender 精修版）+ models/house_meta.json
  // 门窗 / 构件 / 灯具的语义由 src/model-glb.js 按语义表重建，
  // 返回结构与原 src/house.js 的 buildHouse() 完全一致。
  const house = HV.buildGLBHouse(scene);
  HV.house = house;

  /* ---------------- 人物 ---------------- */
  const people = [];

  /* ---------------- 特效 ---------------- */
  const fire = HV.fxSys.Fire(scene);
  const rain = HV.fxSys.Rain(scene, { count: 800, w: 17, d: 15, h: 9, x: 0, z: 0, y: -0.5 });
  const airflow = HV.fxSys.Airflow(scene);
  const flows = HV.fxSys.FlowLines(scene);
  const evac = HV.fxSys.EvacRoute(scene);

  /* ---------------- 标签系统 ---------------- */
  const labelLayer = document.getElementById('labels');
  const labels = [];
  function addLabel(text, pos, cls, key) {
    const el = document.createElement('div');
    el.className = 'lbl ' + (cls || '');
    el.innerHTML = (cls && cls.indexOf('room') < 0 ? '<i></i>' : '') + '<span>' + text + '</span>';
    labelLayer.appendChild(el);
    const o = { el: el, pos: pos.clone ? pos.clone() : new T.Vector3(pos[0], pos[1], pos[2]), key: key, on: true };
    labels.push(o);
    return o;
  }
  const _v = new T.Vector3();
  function updateLabels() {
    const w = window.innerWidth, h = window.innerHeight;
    for (let i = 0; i < labels.length; i++) {
      const L = labels[i];
      const show = L.on && !HV.inspector.clipped(L.pos) && (!L.check || L.check()) && _v.copy(L.pos).project(camera).z <= 1;
      if (L.shown !== show) {
        L.shown = show;
        L.el.style.opacity = show ? 1 : 0;
      }
      if (!show) continue;
      const x = Math.round((_v.x * .5 + .5) * w * 2) / 2;
      const y = Math.round((.5 - _v.y * .5) * h * 2) / 2;
      if (x === L.x && y === L.y) continue;
      L.x = x; L.y = y;
      L.el.style.transform = 'translate(-50%,-50%) translate(' + x + 'px,' + y + 'px)';
    }
  }

  /* ---------------- 选择 / 悬停 ---------------- */
  const ray = new T.Raycaster();
  ray.layers.enable(1);
  const mouse = new T.Vector2();
  const targets = [];
  let hovered = null, pendingMove = null;

  // 使用原构件做拾取。剖切掉的整层、场地、粒子和接触阴影不进入候选集。
  HV.pickAt = function (x, y) {
    ray.setFromCamera(mouse.set(x, y), camera);
    targets.length = 0;
    house.root.traverseVisible(function (o) {
      if (o.isMesh && o.userData.comp) targets.push(o);
    });
    const hit = ray.intersectObjects(targets, false).find(h => !HV.inspector?.clipped(h.point));
    return hit && { obj: hit.object, data: hit.object.userData.comp, point: hit.point };
  };
  function pick(ev) {
    const r = canvas.getBoundingClientRect();
    return HV.pickAt((ev.clientX - r.left) / r.width * 2 - 1, 1 - (ev.clientY - r.top) / r.height * 2);
  }
  function clearHover() {
    hovered = pendingMove = null;
    HV.ui.hideTip();
    canvas.style.cursor = 'grab';
  }
  function updateHover(e) {
    pendingMove = null;
    const hit = pick(e);
    if (!hit) return clearHover();
    canvas.style.cursor = 'pointer';
    if (hovered === hit.obj) HV.ui.moveTip(e.clientX, e.clientY);
    else HV.ui.showTip(hit.data.name, e.clientX, e.clientY);
    hovered = hit.obj;
  }
  canvas.addEventListener('pointerleave', clearHover);
  canvas.addEventListener('pointermove', function (e) {
    if (!e.buttons) pendingMove = e;
  });
  canvas.addEventListener('pointerdown', function () { clearHover(); canvas.style.cursor = 'grabbing'; });
  canvas.addEventListener('pointerup', function () { canvas.style.cursor = hovered ? 'pointer' : 'grab'; });
  let downXY = null;
  canvas.addEventListener('pointerdown', function (e) { downXY = [e.clientX, e.clientY]; });
  canvas.addEventListener('click', function (e) {
    if (downXY && (Math.abs(e.clientX - downXY[0]) > 5 || Math.abs(e.clientY - downXY[1]) > 5)) return;
    const hit = pick(e);
    if (hit) {
      if (hit.data.callButton) HV.themes.call(hit.data);
      else if (hit.data.onPress) hit.data.onPress();
      else HV.select(hit.obj, hit.data);
    } else {
      HV.select(null);
    }
  });

  /* ---------------- 相机动画 ---------------- */
  let camTween = null;
  HV.flyTo = function (pos, target, dur, fov, complete) {
    HV.walk.exit();
    camTween = {
      complete, t: 0, dur: dur || 1.15,
      p0: camera.position.clone(), p1: new T.Vector3().fromArray(pos),
      t0: controls.target.clone(), t1: new T.Vector3().fromArray(target),
      f0: camera.fov, f1: fov || 38
    };
  };
  const easeIO = function (x) { return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };

  // 室外 + 室内机位（室内机位与 docs/renders/furniture 的效果图同机位对应）
  HV.CAMS = {
    overview: { p: [19.4, 12.2, 22.6], t: [1.6, 3.0, 0.1], fov: 37 },
    front: { p: [0.5, 6.2, 28], t: [0, 3.7, 0], fov: 36 },
    entry: { p: [3.6, 2.2, 12.5], t: [-0.4, 2.3, 3.4], fov: 40 },
    living: { p: [-2.30, 1.50, 3.84], t: [-5.20, 1.00, 1.60], fov: 62 },
    f2: { p: [13.5, 9.8, 16.5], t: [0.2, 4.4, 0.4], fov: 38 },
    top: { p: [0.01, 34, 13], t: [0, 0, 0.4], fov: 34 },
    garden: { p: [-15, 3.4, 15], t: [-2, 3, 2], fov: 42 },
    drill: { p: [13.5, 10.8, 17], t: [0.6, 2.8, -0.8], fov: 42 },
    // ---- 室内 ----
    dining: { p: [-1.42, 1.52, -0.42], t: [-4.45, 0.98, -3.35], fov: 64 },
    kitchen: { p: [2.95, 1.50, -1.78], t: [4.72, 1.16, -4.30], fov: 70 },
    bed1: { p: [2.87, 1.50, 4.16], t: [5.12, 0.98, 2.18], fov: 68 },
    bath1: { p: [2.84, 1.50, -.83], t: [5.28, 1.06, 0.28], fov: 74 },
    study: { p: [-2.70, 5.12, -0.28], t: [-4.95, 4.66, -3.30], fov: 66 },
    master: { p: [1.98, 5.12, 2.62], t: [5.15, 4.58, 1.05], fov: 68 },
    bath2: { p: [2.78, 5.18, -0.98], t: [4.95, 4.52, -3.60], fov: 80 },
    terrace: { p: [2.05, 5.46, 3.06], t: [4.30, 4.45, 3.90], fov: 82 }
  };
  HV.goCam = function (name) {
    const c = HV.CAMS[name];
    if (c) HV.flyTo(c.p, c.t, 1.15, c.fov);
  };

  /* ---------------- 剖切 / 图层 ---------------- */
  HV.layers = { roof: true, f2: true, cut: false, labels: true };
  HV.applyLayers = function () {
    HV.perf.invalidate();
    const L = HV.layers;
    clearHover();
    house.groups.gRoof.visible = L.roof && L.f2 && !L.cut;
    house.groups.g2.visible = L.f2;
    house.groups.gF2.visible = L.f2;
    house.groups.gFacade.visible = !L.cut;
    house.groups.gF1.visible = true;
    HV.ui.clearHiddenSelection();
    labelLayer.style.display = L.labels ? 'block' : 'none';
  };

  /* ---------------- 循环 ---------------- */
  const clock = new T.Clock();
  let fpsAcc = 0, fpsN = 0;
  const fpsEl = document.getElementById('fps');

  let hudTime = 0;
  // 渲染独立于场景推进，回归可通过同一个入口以固定步长重放。
  HV.advance = function (dt: number) {
    HV.guide.tick(dt);
    if (HV.guide.frozen) return;
    HV.inspector.access.frame(dt);
    HV.spatial.update(dt);
    HV.themes.update(dt);
    HV.residents.update(dt);
    HV.hub.update(dt);

    fire.update(dt);
    rain.update(dt);
    airflow.update(dt);
    flows.update(dt);
    evac.update(dt);

    hudTime += dt;
    if (hudTime >= .15) {
      hudTime = 0;
      HV.inspector.update();
      HV.pump.update();
      document.getElementById('clock').textContent = HV.ui.fmtHour(HV.sim.state.hour);
    }
  };

  function tick() {
    requestAnimationFrame(tick);
    const dt = Math.min(clock.getDelta(), 0.05);

    if (camTween) {
      camTween.t += dt;
      const k = easeIO(Math.min(1, camTween.t / camTween.dur));
      camera.position.lerpVectors(camTween.p0, camTween.p1, k);
      controls.target.lerpVectors(camTween.t0, camTween.t1, k);
      camera.fov = camTween.f0 + (camTween.f1 - camTween.f0) * k;
      camera.updateProjectionMatrix();
      if (k >= 1) {
        const done = camTween.complete;
        camTween = null;
        done?.();
      }
    }

    HV.walk.update(dt);
    controls.update();

    HV.advance(dt);
    for (const p of people) HV.updateFeet(p);
    HV.lighting.frame();
    camera.updateMatrixWorld();
    updateLabels();

    HV.perf.frame(camera);
    HV.batches.update(camera);
    HV.updateTrees(camera);
    HV.perf.render(scene, camera);
    if (pendingMove) updateHover(pendingMove);

    fpsAcc += dt; fpsN++;
    if (fpsAcc > 0.6) {
      if (fpsEl) fpsEl.textContent = Math.round(fpsN / fpsAcc) + ' FPS';
      fpsAcc = 0; fpsN = 0;
    }
  }

  window.addEventListener('resize', function () {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    HV.perf.resize();
  });

  /* ---------------- 导出 ---------------- */
  HV.app = {
    scene: scene, camera: camera, renderer: renderer, controls: controls,
    sun: sun, hemi: hemi, ambient: ambient, sky: sky, skyUniforms: skyUniforms,
    stars: stars, people: people, fire: fire, rain: rain, airflow: airflow,
    flows: flows, evac: evac, addLabel: addLabel, labels: labels
  };

  /* ---------------- 启动 ---------------- */
  // 住宅和场地并行载入。只在模型、材质与主题都准备好后才开始交互。
  const loading = document.getElementById('loading');
  document.getElementById('loadBar').style.width = '30%';
  const bake = new URLSearchParams(location.search).has('bake');
  HV.ready = Promise.all([house.ready, HV.loadSite(), !bake && HV.residents.load()]).then(async function ([, site]) {
    HV.site = site;
    HV.placeTrees(site);
    HV.curateHouse();
    HV.spatial.init(house);
    if (bake) return;
    HV.buildContactShadows();
    HV.residents.init();
    HV.pump = pump();
    HV.gradeMaterials(house.root);
    HV.gradeMaterials(site);
    site.traverse(o => { o.matrixAutoUpdate = false; });
    scene.matrixAutoUpdate = false;
    await HV.lighting.bind(house);
    HV.lighting.init();
    const building = shell();
    HV.pv = photovoltaic(building);
    HV.themes.init();
    HV.hub = smartHome();
    HV.batches = HV.batchHouse(house);
    HV.walk = HV.createWalk(function () { camTween = null; clearHover(); });
    HV.ui.init();
    HV.inspector = inspector(building);
    HV.guide = tour();
    HV.applyLayers();
    tick();
    // 地下剖面平时完全不可见，装载时先编译透明水体等材质。
    const { underground, sprinkler } = HV.themes.green;
    HV.perf.prepare(scene, camera, [underground.pit, underground.tank, sprinkler, rain.lines]);
    document.getElementById('loadBar').style.width = '100%';
    loading.classList.add('done');
    setTimeout(function () { loading.style.display = 'none'; }, 800);
  });
  HV.ready.catch(function (error) {
    console.error(error);
    house.error = error.message;
    const box = document.getElementById('errbox');
    box.textContent = '场景加载失败：' + error.message;
    box.style.display = 'block';
    loading.querySelector('.load-sub').textContent = '请检查模型和语义表是否完整';
  });
}
