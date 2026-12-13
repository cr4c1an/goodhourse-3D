import { turf } from './landscape';
/* ============================================================
   场地 / 景观 GLB 合并加载
   ------------------------------------------------------------
   Blender 中完成的草坪、泳池、前庭铺装、街道、绿篱与乔木
   以 models/site_web.glb 导出（Y-up、米制），在 index 里与
   house_optimized.glb 叠加，替代原来的单色 Ground_Grass。
   ============================================================ */
(function () {
  const HV = window.HV, T = window.THREE;
  HV.loadSite = async function () {
    const app = HV.app;
    const gltf = await HV.loadModel(HV.assets.site, window.HVSiteData);
    var site = gltf.scene || gltf.scenes[0];
    site.name = 'SITE_BLENDER';
    const grass = turf();
    var meshes = 0;
    site.traverse(function (o) {
      if (!o.isMesh) return;
      meshes++;
      // 旧的 47 片半透明绿篱由同一批次的有体积灌木替换。
      if (/^HEDGE_/.test(o.name)) { o.visible = false; return; }
      // 道路资源的零点原高于院内草坪 45 cm，统一后前庭能直接接人行道。
      if (/^CTX_(MARK|KERB|ROAD|WALK|VERGE)/.test(o.name)) o.position.y -= .45;
      if (/^CTX_VERGE/.test(o.name)) o.position.y -= .015;
      o.castShadow = !/^CTX_/.test(o.name);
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
          m.transmission = 0;
          m.opacity = 0.8;
          m.depthWrite = false;
        }
        if (/grass/i.test(nm)) grass(o);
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

    HV.siteLoaded = true;
    HV.siteMeshes = meshes;
    return site;
  };
})();
