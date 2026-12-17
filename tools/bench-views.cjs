// 同一台设备上比较两个离线目录。锁定画布、时刻、相机和档位，包含正常界面绘制。
const { openPage } = require('./browser');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');

async function run() {
  const [before,after='.',report='export/views.json'] = process.argv.slice(2);
  const { page,browser,errs } = await openPage(1920,1080);
  const results = [];
  try {
    for (const [quality,width,height] of [['high',1920,1080],['ultra',1600,900]]) {
      await page.setViewportSize({width,height});
      for (const [version,root] of [['before',before],['after',after]]) {
        if (!root) continue;
        const file = pathToFileURL(path.resolve(root,'index.html')).href;
        await page.goto(file+'?adaptive=0&quality='+quality);
        await page.evaluate(() => HV.ready);
        await page.waitForSelector('#loading',{state:'hidden'});
        const info = await page.evaluate(async () => {
          const { controls,renderer } = HV.app;
          controls.autoRotate = false;
          const gl = renderer.getContext();
          const debug = gl.getExtension('WEBGL_debug_renderer_info');
          return {
            gpu:debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL),
            width:gl.drawingBufferWidth, height:gl.drawingBufferHeight,
            aa:HV.perf.aa, samples:gl.getParameter(gl.SAMPLES)
          };
        });
        assert.equal(info.width,width);
        assert.equal(info.height,height);
        const extra = quality==='high' ? ['daylight',8] : ['garden',15.9];
        for (const [camera,hour] of [['overview',14],['living',14],['entry',20],extra]) {
          const stats = await page.evaluate(async ([camera,hour]) => {
            const f = () => new Promise(resolve => requestAnimationFrame(resolve));
            const dynamic = camera==='daylight';
            const { p,t,fov } = HV.CAMS[dynamic ? 'overview' : camera];
            if (dynamic) HV.ui.setTheme('comfort');
            HV.sim.seek(hour);
            if (dynamic) HV.themes.comfort.playing = true;
            HV.flyTo(p,t,.001,fov);
            for (let j=0; j<36; j++) await f();
            const times = [], passes = HV.perf.shadowPasses;
            for (let j=0; j<=90; j++) times.push(await f());
            const deltas = times.slice(1).map((v,i) => v-times[i]).sort((a,b) => a-b);
            const { calls,triangles } = HV.app.renderer.info.render;
            const fps = 1000*deltas.length/(times[times.length-1]-times[0]);
            return { fps:+fps.toFixed(2),p95:+deltas[Math.ceil(.95*deltas.length)-1].toFixed(2),
              frames:deltas.length,calls,triangles,scale:HV.perf.scale,shadows:HV.perf.shadowPasses-passes };
          },[camera,hour]);
          assert.equal(stats.scale,1);
          if (camera==='daylight') assert.ok(stats.shadows>0,'太阳未移动');
          const row = { quality,version,camera,hour,...info,...stats };
          results.push(row);
          console.log(quality,version,camera,stats.fps,'fps',stats.p95,'ms',stats.calls,'calls');
          assert.deepEqual(errs,[]);
        }
      }
    }
    fs.mkdirSync(path.dirname(report),{recursive:true});
    fs.writeFileSync(report,JSON.stringify(results,null,2)+'\n');
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode=1; });
