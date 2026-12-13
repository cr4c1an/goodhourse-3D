# 好房子 · 三维可视化系统

在一栋 12 m × 9 m、层高 3.6 m 的两层住宅里，观察三口之家的日常活动，比较采光、用电和通行方案。v28 使用 TypeScript、Three.js r147 和 WebGL。住宅、庭院、人物、图表和示例资源均在本地。

## 课堂演示

把 `house-viewer-v28.zip` **完整解压**，在 Windows 上双击 `house-viewer/启动演示.bat` 或用 Edge 打开同目录的 `index.html`。演示包无需安装 Node、Blender 或启动服务。请保留包内的目录结构。

1. 点击顶部 **家庭的一天 → 连续播放**。八段共约 3 分钟，也可以点播、重置或切换章节。空格暂停，点击场景可接管，关闭播放器恢复进入前的模拟和视角。
2. 用左侧 **安全、舒适、绿色、智慧** 手动改变起点、窗扇、天气、负载和家庭模式。切换主题保留模拟历史。导览每段使用独立的初始条件，方便反复比较。
3. 在 **建筑工具** 里看两层采光、连续剖面、七种渲染通道、轮椅通行和水泵运维，也可以导入本地模型。用左侧 **分布** 查看温度、湿度、PM2.5 和活动热力图。
4. 建议先选 **高画质**，按 **P** 查看真实帧间隔和三维画布尺寸。画质切换会重载。现场操作和数据含义见 [v28 课堂验收](docs/v28-验收.md)。

| 操作 | 用途 |
| --- | --- |
| 左拖、右拖、滚轮 | 环绕、平移、缩放。单击构件查看属性或操作设备 |
| 左侧「行走」、WASD、Shift | 从入口或室内落地，前后左右移动，加速。步行时左拖原地转头 |
| R、F、Q / E | 操作最近的门，切换步行与飞行，飞行时下降 / 上升。从高处直接按 WASD 会先进入飞行 |
| 1–6、Esc | 概览、安全、舒适、绿色、智慧、分布。Esc 退出当前操作 |
| H、P | 隐藏界面、显示帧时间和绘制统计 |

![v28 离线演示首页](docs/web/v28-offline.jpg)

## 从源码运行

Windows 开发环境需要 Node.js 20 或更高版本及 npm。首次构建需安装锁定的依赖。**新克隆的源码要先构建**，根目录页面依赖生成的 `build/viewer.js`。

```powershell
npm ci
npm run dev
```

浏览 `http://127.0.0.1:8080/`。修改源码会触发重新构建和刷新。也可以在安装依赖后双击 `启动本地预览.bat`。开发建模页位于 `/export.html`。结束本地服务按 Ctrl+C。

| 命令 | 产出或检查 |
| --- | --- |
| `npm run check` | TypeScript、模型语义、烘焙映射、时序和水电守恒、空间路径，无需启动浏览器 |
| `npm run build` | 生成 `build/` 和可双击的 `dist/index.html` |
| `npm test` | 上述检查和构建，再用本机 Edge 测试模型导入、双击及 HTTP 入口、八段回放与重复建模 |
| `npm run bench:demo` | Edge 以 1920 × 1080 视口、高画质连续播放，写入 `export/bench-demo.json` |
| `npm run pack:win` | 重新构建后用 Python 3 打包 `house-viewer-v28.zip` |

## 从哪里改代码

| 内容 | 入口 |
| --- | --- |
| 场景装配、帧循环 | `src/viewer.ts`、`src/main.ts`。建模和导出另用 `src/author.ts` |
| 空间与通行 | `src/spatial-world.ts`、`src/walk.ts`、`src/mobility.ts`。保留精修 GLB，在载入时修正门洞、楼梯、坡道和部分家具 |
| 住户和设备时间线 | `src/person.ts`、`src/residents.ts`、`src/simulation.ts`、`src/room-data.ts` |
| 四类操作与导览 | `src/themes.ts`、`src/ui.ts`、`src/tour.ts`、`src/smart-home.ts`、`src/service.ts`、`src/underground.ts` |
| 剖面、采光与光伏 | `src/inspector.ts`、`src/section.ts`、`src/daylight.ts`、`src/photovoltaic.ts` |
| 渲染预算与烘焙 | `src/performance.ts`、`src/lighting.ts`、`src/batches.ts`、`tools/bake-light.py` |

[协作和重新烘焙](CONTRIBUTING.md) · [人物资产与许可](assets/people/README.md) · [历史建模与版本记录](docs/版本记录-v27.md)

图集保留早期的离线建筑渲染，最新交互和空间修正以实时场景为准。设备读数、环境和演练均为教学模拟。
