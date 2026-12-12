import {denoiseOf} from '../lib/denoise/settings.mjs';
import {randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import {readProjectFilm,changeProjectFilm} from './film.mjs';
import {HttpError,json,readJson} from 'openfilm/kernel/server/http';
import {findPortraitClip} from './portrait.mjs';
import {processStabilization} from '../lib/stabilize/process.mjs';
import {settings,sourceKey,resultFields,toggleFields} from '../lib/stabilize/settings.mjs';
const jobs=new Map();let tail=Promise.resolve();
const exposed=j=>({id:j.id,clipId:j.clipId,status:j.status,phase:j.phase,progress:j.progress,...(j.result?{result:j.result}:{}),...(j.error?{error:j.error}:{})});
export async function startStabilization(root,clipId,values,expected,{processor=processStabilization}={}){
 root=resolve(root);const now=await readProjectFilm(root),clip=findPortraitClip(now.value,clipId);
 if(expected&&sourceKey(clip)!==expected)throw new HttpError(409,'The clip changed. Select it again.');
 let config;try{config=settings(values);}catch(e){throw new HttpError(400,e.message);}
 const requestKey=JSON.stringify([sourceKey(clip),config]);
 for(const j of jobs.values())if(j.root===root&&j.clipId===clipId&&j.requestKey===requestKey&&['queued','running'].includes(j.status))return exposed(j);
 for(const [id,j] of jobs)if(Date.now()-j.created>3600000&&!['queued','running'].includes(j.status))jobs.delete(id);
 const j={id:randomUUID(),root,clipId,requestKey,status:'queued',phase:'queued',progress:0,created:Date.now(),controller:new AbortController()};jobs.set(j.id,j);
 tail=tail.catch(()=>{}).then(async()=>{if(j.controller.signal.aborted)return;j.status='running';try{j.result=await processor(root,structuredClone(clip),config,{signal:j.controller.signal,onProgress:p=>{j.phase=p.phase;j.progress=p.progress;}});j.status='done';j.progress=1;}catch(e){j.status=j.controller.signal.aborted?'cancelled':'failed';j.error=e.message;}});
 return exposed(j);
}
export async function applyStabilization(root,id,change){
 return changeProjectFilm(root,value=>{const clip=findPortraitClip(value,id);Object.assign(clip,change.result?resultFields(clip,change.result):toggleFields(clip,change.mode==='processed',change.mode==='reset'));return {value};});
}
export async function stabilizationRoutes(req,res,root,rest){
 if(rest!=='stabilize'&&!rest.startsWith('stabilize/'))return false;
 if(rest==='stabilize'&&req.method==='POST'){const body=await readJson(req);json(res,202,await startStabilization(root,body.clipId,body.settings,body.sourceKey));return true;}
 const j=jobs.get(rest.slice('stabilize/'.length));if(!j||j.root!==resolve(root))throw new HttpError(404,'Stabilization job not found');
 if(req.method==='DELETE'){if(['queued','running'].includes(j.status)){j.controller.abort();j.status='cancelled';}json(res,200,exposed(j));return true;}
 if(req.method==='GET'){json(res,200,exposed(j));return true;}
 throw new HttpError(405,'Method not allowed');
}
