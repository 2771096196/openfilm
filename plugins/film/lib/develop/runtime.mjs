import { active, developOf } from './settings.mjs';
import { DevelopRenderer } from './gpu.mjs';

let renderer;
const clips = new Map();
const previews = new Map();
const properties = ['position', 'left', 'top', 'right', 'bottom', 'width', 'height', 'margin', 'transform',
  'transformOrigin', 'translate', 'rotate', 'scale', 'objectFit', 'objectPosition', 'objectViewBox', 'borderRadius',
  'clipPath', 'filter', 'opacity', 'mixBlendMode', 'visibility', 'display', 'zIndex', 'boxShadow'];

window.addEventListener('message', ({ source, data }) => {
  if (source !== parent || data?.type !== 'openfilm-develop-preview') return;
  if (data.settings) previews.set(data.clipId, data.settings);
  else previews.delete(data.clipId);
  const clip = clips.get(data.clipId);
  if (clip?.el?.isConnected) paintDevelop(clip);
});

const style = document.createElement('style');
style.textContent = '[data-develop-source]{-webkit-mask-image:linear-gradient(transparent,transparent)!important}';
document.head.append(style);

function clearPicture(clip) {
  clip.developCanvas?.remove();
  clip.developCanvas = null;
  clip.developSource?.removeAttribute('data-develop-source');
  clip.developSource = null;
}

export function disposeDevelop(clip) {
  clearPicture(clip);
  if (clips.get(clip.id) === clip) {
    clips.delete(clip.id);
    previews.delete(clip.id);
  }
}

export function paintDevelop(clip) {
  if (clip.kind !== 'video' && clip.kind !== 'still') return;
  clips.set(clip.id, clip);
  const saved = clip.row?.attrs?.['data-develop'];
  if (clip.developSaved !== saved) {
    clip.developSaved = saved;
    const settings = developOf(clip.row);
    clip.developSettings = active(settings) ? settings : null;
  }
  const preview = previews.get(clip.id);
  const settings = preview ? (active(preview) ? preview : null) : clip.developSettings;
  if (!settings) {
    if (clip.developCanvas) clearPicture(clip);
    return;
  }
  if (!clip.shown) {
    if (clip.developCanvas) clip.developCanvas.style.visibility = 'hidden';
    return;
  }
  if (clip.kind === 'video' && clip.el.readyState < 2) return;
  // Cut's live LUT and vision effects can provide the displayed pixels on a sibling canvas.
  let source = clip.el;
  if (source.hasAttribute('data-film-vision-source') || source.hasAttribute('data-film-lut-source')) {
    const sibling = source.nextElementSibling;
    if (sibling instanceof HTMLCanvasElement &&
      (sibling.dataset.filmVision === clip.id || sibling.dataset.filmLut === clip.id)) source = sibling;
  }
  renderer ??= new DevelopRenderer();
  const result = renderer.draw(source, settings, clip.kind === 'video' ? clip.el.currentTime : 0);
  if (!result) return;
  if (!clip.developCanvas) {
    clip.developCanvas = document.createElement('canvas');
    clip.developCanvas.setAttribute('aria-hidden', 'true');
    clip.developCanvas.dataset.developPicture = clip.id;
  }
  const canvas = clip.developCanvas;
  // Keep the native effect canvas immediately after its video (followVideo); put our result after it.
  if (source === clip.el) {
    if (canvas.nextElementSibling !== source) source.before(canvas);
  } else if (source.nextElementSibling !== canvas) source.after(canvas);
  if (clip.developSource !== source) clip.developSource?.removeAttribute('data-develop-source');
  clip.developSource = source;
  const css = getComputedStyle(source);
  for (const key of properties) canvas.style[key] = css[key];
  canvas.style.pointerEvents = 'none';
  if (canvas.width !== result.width || canvas.height !== result.height) {
    canvas.width = result.width;
    canvas.height = result.height;
  }
  const ctx = canvas.getContext('2d');
  ctx.globalCompositeOperation = 'copy';
  ctx.drawImage(result, 0, 0);
  source.setAttribute('data-develop-source', '');
}
