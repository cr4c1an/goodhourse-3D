# 协作与回归

沿用已有提交风格。在自己的 fork 按一轮改动建分支，例如 `v29-final`。英文类型后接中文摘要，例如 `fix: 剖切后仅拾取可见构件`。工具、行为修复、功能与验证分开提交。交互变动同步到 [验收说明](docs/v29-验收.md)。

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
| 演示验收 | `npm run bench:demo` 连续八段。保留 GPU、画布大小、帧数、均值、P95、最大帧间隔与超过 40 ms 的帧数 |

## 验收压缩包

1. 先运行 `npm test` 和 `npm run pack:win`。把演示 ZIP 解压至空目录，保留顶层 `house-viewer`。
2. 在源码目录执行 `npm run test:release -- "D:\演示\house-viewer"`，替换为实际路径。记录保存在 `export/bench-release.json`，首页和成绩表在同目录。用实测的视口、画布宽度和设备信息更新验收文档。
3. 提交后运行 `npm run pack:source`。此命令只归档 Git 的 `HEAD`。解压后用 `npm ci`、`npm run check` 和 `npm run build` 验证另一份工程。归档本身不含 Git 历史。

## 建筑与灯位变动后重烘

日常修改 UI、时间线、设备参数无需 Blender。改变静态板件、位置、灯位或顶点顺序时，先让 `npm run bake:prepare` 通过本机 Edge 从准备好的展示场景提取 `export/shell.json`。提取过程跳过旧光照图绑定。使用 Blender 4.5 的 Cycles 烘焙，在仓库根目录运行以下命令。

```powershell
npm run bake:prepare
blender -b --factory-startup -t 4 --python-exit-code 1 -P tools/bake-light.py -- --gpu --samples 64 --output export/lightmap.js
```

`--gpu` 使用可见的 CUDA 设备，CPU 烘焙去掉该参数。保留 `models/house_optimized.glb` 和 `models/house_meta.json` 供绑定检查。核对 `export/lightmap.png` 的三个通道后，复制 `export/lightmap.js` 至 `models/lightmap.js` 并运行 `npm test`。在「建筑工具 → 剖面」核对 UV2、环境遮蔽、天空漫反射和室内光。离线图与运行时匹配依赖相同的节点名与顶点顺序。

提交前查看 `git status`，排除构建目录、临时截图、压缩包和无关换行变化。记录测试机器和未实测的目标设备。
