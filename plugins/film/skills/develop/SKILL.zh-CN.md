---
name: develop
description: Color-correct SDR clips with exposure, curves, levels, HSL, masks, black mist, glow, white mist and local AI video denoising while preserving manual adjustments.
---

# 视频显影：AI 与手调共用

本地增强版专用。Camera Raw 式控制工作流，独立视频实现；不是 Adobe RAW 引擎。SDR Rec.709 视频/静态图片，曝光和相对白平衡并不能恢复已经裁切的 RAW 信息。已有 CSS 滤镜保留在显影之后，不要对正常 Rec.709 再套 Log 转换。

使用本分支构建的编辑器和增强命令。先读当前工程 film.html 与细调说明；先校正再风格化，保护肤色和独立 HUD 轨道。

`openfilm develop --help` 查看调度。`status --project PATH` 取得精确 clip ID、锁定状态和 data-develop。
`analyze --clip ID` 用五个时间样本提出固定全段曝光建议，不写文件。
`auto --clip ID` 应用此建议，保护人工改过的项。
`apply --clip ID --settings JSON_OR_FILE` 合并给定控制；默认尊重 manualLocks。只有用户明确要求改写受保护参数时才加 --force。
`original|processed|reset --clip ID` 对比和恢复；reset 清空此层，原视频、位置、音频不变。

设置 version:1，0-100 总强度，enabled；temperature/tint -100…100；exposure -5…5 EV；contrast/highlights/shadows/whites/blacks/vibrance/saturation/texture/clarity/dehaze -100…100；sharpness 0…100。
disabledGroups:[] 可包含 basic/curves/levels/hsl/point/wheels/detail/masks/optics；旁路该组而保留数值。总 enabled 与逐组开关独立，重新开启恢复原值。脚本可直接通过 develop apply 调度这些开关。
curves:{rgb,r,g,b} 各为 2–32 个 [x,y]，坐标 0–1，x 递增端点 0/1，保形三次插值。parametric 四段 -100…100，splits 三个 0–1 有序分界。
levels:{rgb,r,g,b} 各包含 black/white 输入、gamma 中间调、outBlack/outWhite 输出。输入白必须大于黑。hsl 八色 red/orange/yellow/green/aqua/blue/purple/magenta，各 [hue,saturation,luminance] -100…100。
wheels:{shadows,midtones,highlights} 各 [hue0…360,saturation0…100,luminance-100…100]，blending 0…100，balance -100…100。
masks 最多8个：type radial/linear/brush/skin/luma；id/name、center/radius/end（归一化坐标）、feather/opacity 0…100、invert、enabled、局部 exposure/temperature/tint/saturation/contrast。skin 是传统肤色范围，不等于 AI 人像分割。brush strokes 为 {erase,size,points:[[x,y],…]}，size 为画面归一化半径。luma range 为0…1。

人工入口：选片段 → 调节 → 视频显影。效果卡可点击、拖入添加区、或直接拖到时间线视频片段。曲线拖点、双击删除点、输入/输出可填数；色阶与色轮可继续调；局部画面可放大后拖蒙版、画笔或擦除。AI建议只预览，点“应用到此片段”确认，也可以先手调再应用。保护手调项默认开，每项保护可点 × 解除。直方图/波形监看所选片段的显影样本；旧版CSS look另在主画面叠加，样本监看不包含旧 look/HUD。
显影控件按组折叠，各组有 fx 开关和复位；总 fx 关闭保留参数，移除才清除此层。复制效果/粘贴效果只带显影设置；⌘⇧C/⌘⇧V 的粘贴属性可单独勾选“显影调节”与“滤镜／快速调色”，包含曲线、色阶、HSL、局部蒙版、柔光与辉光、开关和人工保护。禁止复制去抖、美颜、降噪的源相关缓存或跟踪。拖入调节卡会选中目标片段并展开对应组；达到8个蒙版会明确报错。

## 黑柔、辉光、白柔

选片段 → 调节 → 视频显影 → 添加效果 / 蒙版，点击“黑柔”“辉光”“白柔”，或把卡拖到时间线目标视频。会展开“柔光与辉光”组；三项可同时存在，每项仅有一份参数，不会重复叠加实例。独立 fx 关闭保留值，整组 fx 与显影总 fx 也保留值。每项可调强度、扩散范围、高光阈值（均 0–100）；范围越大光晕越宽，阈值越高越集中在最亮处。

`optics` 包含 `blackMist` / `glow` / `whiteMist`，每项默认 `{enabled:false,amount:0,radius:35,threshold:70}`，旧工程默认外观不变。黑柔克制扩散并保护黑位；辉光形成亮部光晕；白柔增加柔和雾感和轻微黑位抬升。这是 SDR 光学扩散，不是磨皮或新 AI 模型。预览与导出复用同一显影管线。

手动加卡只把目标项开启：首次关闭且强度为 0 时给 25；已有非零强度会保留，已开启且手调为 0 时也保持 0。关闭且 0 后再加卡视为重新添加，给 25。手动调整保护整组 `manualLocks:["optics"]`；AI 默认不能覆盖它，只有用户明确要求时才使用 `--force`。不要为全工程自动套用扩散。

AI 与人工共用 `optics`。例如只给一个片段增加低强度黑柔：

```sh
./scripts/portrait-openfilm develop apply --project /absolute/project --clip shot-1 --settings '{"optics":{"blackMist":{"enabled":true,"amount":25,"radius":35,"threshold":70}}}'
```

只关闭辉光而保留其已调强度/范围/阈值，可提交 `{"optics":{"glow":{"enabled":false}}}`；只改扩散范围可提交 `{"optics":{"blackMist":{"radius":48}}}`。API 按目标项及内部字段合并，保留未指定的其余显影参数。组旁路使用 `disabledGroups:["optics"]`，提交前读取当前列表并合并其他已关闭组。`analyze` 的五帧曝光建议不会自动替用户添加这些风格效果；AI 代理可按用户意图通过 `apply` 调度。

旧版「滤镜」也有独立 fx：关闭只移除这一层渲染，保留滤镜ID与强度，重新开启恢复原值；与显影总开关分开。复制/粘贴滤镜只带ID、强度和开关，无滤镜的片段在已有复制参数时也显示粘贴入口；粘贴属性的“滤镜／快速调色”组同步旁路状态。关闭保存为非渲染CSS属性 `--openfilm-filter-bypass: filters/warm-film 0.26`，ID仅字母数字/下划线/连字符与路径分隔，强度0–1；不能写任意CSS/URL。保留基础亮度、曲线URL、阴影与蒙版描边。移除才清除此滤镜与旁路参数，正常撤销和轨道锁保护继续生效。

AI 降噪独立效果层：`openfilm denoise model|status|process|apply|original|processed|reset`，设置 noise5…55、strength0…100、device auto|cpu。真实 FastDVDnet 五帧模型，本地 CPU/MPS；优先低强度小片段，检查运动细节。process只生成，apply生成并应用；取消不应用。先恢复降噪层，再改底下的去抖/人像。详见 src/denoise/vendor/SOURCE.md；原音保留，源时间映射保留，裁切超出缓存需重做。

全局/蒙版用同一 GPU 管线供主预览与逐帧导出；人像/去抖/AI降噪各自生成可逆副本。不要一口气把全工程所有片段套同样参数：按场景、肤色、亮部和镜头衔接检查。工程变更进入正常撤销历史。不要改原片字节，不要上传素材。

配置文件 profile: color/neutral/portrait/landscape/monochrome 是本地视频风格起点；monochrome 独立黑白开关。whiteBalance: as-shot/custom/auto/daylight/cloudy/shade/tungsten/fluorescent 是相对视频预设标签，实际温度/色调由 temperature/tint 保存。
效果补充 vignette -100…100（负值压暗边缘）；grain/grainSize/grainRoughness 0…100，颗粒按源时间确定，预览/导出使用同一随机种子。
pointColors 最多8个，{id,color:[r,g,b],hueRange:1…180,satRange:.01…1,lumRange:.01…1,adjust:[hue,saturation,luminance]}。取样 RGB 坐标0…1，调节-100…100。属于传统颜色范围二级调色。
AI 降噪 `setup` 安装独立本地环境和校验模型；本机已安装。8-bit输入输出H.264 8-bit，10-bit输入输出HEVC Main10（hvc1），原音保留。模型浮点推理，并不把10-bit输入先压成8-bit。
当前显影与电影导出走 SDR 管线；没有启用 Adobe 式 HDR 编辑/原生 HDR 交付，不能用曝光或去朦胧冒称 HDR 恢复。肤色范围不是 AI 人像语义分割。
