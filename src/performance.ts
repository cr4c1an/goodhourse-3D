/* 画质预算、独立帧时间统计与阴影缓存。以 CSS 视口计算渲染尺寸，界面保持原分辨率。 */
(function () {
  const T = THREE, HV = window.HV;
  const presets = {
    low:      { name: '流畅', pixels: 1280 * 720,  shadow: 1024, lights: 1, detail: 0 },
    balanced: { name: '均衡', pixels: 1600 * 900,  shadow: 2048, lights: 2, detail: 1 },
    high:     { name: '高画质', pixels: 1920 * 1080, shadow: 2048, lights: 4, detail: 2 },
    ultra:    { name: '极致', pixels: 2560 * 1440, shadow: 4096, lights: 6, detail: 3 }
  };
  const query = new URLSearchParams(location.search);
  const adaptive = query.get('adaptive') !== '0';
  const selected = query.get('quality') === 'preview' ? 'low' : query.get('quality');
  const mode = Object.hasOwn(presets, selected) ? selected : 'auto';
  const box = document.getElementById('perf');
  const menu = document.getElementById('quality') as HTMLSelectElement;
  menu.value = mode;
  menu.onchange = function () {
    const url = new URL(location.href);
    url.searchParams.set('quality', menu.value);
    if (box.hidden) url.searchParams.delete('stats');
    else url.searchParams.set('stats', '1');
    location.href = url.href;
  };
  function toggle() { box.hidden = !box.hidden; }
  box.hidden = !query.has('stats');
  document.getElementById('fps').onclick = toggle;
  window.addEventListener('keydown', e => {
    if (e.code === 'KeyP' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat) toggle();
  });

  const perf = HV.perf = {
    mode, aa: '', configure, resize, frame, render, prepare, moving: false, scale: 1,
    shadowPasses: 0, shadowSize: 0, invalidate, calls: 0, fps: 0, p95: 0
  };
  let q, renderer, post, ratio = 0, lastMove = -1000;
  let pending = true, lastShadow = -1000, last = 0, elapsed = 0, frames = [];
  let over = 0, under = 0;
  document.addEventListener('visibilitychange', () => { last = 0; });
  const position = new T.Vector3(), orientation = new T.Quaternion();
  let fov = 0;

  function configure(canvas) {
    const msaa = mode === 'high' || mode === 'ultra';
    renderer = new T.WebGLRenderer({ canvas, antialias: msaa, stencil: true, powerPreference: 'high-performance' });
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '';
    const auto = /UHD|HD Graphics|SwiftShader|llvmpipe/i.test(gpu) ? 'low' :
      /RTX|RX [67]\d{3}/i.test(gpu) ? 'high' : 'balanced';
    q = HV.quality = presets[mode === 'auto' ? auto : mode];
    document.body.dataset.quality = q.detail;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.type = q.detail === 0 ? T.PCFShadowMap : T.PCFSoftShadowMap;
    if (q.detail && !gl.getContextAttributes().antialias) post = makeFXAA();
    perf.aa = post ? 'FXAA' : gl.getContextAttributes().antialias ? 'MSAA' : '关闭';
    perf.shadowSize = q.shadow;
    resize();
    return renderer;
  }

  function resize() {
    const cap = Math.sqrt(q.pixels / (innerWidth * innerHeight));
    const motion = adaptive && perf.moving ? [0.82, 0.84, 0.9, 1][q.detail] : 1;
    const next = Math.min(devicePixelRatio || 1, cap) * perf.scale * motion;
    if (ratio === next && renderer.domElement.width === Math.floor(innerWidth * next) &&
        renderer.domElement.height === Math.floor(innerHeight * next)) return;
    ratio = next;
    renderer.setDrawingBufferSize(innerWidth, innerHeight, next);
    if (post) post.resize(renderer.domElement.width, renderer.domElement.height);
  }

  // 用真实帧间隔调整分辨率，不读取模拟时间步长或页面原有 FPS 数字。
  function sample(now) {
    const dt = last ? now - last : 0;
    last = now;
    if (document.hidden || !dt) { elapsed = 0; frames = []; return; }
    frames.push(dt);
    elapsed += dt;
    if (elapsed < 800) return;
    frames.sort((a, b) => a - b);
    perf.fps = 1000 * frames.length / elapsed;
    perf.p95 = frames[Math.floor(.95 * frames.length)];
    const target = q.detail === 0 ? 33 : 23;
    const median = frames[frames.length >> 1];
    over = median > target * 1.12 ? over + 1 : 0;
    under = median < target * .86 ? under + 1 : 0;
    if (adaptive && q.detail !== 3 && (over >= 2 || under >= 3)) {
      const step = over >= 2 ? -0.1 : 0.05;
      const min = [0.65, 0.7, 0.8][q.detail];
      perf.scale = Math.max(min, Math.min(1, +(perf.scale + step).toFixed(2)));
      over = under = 0;
      resize();
    }
    if (!box.hidden) {
      const c = renderer.domElement;
      box.textContent = [
        (mode === 'auto' ? '自动 · ' : '') + q.name + '    抗锯齿 ' + perf.aa,
        '实测 ' + perf.fps.toFixed(1) + ' FPS    P95 ' + perf.p95.toFixed(1) + ' ms',
        '画布 ' + c.width + ' × ' + c.height + (perf.moving ? '  移动中' : ''),
        '绘制 ' + perf.calls + ' 次    阴影 ' + perf.shadowSize + '² · ' + perf.shadowPasses + ' 次',
        '动态灯 ' + HV.lighting.active + ' / ' + q.lights + '    烘焙 ' + HV.lighting.bound + ' 件',
        '树木 近 / 中 / 远    ' + (HV.treeCounts || []).join(' / '),
        '按 P 或点击 FPS 收起'
      ].join('\n');
    }
    elapsed = 0;
    frames = [];
  }

  // 只有连续的光照/遮挡变化才降低阴影分辨率。缓存两个目标，避免来回分配显存。
  const targets = new Map<number, import('three').WebGLRenderTarget>();
  let changedAt = -1000, burst = 0;
  function invalidate() {
    const now = performance.now();
    if (now - changedAt > 230) burst = 0;
    if (now - changedAt > 5) burst++;
    changedAt = now;
    pending = true;
  }

  function shadowBudget(now: number) {
    const rapid = adaptive && burst > 2 && now - changedAt < 230;
    const size = rapid ? [1024, 1024, 1536, 2048][q.detail] : q.shadow;
    if (size === perf.shadowSize) return;
    const shadow = HV.app.sun.shadow;
    if (shadow.map) targets.set(perf.shadowSize, shadow.map);
    shadow.map = targets.get(size) || null;
    shadow.mapSize.set(size, size);
    perf.shadowSize = size;
    pending = true;
    lastShadow = -1000;
  }

  function frame(camera) {
    const now = performance.now();
    if (last && (position.distanceToSquared(camera.position) > .00001 ||
        1 - Math.abs(orientation.dot(camera.quaternion)) > 1e-7 || Math.abs(camera.fov - fov) > .01)) {
      lastMove = now;
    }
    position.copy(camera.position);
    orientation.copy(camera.quaternion);
    fov = camera.fov;
    if (perf.moving !== (now - lastMove < 420)) {
      perf.moving = !perf.moving;
      resize();
    }
    sample(now);
    shadowBudget(now);
    // 动画中限制刷新频率，停止后仍会消费最后一次失效请求。
    if (pending && now - lastShadow >= [100, 83, 67, 50][q.detail]) {
      renderer.shadowMap.needsUpdate = true;
      lastShadow = now;
      pending = false;
      perf.shadowPasses++;
    }
  }

  function prepare(scene, camera, roots) {
    // r147 的 compile 遍历所有后代，仅传入需要预热的子树，并沿用主场景的灯光配置。
    const subset = new T.Scene();
    subset.fog = scene.fog;
    subset.environment = scene.environment;
    scene.traverseVisible(o => { if (o.isLight) subset.children.push(o); });
    subset.children.push(...roots);
    if (post) renderer.setRenderTarget(post.target);
    renderer.compile(subset, camera);
    if (post) renderer.setRenderTarget(null);
  }

  function render(scene, camera) {
    if (post) renderer.setRenderTarget(post.target);
    renderer.render(scene, camera);
    perf.calls = renderer.info.render.calls;
    if (post) {
      renderer.setRenderTarget(null);
      renderer.render(post.scene, post.camera);
      perf.calls++;
    }
  }

  // 只平滑亮度突变的边缘。用线性渲染目标，最终输出时只做一次 sRGB 转换。
  function makeFXAA() {
    const target = new T.WebGLRenderTarget(1, 1, { stencilBuffer: true });
    const step = new T.Vector2();
    const scene = new T.Scene(), camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const material = new T.ShaderMaterial({
      uniforms: { image: { value: target.texture }, texel: { value: step } },
      toneMapped: false, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 p; void main(){ p = uv; gl_Position = vec4(position.xy,0.,1.); }',
      fragmentShader: `
        varying vec2 p;
        uniform sampler2D image;
        uniform vec2 texel;
        float lum(vec3 rgb){ return dot(rgb, vec3(.299,.587,.114)); }
        vec3 resolve(){
          vec3 c = texture2D(image, p).rgb;
          vec2 h = texel * .65;
          float a = lum(texture2D(image,p - h).rgb);
          float b = lum(texture2D(image,p + vec2(h.x,-h.y)).rgb);
          float d = lum(texture2D(image,p + vec2(-h.x,h.y)).rgb);
          float e = lum(texture2D(image,p + h).rgb);
          float lo = min(lum(c),min(min(a,b),min(d,e)));
          float hi = max(lum(c),max(max(a,b),max(d,e)));
          if (hi-lo < max(.032,hi*.135)) return c;
          vec2 v = vec2(d+e-a-b,a+d-b-e);
          vec2 dir = texel * clamp(v / (min(abs(v.x),abs(v.y)) + .04), -6., 6.);
          vec3 m = .5 * (texture2D(image,p-dir/6.).rgb + texture2D(image,p+dir/6.).rgb);
          vec3 n = .5 * m + .25 * (texture2D(image,p-dir*.5).rgb + texture2D(image,p+dir*.5).rgb);
          return lum(n) < lo || lum(n) > hi ? m : n;
        }
        void main(){
          gl_FragColor = vec4(resolve(), 1.);
          #include <encodings_fragment>
        }`
    });
    scene.add(new T.Mesh(new T.PlaneGeometry(2, 2), material));
    return { scene, camera, target, resize(w, h) { target.setSize(w, h); step.set(1 / w, 1 / h); } };
  }
})();
