/* 测量 Edge 前台回调间隔。只在同一设备、分辨率和机位下做相对比较。 */
const path = require('path');
const { pathToFileURL } = require('url');
const { openPage } = require('./browser');
const { ROOT } = require('./project');

async function benchmark() {
  const { browser, page, errs } = await openPage(1366, 768);
  const entry = pathToFileURL(path.join(ROOT, 'index.html')).href;
  try {
    const modes = process.argv.slice(2).filter(arg => !arg.startsWith('--'));
    const fixed = process.argv.includes('--fixed');
    for (const quality of modes.length ? modes : ['auto']) {
      await page.goto(entry + '?quality=' + quality + (fixed ? '&adaptive=0' : ''));
      await page.evaluate(() => HV.ready);
      await page.waitForSelector('#loading', { state: 'hidden' });
      const stats = await page.evaluate(async () => {
        const { renderer, controls, scene } = HV.app;
        const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
        const next = () => new Promise(resolve => requestAnimationFrame(() => resolve(performance.now())));
        const report = {};
        for (const moving of [false, true]) {
          controls.autoRotate = moving;
          for (let i = 0; i < 9; i++) await next();
          const frames = [];
          let calls = 0, start = await next(), last = start;
          while ((frames.length < 35 && last - start < 3500) || frames.length < 9) {
            const now = await next();
            calls += HV.perf ? HV.perf.calls : renderer.info.render.calls;
            frames.push(now - last);
            last = now;
          }
          frames.sort((a, b) => a - b);
          let lights = 0;
          scene.traverseVisible(o => { if (o.isPointLight && o.layers.test(HV.app.camera.layers)) lights++; });
          report[moving ? 'orbit' : 'overview'] = {
            n: frames.length, fps: +(1000 * frames.length / (last - start)).toFixed(1),
            medianMs: +frames[frames.length >> 1].toFixed(1),
            p95Ms: +frames[Math.floor(frames.length * 0.95)].toFixed(1),
            calls: Math.round(calls / frames.length), lights,
            pixels: [gl.drawingBufferWidth, gl.drawingBufferHeight]
          };
        }
        return { gpu: info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL), ...report };
      });
      console.log(quality, fixed ? '固定比例' : '自适应', JSON.stringify(stats));
      if (errs.length) throw Error(errs.join('\n'));
    }
  } finally { await browser.close(); }
}
benchmark().catch(e => { console.error(e); process.exitCode = 1; });
