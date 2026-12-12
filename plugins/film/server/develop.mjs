import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
import {readProjectFilm,changeProjectFilm} from './film.mjs';
import {HttpError,json,readJson} from 'openfilm/kernel/server/http';
import {readable} from 'openfilm/kernel/server/files';
import {clipKind} from '../lib/film-doc.mjs';
import {developFields,developOf,normalize,sourceKey} from '../lib/develop/settings.mjs';
import {scopes,autoSettings,whiteBalanceEstimate} from '../lib/develop/color.mjs';
const run=promisify(execFile);
export function findDevelopClip(value,id){for(const t of value?.tracks??[]){const clip=t.clips.find(c=>c.id===id);if(!clip)continue;if(t.locked)throw new HttpError(409,'先解锁轨道，再修改显影');if(!['video','still'].includes(clipKind(clip.src))||clip.sound)throw new HttpError(422,'请选择视频或图片');return clip;}throw new HttpError(404,'片段不存在');}
export async function applyDevelop(root,id,change){return changeProjectFilm(root,value=>{
 const clip=findDevelopClip(value,id),saved=developOf(clip)??normalize();
 if(change.settings){const incoming=change.settings,next={...saved,...incoming};
  for(const group of ['curves','levels','hsl','wheels'])if(incoming[group])next[group]={...saved[group],...incoming[group]};
  if(incoming.levels)for(const key of Object.keys(incoming.levels))next.levels[key]={...saved.levels[key],...incoming.levels[key]};
  if(incoming.optics&&typeof incoming.optics==='object'&&!Array.isArray(incoming.optics)){
   next.optics={...saved.optics,...incoming.optics};
   for(const key of ['blackMist','glow','whiteMist'])if(incoming.optics[key]&&typeof incoming.optics[key]==='object'&&!Array.isArray(incoming.optics[key]))next.optics[key]={...saved.optics?.[key],...incoming.optics[key]};
  }
  if(saved.protectManual&&!change.force){next.manualLocks=[...new Set([...saved.manualLocks,...(incoming.manualLocks??[])])];for(const key of saved.manualLocks)next[key]=saved[key];}
  change={...change,settings:next};
 }
 Object.assign(clip,developFields(clip,change));return {value};
});}

export async function analyzeDevelop(root,id){const film=await readProjectFilm(root),clip=findDevelopClip(film.value,id),file=readable(root,clip.src),start=clip.time?.[0]??0;const {stdout}=await run('ffprobe',['-v','error','-show_streams','-show_format','-of','json',file]);const facts=JSON.parse(stdout),v=facts.streams.find(s=>s.codec_type==='video');if(['smpte2084','arib-std-b67'].includes(v?.color_transfer))throw new HttpError(422,'请先把 HDR 素材转换为 SDR Rec.709');const end=clip.time?.[1]??Math.min(start+5,Number(facts.format.duration)||start+1),samples=[],pixels=[];
 for(const f of [.1,.3,.5,.7,.9]){const {stdout:data}=await run('ffmpeg',['-v','error','-ss',String(start+(end-start)*f),'-i',file,'-map','0:v:0','-frames:v','1','-vf','scale=160:90:flags=area','-pix_fmt','rgba','-f','rawvideo','pipe:1'],{encoding:'buffer',maxBuffer:160*90*4+4096});if(data.length!==160*90*4)throw new Error('无法读取样本');samples.push(scopes(data,160,90).hist[3]);pixels.push(data);}
 const saved=developOf(clip)??normalize(),proposal={...autoSettings(samples),...(whiteBalanceEstimate(pixels)??{})};if(saved.protectManual){for(const k of saved.manualLocks)delete proposal[k];if(saved.manualLocks.some(k=>['temperature','tint'].includes(k)))delete proposal.whiteBalance;}
 return {clipId:id,sourceKey:sourceKey(clip),samples:5,protected:saved.protectManual?saved.manualLocks:[],color:{primaries:v?.color_primaries,transfer:v?.color_transfer,range:v?.color_range},settings:normalize({...saved,...proposal}),note:'五个时间样本，整段采用固定参数；需检查肤色和高光。'};}
export async function developRoutes(req,res,root,rest){if(rest!=='develop'&&rest!=='develop/analyze')return false;const body=await readJson(req);if(req.method!=='POST')throw new HttpError(405,'Method not allowed');if(rest.endsWith('/analyze'))json(res,200,await analyzeDevelop(root,body.clipId));else {await applyDevelop(root,body.clipId,body);json(res,200,{ok:true});}return true;}
