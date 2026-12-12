export const DEFAULTS={noise:10,strength:60,device:'auto'};
export function settings(value={}){const out={...DEFAULTS};for(const [k,v] of Object.entries(value)){if(!Object.hasOwn(out,k))throw new Error('Unknown denoise control');if(k==='device'){if(!['auto','cpu'].includes(v))throw new Error('device must be auto or cpu');}else if(typeof v!=='number'||!Number.isFinite(v)||v<(k==='noise'?5:0)||v>(k==='noise'?55:100))throw new Error('Invalid denoise '+k);out[k]=v;}return out;}
export function denoiseOf(clip) {
  try {
    const p = JSON.parse(clip?.attrs?.['data-denoise'] ?? 'null');
    if (!p || p.version !== 1 || typeof p.original !== 'string' || typeof p.processed !== 'string'
      || !Number.isFinite(p.start) || !Number.isFinite(p.end) || p.start < 0 || p.end <= p.start) return null;
    if (clip.src !== (p.enabled ? p.processed : p.original)) return null;
    return { ...p, settings: settings(p.settings) };
  } catch { return null; }
}
export const sourceKey = (clip) => JSON.stringify([clip.id, clip.src, clip.time ?? null, clip.attrs?.['data-denoise'] ?? null]);
export function sourceInterval(clip, sourceDuration) {
  const p = denoiseOf(clip);
  const offset = p?.enabled ? p.start : 0;
  const start = offset + (clip.time?.[0] ?? 0);
  const end = clip.time?.[1] != null ? offset + clip.time[1] : p?.enabled ? p.end : sourceDuration;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || end > sourceDuration + 0.05) throw new Error('The clip has an invalid source interval');
  return { src: p?.original ?? clip.src, start, end: Math.min(end, sourceDuration) };
}
export function resultFields(clip, result) {
  if (sourceKey(clip) !== result.sourceKey) throw new Error('The source or trim changed during processing. Generate again.');
  const meta = { version: 1, original: result.original, processed: result.src,
    start: result.start, end: result.end, enabled: true, settings: settings(result.settings), coverage: result.coverage };
  return { src: result.src, time: [0, result.end - result.start],
    attrs: { ...clip.attrs, 'data-denoise': JSON.stringify(meta) } };
}
/** Mapping is retained while toggled off so trims/splits can still be reversed exactly. */
export function toggleFields(clip, enabled, reset = false) {
  const p = denoiseOf(clip);
  if (!p) throw new Error('This clip has no AI denoising');
  const from = clip.time?.[0] ?? 0;
  const to = clip.time?.[1] ?? (p.enabled ? p.end - p.start : p.end);
  const delta = p.enabled === enabled ? 0 : enabled ? -p.start : p.start;
  const time = [from + delta, to + delta];
  if (enabled && (time[0] < -0.001 || time[1] > p.end - p.start + 0.001)) throw new Error('The trim extends beyond the processed range. Generate again.');
  const attrs = { ...clip.attrs };
  if (reset) delete attrs['data-denoise'];
  else attrs['data-denoise'] = JSON.stringify({ ...p, enabled });
  return { src: enabled ? p.processed : p.original, time, attrs };
}
