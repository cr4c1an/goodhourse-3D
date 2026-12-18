// 离线演示机和命令行共用同一个测量入口。仿真时间有步长上限，测量使用真实回调间隔。
const el = (id: string) => document.getElementById(id);
type Segment = {
  frames: number[], calls: number, minWidth: number, maxWidth: number,
  gpuWindows: number[]
};

function summarize({ frames, calls, minWidth, maxWidth, gpuWindows }: Segment) {
  frames.sort((a,b) => a-b);
  const n = frames.length, elapsed = frames.reduce((a,b) => a+b, 0);
  return {
    n, seconds: +(elapsed / 1000).toFixed(2), fps: +(1000*n/elapsed).toFixed(2),
    medianMs: +frames[n >> 1].toFixed(2), p95Ms: +frames[Math.floor(n*.95)].toFixed(2),
    slow40ms: frames.filter(dt => dt > 40).length, maxMs: +frames[n-1].toFixed(2),
    calls: Math.round(calls/n), minWidth, maxWidth,
    ...(gpuWindows.length ? { gpuP75Ms:gpuWindows } : {})
  };
}

export async function measure(demo = true) {
  const { renderer, controls } = HV.app;
  const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
  const next = () => new Promise<number>(resolve => requestAnimationFrame(() => resolve(performance.now())));
  const segments = new Map<string, Segment>();
  const view = [innerWidth,innerHeight];
  let gpuWindow = HV.perf.gpuWindow;
  function record(key: string, ms: number) {
    const s = segments.get(key) || { frames: [], calls: 0, minWidth: Infinity, maxWidth: 0, gpuWindows: [] };
    if (gpuWindow!==HV.perf.gpuWindow) s.gpuWindows.push(+HV.perf.gpuMs.toFixed(2));
    s.frames.push(ms);
    s.calls += HV.perf.calls;
    s.minWidth = Math.min(s.minWidth, gl.drawingBufferWidth);
    s.maxWidth = Math.max(s.maxWidth, gl.drawingBufferWidth);
    segments.set(key, s);
  }
  if (demo) {
    const start = performance.now();
    let last = start, interrupted = false;
    const interrupt = () => { interrupted = true; };
    document.addEventListener('visibilitychange', interrupt);
    try {
      HV.guide.load('access', true);
      while (!HV.guide.frozen) {
        const now = await next();
        if (interrupted || view[0] !== innerWidth || view[1] !== innerHeight) throw Error('窗口或标签页发生变化，请保持前台再测');
        if (now - start > 360000) throw Error('导览超时');
        if (HV.guide.interrupted) throw Error('自测已取消，可继续操作');
        if (el('errbox').textContent) throw Error('演示出现错误');
        record(HV.guide.id, now - last);
        record('full', now - last);
        gpuWindow = HV.perf.gpuWindow;
        last = now;
      }
      if (!HV.guide.finished || segments.size !== HV.guide.scenes.length + 1) throw Error('自测已中断，需连续播完八段');
    } finally {
      document.removeEventListener('visibilitychange', interrupt);
    }
  } else {
    for (const name of ['overview','orbit','daylight']) {
      controls.autoRotate = name === 'orbit';
      if (name === 'daylight') {
        HV.ui.setTheme('comfort');
        HV.sim.seek(8);
        HV.themes.comfort.playing = true;
      }
      for (let i = 0; i < 10; i++) await next();
      const start = await next();
      let last = start;
      for (let n = 0; n < 10 || (n < 60 && last - start < 4000); n++) {
        const now = await next();
        record(name, now - last);
        gpuWindow = HV.perf.gpuWindow;
        last = now;
      }
    }
  }
  const report: Record<string, ReturnType<typeof summarize>> = {};
  for (const [key, data] of segments) report[key] = summarize(data);
  return { view, demo, quality: HV.perf.mode, preset: HV.quality.name, aa: HV.perf.aa,
    fixed: new URLSearchParams(location.search).get('adaptive') === '0', devicePixelRatio,
    gpu: info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL), rtxBudget: HV.perf.fastRTX,
    lighting: { backend:window.HVLightmap.backend, atlas:window.HVLightmap.size, bounces:window.HVLightmap.passes },
    report };
}

export function benchmark() {
  const button = el('demoBench') as HTMLButtonElement;
  const dialog = el('benchReport') as HTMLDialogElement;
  const body = el('benchRows');
  let result: Awaited<ReturnType<typeof measure>>;
  el('benchClose').onclick = () => dialog.close();
  el('benchSave').onclick = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(result, null, 2)], {type: 'application/json'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'house-bench-' + result.quality + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  button.onclick = async () => {
    button.disabled = true;
    HV.guide.exit();
    document.body.classList.add('testing');
    try {
      result = await measure();
      HV.guide.exit();
      const f = result.report.full;
      el('benchInfo').textContent = result.preset + ' · ' + result.view.join(' × ') + ' · 画布宽度 ' +
        f.minWidth + '–' + f.maxWidth + ' px · ' + (result.gpu || '显卡信息不可用');
      el('benchSummary').textContent = f.fps.toFixed(2) + ' FPS · ' + f.n + ' 帧 · ' + f.seconds + ' 秒';
      body.replaceChildren();
      for (const scene of [...HV.guide.scenes, { id: 'full', title: '整轮' }]) {
        const s = result.report[scene.id];
        const row = document.createElement('tr');
        for (const v of [scene.title,s.fps.toFixed(2),s.p95Ms.toFixed(1),s.slow40ms,s.maxMs.toFixed(1)]) {
          const cell = document.createElement('td');
          cell.textContent = String(v);
          row.appendChild(cell);
        }
        body.appendChild(row);
      }
      dialog.showModal();
    } catch (error) {
      if (!HV.guide.interrupted) HV.guide.exit();
      HV.ui.toast(error.message);
    } finally {
      button.disabled = false;
      document.body.classList.remove('testing');
    }
  };
  return { measure };
}
