/* 归档当前提交里的展示与建模源码，略去历史离线渲染工程和原始大图。 */
const { execFileSync } = require('node:child_process');
const { statSync } = require('node:fs');
const { ROOT } = require('./project');
const output = 'house-source-v32.zip';
execFileSync('git', [
  'archive', '--format=zip', '--prefix=goodhourse-3D/', '-o', output, 'HEAD', '--',
  'index.html', '超精细.html', 'export.html', '启动本地预览.bat', 'package.json', 'package-lock.json', 'tsconfig.json',
  '.gitattributes', '.gitignore', 'README.md', 'CONTRIBUTING.md', 'src', 'models', 'assets/people', 'assets/samples',
  'tools/*.js', 'tools/*.cjs', 'tools/*.mjs', 'tools/bake.cpp', 'tools/transport.h', 'tools/optix', 'tools/encode-light.py', 'tools/bake-light.py', 'tools/zip-dist.py',
  'renders/*/*.jpg', 'docs/v29-验收.md', 'docs/web/v29-*.jpg', 'docs/reports/v29-*.json',
  'docs/v30-验收.md', 'docs/web/v30-*.jpg', 'docs/reports/v30-*.json',
  'docs/v31-验收.md', 'docs/web/v31-*.jpg', 'docs/reports/v31-*.json',
  'docs/v32-验收.md', 'docs/web/v32-*.jpg', 'docs/reports/v32-*.json'
], { cwd: ROOT, stdio: 'inherit' });
console.log(output, (statSync(output).size / 1048576).toFixed(2), 'MiB');
