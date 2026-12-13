/* 网页、双击入口与打包工具共用的模型清单。 */
(function () {
  const files = {
    house: 'models/house_optimized.glb',
    meta: 'models/house_meta.json',
    site: 'models/site_web.glb',
    houseInline: 'models/house_inline.js',
    siteInline: 'models/site_inline.js'
  };
  if (typeof module !== 'undefined') {
    module.exports = files;
    return;
  }
  window.HV = window.HV || {};
  window.HV.assets = files;
  if (location.protocol === 'file:') {
    [files.houseInline, files.siteInline].forEach(function (file) {
      document.write('<script src="' + file + '"><\/script>');
    });
  }
})();
