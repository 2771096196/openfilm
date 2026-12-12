import {denoiseOf} from '../lib/denoise/settings.mjs';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { readProjectFilm, changeProjectFilm } from './film.mjs';
import { HttpError, json, readJson } from 'openfilm/kernel/server/http';
import { sampleFrames } from '../lib/portrait/diagnostics.mjs';
import { processPortrait } from '../lib/portrait/process.mjs';
import { settings, sourceKey, resultFields, toggleFields, draftFields } from '../lib/portrait/settings.mjs';
import { clipKind } from '../lib/film-doc.mjs';

export function findPortraitClip(value, id, {readOnly=false,settingsOnly=false}={}) {
  for (const track of value?.tracks ?? []) {
    const clip = track.clips.find((c) => c.id === id);
    if (!clip) continue;
    if (!readOnly&&!settingsOnly&&denoiseOf(clip)?.enabled) throw new HttpError(409, '请先恢复 AI 降噪原片，再修改前面的处理');
    if (!readOnly&&track.locked) throw new HttpError(409, 'Unlock the track before changing portrait enhancement');
    if (clipKind(clip.src) !== 'video' || clip.sound) throw new HttpError(422, 'Select a video clip');
    return clip;
  }
  throw new HttpError(404, 'The selected clip no longer exists');
}
const jobs = new Map();
let tail = Promise.resolve();
const exposed = (j) => ({ id: j.id, clipId: j.clipId, status: j.status, phase: j.phase, progress: j.progress,
  ...(j.result ? { result: j.result } : {}), ...(j.error ? { error: j.error } : {}) });

/** A retained job can be shared only when its source and intended result are identical. */
export const portraitRequestKey=(clip,config,analyzeOnly=false,samples=12)=>JSON.stringify([sourceKey(clip),settings(config),analyzeOnly,analyzeOnly?samples:null]);

export async function startPortrait(root, clipId, values, expected, {analyzeOnly=false,samples=12}={}) {
  if(analyzeOnly){try{sampleFrames(1,1,samples);}catch(e){throw new HttpError(400,e.message);}}
  root = resolve(root);
  const now = await readProjectFilm(root), clip = findPortraitClip(now.value, clipId,{readOnly:analyzeOnly});
  if (expected && sourceKey(clip) !== expected) throw new HttpError(409, 'The clip changed. Select it again.');
  let config;
  try { config = settings(values); } catch (e) { throw new HttpError(400, e.message); }
  const requestKey=portraitRequestKey(clip,config,analyzeOnly,samples);
  for (const j of jobs.values()) if (j.root === root && j.clipId === clipId && j.requestKey===requestKey && ['queued','running'].includes(j.status)) return exposed(j);
  for (const [id,j] of jobs) if (Date.now() - j.created > 3600000 && !['queued','running'].includes(j.status)) jobs.delete(id);
  const j = { id: randomUUID(), root, clipId, analyzeOnly, samples, requestKey, status: 'queued', phase: 'queued', progress: 0, created: Date.now(), controller: new AbortController() };
  jobs.set(j.id, j);
  tail = tail.catch(() => {}).then(async () => {
    if (j.controller.signal.aborted) return;
    j.status = 'running';
    try {
      j.result = await processPortrait(root, structuredClone(clip), config, { signal: j.controller.signal,analyzeOnly,samples,
        onProgress: (p) => { j.phase = p.phase; j.progress = p.progress; } });
      j.status = 'done'; j.progress = 1;
    } catch (e) { j.status = j.controller.signal.aborted ? 'cancelled' : 'failed'; j.error = e.message; }
  });
  return exposed(j);
}
export async function applyPortrait(root, id, change) {
  return changeProjectFilm(root, (value) => {
    const clip = findPortraitClip(value, id,{settingsOnly:change.mode==='settings'});
    const fields = change.mode==='settings'?draftFields(clip,change.settings):change.result ? resultFields(clip, change.result)
      : toggleFields(clip, change.mode === 'processed', change.mode === 'reset');
    Object.assign(clip, fields);
    return { value };
  });
}
export async function portraitRoutes(req, res, root, rest) {
  if (rest !== 'portrait' && !rest.startsWith('portrait/')) return false;
  if ((rest === 'portrait'||rest==='portrait/analyze') && req.method === 'POST') {
    const body = await readJson(req);
    json(res, 202, await startPortrait(root, body.clipId, body.settings, body.sourceKey,{analyzeOnly:rest==='portrait/analyze',samples:body.samples??12})); return true;
  }
  const id = rest.slice('portrait/'.length), job = jobs.get(id);
  if (!job || job.root !== resolve(root)) throw new HttpError(404, 'Portrait job not found');
  if (req.method === 'DELETE') {
    if (['queued','running'].includes(job.status)) { job.controller.abort(); job.status = 'cancelled'; }
    json(res,200,exposed(job)); return true;
  }
  if (req.method === 'GET') { json(res,200,exposed(job)); return true; }
  throw new HttpError(405,'Method not allowed');
}
