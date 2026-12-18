/* 成品包同时支持双击和 HTTP。直接从 GLB 生成离线脚本，不依赖旧的内嵌副本。 */
const fs = require('fs');
const path = require('path');
const { ROOT, runtimeFiles } = require('./project');
const inlineModels = require('./embed-assets');

const dist = path.join(ROOT, 'dist');
require('./bundle').bundle();
const generated = inlineModels();
const files = runtimeFiles();
files.add('assets/people/LICENSE.md');
for (const name of fs.readdirSync(path.join(ROOT, 'assets/samples'))) files.add('assets/samples/' + name);
const notices = ['three/LICENSE', 'three-mesh-bvh/LICENSE', 'echarts/LICENSE', 'echarts/NOTICE',
  'zrender/LICENSE', 'tslib/LICENSE.txt', 'tslib/CopyrightNotice.txt'];
for (const name of notices) {
  const file = 'licenses/' + name;
  generated[file] = fs.readFileSync(path.join(ROOT,'node_modules',name));
  files.add(file);
}
generated['启动演示.bat'] = '@echo off\r\nstart "" "%~dp0index.html"\r\n';
files.add('启动演示.bat');
for (const file of files) {
  if (!(file in generated)) fs.accessSync(path.join(ROOT, file));
}

fs.rmSync(dist, { recursive: true, force: true });
for (const file of files) {
  const to = path.join(dist, file);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  if (file in generated) fs.writeFileSync(to, generated[file]);
  else fs.copyFileSync(path.join(ROOT, file), to);
}

const photos = [...files].filter(f => f.startsWith('renders/')).length;
const guide = [
  '好房子 · 三维可视化系统',
  '',
  '解压整个文件夹后，用 Edge 或 Chrome 双击打开 index.html，无需联网。',
  '也可将整个文件夹放到静态 HTTP 服务中，保留 models、src、build 与 renders 的目录结构。',
  '按 1–6 切换概览、安全、舒适、绿色、智慧、分布，Esc 取消选择。',
  '右上角可切换画质，切换后重新加载。按 P 或点击 FPS 查看实测帧时间。',
  '光照数据已在 RTX A6000 上预计算，演示机无需安装 CUDA 或 OptiX。',
  '识别到 RTX 4070 Laptop 等支持设备时自动尝试超精细档，可按 P 核对。',
  '独显演示可直接打开「超精细.html」。实际帧率取决于设备、画布大小和场景。',
  '超精细需要 WebGL 2 和半浮点 4× 多重采样。能力不足时回到极致档，可用 P 确认。',
  '演示过程中遇到持续慢帧，可在画质菜单切回极致或高画质。',
  '默认左键旋转，右键平移，滚轮缩放。底栏提供室内视点和图层开关。',
  '左侧行走从入口或最近的室内机位落地。WASD 移动，左拖转头，R 开关门，Shift 加速。',
  'F 切换步行和飞行。飞行时 Q 降低、E 升高。Esc 退出。H 隐藏或显示界面。',
  '顶部「家庭的一天」可点播或连播。左右方向键切章，空格暂停或继续，点击画面接管，退出恢复入场状态。',
  '演示前先选好画质和窗口大小，再点「家庭的一天」中的「演示机自测」。保持前台约三分钟，不要操作。',
  '自测含全部八段和切换开销，结束后可保存 JSON。按 Esc 取消。画布尺寸可能随负载变化。',
  '「建筑工具」可对比采光、剖开住宅、演示轮椅通行、巡检水泵，或导入本地模型。',
  'assets/samples 提供两个样例。园灯须同时选 OBJ、MTL 和 BMP，盆松只选 FBX。',
  '所有数值、设备联动、呼叫和疏散均为课程模拟。未连接真实设备与外部服务。',
  '右上角实景图集收录 ' + photos + ' 张图，可分开查看实时画面与早期设计效果图。',
  '源工程与开发工具另外提供。'
].join('\r\n');
fs.writeFileSync(path.join(dist, '使用说明.txt'), guide);
const bytes = [...files].reduce((n, file) => n + fs.statSync(path.join(dist, file)).size, Buffer.byteLength(guide));
console.log('dist/', files.size + 1, '个文件，' + (bytes / 1048576).toFixed(2) + ' MiB');
