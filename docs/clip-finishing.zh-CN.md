# 镜后工坊 · OpenFilm 社区增强分支

这个分支给拍摄素材增加四种逐片段处理能力。它基于 [OpenFilm 主分支的 0055095b](https://github.com/openfilm/openfilm/commit/0055095baa10c9492d688dceb0f36aeb285e0b1d)，沿用 Cut 的时间线、Film 的播放器与导出器。官方已有 LUT 调色、滤镜、人脸修饰和背景移除。下表说明额外安装这个分支之后能做什么。

| 工作 | 分支增加的能力 | 在哪里用 |
| --- | --- | --- |
| 视频显影 | 逐片段调曝光、白平衡、曲线、色阶、HSL、分级色轮和局部蒙版。黑柔、白柔和辉光可分别调半径、阈值、强度。五帧取样给出一组建议，手调过的组可以锁定。 | 在 Cut 中选中视频或图片，打开「增强 → 视频显影」。命令为 `develop`。 |
| 人像增强 | 分别控制磨皮、美白、提亮、柔光、瘦脸、瘦身和长腿。先检查脸部、姿态和站姿覆盖，再生成副本。选定效果缺少可用检测时会提示。 | 选中视频，打开「增强 → 人像增强」。命令为 `portrait`。 |
| 视频防抖 | 用 OpenCV 跟踪画面特征，平滑平移或平移加旋转。可以限制旋转、调节强度，选固定裁切、自动裁切或模糊填边。 | 「增强 → 视频去抖」，或 `stabilize`。 |
| 时域降噪 | FastDVDnet 使用连续五帧，在本机生成降噪副本。可分别设噪声估计值和混合强度，并切回原片比较运动细节。 | 「增强 → AI 视频降噪」，或 `denoise`。首次使用先运行模型安装命令。 |

显影参数随片段保存在 `film.html` 的 `data-develop` 属性中，预览和导出读取同一组参数。人像、防抖和降噪将生成文件写入工程的 `assets/`。替换媒体时保留源片段时间映射，命令会检查轨道锁以及源片和裁切是否发生变化。「粘贴属性」可以单选显影、旧式滤镜或人像参数，人像参数粘贴后要针对目标片段重新生成。建议按防抖、人像、降噪的顺序生成副本。

布局菜单中的「剪辑」把素材库放在左侧，「调色」收起素材库并给检查器留出空间。已有布局会优先读取。

## 从源码使用

准备 Git、Node.js 22.18 或以上、pnpm 9.15.9，以及能从终端调用的 FFmpeg 和 ffprobe。

```sh
git clone --branch feat/clip-finishing https://github.com/2771096196/openfilm.git
cd openfilm
pnpm install --frozen-lockfile
pnpm --filter openfilm exec playwright-core install chromium --only-shell
pnpm dev
```

需要桌面窗口时，在仓库根目录运行 `pnpm dev:desktop`。可以用以下命令查看工程中的片段 ID，然后把示例路径和 ID 换成自己的。

```sh
node packages/openfilm/bin/openfilm.mjs develop status --project "/path/to/project"
node packages/openfilm/bin/openfilm.mjs develop analyze --project "/path/to/project" --clip shot-1
node packages/openfilm/bin/openfilm.mjs develop apply --project "/path/to/project" --clip shot-1 --settings '{"optics":{"glow":{"enabled":true,"amount":25}}}'
```

人像模型在第一次处理时下载并校验。降噪需要 FFmpeg、uv 和单独的 Python 环境。运行 `node packages/openfilm/bin/openfilm.mjs denoise setup` 安装，再用 `denoise model` 查看就绪状态。推理在本机执行。显影和降噪的验证范围是 SDR；使用 HDR 素材时先制作适合该流程的 SDR 副本。

## 验证范围

在 Apple Silicon macOS 上，用已有工程的副本检查了旧显影参数的读取、预览与旁路，并分别导出了 0.5 秒的 H.264 片段。另用短片跑过人像、防抖和降噪的生成、应用和切回原片。测试还覆盖 GPU 光学扩散、锁轨、过期处理结果、复制粘贴和原片时间映射。Windows、Linux 和打包安装版仍待实机验证。

该分支以源码形式发布。模型来源、固定版本及随附许可证见[第三方说明](../packages/openfilm/THIRD_PARTY_NOTICES.md)。详细参数见[显影与降噪](../plugins/film/skills/develop/SKILL.md)、[人像](../plugins/film/skills/portrait/SKILL.md)和[防抖](../plugins/film/skills/stabilize/SKILL.md)。
