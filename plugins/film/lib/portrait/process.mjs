import { createReadStream, existsSync, lstatSync, statSync } from 'node:fs';
import { mkdir, readFile, writeFile, rename, rm } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { launch, listenLocal } from '../host.mjs';
import { ffmpeg, write, kill } from '../shared.mjs';
import { readable, inside } from 'openfilm/kernel/server/files';
import { settings, active, effective, portraitOf, sourceInterval, sourceKey, inspectionKey } from './settings.mjs';
import { sampleFrames, effectsReport, diagnosticReasons } from './diagnostics.mjs';

const run = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.resolve('openfilm/package.json'));
const VISION = dirname(require.resolve('openfilm-portrait-vision'));
const MODELS = {
  'face_landmarker.task': ['face_landmarker/face_landmarker/float16/1/face_landmarker.task', '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff'],
  'pose_landmarker_lite.task': ['pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task', '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a'],
};
const digest = (data) => createHash('sha256').update(data).digest('hex');
const modelHome = () => process.env.OPENFILM_PORTRAIT_MODELS || join(homedir(), '.openfilm', 'models', 'portrait-v1');
export async function ensureModels(signal) {
  const dir = modelHome(); await mkdir(dir, { recursive: true });
  for (const [name, [path, sha]] of Object.entries(MODELS)) {
    signal?.throwIfAborted();
    const file = join(dir, name);
    if (existsSync(file) && digest(await readFile(file)) === sha) continue;
    const res = await fetch(`https://storage.googleapis.com/mediapipe-models/${path}`, { signal: AbortSignal.any([signal ?? new AbortController().signal, AbortSignal.timeout(120000)]) });
    if (!res.ok) throw new Error(`Cannot download portrait model (${res.status})`);
    const data = Buffer.from(await res.arrayBuffer());
    if (digest(data) !== sha) throw new Error(`Portrait model checksum mismatch: ${name}`);
    const tmp = `${file}.${randomUUID()}.tmp`;
    await writeFile(tmp, data); await rename(tmp, file);
  }
  return dir;
}

/** A private, job-scoped origin: only explicit worker assets and this job's prepared video are served. */
async function workerSite(media, models) {
  const token = randomUUID();
  const assets = new Map();
  for (const name of ['runner.mjs', 'body.mjs', 'tracking.mjs','settings.mjs','diagnostics.mjs']) assets.set(name, join(HERE, name));
  for (const name of ['renderer', 'shaders', 'mask', 'landmarks', 'face', 'warp', 'onefilter']) assets.set(`vendor/${name}.js`, join(HERE, 'vendor', `${name}.js`));
  assets.set('vision/vision_bundle.mjs', join(VISION, 'vision_bundle.mjs'));
  for (const name of ['vision_wasm_internal.js','vision_wasm_internal.wasm','vision_wasm_nosimd_internal.js','vision_wasm_nosimd_internal.wasm']) {
    assets.set(`vision/wasm/${name}`, join(VISION, 'wasm', name));
  }
  for (const name of Object.keys(MODELS)) assets.set(`models/${name}`, join(models, name));
  assets.set('media.mp4', media);
  const server = createServer((req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (!['GET','HEAD'].includes(req.method) || !path.startsWith(`/${token}/`)) { res.writeHead(404); res.end(); return; }
    const name = path.slice(token.length + 2);
    if (!name) { res.setHeader('content-type','text/html'); res.end('<script type="module" src="./runner.mjs"></script>'); return; }
    const file = assets.get(name);
    if (!file || !existsSync(file)) { res.writeHead(404); res.end(); return; }
    const size = statSync(file).size;
    const mime = { '.js':'application/javascript','.mjs':'application/javascript','.wasm':'application/wasm','.mp4':'video/mp4' }[extname(file)] || 'application/octet-stream';
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
    const start = range ? Number(range[1]) : 0;
    const end = range?.[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start > end || start >= size) { res.writeHead(416); res.end(); return; }
    res.writeHead(range ? 206 : 200, { 'content-type': mime, 'accept-ranges': 'bytes', 'content-length': end - start + 1,
      ...(range ? { 'content-range': `bytes ${start}-${end}/${size}` } : {}) });
    if (req.method === 'HEAD') res.end(); else createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res);
  });
  const port = await listenLocal(server);
  return { url: `http://127.0.0.1:${port}/${token}/`, close: () => new Promise((ok) => { server.closeAllConnections(); server.close(ok); }) };
}

export async function processPortrait(root, clip, options, { signal = new AbortController().signal, onProgress = () => {}, analyzeOnly=false, samples=12 } = {}) {
  const config = settings(options),renderConfig=effective(config);
  if(analyzeOnly)sampleFrames(1,1,samples);
  if (!analyzeOnly && !active(config)) throw new Error('Choose an effect, or use Restore original');
  if(!analyzeOnly&&clip.attrs?.['data-portrait']&&!portraitOf(clip))throw new Error('The portrait cache no longer matches this source. Restore later layers before processing again.');
  const original = portraitOf(clip)?.original ?? clip.src;
  const file = readable(root, original);
  const sourceStat = statSync(file);
  const { stdout } = await run('ffprobe', ['-v','error','-show_streams','-show_format','-of','json',file], { timeout: 30000 });
  const facts = JSON.parse(stdout), video = facts.streams?.find((s) => s.codec_type === 'video');
  if (!video || !Number(facts.format?.duration)) throw new Error('Select a video clip with a known duration');
  if (['smpte2084','arib-std-b67'].includes(video.color_transfer)) throw new Error('HDR footage: convert to SDR Rec.709 before portrait enhancement');
  if (video.color_primaries && !['bt709','unknown','unspecified'].includes(video.color_primaries)) throw new Error('Convert this footage to SDR Rec.709 before portrait enhancement');
  const interval = sourceInterval(clip, Number(facts.format.duration));
  const duration = interval.end - interval.start;
  const [n,d] = (video.avg_frame_rate || video.r_frame_rate || '30/1').split('/').map(Number);
  const fps = n > 0 && d > 0 ? n / d : 30;
  if (fps > 120) throw new Error('Portrait enhancement supports source frame rates up to 120 fps');
  const rate = `${n > 0 ? n : 30}/${d > 0 ? d : 1}`;
  const key = digest(JSON.stringify({ engine: analyzeOnly?4:11, analyzeOnly, samples:analyzeOnly?samples:undefined, original, size: sourceStat.size, mtime: sourceStat.mtimeMs, interval, config:analyzeOnly?undefined:config, rate })).slice(0,24);
  const rel = `assets/portrait/${key}.mp4`;
  const output = analyzeOnly?null:inside(root, rel);
  // Tool-owned cache paths are deliberately excluded by files.inside(). Never follow a planted cache symlink.
  let work = resolve(root);
  for (const part of ['.film', 'cache', analyzeOnly?'portrait-analysis':'portrait', key]) {
    work = join(work, part);
    if (existsSync(work) && lstatSync(work).isSymbolicLink()) throw new Error('Portrait cache must not be a symbolic link');
  }
  await mkdir(work, { recursive: true }); if(output)await mkdir(dirname(output), { recursive: true });
  const summary = join(work, 'result.json');
  const result = (coverage) => ({ sourceKey: sourceKey(clip), original, ...(analyzeOnly?{analyzed:true,inspectionKey:inspectionKey(clip)}:{src:rel}), start: interval.start, end: interval.end, settings: config, coverage:{...coverage,effects:effectsReport(coverage,config)} });
  if (existsSync(summary) && (analyzeOnly || output&&existsSync(output)&&statSync(output).size>0)) return result(JSON.parse(await readFile(summary, 'utf8')));
  onProgress({ phase: 'models', progress: 0.02 });
  const models = await ensureModels(signal); signal.throwIfAborted();
  const proxy = join(work, `${randomUUID()}-input.mp4`), tmp = join(work, `${randomUUID()}-output.mp4`);
  let browser, site, encoder, prepare;
  const stop = () => { if (prepare) kill(prepare.proc); if (encoder) kill(encoder.proc); void browser?.close(); };
  signal.addEventListener('abort', stop, { once: true });
  try {
    onProgress({ phase: 'prepare', progress: 0.05 });
    // A bounded source interval in a browser-decodable all-I-frame proxy. Rotation is applied by ffmpeg.
    prepare = ffmpeg(['-ss',String(interval.start),'-i',file,'-t',String(duration),'-map','0:v:0','-an',
      '-vf','scale=trunc(iw*sar/2)*2:trunc(ih/2)*2:out_color_matrix=bt709:out_range=tv,setsar=1','-r',rate,'-c:v','libx264','-preset','ultrafast','-crf','10','-g','1','-pix_fmt','yuv420p',
      '-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-color_range','tv',proxy]);
    await prepare.done; signal.throwIfAborted();
    site = await workerSite(proxy, models); browser = await launch(); signal.throwIfAborted();
    const page = await browser.newPage();
    await page.route('**/*', (route) => route.request().url().startsWith(site.url) ? route.continue() : route.abort());
    await page.goto(site.url);
    await page.waitForFunction(() => typeof window.portraitReady === 'function');
    await page.evaluate(([c, f, inspect]) => window.portraitReady(c, f,inspect), [renderConfig, fps,analyzeOnly]);
    const total = Math.max(1, Math.ceil(duration * fps - 0.0001));
    if(analyzeOnly){
      const indices=sampleFrames(duration,fps,samples);
      for(let i=0;i<indices.length;i++){signal.throwIfAborted();await page.evaluate(([i,source])=>window.portraitAnalyze(i,source),[i,indices[i]]);onProgress({phase:'inspect',progress:.10+(i+1)/indices.length*.85,frame:i+1,total:indices.length});}
      const coverage=await page.evaluate(start=>window.portraitInspection(start),interval.start);coverage.effects=effectsReport(coverage,config);
      const now=statSync(file);if(now.size!==sourceStat.size||now.mtimeMs!==sourceStat.mtimeMs)throw new Error('Source file changed during detection');
      signal.throwIfAborted();await writeFile(summary,JSON.stringify(coverage));onProgress({phase:'done',progress:1});return result(coverage);
    }
    for (let i=0;i<total;i++) {
      signal.throwIfAborted();
      await page.evaluate((index) => window.portraitAnalyze(index), i);
      onProgress({ phase: 'analyze', progress: 0.1 + (i+1)/total*0.35, frame: i+1, total });
    }
    const detected = await page.evaluate(() => window.portraitInspection());
    const tracking = await page.evaluate(() => window.portraitStabilize());
    encoder = ffmpeg(['-f','image2pipe','-framerate',rate,'-vcodec','png','-i','-',
      '-ss',String(interval.start),'-i',file,'-map','0:v:0','-map','1:a:0?',
      '-vf','pad=ceil(iw/2)*2:ceil(ih/2)*2,scale=out_color_matrix=bt709:out_range=tv,setsar=1','-c:v','libx264','-preset','fast','-crf','17','-pix_fmt','yuv420p',
      '-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-color_range','tv','-c:a','aac','-b:a','192k',
      '-bsf:v','h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1:video_full_range_flag=0',
      '-af','asetpts=PTS-STARTPTS','-t',String(duration),'-movflags','+faststart',tmp], { input: true });
    encoder.proc.stdin.on('error', () => {});
    const coverage = { frames: total, face: 0, body: 0, legs: 0, fps, sourceDuration: duration, tracking, evaluated:detected.evaluated,detection: {face:detected.face,body:detected.body,legs:detected.legs,evaluated:detected.evaluated},pose:detected.pose,faceGlobal:detected.faceGlobal,faceRoi:detected.faceRoi,smallFace:detected.smallFace,faceWidthPx:detected.faceWidthPx };
    for (let i = 0; i < total; i++) {
      signal.throwIfAborted();
      const frame = await page.evaluate((index) => window.portraitFrame(index), i);
      for (const type of ['face','body','legs']) if (frame[type]) coverage[type]++;
      await Promise.race([write(encoder.proc.stdin, Buffer.from(frame.png, 'base64')), encoder.done.then(() => { throw new Error('Encoder ended early'); })]);
      onProgress({ phase: 'process', progress: 0.45 + (i + 1) / total * 0.5, frame: i + 1, total });
    }
    encoder.proc.stdin.end(); await encoder.done; signal.throwIfAborted();
    coverage.effects=effectsReport(coverage,config);coverage.reasons=diagnosticReasons(coverage);
    if (!coverage.effects.applied.length) throw new Error('The selected effects have no usable face/body/standing legs in this clip. Run detection to inspect coverage. The original clip is unchanged.');
    const now = statSync(file);
    if (now.size !== sourceStat.size || now.mtimeMs !== sourceStat.mtimeMs) throw new Error('Source file changed during processing');
    await rename(tmp, output); await writeFile(summary, JSON.stringify(coverage));
    onProgress({ phase: 'done', progress: 1 }); return result(coverage);
  } finally {
    signal.removeEventListener('abort', stop);
    if (prepare) kill(prepare.proc); if (encoder) kill(encoder.proc);
    await browser?.close().catch(() => {}); await site?.close();
    await rm(proxy, { force: true }); await rm(tmp, { force: true });
  }
}
