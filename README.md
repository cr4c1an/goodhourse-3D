# 好房子 · 三维可视化系统

在一栋 12 m × 9 m、层高 3.6 m 的两层住宅里，观察三口之家的日常活动，比较采光、用电和通行方案。v32 使用 TypeScript、Three.js r147 和 WebGL。住宅、庭院、人物、图表和示例资源均在本地。

## 课堂演示

把 `house-viewer-v32.zip` **完整解压**。Windows 上用 Edge 或 Chrome 打开 `house-viewer` 里的入口。无需安装 Node、Blender 或启动服务。旧版解压目录不会自动更新。

| 入口 | 使用场合 |
| --- | --- |
| `启动演示.bat` 或 `index.html` | 按设备自动选档。熟悉场景、核显预演可从这里开始 |
| `超精细.html` | 独显演示优先试这一档。载入 6144² 光照图、方向信息和反射色。光照已在 A6000 上烘焙，无需安装 CUDA 或 OptiX |

识别到 RTX 4070 Laptop 等支持的显卡时，自动档会尝试超精细。超精细需要 WebGL 2、半浮点颜色附件的 4× 多重采样和至少 5120 的纹理边长上限。手选超精细且能力不足时回退至极致，自动档按原设备预算选档。按 **P** 查看生效的画质、画布尺寸和真实帧间隔。切换画质会重新载入页面。

1. 点击顶部 **家庭的一天 → 连续播放**。八段共约 3 分钟，也可以点播、重置或切换章节。空格暂停，左右方向键切换章节，点场景接管。关闭播放器恢复进入前的模拟和视角。
2. 用左侧 **安全、舒适、绿色、智慧** 手动改变起点、窗扇、天气、负载和家庭模式。切换主题保留模拟历史。导览每段使用独立的初始条件，方便反复比较。
3. 在 **建筑工具** 里看两层采光、连续剖面、七种渲染通道、轮椅通行和水泵运维，也可以导入本地模型。用左侧 **分布** 查看温度、湿度、PM2.5 和活动热力图。
4. 课前在演示机上用实际投屏分辨率运行 **家庭的一天 → 演示机自测**。保持前台约三分钟，查看整轮和各章的平均帧率、P95 帧时、慢帧和画布宽度，保存 JSON。出现持续卡顿时回到极致或高画质。详见 [v32 画质和运行验收](docs/v32-验收.md) 和 [课堂操作说明](docs/v29-验收.md)。

| 操作 | 用途 |
| --- | --- |
| 左拖、右拖、滚轮 | 环绕、平移、缩放。单击构件查看属性或操作设备 |
| 左侧「行走」、WASD、Shift | 从入口或室内落地，前后左右移动，加速。步行时左拖原地转头 |
| R、F、Q / E | 操作最近的门，切换步行与飞行，飞行时下降 / 上升。从高处直接按 WASD 会先进入飞行 |
| 1–6、Esc | 概览、安全、舒适、绿色、智慧、分布。Esc 退出当前操作 |
| H、P | 隐藏界面、显示帧时间和绘制统计 |

![v32 超精细离线演示首页](docs/web/v32-offline.jpg)

庭院植被、云层、遮阳帘与照明随天气和时间显示。门锁、长凳和导入物会改变居民的行走路线。进入绿色模块，展开「同条件对照」查看普通方案与当前方案的用电量和购电量。导览右上角的数值随场景同步刷新。

| 无障碍入户 | 地下蓄水 | 客厅观影 |
| --- | --- | --- |
| ![坡道](renders/live/access.jpg) | ![水尺与溢流](renders/live/water.jpg) | ![影音坐姿](renders/live/lights.jpg) |

## 从源码运行

从仓库检出 `v32-optix` 或解压 `house-source-v32.zip`，进入含 `package.json` 的目录。Windows 开发环境需要 Node.js 20 或更高版本及 npm。首次构建需安装锁定的依赖。**新克隆的源码要先构建**，根目录页面依赖生成的 `build/viewer.js`。

```powershell
npm ci
npm run dev
```

浏览 `http://127.0.0.1:8080/`。修改源码会触发重新构建和刷新。也可以在安装依赖后双击 `启动本地预览.bat`。本地预览与演示包默认都按设备选择画质，快速检查布局可在地址后加 `?quality=low`。开发建模页位于 `/export.html`。结束本地服务按 Ctrl+C。

| 命令 | 产出或检查 |
| --- | --- |
| `npm run check` | TypeScript、模型语义、烘焙映射、时序和水电守恒、空间路径，无需启动浏览器 |
| `npm run build` | 生成 `build/` 和可双击的 `dist/index.html` |
| `npm test` | 上述检查和构建，再用本机 Edge 测试模型导入、双击及 HTTP 入口、八段回放与重复建模 |
| `npm run bench:demo` | Edge 以 1920 × 1080 视口、高画质连续播放，写入 `export/bench-demo.json` |
| `npm run bench:studio -- dist "D:\v31\house-viewer" --v31 --capture` | 用 v31 和 v32 的超精细档固定曝光与机位，写入 `export/v32/views.json` 和十二组无损截图 |
| `npm run compare:studio -- --v31` | 把上一步的截图打包成可离线拖动、并排和原尺寸浏览的 `export/v32/对照.html` |
| `npm run pack:win` | 重新构建后用 Python 3 打包 `house-viewer-v32.zip` |
| `npm run test:release -- "D:\演示\house-viewer"` | 用 Edge 断网打开解压目录，操作自测、保存 JSON、核对状态恢复与图集解码。省略目录时使用 `dist`。命令末尾加 `--studio` 验收超精细入口 |
| `npm run pack:source` | 在 Git 仓库归档当前已提交的源码、模型、图集、许可和验收材料。输出 `house-source-v32.zip` |

## 从哪里改代码

| 内容 | 入口 |
| --- | --- |
| 场景装配、帧循环 | `src/viewer.ts`、`src/main.ts`。建模和导出另用 `src/author.ts` |
| 空间与通行 | `src/spatial-world.ts`、`src/walk.ts`、`src/mobility.ts`。保留精修 GLB，在载入时修正门洞、楼梯、坡道和部分家具 |
| 住户和设备时间线 | `src/person.ts`、`src/residents.ts`、`src/simulation.ts`、`src/room-data.ts` |
| 四类操作与导览 | `src/themes.ts`、`src/ui.ts`、`src/tour.ts`、`src/cinema.ts`、`src/smart-home.ts`、`src/service.ts`、`src/underground.ts` |
| 剖面、采光与光伏 | `src/inspector.ts`、`src/section.ts`、`src/daylight.ts`、`src/photovoltaic.ts` |
| 天空与场地 | `src/sky.ts`、`src/landscape.ts`、`src/vegetation.ts`、`src/site-glb.ts` |
| 整轮性能记录 | `src/benchmark.ts`、`tools/bench.js`、`tools/test-release.cjs` |
| 渲染预算与烘焙 | `src/performance.ts`、`src/studio.ts`、`src/sun-shadow.ts`、`src/people-shadow.ts`、`src/lighting.ts`、`src/batches.ts`、`tools/bake.cpp`、`tools/transport.h`、`tools/optix/` |
| 局部反射与表面细节 | `src/reflections.ts`、`src/planar.ts`、`src/wet.ts`、`src/finishes.ts`、`src/probes.json`、`tools/bake-probes.cjs` |
| 构件细节与软装 | `src/fixtures.ts`、`src/equipment.ts`、`src/envelope.ts`、`src/upholstery.ts`、`src/bedding.ts`、`src/prints.ts` |

[协作和重新烘焙](CONTRIBUTING.md) · [人物资产与许可](assets/people/README.md) · [v32 整轮原始记录](docs/reports/v32-bench.json) · [新旧版固定机位对照](docs/reports/v32-views.json)

图集含 7 张实时截图和 13 张早期设计效果图，最新空间以实时场景为准。设备读数、环境和演练均为教学模拟。可重建源码包省略旧版离线渲染工程、素材库、历史大图与 Git 历史，这些内容仍可在仓库中查阅。
