import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { readProjectFilm, changeProjectFilm } from './film.mjs';
import { HttpError, json, readJson } from 'openfilm/kernel/server/http';
import { processDenoise } from '../lib/denoise/process.mjs';
import { settings, sourceKey, resultFields, toggleFields } from '../lib/denoise/settings.mjs';
import { clipKind } from '../lib/film-doc.mjs';

export function findDenoiseClip(value, id) {
  for (const track of value?.tracks ?? []) {
    const clip = track.clips.find((c) => c.id === id);
    if (!clip) continue;
    if (track.locked) throw new HttpError(409, 'Unlock the track before changing denoise enhancement');
    if (clipKind(clip.src) !== 'video' || clip.sound) throw new HttpError(422, 'Select a video clip');
    return clip;
  }
  throw new HttpError(404, 'The selected clip no longer exists');
}
const jobs = new Map();
let tail = Promise.resolve();
const exposed = (j) => ({ id: j.id, clipId: j.clipId, status: j.status, phase: j.phase, progress: j.progress,
  ...(j.result ? { result: j.result } : {}), ...(j.error ? { error: j.error } : {}) });

export async function startDenoise(root, clipId, values, expected, { processor = processDenoise } = {}) {
  root = resolve(root);
  const now = await readProjectFilm(root), clip = findDenoiseClip(now.value, clipId);
  if (expected && sourceKey(clip) !== expected) throw new HttpError(409, 'The clip changed. Select it again.');
  let config;
  try { config = settings(values); } catch (e) { throw new HttpError(400, e.message); }
  const requestKey=JSON.stringify([sourceKey(clip),config]);
  for (const j of jobs.values()) if (j.root === root && j.clipId === clipId && j.requestKey===requestKey && ['queued','running'].includes(j.status)) return exposed(j);
  for (const [id,j] of jobs) if (Date.now() - j.created > 3600000 && !['queued','running'].includes(j.status)) jobs.delete(id);
  const j = { id: randomUUID(), root, clipId, requestKey, status: 'queued', phase: 'queued', progress: 0, created: Date.now(), controller: new AbortController() };
  jobs.set(j.id, j);
  tail = tail.catch(() => {}).then(async () => {
    if (j.controller.signal.aborted) return;
    j.status = 'running';
    try {
      j.result = await processor(root, structuredClone(clip), config, { signal: j.controller.signal,
        onProgress: (p) => { j.phase = p.phase; j.progress = p.progress; } });
      j.status = 'done'; j.progress = 1;
    } catch (e) { j.status = j.controller.signal.aborted ? 'cancelled' : 'failed'; j.error = e.message; }
  });
  return exposed(j);
}
export async function applyDenoise(root, id, change) {
  return changeProjectFilm(root, (value) => {
    const clip = findDenoiseClip(value, id);
    const fields = change.result ? resultFields(clip, change.result)
      : toggleFields(clip, change.mode === 'processed', change.mode === 'reset');
    Object.assign(clip, fields);
    return { value };
  });
}
export async function denoiseRoutes(req, res, root, rest) {
  if (rest !== 'denoise' && !rest.startsWith('denoise/')) return false;
  if (rest === 'denoise' && req.method === 'POST') {
    const body = await readJson(req);
    json(res, 202, await startDenoise(root, body.clipId, body.settings, body.sourceKey)); return true;
  }
  const id = rest.slice('denoise/'.length), job = jobs.get(id);
  if (!job || job.root !== resolve(root)) throw new HttpError(404, 'Denoise job not found');
  if (req.method === 'DELETE') {
    if (['queued','running'].includes(job.status)) { job.controller.abort(); job.status = 'cancelled'; }
    json(res,200,exposed(job)); return true;
  }
  if (req.method === 'GET') { json(res,200,exposed(job)); return true; }
  throw new HttpError(405,'Method not allowed');
}
