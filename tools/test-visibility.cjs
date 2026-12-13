// 同一帧内重复绘制，固定人物、光照和相机，只切换新增的可见性判断。
module.exports = async function () {
  const { camera, renderer, scene, sun } = HV.app;
  const { culling } = HV.batches;
  const { comfort } = HV.themes;
  const next = () => new Promise(requestAnimationFrame);
  const hour = comfort.hour;
  comfort.setHour(21);
  await next();
  const night = HV.perf.shadowPasses;
  HV.perf.invalidate();
  await new Promise(resolve => setTimeout(resolve, 220));
  if (sun.intensity || HV.perf.shadowPasses !== night) throw Error('入夜后重复绘制太阳阴影');
  comfort.setHour(12);
  await next();
  await next();
  const cam = sun.shadow.camera;
  if (!sun.intensity || HV.perf.shadowPasses <= night || cam.right - cam.left >= 44 || cam.top - cam.bottom >= 44) {
    throw Error('日出阴影未刷新或投影范围异常');
  }

  const gl = renderer.getContext();
  const { drawingBufferWidth: w, drawingBufferHeight: h } = gl;
  function draw() {
    renderer.render(scene, camera);
    const rgb = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, rgb);
    const { calls, triangles } = renderer.info.render;
    return { rgb, calls, triangles };
  }
  const original = camera.clone();
  for (const key of ['top', 'living']) {
    const view = HV.CAMS[key];
    camera.position.fromArray(view.p);
    camera.lookAt(new THREE.Vector3().fromArray(view.t));
    camera.fov = view.fov;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    HV.batches.update(camera);
    HV.updateTrees(camera);
    const a = draw();
    culling.update(camera);
    const b = draw();
    culling.restore();
    if (!culling.blocked || b.calls >= a.calls || b.triangles >= a.triangles) throw Error(key + ' 可见性剔除失效');
    for (let i = 0; i < a.rgb.length; i++) {
      if (i % 4 !== 3 && a.rgb[i] !== b.rgb[i]) throw Error(key + ' 剔除改变像素 ' + (i >> 2));
    }
    const roof = HV.house.groups.gRoof;
    roof.visible = false;
    culling.update(camera);
    if (culling.blocked) throw Error('隐藏屋顶后仍按完整住宅遮挡');
    culling.restore();
    roof.visible = true;
    scene.traverse(o => { if (o.layers.mask === 0) throw Error('未恢复图层 ' + o.name); });
  }
  camera.copy(original);
  camera.updateMatrixWorld();
  HV.batches.update(camera);
  HV.updateTrees(camera);
  comfort.setHour(hour);
};
