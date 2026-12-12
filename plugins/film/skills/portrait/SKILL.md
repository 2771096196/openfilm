---
name: portrait
description: Use when enhancing a selected OpenFilm video clip with skin smoothing, whitening, brightening, soft glow, face or body slimming, or leg lengthening, and when comparing or restoring an enhanced clip.
---

# Portrait enhancement

This build provides `openfilm portrait --help`. It processes locally with MediaPipe face/pose landmarks and a WebGL renderer. It analyzes the clip first, smooths tracks symmetrically, interpolates only brief matching face gaps, and fades effects around longer tracking losses. Body warps use person segmentation to constrain the affected background region. It keeps the original and creates a source-interval copy under `assets/portrait/`. The inspector's Enhance → Portrait enhancement uses the same engine and its normal undo queue.

Read `edit` before changing a film. Run `openfilm portrait status` in its folder and use the exact clip id. A locked track must stay locked unless the user asks to unlock it. If the user has selected a clip, work on that clip; do not choose another person or process the entire library.

For a complete preset:

```sh
openfilm portrait apply --clip person --preset natural
```

`beauty` is stronger. Both can be customized. For only the effects the person named, supply explicit settings instead of a preset:

```sh
openfilm portrait apply --clip person --settings '{"smooth":30,"whiten":15,"faceSlim":12,"texture":75}'
```

Unspecified effects are zero. `disabledEffects:["smooth","legs"]` switches individual items off without discarding their saved strengths. Controls are 0–100: `smooth`, `whiten`, `brighten`, `glow`, `faceSlim`, `bodySlim`, `legs`; `texture` retains detail during smoothing. Do not map "smooth skin" to whole-body reshaping.

`analyze --clip person --samples 12` samples local face, body and complete standing-leg eligibility without creating processed video or editing the film. Its `coverage.sampled` is a sampled estimate, and `coverage.effects.eligible` describes potentially supported requested effects; `applied` stays empty. No face landmarks does not mean no person: a back view, small face, occlusion or blur can prevent face effects while pose detection succeeds. Do not claim face slimming, smoothing, or leg lengthening from person presence alone.

`settings --clip person --settings '{"smooth":30,"disabledEffects":["smooth"]}'` persists draft controls only. The inspector, CLI and attribute paste share `data-portrait-draft`; controls are not a live pixel effect. The inspector shows ungenerated, pending, enabled/disabled and invalid-cache states separately. Generate/apply is required after changing individual switches or strengths. A retained overall FX switch compares original/processed media immediately without losing values. Draft edits during generation invalidate the old result. Controls can be copied from a clip beneath a later denoise layer and pasted as a draft without changing either media cache. Restore the later layer before generating or toggling the underlying portrait effect.

`process` instead of `apply` makes a candidate without changing the film. `original` and `processed` compare a retained enhancement; `reset` restores source and removes its settings. Each takes `--clip`. A source/trim changed during processing is a conflict: read status and regenerate; do not bypass the check or hand-edit the source mapping. Reprocessing always starts from original media.

Check the returned `coverage`: missing faces and incomplete/occluded or horizontal legs are skipped. Review a short rendered stretch, including frame transitions, jaw outlines, skin texture, nearby straight background lines, and audio sync. Run `openfilm look` after the edit and a short `render` when the user asks to export. A detected landmark does not prove flattering results.

This version processes SDR footage and one primary subject. HDR requires an explicit color-managed conversion first. It is not background inpainting or a multibody identity tracker. Keep strengths conservative around crossings, profile faces and cluttered backgrounds; tell the user when requested parts were not detected. Do not apply beauty to an undetected scene by blurring the whole image. No cloud upload or paid media generation is needed; the first run downloads pinned models only.
