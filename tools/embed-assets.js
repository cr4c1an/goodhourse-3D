/* 把住宅、语义表和场地生成为 file:// 可读的内嵌脚本。 */
const fs = require('fs');
const path = require('path');
const files = require('../src/assets.json');
const ROOT = path.resolve(__dirname, '..');

function inlineModels() {
  const house = fs.readFileSync(path.join(ROOT, files.house));
  const site = fs.readFileSync(path.join(ROOT, files.site));
  const meta = fs.readFileSync(path.join(ROOT, files.meta), 'utf8').trim().replace(/\r\n/g, '\n');
  JSON.parse(meta);
  const head = '/* 由 tools/embed-assets.js 生成，请勿手改。\n' +
    '   源文件：' + files.house + ' (' + (house.length / 1048576).toFixed(2) + ' MB) + ' + files.meta + '\n' +
    '   作用：让 index.html 在 file:// 下双击即可加载模型，无需本地服务器。 */\n';
  return {
    [files.houseInline]: head + 'window.HV_GLB_B64 = "' + house.toString('base64') + '";\nwindow.HV_META = ' + meta + ';\n',
    [files.siteInline]: 'window.HVSiteData="' + site.toString('base64') + '";'
  };
}

if (require.main === module) {
  for (const [file, js] of Object.entries(inlineModels())) {
    fs.writeFileSync(path.join(ROOT, file), js);
    console.log('已更新', file);
  }
}
module.exports = inlineModels;
