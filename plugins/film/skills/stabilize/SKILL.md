---
name: stabilize
description: Stabilize a selected video clip locally with translation or rotation correction, adjustable crop or blurred feathered borders, original comparison and restore.
---

# Selected-clip stabilization

Read `edit` before changing the film. In the local enhanced build, use `openfilm stabilize --help` and `stabilize status` to identify the exact clip. The official npm version does not contain this enhancement.

`stabilize process --clip ID` makes a candidate without changing the film; `apply` also applies it. `original`, `processed` and `reset` compare or restore the retained source. Settings are explicit JSON:

```
openfilm stabilize apply --clip ID --settings '{"motion":"rigid","border":"auto","strength":45,"crop":5,"maxRotation":3,"region":"background"}'
```

- `motion`: `translate` only, or `rigid` translation plus rotation.
- `border`: `auto` uses one fixed automatic crop for the interval (at most 25%); `fixed` uses the chosen `crop` percent and reduces correction if needed to avoid black; `blur` keeps the full frame with feathered blurred edges.
- `strength` 0–100; `crop` 0–25; `maxRotation` 0–10 degrees; `region` background (ignore center subject) or all.

Keep tracks unlocked only when the user authorized it. A changed source/trim is a conflict: regenerate rather than bypass the guard. Work locally; do not upload footage. SDR Rec.709 only. Preserve the source and sound (AAC reencoded), CSS grade, placement and speed. Process with extra handles before final trimming when the user wants room to adjust. Beyond the processed interval, restore original and regenerate.

Apply stabilization before portrait enhancement. If portrait was applied later, restore it before changing the underlying stabilization, then regenerate portrait. Do not silently drop later processing. Review background lines, intended camera pans, face/body edges and the crop in motion. Sparse texture, large moving subjects, parallax, motion blur and rolling shutter can limit results; motion tracking coverage alone is not proof of good output.

Use `look` after editing and inspect a short render. Report only processing actually applied, settings, crop, and the review performed. Keep each shot independently editable in Studio.
