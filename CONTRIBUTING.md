# 协作与回归

沿用已有提交风格。在自己的 fork 按一轮改动建分支，例如 `v31-studio`。英文类型后接中文摘要，例如 `fix: 剖切后仅拾取可见构件`。工具、行为修复、功能与验证分开提交。交互变动同步到 [验收说明](docs/v31-验收.md)。

## 两个入口

- 在 Windows 安装 Node.js 20+ 和本机 Edge。首次执行 `npm ci`。`npm run dev` 启动仅监听回环地址的预览。`npm run build` 更新打包脚本和成品。保存开发用的画面、诊断数据到 `docs/viewer/` 或 `export/`。
- `src/viewer.ts` 装配住宅，`src/main.ts` 创建场景并发布 `HV.ready`。增加模块时使用 TypeScript 导入。浏览器插件与测试仍通过 `window.HV` 访问，新增公共接口在 `src/runtime.d.ts` 声明。`HV.advance(dt)` 与绘制分离，可直接推进演示，不要另建定时器。
- `src/author.ts` 供 `export.html` 和程序化建模工具使用。模型网页以 `models/house_optimized.glb`、`models/house_meta.json` 为基础，运行时覆盖在 `src/spatial-world.ts`。只修改 `src/house.ts` 不会改变展示用 GLB。模型、语义修改后运行 `npm run embed` 更新双击用的副本。
- 程序化摆件、材质与场地使用各自的固定随机序列。新增装饰沿用所在模块的 `rnd()`。需要移动、显隐或独立改材质的子树应排除在静态合批之外。`HV.batches.enable(false)` 可对照原始绘制。会影响太阳投影的变动调用 `HV.perf.invalidate()`。
- `HV.sim.dispatch({ type: 'device', patch: { winOpen: true } })` 记录设备调整。模拟使用小时，住户作息使用分钟，帧循环使用秒。`HV.sim.seek(8.5)` 定位到早上八点半，`snapshot()` 和 `restore(saved)` 保存与恢复时间线。导览还需要分别恢复空间、主题和视角。

## 按改动范围验证

| 场景 | 命令 |
| --- | --- |
| 日常检查 | `npm run check`。单独改模拟可跑 `node tools/test-sim.cjs`，通行用 `node tools/test-space.cjs` |
| 页面、交互、模型、交付 | `npm test`。使用 playwright-core 调本机 Edge，无需额外下载浏览器 |
| 建模页面家具布局 | `node tools/qa-spatial.js` 预览报告和截图，采用建议时追加 `--apply` 更新覆盖表 |
| 建筑几何 | 构建后用 `node tools/export-glb.js export/house.glb building` 试导出，再用 `node tools/verify-glb.js export/house.glb` 回读 |
| 短时性能对照 | `npm run bench -- high --1080 --fixed` 采样概览、环绕和动态日照。去掉 `--fixed` 允许自适应 |
| 同机位版本对照 | `node tools/bench-views.cjs "D:\旧版\house-viewer" dist`。画布固定，输出 `export/views.json` |
| 光照与细节对照 | `npm run bench:studio -- dist "D:\旧版\house-viewer" --capture`，再用 `npm run compare:studio` 生成离线对照页。省略旧版路径就用本次构建的极致档。屏幕尺寸固定在 1920 × 1080，附加 `--900` 可改用 1600 × 900。旧版和机位不变时，用 `npm run bench:studio -- dist --capture --reuse-ultra` 只复测新档，保持相同的显卡和画布 |
| 重拍实时图集 | `npm run capture:live` 在 `export/live` 输出七个机位。复核后同步到 `renders/live` 并重新构建 |
| 演示验收 | `npm run bench:demo` 连续八段。保留 GPU、画布大小、帧数、均值、P95、最大帧间隔与超过 40 ms 的帧数 |

## 验收压缩包

1. 先运行 `npm test` 和 `npm run pack:win`。把演示 ZIP 解压至空目录，保留顶层 `house-viewer`。
2. 在源码目录执行 `npm run test:release -- "D:\演示\house-viewer"`，替换为实际路径。记录保存在 `export/bench-release.json`，首页和成绩表在同目录。在命令末尾加 `--studio` 可改走 `超精细.html`，保存为 `export/bench-studio-release.json`。用实测的视口、画布宽度和设备信息更新验收文档。
3. 提交后运行 `npm run pack:source`。此命令只归档 Git 的 `HEAD`。解压后用 `npm ci`、`npm run check` 和 `npm run build` 验证另一份工程。归档本身不含 Git 历史。

## 启动和着色器

`tools/bundle.js` 使用 `tools/three-programs.cjs` 在 `build/` 生成锁定版本 Three.js r147 的构建副本，延后链接检查与 uniform 查询，保留原有编译日志。浏览器支持 `KHR_parallel_shader_compile` 时按帧查询完成状态，其他设备会同步检查。安装目录中的依赖保持原状。构建还支持在多采样目标上显式设置 `resolveDepthBuffer = false`，用于复用超精细档上次解析的深度。相机、遮挡或剖面改变时要重新解析。更新 Three.js 时核对该步骤与 `src/sun-shadow.ts` 对深度附件的设置。若新版自带并行编译接口，优先使用官方实现。超精细还利用 r147 先收集可见对象、再调用 `shadowMap.render` 的顺序，使镜头和阳光各自选择几何精度。升级时复查 `src/visibility.ts` 和 `tools/test-resolution.cjs`，确保镜头外物体仍投影。

`HV.perf.prepare` 在首帧之前提交场景的材质，包括隐藏的图层、导览设备和采光格网。CPU 在此期间准备采光曲线。参与剖切的材质另外编译单平面分支，加载层关闭前实际绘制一次剖面并恢复，准备阴影通道临时生成的深度材质。首次进入室内或开启设备时有明显停顿，先对照 `npm run test:release` 的分段最长帧，再检查入场前后 `renderer.info.programs` 有没有新材质。演示机自测从点击按钮开始计时，初始加载耗时单独打印。

## 重新计算间接光和反射

日常开发直接使用仓库中的 `models/lightmap.js`、`models/bounce.js` 和 `models/reflections.js`。演示环境只需浏览器。改动静态几何、顶点顺序、灯具、灯位或反射率时重算三份文件。若只改了天空、植被、探针位置或玻璃以外的材质外观，可单独更新反射。

### 静态照明

在开发机安装带 OpenMP 的 C++17 编译器、Python 3 和 Pillow。下例使用 PowerShell 和 MinGW-w64 的 `g++`。先按上文装好 npm 依赖。4096 图集每个有效纹素缓存 768 个首交点，传输关系占约 33.1 GiB。本次完整烘焙的进程峰值为 37.1 GiB，建议预留 48 GiB 空闲内存或用下方的小图预览。线程数可按机器余量调低。

```powershell
npm run bake:prepare
Push-Location export
g++ -std=c++17 -O3 -fopenmp -march=native ../tools/bake.cpp -o bake.exe
$env:OMP_NUM_THREADS = "8"
.\bake.exe 768 5
python ../tools/encode-light.py
Pop-Location
npm run bake:pack
npm run bake:probes
npm test
```

1. `bake:prepare` 从 Edge 中已完成摆位修正的展示场景导出 `export/scene.json`，再展开 UV2，写出 `atlas.json` 和 `scene.bin`。`shell.json` 只记录剖切板件。
2. `bake.cpp` 以 `scene.bin` 为输入。每个有效纹素取 768 个余弦加权的半球方向，缓存首个命中，复用五轮漫反射。输出 `light.rgba`、`bounce.rgba`、`chroma.rgba` 和 `charts.bin`。可单独复制 `scene.bin` 并在另一台机器上编译运行工具。将同次生成的 `light.png`、`bounce.png`、`chroma.png` 和 `charts.bin` 配套放回原来的 `export` 目录。
3. `bake:pack` 将图集、顶点传输、回路编号和接缝索引写入 `models/lightmap.js`，将四向日照、天光及室内灯的反射色写入仅超精细档读取的 `models/bounce.js`。修改采样数或反弹次数后，直接执行 `node tools/light-atlas.cjs pack 采样数 反弹次数` 记录真实参数。显存与内存受限时，预览可用 `node tools/light-atlas.cjs 2048` 配合 `.\bake.exe 32 2` 和 `node tools/light-atlas.cjs pack 32 2`，交付前重新执行整套流程恢复完整烘焙。
4. `bake:probes` 在本机 Edge 以超精细档读取新光照图，按 `src/probes.json` 的中心、包围盒半长和灯号捕获两组反射。拍摄时隐藏人物、窗玻璃、水面与镜子。`models/reflections.js` 保存有边距的八面体投影图集。只改变时刻、天气和开关状态时由着色器混合两组数据。

在「建筑工具 → 剖面」核对 UV2、遮蔽、天空漫反射与室内光。光照图的透明通道编码了每个面的第二路灯，上传时必须禁用预乘。旧工具 `tools/bake-light.py` 仅适用于早期的板件三通道数据，无法生成当前的家具展开坐标、顶点传输和反射色。
