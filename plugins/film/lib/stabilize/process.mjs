import {createReadStream,existsSync,statSync,lstatSync} from 'node:fs';
import {readFile,writeFile,mkdir,rename,rm} from 'node:fs/promises';
import {createServer} from 'node:http';
import {createHash,randomUUID} from 'node:crypto';
import {dirname,extname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {launch,listenLocal} from '../host.mjs';
import {ffmpeg,write,kill} from '../shared.mjs';
import {readable,inside} from 'openfilm/kernel/server/files';
import {portraitOf} from '../portrait/settings.mjs';
import {settings,stabilizationOf,sourceInterval,sourceKey} from './settings.mjs';
const run=promisify(execFile),HERE=dirname(fileURLToPath(import.meta.url)),require=createRequire(import.meta.resolve('openfilm/package.json'));
async function workerSite(media){
 const token=randomUUID(),assets=new Map([['runner.mjs',join(HERE,'runner.mjs')],['motion.mjs',join(HERE,'motion.mjs')],['media.mp4',media],['opencv.js',require.resolve('@techstark/opencv-js')]]);
 const server=createServer((req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(!['GET','HEAD'].includes(req.method)||!path.startsWith(`/${token}/`)){res.writeHead(404);res.end();return;}
  const name=path.slice(token.length+2);
  if(!name){res.setHeader('content-type','text/html');res.end('<script type="module" src="./runner.mjs"></script>');return;}
  const file=assets.get(name);if(!file){res.writeHead(404);res.end();return;}
  const size=statSync(file).size,range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range??''),start=range?Number(range[1]):0,end=range?.[2]?Math.min(Number(range[2]),size-1):size-1;
  if(start>end||start>=size){res.writeHead(416);res.end();return;}
  res.writeHead(range?206:200,{'content-type':extname(file)==='.mp4'?'video/mp4':'application/javascript','accept-ranges':'bytes','content-length':end-start+1,...(range?{'content-range':`bytes ${start}-${end}/${size}`}:{})});
  if(req.method==='HEAD')res.end();else createReadStream(file,{start,end}).on('error',()=>res.destroy()).pipe(res);
 });
 const port=await listenLocal(server);return {url:`http://127.0.0.1:${port}/${token}/`,close:()=>new Promise(ok=>{server.closeAllConnections();server.close(ok);})};
}
export async function processStabilization(root,clip,options,{signal=new AbortController().signal,onProgress=()=>{}}={}){
 const config=settings(options);
 if(portraitOf(clip)?.enabled)throw new Error('Restore portrait enhancement first, stabilize, then regenerate portrait enhancement');
 if(clip.attrs?.['data-stabilize']&&!stabilizationOf(clip))throw new Error('Restore the later processing layer before changing stabilization');
 const original=stabilizationOf(clip)?.original??clip.src,file=readable(root,original),before=statSync(file);
 const {stdout}=await run('ffprobe',['-v','error','-show_streams','-show_format','-of','json',file],{timeout:30000});
 const facts=JSON.parse(stdout),v=facts.streams?.find(x=>x.codec_type==='video'&&!x.disposition?.attached_pic),duration=Number(facts.format?.duration);
 if(!v||!duration)throw new Error('Select a video clip');
 if(['smpte2084','arib-std-b67'].includes(v.color_transfer)||v.color_primaries&&!['bt709','unknown','unspecified'].includes(v.color_primaries))throw new Error('Convert this footage to SDR Rec.709 before stabilization');
 const interval=sourceInterval(clip,duration),length=interval.end-interval.start;
 const [n,d]=(v.avg_frame_rate||v.r_frame_rate||'30/1').split('/').map(Number),fps=n>0&&d>0?n/d:30,rate=n>0&&d>0?`${n}/${d}`:'30/1';
 if(fps>120)throw new Error('Stabilization supports source frame rates up to 120 fps');
 const key=createHash('sha256').update(JSON.stringify({engine:2,original,size:before.size,mtime:before.mtimeMs,interval,config,rate})).digest('hex').slice(0,24);
 const rel=`assets/stabilized/${key}.mp4`,output=inside(root,rel);
 let work=resolve(root);for(const part of ['.film','cache','stabilize',key]){work=join(work,part);if(existsSync(work)&&lstatSync(work).isSymbolicLink())throw new Error('Stabilization cache must not be a symbolic link');}
 await mkdir(work,{recursive:true});await mkdir(dirname(output),{recursive:true});
 const result=summary=>({sourceKey:sourceKey(clip),original,src:rel,start:interval.start,end:interval.end,settings:config,summary});
 const info=join(work,'result.json');signal.throwIfAborted();
 if(existsSync(output)&&existsSync(info)&&statSync(output).size)return result(JSON.parse(await readFile(info,'utf8')));
 const proxy=join(work,`${randomUUID()}-input.mp4`),tmp=join(work,`${randomUUID()}-output.mp4`);
 let prepare,encoder,browser,site;
 const stop=()=>{if(prepare)kill(prepare.proc);if(encoder)kill(encoder.proc);void browser?.close();};signal.addEventListener('abort',stop,{once:true});
 try{
  onProgress({phase:'prepare',progress:.02});
  prepare=ffmpeg(['-ss',String(interval.start),'-i',file,'-t',String(length),'-map','0:v:0','-an','-vf','scale=trunc(iw*sar/2)*2:trunc(ih/2)*2:out_color_matrix=bt709:out_range=tv,setsar=1','-r',rate,'-c:v','libx264','-preset','ultrafast','-crf','12','-g','1','-pix_fmt','yuv420p',proxy]);
  await prepare.done;signal.throwIfAborted();site=await workerSite(proxy);browser=await launch();const page=await browser.newPage();
  await page.route('**/*',route=>route.request().url().startsWith(site.url)?route.continue():route.abort());await page.goto(site.url);
  await page.waitForFunction(()=>typeof window.stabilizeReady==='function');await page.evaluate(([c,f])=>window.stabilizeReady(c,f),[config,fps]);
  const total=Math.max(1,Math.ceil(length*fps-.0001));
  for(let i=0;i<total;i++){signal.throwIfAborted();await page.evaluate(i=>window.stabilizeAnalyze(i),i);onProgress({phase:'analyze',progress:.08+(i+1)/total*.37});}
  const summary=await page.evaluate(()=>window.stabilizePlan());
  await writeFile(join(work,'motion.json'),JSON.stringify(await page.evaluate(()=>window.stabilizeDiagnostics())));
  if(summary.tracked<Math.max(3,total*.3))throw new Error('Not enough reliable background motion. Try full-frame detection or choose another interval.');
  encoder=ffmpeg(['-f','image2pipe','-framerate',rate,'-vcodec','png','-i','-','-ss',String(interval.start),'-i',file,'-map','0:v:0','-map','1:a:0?',
   '-vf','pad=ceil(iw/2)*2:ceil(ih/2)*2,scale=out_color_matrix=bt709:out_range=tv,setsar=1','-c:v','libx264','-preset','fast','-crf','17','-pix_fmt','yuv420p','-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-color_range','tv',
   '-bsf:v','h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1:video_full_range_flag=0','-c:a','aac','-b:a','192k','-af','asetpts=PTS-STARTPTS','-t',String(length),'-movflags','+faststart',tmp],{input:true});
  encoder.proc.stdin.on('error',()=>{});
  for(let i=0;i<total;i++){signal.throwIfAborted();const png=await page.evaluate(i=>window.stabilizeFrame(i),i);await Promise.race([write(encoder.proc.stdin,Buffer.from(png,'base64')),encoder.done.then(()=>{throw new Error('Encoder ended early');})]);onProgress({phase:'process',progress:.45+(i+1)/total*.53});}
  encoder.proc.stdin.end();await encoder.done;signal.throwIfAborted();
  const after=statSync(file);if(after.size!==before.size||after.mtimeMs!==before.mtimeMs)throw new Error('Source changed during stabilization');
  await rename(tmp,output);await writeFile(info,JSON.stringify(summary));onProgress({phase:'done',progress:1});return result(summary);
 }finally{signal.removeEventListener('abort',stop);if(prepare)kill(prepare.proc);if(encoder)kill(encoder.proc);await browser?.close().catch(()=>{});await site?.close();await rm(proxy,{force:true});await rm(tmp,{force:true});}
}
