/* ============================================================
   lighting.js — 网页端光照/光影校色（纯 three.js）
   ------------------------------------------------------------
   · 让日光更硬朗、阴影更清晰，压低环境补光避免“塑料灰”
   · 室内按房间补柔和天光回弹（无阴影点光），解决背光房间发死
   · 统一 ACES 曝光与金属/玻璃反射强度
   ============================================================ */
(function () {
  'use strict';
  var T = window.THREE;
  var HV = (window.HV = window.HV || {});
  if (!T) return;

  var lights = [];
  var WARM = new T.Color(0xffe8c8);

  function makeFills() {
    if (lights.length) return;
    var app = HV.app;
    var defs = [
      ['living', -4.1, 2.55, 2.5, 8.5],
      ['dining', -4.2, 2.45, -2.4, 7.0],
      ['kitchen', 4.3, 2.45, -3.3, 7.0],
      ['bed1', 4.6, 2.45, 2.5, 6.0],
      ['bath1', 4.3, 2.45, -0.1, 4.0],
      ['study', -4.2, 6.05, -2.6, 5.6],
      ['master', 4.4, 6.05, 1.3, 5.6],
      ['bed2', -4.4, 6.05, 2.3, 5.0],
      ['corr', 0.4, 6.0, 0.6, 3.6]
    ];
    defs.forEach(function (d) {
      var L = new T.PointLight(0xfff3e4, 0, 7.2, 2);
      L.position.set(d[1], d[2], d[3]);
      L.castShadow = false;
      L.name = 'fill_' + d[0];
      app.scene.add(L);
      lights.push({ light: L, base: d[4] });
    });
  }

  function setFills(day) {
    var k = 0.24 + day * 0.76;
    lights.forEach(function (o) {
      o.light.intensity = o.base * (0.10 + 0.40 * k);
    });
  }

  function postSun(day) {
    var app = HV.app;
    var sun = app.sun, hemi = app.hemi, amb = app.ambient;

    if (day > 0.05) {
      sun.intensity *= 1.24;
      sun.color.lerp(WARM, 0.14);
      hemi.intensity *= 0.52;
      amb.intensity *= 0.38;
    }
    app.renderer.toneMappingExposure = 0.88 + 0.09 * Math.min(1, Math.max(0, day));
    setFills(day);
  }

  HV.lighting = { init: makeFills, update: postSun };
})();
