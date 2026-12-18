/* 画质预算、独立帧时间统计与阴影缓存。以 CSS 视口计算渲染尺寸，界面保持原分辨率。 */
(function () {
  const T = THREE, HV = window.HV;
  const presets = {
    low:      { name: '流畅', pixels: 1280 * 720,  shadow: 1024, lights: 1, detail: 0 },
    balanced: { name: '均衡', pixels: 1600 * 900,  shadow: 2048, lights: 2, detail: 1 },
    high:     { name: '高画质', pixels: 1920 * 1080, shadow: 2048, lights: 4, detail: 2 },
    ultra:    { name: '极致', pixels: 2560 * 1440, shadow: 4096, lights: 6, detail: 3 },
    studio:   { name: '超精细', pixels: 3840 * 2160, shadow: 5120, lights: 6, detail: 3 }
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

  // 查询结果异步到达，未可读时留到后续帧。每五帧最多采一次，不等待 GPU。
  function gpuClock(gl:WebGL2RenderingContext) {
    const ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
    if (!ext) return;
    const query=gl.createQuery();
    let pending=false, active=false, frame=0;
    const times:number[]=[];
    return {
      begin() {
        if (pending && gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE)) {
          times.push(gl.getQueryParameter(query,gl.QUERY_RESULT)/1e6);
          pending=false;
        }
        if (++frame%5 || pending) return;
        gl.beginQuery(ext.TIME_ELAPSED_EXT,query);
        active=true;
      },
      end() {
        if (!active) return;
        gl.endQuery(ext.TIME_ELAPSED_EXT);
        active=false;
        pending=true;
      },
      read() {
        const batch=times.splice(0);
        if (gl.getParameter(ext.GPU_DISJOINT_EXT) || batch.length<3) return 0;
        batch.sort((a,b)=>a-b);
        return batch[Math.floor(batch.length*.75)];
      }
    };
  }
  let timer: ReturnType<typeof gpuClock>;

  const perf = HV.perf = {
    mode, studio: false, fastRTX: false, gpuMs: 0, gpuWindow: 0, aa: '', configure, resize, frame, render, prepare, moving: false, scale: 1,
    revision: 0, shadowPasses: 0, shadowSize: 0, depth: { value: null }, sunRadius: { value: new T.Vector2() }, invalidate, calls: 0, triangles: 0, fps: 0, p95: 0
  };
  let q, renderer, post, ratio = 0, lastMove = -1000;
  let pending = true, lastShadow = -1000, last = 0, elapsed = 0, frames = [];
  let over = 0, under = 0, retryAt = 0;
  document.addEventListener('visibilitychange', () => { last = 0; });
  const position = new T.Vector3(), orientation = new T.Quaternion();
  let fov = 0;

  function configure(canvas, createStudio) {
    const msaa = mode === 'high' || mode === 'ultra';
    renderer = new T.WebGLRenderer({ canvas, antialias: msaa, stencil: true, powerPreference: 'high-performance' });
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '';
    // 较新的集显也可能只报 UHD Graphics。给它均衡档和 FXAA，保留按帧时间降采样。
    const auto = /\bHD Graphics|UHD Graphics 6\d{2}\b|SwiftShader|llvmpipe|Microsoft Basic Render/i.test(gpu) ? 'low' :
      /RTX|RX [67]\d{3}|Apple M[2-9]/i.test(gpu) ? 'high' : 'balanced';
    // 4070 Laptop 和同级以上的 RTX 可以自动尝试超精细。手动选择始终优先。
    const rtx = /\bRTX\s+[45]0[789]0\b/i.test(gpu);
    if (mode === 'studio' || (mode === 'auto' && rtx)) {
      post = createStudio(renderer);
      perf.studio = !!post;
      if (mode === 'studio' && !post) menu.value = perf.mode = 'ultra';
    }
    perf.fastRTX = perf.studio && rtx;
    q = perf.studio ? presets.studio : presets[mode === 'auto' ? auto : perf.mode];
    if (perf.fastRTX && adaptive) {
      timer = gpuClock(gl);
      if (renderer.capabilities.maxTextureSize>=6144) q = {...q,shadow:6144};
    }
    HV.quality = q;
    document.body.dataset.quality = q.detail;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.type = q.detail === 0 ? T.PCFShadowMap : T.PCFSoftShadowMap;
    if (!post && q.detail && !gl.getContextAttributes().antialias) post = makeFXAA();
    perf.aa = perf.studio || gl.getContextAttributes().antialias ? 'MSAA' : post ? 'FXAA' : '关闭';
    perf.shadowSize = q.shadow;
    resize();
    return renderer;
  }

  function resize() {
    const cap = Math.sqrt(q.pixels / (innerWidth * innerHeight));
    // 仅流畅档在移动时主动降采样。均衡及以上档位只根据实测负载调整。
    const motion = adaptive && perf.moving && q.detail === 0 ? .82 : 1;
    const next = Math.min(cap, Math.min(devicePixelRatio || 1, cap) * perf.scale * motion);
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
    const ultra = q.detail === 3;
    perf.gpuMs = timer?.read() || 0;
    if (perf.gpuMs) perf.gpuWindow++;
    // 在 60 Hz 下，帧间隔无法区分只画了 6 ms 和已经画了 16 ms。
    // 升档时留约 5 ms 给动态投影和页面合成，CPU 忙时尽量保留画布精度。
    const slow = perf.fastRTX ? (perf.gpuMs>15.8 ||
      ((median>20 || perf.p95>28) && (!perf.gpuMs || perf.gpuMs>11))) :
      perf.studio && perf.scale <= 1 ? median > 34 || perf.p95 > 54 :
      ultra ? median > 22 || perf.p95 > 36 : median > target * 1.12;
    over = slow ? over + 1 : 0;
    under = median < target * .86 && (!ultra || perf.p95 < 22) &&
      (!timer || (perf.gpuMs > 0 && perf.gpuMs < 11)) ? under + 1 : 0;
    // 高精度缓冲重分配较贵。连续四个快窗口才升一级，两次慢窗口降一级并冷却。
    if (adaptive && perf.studio) {
      // 1080p 视口最快可到 2 倍线性采样，实际总像素始终受 4K 上限约束。
      const steps = [.75,.875,1,1.125,1.25,1.5,1.75,2];
      const i = steps.indexOf(perf.scale);
      const cap = Math.sqrt(q.pixels/(innerWidth*innerHeight))/(devicePixelRatio || 1);
      if (over >= 2 && i > 0) {
        perf.scale = steps[i-1];
        retryAt = now + 12000;
        over = 0;
        resize();
      } else if (under >= 4 && now >= retryAt && steps[i+1] <= Math.max(1,cap)) {
        perf.scale = steps[i+1];
        under = 0;
        resize();
      }
    } else if (adaptive && ultra) {
      const cap = Math.sqrt(q.pixels / (innerWidth * innerHeight)) / (devicePixelRatio || 1);
      const boost = cap >= 1.25 ? 1.25 : cap >= 1.1 ? 1.1 : 1;
      if (over >= 2 && perf.scale > 1) {
        perf.scale = 1;
        retryAt = now + 10000;
        resize();
      } else if (under >= 4 && now >= retryAt && perf.scale < boost) {
        perf.scale = Math.min(boost, perf.scale === 1 ? 1.1 : 1.25);
        under = 0;
        resize();
      }
    } else if (adaptive && (over >= 2 || under >= 3)) {
      const step = over >= 2 ? -0.1 : 0.05;
      const min = [0.65, 0.7, 0.8][q.detail];
      perf.scale = Math.max(min, Math.min(1, +(perf.scale + step).toFixed(2)));
      over = under = 0;
      resize();
    }
    if (!box.hidden) {
      const c = renderer.domElement;
      box.textContent = [
        (mode === 'auto' ? '自动 · ' : '') + q.name + '    抗锯齿 ' + perf.aa + (perf.studio ? ' 4× · HDR' : ''),
        ...(perf.gpuMs ? ['GPU 抽样 P75 ' + perf.gpuMs.toFixed(1) + ' ms'] : []),
        '实测 ' + perf.fps.toFixed(1) + ' FPS    P95 ' + perf.p95.toFixed(1) + ' ms',
        '画布 ' + c.width + ' × ' + c.height + (perf.moving ? '  移动中' : ''),
        '绘制 ' + perf.calls + ' 次    阴影 ' + perf.shadowSize + '² · ' + perf.shadowPasses + ' 次',
        '动态灯 ' + HV.lighting.active + ' / ' + q.lights + '    烘焙 ' + HV.lighting.bound + ' 件',
        '树木 近 / 中 / 远    ' + (HV.treeCounts || []).join(' / '),
        ...(perf.studio ? ['反射 ' + ['探针','镜面','池水','地板','窗玻璃','前庭积水'][HV.planar.type] +
          (HV.planar.size ? ' ' + HV.planar.size + '²' : '') + ' · 累计更新 ' + HV.planar.count + ' 次'] : []),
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
    perf.revision++;
    const now = performance.now();
    if (now - changedAt > 230) burst = 0;
    if (now - changedAt > 5) burst++;
    changedAt = now;
    pending = true;
  }

  function shadowBudget(now: number) {
    const rapid = adaptive && burst > 2 && now - changedAt < 230;
    const size = rapid ? (perf.studio ? 3072 : [1024, 1024, 1536, 2048][q.detail]) : q.shadow;
    if (size === perf.shadowSize) return;
    const shadow = HV.app.sun.shadow;
    if (shadow.map) targets.set(perf.shadowSize, shadow.map);
    shadow.map = targets.get(size) || null;
    shadow.mapSize.set(size, size);
    perf.shadowSize = size;
    pending = true;
    lastShadow = -1000;
  }

  // 庭院地坪、主体和地下设备分别投影，避免把整片草坪都按屋顶高度计算。
  // 光源及其目标均为场景直接子节点，视锥与观察相机无关。
  const volumes = [
    new T.Box3(new T.Vector3(-15.5, -1.6, -8.2), new T.Vector3(15.6, 1.2, 17.35)),
    new T.Box3(new T.Vector3(-7.1, -.6, -5.5), new T.Vector3(7.1, 9.5, 6.5)),
    new T.Box3(new T.Vector3(7.5, -2.6, 1.5), new T.Vector3(12, 2, 6))
  ];
  const coverage = new T.Box3(), projected = new T.Box3(), crown = new T.Sphere();
  function fitShadow(sun: import('three').DirectionalLight) {
    const shadow = sun.shadow, cam = shadow.camera;
    cam.position.copy(sun.position);
    cam.lookAt(sun.target.position);
    cam.updateMatrixWorld();
    const view = cam.matrixWorldInverse;
    coverage.makeEmpty();
    for (const volume of volumes) coverage.union(projected.copy(volume).applyMatrix4(view));
    for (const tree of HV.trees) {
      crown.copy(tree.lod.sphere).applyMatrix4(tree.matrixWorld);
      crown.center.applyMatrix4(view);
      coverage.union(crown.getBoundingBox(projected));
    }
    // 留出滤波边缘，将场景原点对齐纹素。法线与深度偏移都按当前世界空间纹素尺寸换算。
    const { min, max } = coverage.expandByScalar(.6);
    const dx = (max.x - min.x) / shadow.mapSize.x, dy = (max.y - min.y) / shadow.mapSize.y;
    cam.left = Math.round(min.x / dx) * dx;
    cam.bottom = Math.round(min.y / dy) * dy;
    cam.right = cam.left + dx * shadow.mapSize.x;
    cam.top = cam.bottom + dy * shadow.mapSize.y;
    cam.near = -max.z;
    cam.far = -min.z;
    cam.updateProjectionMatrix();
    // 太阳半角约 0.266°。把归一化深度差换成阴影图中两个方向的半影半径。
    perf.sunRadius.value.set(1/dx,1/dy).multiplyScalar(.00465*(cam.far-cam.near));
    const texel = Math.max(dx, dy);
    shadow.normalBias = .9 * texel;
    shadow.bias = -.35 * texel / (cam.far - cam.near);
  }

  function depthTarget(shadow: import('three').DirectionalLightShadow) {
    if (!renderer.capabilities.isWebGL2) return;
    if (!shadow.map) {
      const size = shadow.mapSize.x;
      const depth = new T.DepthTexture(size,size,T.UnsignedIntType);
      depth.minFilter = depth.magFilter = T.LinearFilter;
      // r147 的 DepthTexture 尚无 compareFunction。上传回调执行时纹理仍绑定在当前单元上。
      depth.onUpdate = () => {
        const gl = renderer.getContext();
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL);
      };
      shadow.map = new T.WebGLRenderTarget(size,size,{
        depthTexture:depth, minFilter:T.NearestFilter, magFilter:T.NearestFilter
      });
    }
    perf.depth.value = shadow.map.depthTexture;
  }

  let night = false;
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
    timer?.begin();
    const sun = HV.app.sun;
    const dark = sun.intensity === 0;
    // 入夜后只保留一次完整贴图。日出时即使夜间有连续动画也立即按完整精度重绘。
    if (dark && night) return;
    if (night !== dark) {
      night = dark;
      burst = 0;
      lastShadow = -1000;
      pending = true;
    }
    shadowBudget(now);
    // 动画中限制刷新频率，停止后仍会消费最后一次失效请求。
    if (pending && now - lastShadow >= [100, 83, 67, 50][q.detail]) {
      fitShadow(sun);
      depthTarget(sun.shadow);
      renderer.shadowMap.needsUpdate = true;
      lastShadow = now;
      pending = false;
      perf.shadowPasses++;
    }
  }

  async function prepare(scene, camera) {
    // 编译真实场景，使首张深度图就使用完整的光源布局。compile 会遍历隐藏的
    // 室内陈设和演示设备，相同材质与网格类型仍然共用一个程序。
    depthTarget(HV.app.sun.shadow);
    const gl = renderer.getContext(), ext = gl.getExtension('KHR_parallel_shader_compile');
    const pending = [];
    renderer.debug.batch = { pending, clipMaterials:HV.inspector.clipMaterials };
    if (post) renderer.setRenderTarget(post.target);
    renderer.compile(scene, camera);
    if (post) renderer.setRenderTarget(null);
    renderer.debug.batch = null;
    const count = pending.length, bar = document.getElementById('loadBar');
    while (pending.length) {
      for (let i=pending.length-1; i>=0; i--) {
        const { program,check } = pending[i];
        if (ext && !gl.getProgramParameter(program,ext.COMPLETION_STATUS_KHR)) continue;
        check();
        pending.splice(i,1);
      }
      bar.style.width = 90 - Math.round(40*pending.length/count) + '%';
      if (pending.length) await new Promise(requestAnimationFrame);
    }
    // 投影材质在 r147 的阴影通道内按需生成。加载层关闭前实际走一次剖面，
    // 首次正常帧会重新投影整栋住宅，后续只在需要时更新。
    HV.inspector.slice('y',1.6);
    fitShadow(HV.app.sun);
    renderer.shadowMap.needsUpdate = true;
    perf.shadowPasses++;
    render(scene,camera);
    HV.inspector.slice(null);
  }

  function render(scene, camera, reflected = 0) {
    // r147 在每次 render 前清空计数。分别取出反射、主画面和屏幕四边形的绘制量。
    const extra = reflected ? renderer.info.render.triangles : 0;
    if (post) renderer.setRenderTarget(perf.studio ? post.begin(camera) : post.target);
    renderer.render(scene, camera);
    perf.calls = reflected + renderer.info.render.calls;
    perf.triangles = extra + renderer.info.render.triangles;
    if (perf.studio) {
      const passes = post.finish(camera);
      perf.calls += passes;
      perf.triangles += 2*passes;
    } else if (post) {
      renderer.setRenderTarget(null);
      renderer.render(post.scene, post.camera);
      perf.calls++;
      perf.triangles += 2;
    }
    timer?.end();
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
