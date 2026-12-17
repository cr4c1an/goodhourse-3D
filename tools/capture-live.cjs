// 图集只重拍现有的七张实时画面。使用成品同一渲染路径，保留早期设计效果图。
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const { ROOT } = require('./project');
const { openPage } = require('./browser');

async function capture() {
  const out = path.resolve(process.argv[2] || 'export/live');
  fs.mkdirSync(out,{recursive:true});
  require('./bundle').bundle();
  const { browser,page,errs } = await openPage(1600,900);
  try {
    const url = pathToFileURL(path.join(ROOT,'index.html')).href;
    await page.goto(url+'?quality=ultra&adaptive=0');
    await page.evaluate(() => HV.ready);
    await page.waitForSelector('#loading',{state:'hidden'});
    await page.addStyleTag({content:'body *{visibility:hidden!important} #viewport,#scene{visibility:visible!important}'});
    await page.evaluate(() => { HV.app.controls.autoRotate = false; });
    async function save(name) {
      await page.waitForTimeout(550);
      await page.screenshot({path:path.join(out,name+'.jpg'),quality:95});
      if (errs.length) throw Error(errs.join('\n'));
      console.log('已拍摄',name);
    }
    for (const [key,hour] of [['overview',10],['living',10.5],['garden',17.15],['entry',18.45]]) {
      await page.evaluate(([key,hour]) => {
        HV.sim.seek(hour);
        const { p,t,fov } = HV.CAMS[key];
        HV.flyTo(p,t,.001,fov);
        for (let i=0; i<30; i++) HV.advance(.05);
      },[key,hour]);
      await save(key);
    }
    for (const [key,seconds] of [['access',3.65],['water',7.55],['lights',14.5]]) {
      await page.evaluate(([key,seconds]) => {
        HV.guide.load(key);
        for (let i=0; i<Math.round(seconds*20); i++) HV.advance(.05);
        HV.guide.frame();
        HV.guide.pause();
      },[key,seconds]);
      await save(key);
    }
  } finally { await browser.close(); }
}
capture().catch(error => { console.error(error); process.exitCode=1; });
