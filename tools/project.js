/* 只发布入口实际引用的运行资源，模型由 src/assets.js 统一声明。 */
const fs = require('fs');
const path = require('path');
const models = require('../src/assets');
const ROOT = path.resolve(__dirname, '..');

function runtimeFiles(root = ROOT) {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const files = new Set(['index.html', ...Object.values(models)]);
  for (const [, file] of html.matchAll(/<(?:script|link|img)\b[^>]*?\s(?:src|href)="([^"']+)"/g)) {
    if (!file.startsWith('data:')) files.add(file);
  }
  for (const [file] of html.matchAll(/renders\/[\w./-]+\.(?:png|jpg)/g)) files.add(file);
  return files;
}

module.exports = { ROOT, runtimeFiles };
