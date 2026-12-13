/* ============================================================
   场地 / 景观 GLB 合并加载
   ------------------------------------------------------------
   Blender 中完成的草坪、泳池、前庭铺装、街道、绿篱与乔木
   以 models/site_web.glb 导出（Y-up、米制），在 index 里与
   house_optimized.glb 叠加，替代原来的单色 Ground_Grass。
   ============================================================ */
(function () {
  var tries = 0;

  function boot() {
    var HV = window.HV;
    var app = HV && HV.app;
    var T = window.THREE;
    if (!app || !T || !T.GLTFLoader) {
      if (++tries < 120) return setTimeout(boot, 250);
      return;
    }
    if (HV.siteLoaded || HV.siteLoading) return;
    HV.siteLoading = true;

    var loader = new T.GLTFLoader();

    function apply(gltf) {
      var site = gltf.scene || gltf.scenes[0];
      site.name = 'SITE_BLENDER';
      var meshes = 0;
      site.traverse(function (o) {
        if (!o.isMesh) return;
        meshes++;
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = true;
        var mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach(function (m) {
          if (!m) return;
          var nm = m.name || '';
          if ('envMapIntensity' in m) m.envMapIntensity = 0.85;
          if (/water/i.test(nm)) {
            m.color.setRGB(0.02, 0.13, 0.14);
            m.transparent = true;
            m.opacity = 0.9;
            m.depthWrite = false;
          }
          if (/grass/i.test(nm)) {
            m.color.setRGB(0.085, 0.155, 0.06);
            m.roughness = 0.95;
          }
          if (/pave/i.test(nm) && !/pavement/i.test(nm)) {
            m.color.setRGB(0.36, 0.335, 0.285);
            m.roughness = 0.82;
          }
          if (/asphalt/i.test(nm)) {
            m.color.setRGB(0.05, 0.05, 0.055);
          }
          if (/leaf|leaves/i.test(nm)) {
            m.side = T.DoubleSide;
            m.alphaTest = 0.18;
          }
        });
      });

      app.scene.add(site);

      // 场地已带草坪，隐藏旧的单色圆盘，避免 z-fighting / 双重地面
      app.scene.traverse(function (o) {
        if (o.name === 'Ground_Grass') o.visible = false;
      });

      // 让阴影相机覆盖到前庭与树
      if (app.sun && app.sun.shadow) {
        var c = app.sun.shadow.camera;
        c.left = -22; c.right = 22; c.top = 22; c.bottom = -22;
        c.far = 110;
        c.updateProjectionMatrix();
      }

      HV.siteLoaded = true;
      HV.siteMeshes = meshes;
      // 与 Cycles 日光更接近：压低环境补光，保留方向光阴影
      if (app.hemi) app.hemi.intensity = 0.22;
      if (app.sun) app.sun.intensity = 3.3;
      console.log('[site] merged', meshes, 'meshes');
    }

    function fail(e) {
      HV.siteLoading = false;
      console.warn('[site] load failed', e && e.message ? e.message : e);
    }

    // file:// 下用内嵌 base64；http 下直接取 11 MB 的 glb
    if (window.HVSiteData && location.protocol === 'file:') {
      loader.load('data:model/gltf-binary;base64,' + window.HVSiteData, apply, undefined, fail);
    } else {
      loader.load(HV.assets.site, apply, undefined, fail);
    }
  }

  boot();
})();
