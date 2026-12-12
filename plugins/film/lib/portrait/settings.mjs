/** Shared by the inspector, CLI and processing worker. All effects are opt-in. */
export const EFFECTS = ['smooth', 'whiten', 'brighten', 'glow', 'faceSlim', 'bodySlim', 'legs'];
export const PRESETS = {
  off: { smooth: 0, whiten: 0, brighten: 0, glow: 0, faceSlim: 0, bodySlim: 0, legs: 0, texture: 70, disabledEffects: [] },
  natural: { smooth: 30, whiten: 15, brighten: 10, glow: 8, faceSlim: 12, bodySlim: 8, legs: 6, texture: 75, disabledEffects: [] },
  beauty: { smooth: 65, whiten: 35, brighten: 20, glow: 22, faceSlim: 35, bodySlim: 25, legs: 22, texture: 50, disabledEffects: [] },
};
export function settings(value = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Portrait settings must be an object');
  const out = structuredClone(PRESETS.off);
  for (const [key, v] of Object.entries(value)) {
    if (!Object.hasOwn(out, key)) throw new Error(`Unknown portrait control: ${key}`);
    if (key === 'disabledEffects') {
      if (!Array.isArray(v) || v.some((effect) => !EFFECTS.includes(effect))) throw new Error('Invalid portrait effect switch');
      out.disabledEffects = [...new Set(v)].sort((a,b) => EFFECTS.indexOf(a)-EFFECTS.indexOf(b));
      continue;
    }
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 100) throw new Error(`${key} must be between 0 and 100`);
    out[key] = Math.round(v);
  }
  return out;
}
export const active = (v) => EFFECTS.some((key) => v[key] > 0 && !v.disabledEffects?.includes(key));
/** Switches keep the saved strength; rendering alone receives zero for disabled items. */
export function effective(value) { const out=settings(value);for (const key of out.disabledEffects) out[key]=0;return out; }
export function portraitOf(clip) {
  try {
    const p = JSON.parse(clip?.attrs?.['data-portrait'] ?? 'null');
    if (!p || p.version !== 1 || typeof p.original !== 'string' || typeof p.processed !== 'string'
      || !Number.isFinite(p.start) || !Number.isFinite(p.end) || p.start < 0 || p.end <= p.start) return null;
    if (clip.src !== (p.enabled ? p.processed : p.original)) return null;
    return { ...p, settings: settings(p.settings) };
  } catch { return null; }
}
/** Draft controls are persisted independently: they have not changed the clip's pixels. */
export function draftOf(clip) {
 try { const d=JSON.parse(clip?.attrs?.['data-portrait-draft']??'null');return d?.version===1?settings(d.settings):null; } catch { return null; }
}
/** Saved controls remain reusable even when a later processed layer owns the current source. */
export function parametersOf(clip) {
 const draft=draftOf(clip);if(draft)return draft;
 try{const p=JSON.parse(clip?.attrs?.['data-portrait']??'null');return p?.version===1&&p.settings?settings(p.settings):null;}catch{return null;}
}
export function draftFields(clip,value) {
 const config=settings(value),attrs={...clip.attrs},applied=portraitOf(clip);
 if(applied&&JSON.stringify(config)===JSON.stringify(applied.settings))delete attrs['data-portrait-draft'];
 else attrs['data-portrait-draft']=JSON.stringify({version:1,settings:config});
 return {attrs};
}
export const sourceKey = (clip) => JSON.stringify([clip.id, clip.src, clip.time ?? null, clip.attrs?.['data-portrait'] ?? null,clip.attrs?.['data-portrait-draft']??null]);

export const inspectionKey = (clip) => JSON.stringify([clip.id,clip.src,clip.time??null,clip.attrs?.['data-portrait']??null]);
export function sourceInterval(clip, sourceDuration) {
  const p = portraitOf(clip);
  const offset = p?.enabled ? p.start : 0;
  const start = offset + (clip.time?.[0] ?? 0);
  const end = clip.time?.[1] != null ? offset + clip.time[1] : p?.enabled ? p.end : sourceDuration;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || end > sourceDuration + 0.05) throw new Error('The clip has an invalid source interval');
  return { src: p?.original ?? clip.src, start, end: Math.min(end, sourceDuration) };
}
export function resultFields(clip, result) {
  if (sourceKey(clip) !== result.sourceKey) throw new Error('The source, trim or draft controls changed during processing. Generate again.');
  if(result.analyzed||typeof result.src!=='string')throw new Error('Detection alone has no processed video to apply');
  const meta = { version: 1, original: result.original, processed: result.src,
    start: result.start, end: result.end, enabled: true, settings: settings(result.settings), coverage: result.coverage };
  const attrs={...clip.attrs,'data-portrait':JSON.stringify(meta)};delete attrs['data-portrait-draft'];
  return { src: result.src, time: [0, result.end - result.start], attrs };
}
/** Mapping is retained while toggled off so trims/splits can still be reversed exactly. */
export function toggleFields(clip, enabled, reset = false) {
  const p = portraitOf(clip);
  if (!p) throw new Error('This clip has no portrait enhancement');
  const from = clip.time?.[0] ?? 0;
  const to = clip.time?.[1] ?? (p.enabled ? p.end - p.start : p.end);
  const delta = p.enabled === enabled ? 0 : enabled ? -p.start : p.start;
  const time = [from + delta, to + delta];
  if (enabled && (time[0] < -0.001 || time[1] > p.end - p.start + 0.001)) throw new Error('The trim extends beyond the processed range. Generate again.');
  const attrs = { ...clip.attrs };
  if (reset) delete attrs['data-portrait'];
  else attrs['data-portrait'] = JSON.stringify({ ...p, enabled });
  return { src: enabled ? p.processed : p.original, time, attrs };
}
