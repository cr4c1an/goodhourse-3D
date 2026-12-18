// 住宅局部反射探针。每个空间只离线渲染昼夜两次，不在演示设备上更新立方体贴图。
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { ROOT } = require('./project');
const { openPage } = require('./browser');
const zones = require('../src/probes.json');

async function bake() {
  require('./bundle').bundle();
  const { browser, page, errs } = await openPage(720,480);
  try {
    await page.goto(pathToFileURL(path.join(ROOT,'index.html')).href+'?quality=studio&probes=1');
    await page.evaluate(() => HV.ready);
    await page.waitForSelector('#loading',{ state:'hidden' });
    const image = await page.evaluate(zones => {
      const T = THREE, { scene,renderer,camera,people,sun,skyUniforms } = HV.app;
      for (const p of people) p.root.visible = false;
      HV.interior.visible = false;
      scene.traverse(o => {
        if (o.isMesh && /glass|water|mirror/i.test(o.material.name)) o.visible = false;
      });
      const size = 384;
      const canvas = document.createElement('canvas');
      canvas.width = size*4;
      canvas.height = size*6;
      const ctx = canvas.getContext('2d');
      const target = new T.WebGLCubeRenderTarget(224, { type:T.HalfFloatType, minFilter:T.LinearFilter });
      const cube = new T.CubeCamera(.025,220,target);
      const tile = new T.WebGLRenderTarget(size,size,{depthBuffer:false});
      const screen = new T.Scene();
      const ortho = new T.OrthographicCamera(-1,1,1,-1,0,1);
      // 八面体投影。留出边框供不同粗糙度使用 mip，平方根编码保留亮窗的动态范围。
      screen.add(new T.Mesh(new T.PlaneGeometry(2,2), new T.ShaderMaterial({
        uniforms:{ pano:{value:target.texture} },
        vertexShader:`varying vec2 coord;
          void main() {
            coord=uv;
            gl_Position=vec4(position.xy,0.,1.);
          }`,
        fragmentShader:`varying vec2 coord;
          uniform samplerCube pano;
          void main() {
            vec2 f=clamp((coord*2.-1.)*1.090909,-1.,1.);
            vec3 d=vec3(f.x,1.-abs(f.x)-abs(f.y),f.y);
            if(d.y<0.) d.xz=(1.-abs(d.zx))*sign(d.xz);
            vec3 radiance=textureCube(pano,d).rgb;
            gl_FragColor=vec4(sqrt(clamp(.25*radiance,0.,1.)),1.);
          }`
      })));
      const pixels = new Uint8Array(size*size*4);
      const img = ctx.createImageData(size,size);
      for (let night=0; night<2; night++) {
        HV.sim.seek(night ? 22 : 12);
        HV.sim.dispatch({type:'device',patch:{shade:false,autoLight:false,light:!!night}});
        HV.advance(.05);
        for (const l of HV.house.lamps) {
          l.light.intensity = l.base*night;
          l.disc.material.emissiveIntensity = 1.6*night;
        }
        // 去掉固定方向的太阳和高光，运行时使用真实太阳方向。
        skyUniforms.sunPower.value = sun.intensity = 0;
        renderer.shadowMap.needsUpdate = false;
        for (let i=0; i<zones.length; i++) {
          HV.house.root.visible = i!==0;
          if (i===0) HV.planar?.update(camera); // 取消首帧的平面倒影，探针不递归。
          camera.position.fromArray(zones[i]);
          camera.updateMatrixWorld();
          HV.batches.update(camera);
          HV.lighting.frame();
          HV.updateTrees(camera);
          // 一次捕获 360°，主相机背后的树也必须可见。
          for (const {lod} of HV.trees) lod.levels.forEach((o,k) => { o.visible = k===0; });
          scene.updateMatrixWorld(true);
          cube.position.copy(camera.position);
          cube.update(renderer,scene);
          renderer.setRenderTarget(tile);
          renderer.render(screen,ortho);
          renderer.readRenderTargetPixels(tile,0,0,size,size,pixels);
          renderer.setRenderTarget(null);
          img.data.set(pixels);
          ctx.putImageData(img,size*(i%4),size*(Math.floor(i/4)+night*3));
        }
      }
      return canvas.toDataURL('image/jpeg',.96);
    },zones);
    if (errs.length) throw Error(errs.join('\n'));
    fs.writeFileSync(path.join(ROOT,'models/reflections.js'),'window.HVReflections = '+JSON.stringify(image)+';\n');
    console.log(zones.length,'组昼夜探针，',Math.round(image.length/1024),'KiB');
  } finally { await browser.close(); }
}
bake().catch(error => { console.error(error); process.exitCode=1; });
