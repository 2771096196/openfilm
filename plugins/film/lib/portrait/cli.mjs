import { parseArgs } from 'node:util';
import { existsSync, readFileSync } from 'node:fs';
import { locate } from '../shared.mjs';
import { readProjectFilm } from '../../server/film.mjs';
import { findPortraitClip, applyPortrait } from '../../server/portrait.mjs';
import { PRESETS, settings, portraitOf, draftOf } from './settings.mjs';
import { processPortrait } from './process.mjs';

const HELP = `openfilm portrait <status|analyze|settings|process|apply|original|processed|reset> [options]

  status       list clip ids, current settings and detection coverage
  analyze      sample face/body/standing-leg detection locally; no processed video or film write
  settings     save draft controls only; generate/apply later
  process      make a processed copy; leave the film unchanged
  apply        process, then apply to the clip if its source/trim still matches
  original     show the source again, retaining the enhancement settings
  processed    show the retained enhanced copy again
  reset        restore original and remove enhancement metadata

  --project <folder>       project containing film.html (default: current project)
  --clip <id>              exact video clip id (from status)
  --samples <1–60>        sampled detection frames (default: 12)
  --preset natural|beauty  starting values (default: natural)
  --settings <json|file>   explicit settings; replaces preset when supplied

Controls, 0–100: smooth, whiten, brighten, glow, faceSlim, bodySlim, legs, texture.
Zero disables an effect; disabledEffects:["smooth","legs",…] also turns items off while retaining strengths.
Panel settings are drafts until Generate and apply. A retained whole-effect switch compares immediately.
texture controls how much detail smoothing preserves.
Example: --settings '{"smooth":30,"whiten":15,"faceSlim":12,"texture":75}'
This changes only those three effects. Models and media run locally. Original media and audio stay.
First use downloads checksum-verified MediaPipe models. SDR video only. One primary person;
missing/occluded faces and incomplete or horizontal legs are skipped. Review coverage and the result.
Ctrl-C cancels processing without changing the film. Project changes use source-relative reversible metadata.`;

export async function portraitCli(args) {
  const { values: o, positionals: p } = parseArgs({ args, allowPositionals: true, options: {
    project: { type: 'string' }, clip: { type: 'string' }, preset: { type: 'string' }, settings: { type: 'string' }, samples: {type:'string'}, help: { type: 'boolean', short: 'h' },
  } });
  if (o.help || !p.length) { console.log(HELP); return; }
  const action = p[0];
  if (!['status','analyze','settings','process','apply','original','processed','reset'].includes(action)) throw new Error(`Unknown portrait action: ${action}`);
  const root = locate(o.project || '.').dir;
  const film = await readProjectFilm(root);
  if (action === 'status') {
    console.log(JSON.stringify({ clips: film.value?.tracks.flatMap((t) => t.clips.map((c) => ({ id: c.id, src: c.src, time: c.time, locked: !!t.locked, portrait: portraitOf(c), draft:draftOf(c) }))) ?? [] }, null, 2)); return;
  }
  if (!o.clip) throw new Error('--clip is required; use portrait status to find it');
  const clip = findPortraitClip(film.value, o.clip,{readOnly:action==='analyze',settingsOnly:action==='settings'});
  if (['original','processed','reset'].includes(action)) {
    await applyPortrait(root, o.clip, { mode: action }); console.log(JSON.stringify({ clip: o.clip, mode: action })); return;
  }
  const preset = o.preset || 'natural';
  if (!Object.hasOwn(PRESETS, preset)) throw new Error(`Unknown portrait preset: ${preset}`);
  const config = settings(o.settings ? JSON.parse(existsSync(o.settings) ? readFileSync(o.settings,'utf8') : o.settings) : o.preset?PRESETS[preset]:draftOf(clip)??PRESETS[preset]);
  if(action==='settings'){await applyPortrait(root,o.clip,{mode:'settings',settings:config});console.log(JSON.stringify({clip:o.clip,draft:config,applied:false}));return;}
  const abort = new AbortController(), cancel = () => abort.abort();
  process.once('SIGINT',cancel); process.once('SIGTERM',cancel);
  let last = '';
  try {
    const result = await processPortrait(root, clip, config, { signal: abort.signal, analyzeOnly:action==='analyze',samples:o.samples?Number(o.samples):12,onProgress: (x) => {
      const line = `${x.phase} ${Math.floor(x.progress * 20) * 5}%`;
      if (line !== last) { console.error(`portrait: ${line}`); last = line; }
    } });
    if (action === 'apply') { abort.signal.throwIfAborted(); await applyPortrait(root, o.clip, { result }); }
    console.log(JSON.stringify({ ...result, applied: action === 'apply' }, null, 2));
  } finally { process.removeListener('SIGINT',cancel); process.removeListener('SIGTERM',cancel); }
}
