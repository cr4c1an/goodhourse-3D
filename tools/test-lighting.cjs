// 在固定场景中直接读回像素。临时关掉实时灯池，避免它掩盖丢失的烘焙光。
module.exports = function lighting() {
  const { renderer,scene,camera,sun } = HV.app;
  const gl = renderer.getContext();
  const { drawingBufferWidth:w,drawingBufferHeight:h } = gl;
  if (renderer.capabilities.isWebGL2 && (!HV.perf.depth.value || HV.perf.depth.value!==sun.shadow.map.depthTexture)) {
    throw Error('太阳阴影深度与当前缓存不匹配');
  }
  if (HV.lighting.bound!==Object.keys(HVLightmap.uv).length) throw Error('静态面绑定不完整');
  const warm = renderer.info.programs.length;
  let glass = 0;
  scene.traverseVisible(o => {
    if (!o.isMesh) return;
    if (o.material.transmission>0) throw Error('仍有透射预渲染 '+o.name);
    if (o.material.customProgramCacheKey()==='HV_Window') glass++;
  });
  if (!glass) throw Error('未使用窗玻璃反射');
  const bytes = new Uint8Array(w*h*4);
  function expose(p,t,fov) {
    camera.position.fromArray(p);
    camera.lookAt(new THREE.Vector3().fromArray(t));
    camera.fov = fov;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    HV.batches.update(camera);
    HV.updateTrees(camera);
    HV.lighting.frame();
    for (const lamp of HV.lighting.pool) lamp.intensity = 0;
    renderer.render(scene,camera);
    gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
    if (gl.getError()!==gl.NO_ERROR) throw Error('光照渲染 WebGL 异常');
    const rgb = [0,0,0];
    for (let i=0; i<bytes.length; i+=4) for (let c=0; c<3; c++) rgb[c]+=bytes[i+c];
    return rgb.map(v=>Math.round(v/(w*h)));
  }

  HV.interior.visible = false;
  HV.themes.comfort.setHour(22);
  const { p,t,fov } = HV.CAMS.living;
  for (const lamp of HV.house.lamps) lamp.light.intensity = 0;
  const dark = expose(p,t,fov);
  const living = HV.house.lamps[0];
  living.light.intensity = living.base;
  const lit = expose(p,t,fov);
  if (lit[0]-dark[0]<20 || lit[2]-dark[2]<8) throw Error('客厅静态表面未响应灯控 '+dark+' → '+lit);

  // 高角度看水面时应透出蓝绿色池底。误用原点作相机时，反射方向会指向树下暗部。
  HV.themes.comfort.setHour(13);
  renderer.shadowMap.needsUpdate = true;
  const water = expose([-10.85,2,1.55],[-10.85,-.395,1.5],31);
  if (water[1]<65 || water[1]-water[0]<12) throw Error('水面视线或透光异常 '+water);
  const texture = renderer.properties.get(HV.site.getObjectByName('POOL_water').material).uniforms.hvAtlas.value;
  if (texture.image.width!==1536 || texture.image.height!==2304) throw Error('反射探针图集缺失');
  // 固定相机、光源和人物。切开时必须真的露出一层，退出时恢复同一幅住宅。
  const top = HV.CAMS.top;
  function overhead() {
    renderer.shadowMap.needsUpdate = true;
    expose(top.p,top.t,top.fov);
  }
  overhead();
  const whole = bytes.slice();
  HV.inspector.slice('y',1.6);
  overhead();
  let changed = 0;
  for (let i=0; i<bytes.length; i+=4) if (Math.abs(whole[i]-bytes[i])>8) changed++;
  if (changed<w*h*.04) throw Error('一层剖面未显示');
  HV.inspector.slice(null);
  overhead();
  if (whole.some((v,i) => bytes[i]!==v)) throw Error('退出剖面后画面未恢复');
  const added = renderer.info.programs.slice(warm).filter(p => /^Mesh(Standard|Physical|Lambert)Material$/.test(p.name));
  if (added.length) throw Error('客厅、池水或剖面临时编译了额外表面材质');
  return {dark,lit,water,glass,changed};
};
