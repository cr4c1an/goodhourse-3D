// 同尺寸、同机位、正常界面，按真实帧间隔比较两档。截图和诊断均放在计时之外。
const { openPage } = require('./browser');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');

const args = process.argv.slice(2);
const [studio='dist',baseline=studio] = args.filter(a=>!a.startsWith('--'));
const capture = args.includes('--capture');
const reuse = args.includes('--reuse-ultra');
const view = args.includes('--900') ? [1600,900] : [1920,1080];
const out = path.resolve('export/studio');
const pool = {p:[-12.94,.98,4.79],t:[-9.57,.27,.10],fov:61};
const mirror = {p:[4.04,1.56,-1.26],t:[4.82,1.52,1.95],fov:54};
const shots = [
  ['exterior','overview',14],['living','living',14],['pool',pool,15],['entry','entry',15],
  ['table',{p:[-3.05,1.09,2.91],t:[-5.62,-1.19,-.41],fov:48},14],
  ['shelf',{p:[-4.63,4.8,-2.39],t:[-1.4,4.54,-3.41],fov:55},13],
  ['garden',{p:[-4.21,.81,9.14],t:[-6.19,.53,5.45],fov:60},15.5],
  ['mirror',mirror,13],['roof',{"p":[0.41,10.4,7.25],"t":[-2.44,7.66,-0.14],"fov":57},14.5],
  ['dining',{"p":[-8.47,1.51,1.57],"t":[-5.21,1.59,-2.41],"fov":51},14.2],
  ['master','master',14],['window',{"p":[-5.32,5.52,-1.48],"t":[-6.065,5.475,-1.17],"fov":40},14],
  ['extinguisher',{"p":[2.49,0.514,-3.29],"t":[2.28,0.33,-4.22],"fov":44},14],
  ['hydrant',{"p":[-5.96,0.31,6.72],"t":[-6.7,0.001,5.4],"fov":44},14],
  ['night','overview',19.6],['lamp','living',19.6],
  ['carpet',{"p":[-3.16,1.79,3.98],"t":[-4.06,0.57,2.03],"fov":65},19.6],
  ['rain',{"p":[3.57,0.73,13.84],"t":[-1.47,2.57,2.73],"fov":67},19.7]
];

async function run() {
  fs.mkdirSync(out,{recursive:true});
  // 只迭代新档位时保留同机的旧版记录，节省重复采样和截图。
  const file = path.join(out,'views.json');
  const records = reuse ? JSON.parse(fs.readFileSync(file,'utf8')).slice(0,1) : [];
  if (reuse && capture) for (const [name] of shots) fs.accessSync(path.join(out,'ultra-'+name+'.jpg'));
  const {browser,page,errs} = await openPage(...view);
  await page.context().setOffline(true);
  const frame = (count=1) => page.evaluate(async n=>{
    for (let i=0;i<n;i++) await new Promise(requestAnimationFrame);
  },count);
  async function go(camera,hour) {
    await page.evaluate(([camera,hour])=>{
      const c = typeof camera==='string' ? HV.CAMS[camera] : camera;
      const {controls} = HV.app;
      controls.autoRotate = false;
      // 清掉连续环绕留下的惯性，保证截图逐像素对齐。
      controls.enableDamping = false;
      controls.update();
      controls.enableDamping = true;
      HV.sim.seek(hour);
      // v30 的环绕半径下限为 3 m。只延长视线，不改变两版的观察点或焦距。
      const p=new THREE.Vector3().fromArray(c.p), d=new THREE.Vector3().fromArray(c.t).sub(p);
      if (d.length()<controls.minDistance) d.setLength(controls.minDistance+.01);
      HV.flyTo(c.p,p.add(d).toArray(),.001,c.fov,()=>{
        // 入户和雨夜使用步行时允许的仰角。
        controls.maxPolarAngle = Math.PI*.98;
        controls.update();
      });
    },[camera,hour]);
    await frame(18);
  }
  try {
    for (const [quality,dir] of [['ultra',baseline],['studio',studio]].slice(records.length)) {
      await page.goto(pathToFileURL(path.resolve(dir,'index.html')).href+'?adaptive=0&quality='+quality);
      await page.evaluate(()=>HV.ready);
      await page.waitForSelector('#loading',{state:'hidden'});
      const info = await page.evaluate(()=>{
        const gl = HV.app.renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
        return {gpu:ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),
          mode:HV.perf.mode, size:[gl.drawingBufferWidth,gl.drawingBufferHeight], aa:HV.perf.aa,
          shadow:HV.perf.shadowSize, bounce:!!window.HVBounce, baked:HV.lighting.bound,
          samples:HVLightmap.samples, passes:HVLightmap.passes};
      });
      assert.equal(info.mode,quality,'请使用支持半浮点 4× MSAA 的 WebGL 2 设备');
      assert.equal(info.bounce,quality==='studio');
      assert.deepEqual(info.size,view);
      if (quality==='studio') {
        assert.equal(records[0].mode,'ultra');
        assert.equal(records[0].gpu,info.gpu);
        assert.deepEqual(records[0].size,info.size);
        assert.equal(info.samples,768);
        assert.equal(info.passes,5);
        assert.equal(info.shadow,5120);
        const model = await page.evaluate(()=>{
          const seals=[], pv=new Set();
          const gear=HV.house.comps.filter(c=>['hydrant','extinguisher'].includes(c.data.type));
          const bases=gear.map(({obj})=>new THREE.Box3().setFromObject(obj,true).min.y.toFixed(3)).sort();
          const equipped=gear.every(({obj,data})=>obj.children.every(o=>o.userData.comp===data));
          // 从外向内穿过圆周，24 边形的箍带和八角接头都要完整包住红色筒身。
          const cast=new THREE.Raycaster(), axis=new THREE.Vector3(), center=new THREE.Vector3();
          cast.layers.enableAll();
          function wraps(body,sleeve,y) {
            body.parent.getWorldPosition(center);
            center.y+=y;
            for (let i=0;i<96;i++) {
              const a=i*Math.PI/48+.0001;
              axis.set(Math.sin(a),0,Math.cos(a));
              cast.ray.origin.copy(center).addScaledVector(axis,.3);
              cast.ray.direction.copy(axis).negate();
              if (cast.intersectObjects([body,sleeve],false)[0]?.object!==sleeve) return false;
            }
            return true;
          }
          const find=name=>HV.house.root.getObjectByName(name);
          const covered=wraps(find('HydrantBody'),find('HydrantTrim'),.418) &&
            [2719,2725].every(n=>wraps(find('mesh_'+n),find('mesh_'+(n+2)),.5));
          let bedding=0;
          let sheets=0;
          HV.house.root.traverse(o=>{
            if (o.material?.userData?.drape && !o.userData.staticBatch) bedding++;
            if (o.name==='WindowSeal') seals.push(o);
            if (o.material?.name==='glass_WEB' && o.material.side===THREE.FrontSide) sheets++;
            if (o.material?.name==='pv_WEB' && !o.userData.staticBatch && o.material.map) pv.add(o);
          });
          return {sheets,seals:seals.length,attached:seals.every(s=>s.parent.material.name==='glass_WEB'),modules:pv.size,bases,equipped,bedding,covered};
        });
        assert.deepEqual(model,{sheets:34,seals:34,attached:true,modules:20,bases:['-0.500','0.020','0.020'],equipped:true,bedding:14,covered:true});
      }
      const results = [];
      for (const [name,camera,hour] of [...shots.slice(0,3),['sun','overview',8]]) {
        await go(camera,hour);
        if (name==='sun') {
          await page.evaluate(()=>{
            HV.ui.setTheme('comfort');
            HV.app.controls.autoRotate = true;
            HV.themes.comfort.playing = true;
          });
          await frame(18);
        }
        const stats = await page.evaluate(async ()=>{
          const perf=HV.perf, r=HV.app.renderer, gl=r.getContext();
          const frames=[], start=perf.shadowPasses, mirrors=HV.planar?.count||0;
          const tick=()=>new Promise(resolve=>requestAnimationFrame(()=>resolve(performance.now())));
          let last=await tick(), calls=0, triangles=0, overlap=0, sh=start, ref=mirrors;
          for (let i=0;i<75;i++) {
            const now=await tick();
            frames.push(now-last);
            last=now;
            if (sh!==perf.shadowPasses && ref!==HV.planar?.count && HV.planar) overlap++;
            sh=perf.shadowPasses;
            ref=HV.planar?.count||0;
            calls+=perf.calls;
            triangles+=perf.triangles || r.info.render.triangles;
          }
          const n=frames.length;
          const fps=1000*n/frames.reduce((s,t)=>s+t,0);
          frames.sort((a,b)=>a-b);
          return {frames:n, fps:+fps.toFixed(2),p95Ms:+frames[Math.ceil(.95*n)-1].toFixed(2),
            slow40ms:frames.filter(x=>x>40).length,calls:Math.round(calls/n),triangles:Math.round(triangles/n),
            shadows:perf.shadowPasses-start, overlap, type:HV.planar?.type||0, reflectionSize:HV.planar?.size||0, reflections:(HV.planar?.count||0)-mirrors,
            scale:perf.scale,error:gl.getError()};
        });
        assert.equal(stats.error,0);
        assert.equal(stats.scale,1);
        if (name==='sun') assert.ok(stats.shadows>0);
        if (quality==='studio' && name!=='sun') {
          assert.equal(stats.type,{living:3,exterior:4,pool:2}[name]);
          assert.ok(stats.reflections<stats.frames/4,'静止镜头反射刷新过多');
        }
        console.log(quality,name,stats.fps,'FPS',stats.p95Ms,'ms P95',stats.calls,'draws',stats.reflections,'reflections');
        results.push({name,hour,...stats});
      }
      records.push({...info,results});
      await page.evaluate(()=>{
        HV.themes.comfort.playing = false;
        HV.ui.setTheme('overview');
        HV.app.controls.autoRotate = false;
      });
      if (capture) {
        await page.evaluate(()=>document.body.classList.add('uncluttered'));
        await page.addStyleTag({content:'#showUI{display:none!important}'});
        for (const [name,camera,hour] of shots) {
          await go(camera,hour);
          const pose=await page.evaluate(()=>{
            const {camera}=HV.app;
            return [camera.position.toArray(),HV.pickAt(0,0)?.data?.type,camera.getWorldDirection(new THREE.Vector3()).toArray(),camera.fov];
          });
          const c=typeof camera==='string' ? await page.evaluate(id=>HV.CAMS[id],camera) : camera;
          const dir=c.t.map((v,i)=>v-c.p[i]);
          assert.ok(c.p.every((x,i)=>Math.abs(x-pose[0][i])<.001),name+' 机位偏移 '+pose[0]);
          assert.ok(dir.every((x,i)=>Math.abs(x/Math.hypot(...dir)-pose[2][i])<.00001),name+' 视线偏移');
          assert.equal(pose[3],c.fov);
          if (['extinguisher','hydrant'].includes(name)) assert.equal(pose[1],name);
          if (name==='rain') await page.evaluate(()=>HV.sim.dispatch({type:'device',patch:{rainOn:true,rainRate:24}}));
          // 调光要走完同一段渐变，快机器不应提前截到更暗的夜景。
          await page.waitForFunction(()=>HV.house.lamps.every(l=>l.target===undefined || Math.abs(l.level-l.target)<.004));
          await frame(4);
          if (quality==='studio' && name==='rain') assert.equal(await page.evaluate(()=>HV.planar.type),5);
          await page.screenshot({path:path.join(out,quality+'-'+name+'.jpg'),quality:95});
        }
      }
      if (quality==='studio') {
        await go('living',19.6);
        await page.waitForFunction(()=>HV.lighting.projector.lamp===0);
        const before = await page.evaluate(()=>HV.lighting.projector.count);
        await frame(8);
        assert.equal(await page.evaluate(()=>HV.lighting.projector.count),before);
        await page.evaluate(()=>HV.sim.dispatch({type:'device',patch:{autoLight:false,light:false}}));
        await page.waitForFunction(()=>HV.lighting.projector.lamp===-1);
        await go(mirror,13);
        assert.equal(await page.evaluate(()=>HV.planar.type),1);
        await page.evaluate(()=>HV.inspector.slice('y',1.6));
        await go('top',13);
        assert.equal(await page.evaluate(()=>HV.planar.type),0);
        const section = await page.evaluate(()=>{
          const gl=HV.app.renderer.getContext();
          return {sealed:HV.app.renderer.localClippingEnabled,err:gl.getError()};
        });
        assert.deepEqual(section,{sealed:true,err:0});
        await page.setViewportSize({width:1401,height:777});
        await page.evaluate(()=>HV.inspector.surface('ao'));
        await frame(5);
        await page.evaluate(()=>{ HV.inspector.surface('pbr'); HV.inspector.slice(null); });
        await go('living',14);
        assert.deepEqual(await page.evaluate(()=>{
          const {renderer}=HV.app,gl=renderer.getContext();
          return [gl.drawingBufferWidth,gl.drawingBufferHeight,renderer.localClippingEnabled,HV.planar.type,gl.getError()];
        }),[1401,777,false,3,0]);
        console.log('通过 · 设备落地、14 个床品部件、34 组密封条、20 块光伏板、人物灯影、反射复用、剖面、遮蔽诊断及奇数尺寸切换');
      }
      assert.deepEqual(errs,[]);
    }
    fs.writeFileSync(file,JSON.stringify(records,null,2)+'\n');
  } finally { await browser.close(); }
}
run().catch(e=>{console.error(e);process.exitCode=1;});
