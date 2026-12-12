import { parseArgs } from 'node:util';
import { existsSync, readFileSync } from 'node:fs';
import { locate } from '../shared.mjs';
import { readProjectFilm } from '../../server/film.mjs';
import { findDenoiseClip, applyDenoise } from '../../server/denoise.mjs';
import { DEFAULTS, settings, denoiseOf } from './settings.mjs';
import { processDenoise } from './process.mjs';

const HELP = `openfilm denoise status|setup|model|process|apply|original|processed|reset --project FOLDER --clip ID --settings JSON_OR_FILE
Local FastDVDnet five-frame neural video denoising, MIT. Controls: noise 5…55 (sigma in 8-bit values), strength 0…100, device auto|cpu.
process generates a reversible cache; apply also changes the selected clip; original/processed compare, reset restores source-relative trims.
Models and footage stay local. Auto uses Apple MPS when available. SDR Rec.709 only. Best suited to fine random noise; review moving detail/scene cuts.
Install the local Python environment and checksum-verified model per the development manual.`;

export async function denoiseCli(args) {
  const { values: o, positionals: p } = parseArgs({ args, allowPositionals: true, options: {
    project: { type: 'string' }, clip: { type: 'string' }, settings: { type: 'string' }, help: { type: 'boolean', short: 'h' },
  } });
  if (o.help || !p.length) { console.log(HELP); return; }
  const action = p[0];
  if (!['setup','model','status','process','apply','original','processed','reset'].includes(action)) throw new Error(`Unknown denoise action: ${action}`);
  if (p[0] === 'setup') { console.log(JSON.stringify(await (await import('./install.mjs')).installDenoise(),null,2)); return; }
  if (p[0] === 'model') { console.log(JSON.stringify(await (await import('./process.mjs')).modelStatus(),null,2)); return; }
  const root = locate(o.project || '.').dir;
  const film = await readProjectFilm(root);
  if (action === 'status') {
    console.log(JSON.stringify({ clips: film.value?.tracks.flatMap((t) => t.clips.map((c) => ({ id: c.id, src: c.src, time: c.time, locked: !!t.locked, denoise: denoiseOf(c) }))) ?? [] }, null, 2)); return;
  }
  if (!o.clip) throw new Error('--clip is required; use denoise status to find it');
  const clip = findDenoiseClip(film.value, o.clip);
  if (['original','processed','reset'].includes(action)) {
    await applyDenoise(root, o.clip, { mode: action }); console.log(JSON.stringify({ clip: o.clip, mode: action })); return;
  }
  const config = settings(o.settings ? JSON.parse(existsSync(o.settings) ? readFileSync(o.settings,'utf8') : o.settings) : DEFAULTS);
  const abort = new AbortController(), cancel = () => abort.abort();
  process.once('SIGINT',cancel); process.once('SIGTERM',cancel);
  let last = '';
  try {
    const result = await processDenoise(root, clip, config, { signal: abort.signal, onProgress: (x) => {
      const line = `${x.phase} ${Math.floor(x.progress * 20) * 5}%`;
      if (line !== last) { console.error(`denoise: ${line}`); last = line; }
    } });
    if (action === 'apply') { abort.signal.throwIfAborted(); await applyDenoise(root, o.clip, { result }); }
    console.log(JSON.stringify({ ...result, applied: action === 'apply' }, null, 2));
  } finally { process.removeListener('SIGINT',cancel); process.removeListener('SIGTERM',cancel); }
}
