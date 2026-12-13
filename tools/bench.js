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
      const data = await page.evaluate(demo => HV.benchmark.measure(demo), demo);
      console.log(JSON.stringify(data));
      if (errs.length) throw Error(errs.join('\n'));
      const folder = path.join(ROOT, 'export');
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(path.join(folder, 'bench-' + (demo ? 'demo' : 'sample') + '.json'), JSON.stringify(data, null, 2));
      if (demo && (!data.report.full || Object.keys(data.report).length !== 9 || data.report.full.fps < 25)) {
        throw Error('连续八段未完整跑完或平均帧率低于课程下限');
      }
    }
  } finally { await browser.close(); }
}
benchmark().catch(e => { console.error(e); process.exitCode = 1; });
