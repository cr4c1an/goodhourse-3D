# 居民模型与动作

[Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox/tree/0943055db6ec570bcef9f2c8b41c9e5467c808f9) 的模型、动作和色彩图按 [MIT 许可](LICENSE.md) 再分发，版权归 Microsoft 所有。许可全文也保留在 `models/people.js` 开头。住户姓名与作息仅供演示，轮椅由项目中的 Three.js 几何体生成。

| 角色 | 上游模型 |
| --- | --- |
| 林先生 | Male_Adult_02 |
| 陈女士 | Female_Adult_05 |
| 小林 | Male_Adult_09 |
| 长者与轮椅乘员 | Female_Adult_14 |
| 救援人员 | Male_Adult_08 |

每个模型取自 `Assets/Avatars/Adults/<模型>/Export/<模型>.fbx`，配套贴图取自同目录下的 `Textures/*_color.tga`。动作来自 `Assets/Animations` 下的两个目录，前缀为 `m_` 或 `f_`。

- `all_animations_max_motextr_static` 中的 `idle_breathe_01.max.fbx` 和女性坐姿 `f_sit_chair_breathe_01.max.fbx`。
- `all_animations_max_motextr_xy` 中的 `walk_neutral.max.fbx` 和 `run_neutral.max.fbx`。

## 重新生成

运行项目时直接读取 `models/people.js`，无须访问网络。只有重制资产才需要 Node.js、仓库中锁定的 Three.js 和带 Pillow 的 Python。以下命令在项目根目录执行，假设已安装项目依赖。上游仓库很大，使用 Git 部分克隆，仅取指定的模型与动作。

```powershell
$source = 'D:\rocketbox'
git clone --no-checkout --filter=blob:none --depth=1 https://github.com/microsoft/Microsoft-Rocketbox.git $source
git -C $source rev-parse HEAD
python assets/people/extract.py $source
node tools/build-people.mjs $source
```

记录的上游提交为 `0943055db6ec570bcef9f2c8b41c9e5467c808f9`。如需使用指定的 Python 解释器，在执行 Node 命令前设置 `$env:PYTHON` 为其路径。

生成器对顶点去重，合并同材质的三角形，保留 80 根蒙皮骨骼。近景和远景共用骨架与顶点属性，远景折叠索引时保留 UV 接缝。色彩图缩为最长边 768 像素的 JPEG，透明贴图缩为最长边 512 像素的索引 PNG。行走与跑步的纵向位移从动画中分离，沿场景路径移动时利用原始步幅匹配播放速度。

日常作息按模拟时间沿路线插值。位置、朝向和步态可随时钟回拨，快速播放时会限制步频。门锁、玄关长凳和导入物触发整日路线复查。居民会避开障碍，无法抵达时留在最近一次可达的停留点。疏散和救援演练按米每秒计算路径速度。

影音模式下已在客厅的三人使用沙发坐姿，根据各自腿长调整膝踝和脚掌。坐姿直接切换，活动图按实际观影时段记录沙发上的停留点。
