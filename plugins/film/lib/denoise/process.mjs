import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {homedir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash,randomUUID} from 'node:crypto';
import {existsSync,lstatSync,statSync} from 'node:fs';
import {mkdir,writeFile,readFile,rename,rm} from 'node:fs/promises';
import {readable,inside} from 'openfilm/kernel/server/files';
import {settings,denoiseOf,sourceInterval,sourceKey} from './settings.mjs';
const HERE=dirname(fileURLToPath(import.meta.url)),run=promisify(execFile);
const sha=data=>createHash('sha256').update(data).digest('hex');
export const modelHome=()=>process.env.OPENFILM_DENOISE_HOME||join(homedir(),'.openfilm','models','fastdvdnet-v1');
const WEIGHTS_SHA='8118974ac7defaa5037f73caf87e0cb53efcfa49ae77d55c05ab187f59e55949';
export async function modelStatus(){const root=modelHome(),python=join(root,'venv','bin','python'),weights=join(root,'model.pth');return {ready:existsSync(python)&&existsSync(weights)&&sha(await readFile(weights))===WEIGHTS_SHA,python,weights,model:'FastDVDnet',license:'MIT',source:'https://github.com/m-tassano/fastdvdnet/tree/c8fdf6182a0340e89dd18f5df25b47337cbede6f',sha256:WEIGHTS_SHA};}
export async function processDenoise(root,clip,values,{signal=new AbortController().signal,onProgress=()=>{}}={}){
 const config=settings(values),model=await modelStatus();if(!model.ready)throw new Error('AI 降噪模型未安装，请查看显影使用说明中的安装步骤');
 const original=denoiseOf(clip)?.original??clip.src,file=readable(root,original),before=statSync(file);
 const {stdout}=await run('ffprobe',['-v','error','-show_streams','-show_format','-of','json',file],{timeout:30000}),facts=JSON.parse(stdout),v=facts.streams?.find(s=>s.codec_type==='video');
 if(!v||!(Number(facts.format.duration)>0))throw new Error('Select a video with a known duration');
 if(['smpte2084','arib-std-b67'].includes(v.color_transfer)||v.color_primaries&&!['bt709','unknown','unspecified'].includes(v.color_primaries))throw new Error('请先把 HDR/广色域素材转换为 SDR Rec.709');
 const interval=sourceInterval(clip,Number(facts.format.duration)),duration=interval.end-interval.start;
 const [n,d]=(v.avg_frame_rate||'30/1').split('/').map(Number),fps=n>0&&d>0?n/d:30;if(fps>120)throw new Error('Supports up to 120 fps');
 const rotate=Number(v.side_data_list?.find(s=>s.rotation!==undefined)?.rotation??0),rotated=Math.abs(rotate)%180===90;const width=Math.ceil((rotated?v.height:v.width)/2)*2,height=Math.ceil((rotated?v.width:v.height)/2)*2;
 const bitDepth=Number(v.bits_per_raw_sample)>8||/p(?:10|12|16)(?:le|be)/.test(v.pix_fmt??'')?10:8;
 const key=sha(JSON.stringify({engine:2,original,size:before.size,mtime:before.mtimeMs,interval,config,fps,width,height,bitDepth,weights:WEIGHTS_SHA})).slice(0,24),rel=`assets/denoise/${key}.mp4`,output=inside(root,rel);
 let work=resolve(root);for(const part of ['.film','cache','denoise',key]){work=join(work,part);if(existsSync(work)&&lstatSync(work).isSymbolicLink())throw new Error('Denoise cache cannot be a symbolic link');}
 await mkdir(work,{recursive:true});await mkdir(dirname(output),{recursive:true});const summary=join(work,'result.json'),result=coverage=>({sourceKey:sourceKey(clip),original,src:rel,start:interval.start,end:interval.end,settings:config,coverage});
 if(existsSync(output)&&existsSync(summary)&&statSync(output).size>0)return result(JSON.parse(await readFile(summary,'utf8')));
 signal.throwIfAborted();const id=randomUUID(),tmp=join(work,id+'.mp4'),job=join(work,id+'.json');await writeFile(job,JSON.stringify({input:file,output:tmp,weights:model.weights,start:interval.start,duration,fps,width,height,bitDepth,settings:config}));
 onProgress({phase:'model',progress:0});let coverage,worker;
 try{await new Promise((ok,fail)=>{worker=spawn(model.python,[join(HERE.replace(/\.asar([/\\])/g,'.asar.unpacked$1'),'worker.py'),'--job',job],{stdio:['ignore','pipe','pipe'],env:{...process.env,PYTHONUNBUFFERED:'1',PYTHONDONTWRITEBYTECODE:'1'}});let buffer='',error='';const abort=()=>worker.kill('SIGTERM');signal.addEventListener('abort',abort,{once:true});worker.stdout.on('data',b=>{buffer+=b.toString();let p;while((p=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,p);buffer=buffer.slice(p+1);try{const x=JSON.parse(line);onProgress(x);if(x.phase==='done')coverage=x;}catch{}}});worker.stderr.on('data',b=>error=(error+b.toString()).slice(-6000));worker.once('error',fail);worker.once('exit',code=>{signal.removeEventListener('abort',abort);if(signal.aborted)fail(new Error('Cancelled'));else if(code!==0)fail(new Error(error||`Denoise worker failed (${code})`));else ok();});});signal.throwIfAborted();if(!coverage||!existsSync(tmp))throw new Error('Incomplete denoise result');const after=statSync(file);if(before.size!==after.size||before.mtimeMs!==after.mtimeMs)throw new Error('Source changed during denoising');await rename(tmp,output);await writeFile(summary,JSON.stringify(coverage));return result(coverage);
 }finally{if(worker?.exitCode===null)worker.kill('SIGTERM');await rm(job,{force:true});await rm(tmp,{force:true});}
}
