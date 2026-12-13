# 协作与回归

沿用现有 PR 的做法。在自己的 fork 上按一轮改动建分支，例如 `v24-dev`。提交标题用英文类型和中文摘要，例如 `fix: 剖切后仅拾取可见构件`。把工具整理、行为修复和新功能分成可单独审阅的提交。涉及操作变化时，在 README 对应版本下写明入口和复现步骤。

## 本地开发

- 双击 `index.html` 可以检查离线入口。平时运行 `node tools/serve.js`，打开终端给出的地址。去掉 `?quality=preview` 恢复自动画质。按 P 查看真实帧时间，固定比例对照用 `node tools/bench.js high --fixed`。
- 查看器使用原生脚本与 `window.HV`。在 `index.html` 中按依赖顺序注册脚本，`main.js` 最后装配场景。自动化脚本等 `HV.ready`，无需猜测加载耗时。
- 运行时的几何来自 GLB。修改程序化建筑或家具后，先用 `export.html` 对应的工具试导出，再核对精修模型、节点名与语义表。修改贴图或布局时，确认双击与 HTTP 都能显示。
- 程序化摆件、材质与场地各自使用固定的随机序列，新增装饰时沿用所在模块的 `rnd()`。回归会重复打开建模页，对照每个网格的包围盒。
- 同楼层的不透明静态构件会合批。新增会移动、切换显隐或需要独立改材质的节点时，在 `src/batches.js` 的动态集合保留对应子树。控制台执行 `HV.batches.enable(false)` 可以对照原始绘制。
- 添加会投影的动画时，几何变化期间调用 `HV.perf.invalidate()`。修改建筑或灯位后，按 README 第 31 节重烘光照图。保留板件名称、顶点顺序和第二套 UV 的对应关系。
- 生成物与临时截图留在 `dist/`、`export/` 或 `docs/viewer/`。住宅及场地离线副本已随仓库提供，只在模型或语义变化时运行 `node tools/embed-assets.js`。不要手改 Base64。

## 提交前按改动范围检查

| 修改范围 | 检查办法 |
| --- | --- |
| 运行资源与数据 | `node tools/check.js`，无需浏览器 |
| 交互、加载或打包 | `npm test`，需要本机 Edge 和 playwright-core，安装方式见 README |
| 家具或空间布局 | `node tools/qa-spatial.js` 预览建议与前后截图。决定采用后再加 `--apply` |
| 建筑几何 | `node tools/export-glb.js export/house.glb building` 试导出，`node tools/verify-glb.js export/house.glb` 回读 |
| 网页画面 | `node tools/shot-viewer.js` 将各机位截图写到 `docs/viewer/` |

开 PR 时可以附上改变了什么、怎样复现、哪些机位做过对照、哪些设备尚未验证。提交前查看 `git status`，排除无关文件和整文件换行变化。
