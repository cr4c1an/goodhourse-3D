/* 本机预览，开发时修改脚本、样式或模型自动刷新。 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { ROOT, runtimeFiles } = require('./project');

const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.glb': 'model/gltf-binary',
  '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png'
};

function serve({ root = ROOT, port = 0, watch = false } = {}) {
  function allowed() {
    const files = runtimeFiles(root);
    if (root === ROOT) files.add('export.html').add('build/author.js');
    return files;
  }
  let files = allowed();
  const clients = new Set();
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const file = url.pathname.slice(1) || 'index.html';
    if (watch && file === '__reload') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
      res.write(': ready\n\n');
      clients.add(res);
      res.on('close', () => clients.delete(res));
      return;
    }
    if (!files.has(file)) return res.writeHead(404).end();
    fs.readFile(path.join(root, file), (err, buf) => {
      if (err) return res.writeHead(404).end();
      res.writeHead(200, { 'Content-Type': mime[path.extname(file)], 'Cache-Control': 'no-cache' });
      if (watch && file.endsWith('.html')) {
        const reload = '<script>new EventSource("/__reload").onmessage = () => location.reload();</script>';
        return res.end(buf.toString().replace('</body>', reload + '</body>'));
      }
      res.end(buf);
    });
  });
  if (watch) {
    let timer;
    function changed(file) {
      if (!files.has(file)) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        files = allowed();
        clients.forEach(res => res.write('data: reload\n\n'));
      }, 200);
    }
    const dirs = [...new Set([...files].map(file => path.dirname(file)))];
    const watchers = dirs.map(dir => fs.watch(path.join(root, dir), (_, name) => {
      if (name) changed(path.posix.join(dir, name));
    }));
    server.on('close', () => watchers.forEach(w => w.close()));
  }
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      const url = 'http://127.0.0.1:' + server.address().port + '/';
      resolve({ server, url });
    });
  });
}

if (require.main === module) {
  require('./bundle').watch().then(() => serve({ port: Number(process.env.PORT || 8080), watch: true })).then(({ url }) => {
    console.log('本地预览', url + '?quality=preview', '· 保存自动刷新 · Ctrl+C 停止');
    if (process.argv.includes('--open')) {
      require('child_process').spawn('cmd.exe', ['/c', 'start', '', url + '?quality=preview'], { windowsHide: true });
    }
  });
}
module.exports = serve;
