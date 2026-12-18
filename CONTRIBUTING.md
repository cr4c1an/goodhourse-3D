# 协作与回归

沿用已有提交风格。在自己的 fork 按一轮改动建分支，例如 `v32-optix`。英文类型后接中文摘要，例如 `fix: 剖切后仅拾取可见构件`。工具、行为修复、功能与验证分开提交。交互变动同步到 [验收说明](docs/v32-验收.md)。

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
| v31 与 v32 同档对照 | `npm run bench:studio -- dist "D:\v31\house-viewer" --v31 --capture`，再用 `npm run compare:studio -- --v31` 生成 `export/v32/对照.html`。两版都用固定 1920 × 1080、超精细和 5120² 太阳阴影。保留相同旧版、显卡和机位时，追加 `--reuse-baseline` 可只重拍新版本 |
| 同版本画质对照 | `npm run bench:studio -- dist --capture` 和 `npm run compare:studio` 对比极致与超精细，写入 `export/studio`。可选 `--900` 改用 1600 × 900 |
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

### RTX 静态照明

仓库自带本轮结果。重算用 Windows + Edge 准备输入与打包，另在 NVIDIA RTX 机器上编译离线求解器。交付网页不加载 CUDA、OptiX 或本地扩展。测试环境为 RTX A6000、CUDA 13.3、G++ 13、OptiX 9.1.0 和 Python 3 + Pillow。使用 [NVIDIA 发布的 OptiX 9.1 头文件](https://github.com/NVIDIA/optix-dev/tree/v9.1.0)，头文件单独安装。

1. 在 Windows 的源码目录执行 `npm run bake:prepare:rtx`。脚本从实际展示场景导出摆位后的静态几何、材质和灯位，为 6144² 光照图展开 UV2。保留 `export/atlas.json`，将配对的 `export/scene.bin` 和 `tools/bake.cpp`、`tools/transport.h`、`tools/optix/`、`tools/encode-light.py` 按原结构放到烘焙机。
2. 在 Linux 烘焙机上先用 `nvidia-smi` 选空闲卡。以下示例使用 0 号 A6000，编译器、卡号与路径按机器调整。直接在包含 `tools` 和 `export` 的目录执行。

```bash
export CUDA_VISIBLE_DEVICES=0 OMP_NUM_THREADS=8
export CUDA_HOME=/usr/local/cuda-13.3 CXX=g++-13 CUDA_ARCH=sm_86
export OPTIX_ROOT="$PWD/optix-9.1"
bash tools/optix/build.sh
cd export
./bake-rtx 4096 8
python3 ../tools/encode-light.py
```

3. 把同一次输出的 `bake.json`、`charts.bin`、`directions.bin`、`light.png`、`bounce.png`、`chroma.png` 放回 Windows 的 `export`。运行 `npm run bake:pack` 后再运行 `npm run bake:probes` 和 `npm test`。打包脚本从 `bake.json` 读取真实采样数和轮次。不要混用不同次展开的坐标和图集。
4. 超精细档读取三张图。主图存遮挡、天空漫反射、两路灯能量，附图存四向太阳反弹和两组反射色。PNG 的透明通道也是光照数据，禁止预乘。超精细档把原来四字节的太阳顶点属性用于两组八面体入射方向。普通档只加载主图，仍按顶点计算太阳反弹。换了天空、植被或探针位置时，可单独运行 `npm run bake:probes` 更新 12 组昼夜反射。

完整档约需 11.3 GiB 显存，还要给驱动和临时数据留空间。OptiX 建一次静态三角形加速结构，CUDA 以最多 4,194,304 条候选光线为一批，逐轮传播新增能量。第 0 轮采天空和近距离遮挡，第 1 至 8 轮计算漫反射。太阳直射和人物仍由浏览器实时绘制。性能记录见 [v32 验收](docs/v32-验收.md)。

### 小图预览

没有 RTX 环境时可在另一份开发目录用 MinGW-w64 预览，避免覆盖正式图集。安装支持 OpenMP 的 C++17 编译器、Python 3 和 Pillow。下例只做小图检查，无需重新算整套参考图。

```powershell
node tools/export-shell.cjs
node tools/light-atlas.cjs 2048
Push-Location export
g++ -std=c++17 -O3 -fopenmp -march=native ../tools/bake.cpp -o bake.exe
$env:OMP_NUM_THREADS = "8"
.\bake.exe 32 2
python ../tools/encode-light.py
Pop-Location
npm run bake:pack
npm run bake:probes
```

只在改动求交或传输算法并需要交叉检查时，另用 `node tools/light-atlas.cjs 1280` 的输入运行 `./bake-rtx 96 2 --check`。这个开关在小图上核对逐纹素 AO 和传输能量，正式烘焙默认只用 GPU 求解。旧工具 `tools/bake-light.py` 仅供早期三通道板件使用。
