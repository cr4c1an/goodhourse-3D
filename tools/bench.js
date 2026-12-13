/* 只统计真实 requestAnimationFrame 间隔。--demo 记录 1080p 连续八段，包含切换开销。 */
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { openPage } = require('./browser');
const { ROOT } = require('./project');

async function benchmark() {
  const args = process.argv.slice(2), modes = args.filter(arg => !arg.startsWith('--'));
  const demo = args.includes('--demo'), fixed = args.includes('--fixed');
  const view = demo || args.includes('--1080') ? [1920,1080] : [1366,768];
  const { browser, page, errs } = await openPage(...view);
  const entry = pathToFileURL(path.join(ROOT, 'index.html')).href;
  try {
    for (const quality of modes.length ? modes : ['auto']) {
      await page.goto(entry + '?quality=' + quality + (fixed ? '&adaptive=0' : ''));
      await page.evaluate(() => HV.ready);
      await page.waitForSelector('#loading', { state: 'hidden' });
      const stats = await page.evaluate(async demo => {
        const { renderer, controls } = HV.app;
        const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
        const next = () => new Promise(resolve => requestAnimationFrame(() => resolve(performance.now())));
        const segments = new Map();
        function record(key, ms) {
          const s = segments.get(key) || { frames: [], calls: 0, minWidth: Infinity, maxWidth: 0 };
          s.frames.push(ms);
          s.calls += HV.perf.calls;
          s.minWidth = Math.min(s.minWidth, gl.drawingBufferWidth);
          s.maxWidth = Math.max(s.maxWidth, gl.drawingBufferWidth);
          segments.set(key, s);
        }
        if (demo) {
          let last = await next();
          const start = last;
          HV.guide.load('access', true);
          while (!HV.guide.frozen) {
            const now = await next();
            if (now - start > 360000) throw Error('导览超时，当前章节 ' + HV.guide.id);
            record(HV.guide.id, now - last);
            record('full', now - last);
            last = now;
            if (document.getElementById('errbox').textContent) throw Error('演示出现错误');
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
            let start = await next(), last = start;
            for (let n = 0; n < 10 || (n < 60 && last - start < 4000); n++) {
              const now = await next();
              record(name, now - last);
              last = now;
            }
          }
        }
        const report = {};
        for (const [name, { frames, calls, minWidth, maxWidth }] of segments) {
          frames.sort((a,b) => a-b);
          const n = frames.length, elapsed = frames.reduce((a,b) => a+b, 0);
          report[name] = {
            n, seconds: +(elapsed / 1000).toFixed(2), fps: +(1000*n/elapsed).toFixed(2),
            medianMs: +frames[n >> 1].toFixed(2), p95Ms: +frames[Math.floor(n*.95)].toFixed(2),
            slow40ms: frames.filter(dt => dt > 40).length, maxMs: +frames.at(-1).toFixed(2),
            calls: Math.round(calls/n), minWidth, maxWidth
          };
        }
        return { gpu: info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL), report };
      }, demo);
      const data = { quality, fixed, view, demo, ...stats };
      console.log(JSON.stringify(data));
      if (errs.length) throw Error(errs.join('\n'));
      const folder = path.join(ROOT, 'export');
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(path.join(folder, 'bench-' + (demo ? 'demo' : 'sample') + '.json'), JSON.stringify(data, null, 2));
      if (demo && (!stats.report.full || Object.keys(stats.report).length !== 9 || stats.report.full.fps < 25)) {
        throw Error('连续八段未完整跑完或平均帧率低于课程下限');
      }
    }
  } finally { await browser.close(); }
}
benchmark().catch(e => { console.error(e); process.exitCode = 1; });
