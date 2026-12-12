---
name: develop
description: Color-correct SDR clips with exposure, curves, levels, HSL, masks, black mist, glow, white mist and local AI video denoising while preserving manual adjustments.
---

# Develop a clip

Run `openfilm develop status --project FOLDER` and pick the exact clip ID. Work on SDR Rec.709 footage or stills. Analyze a selection with `openfilm develop analyze --project FOLDER --clip ID`. It samples five frames without editing the film. Use `auto` to apply the suggestion or `apply --settings JSON_OR_FILE` to merge specific controls. Manual groups in `manualLocks` stay protected. Only use `--force` when requested.

In Cut, select a video or still and open Enhance. The inspector and command both write the clip's `data-develop`. Adjust light, white balance, curves, levels, HSL, wheels, point colors, detail and local masks. A clip accepts up to eight radial, linear, brush, skin-range or luminance masks. Preserve other groups, source and trim. Keep existing LUTs and CSS filters. Check the selected frame, neighboring shots and a short movie export.

Black mist, glow and white mist are independent entries under `optics`. Each has `enabled`, `amount`, `radius` and `threshold`. Use the individual switch or add `optics` to the existing `disabledGroups` to bypass it without clearing its values. The automatic suggestion does not enable these effects.

```sh
openfilm develop apply --project /path/to/project --clip shot-1 --settings '{"optics":{"glow":{"enabled":true,"amount":25}}}'
```

For five-frame temporal denoising use `openfilm denoise model` to check the local model and `denoise setup` to install it. Use `process` for a candidate or `apply` to use it on the clip. Noise is 5 to 55, strength 0 to 100. Inspect motion and fine detail. `original`, `processed` and `reset` preserve the clip's mapping to source time. Restore the denoise layer before editing the underlying portrait or stabilization result.

The [Chinese control reference](SKILL.zh-CN.md) lists the settings for each group.
