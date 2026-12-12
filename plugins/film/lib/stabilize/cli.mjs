import {parseArgs} from 'node:util';
import {existsSync,readFileSync} from 'node:fs';
import {locate} from '../shared.mjs';
import {readProjectFilm} from '../../server/film.mjs';
import {findPortraitClip} from '../../server/portrait.mjs';
import {applyStabilization} from '../../server/stabilize.mjs';
import {settings,stabilizationOf} from './settings.mjs';
import {processStabilization} from './process.mjs';
const HELP=`openfilm stabilize <status|process|apply|original|processed|reset> [--project FOLDER] [--clip ID] [--settings JSON|FILE]
Motion: translate | rigid (translation + rotation)
Borders: auto (fixed automatic crop) | fixed (user crop %) | blur (full frame with feathered blurred edges)
Controls: strength 0–100, crop 0–25, maxRotation 0–10 degrees, region background|all.
Default: {"motion":"rigid","border":"auto","strength":45,"crop":5,"maxRotation":3,"region":"background"}
Example: stabilize apply --clip shot --settings '{"motion":"translate","border":"blur","strength":55}'
Processing is local and reversible. Compare/restore and source-relative trims are retained. Stabilize before portrait enhancement.`;
export async function stabilizationCli(args){
 const {values:o,positionals:p}=parseArgs({args,allowPositionals:true,options:{project:{type:'string'},clip:{type:'string'},settings:{type:'string'},help:{type:'boolean',short:'h'}}});
 if(o.help||!p.length){console.log(HELP);return;}
 const action=p[0];if(!['status','process','apply','original','processed','reset'].includes(action))throw new Error('Unknown stabilization action');
 const root=locate(o.project||'.').dir,film=await readProjectFilm(root);
 if(action==='status'){console.log(JSON.stringify({clips:film.value?.tracks.flatMap(t=>t.clips.map(c=>({id:c.id,src:c.src,time:c.time,locked:!!t.locked,stabilization:stabilizationOf(c)})))??[]},null,2));return;}
 if(!o.clip)throw new Error('--clip is required');const clip=findPortraitClip(film.value,o.clip);
 if(['original','processed','reset'].includes(action)){await applyStabilization(root,o.clip,{mode:action});console.log(JSON.stringify({clip:o.clip,mode:action}));return;}
 const config=settings(o.settings?JSON.parse(existsSync(o.settings)?readFileSync(o.settings,'utf8'):o.settings):{});
 const abort=new AbortController(),cancel=()=>abort.abort();process.once('SIGINT',cancel);process.once('SIGTERM',cancel);let last='';
 try{const result=await processStabilization(root,clip,config,{signal:abort.signal,onProgress:x=>{const line=`${x.phase} ${Math.floor(x.progress*10)*10}%`;if(line!==last){console.error(`stabilize: ${line}`);last=line;}}});if(action==='apply'){abort.signal.throwIfAborted();await applyStabilization(root,o.clip,{result});}console.log(JSON.stringify({...result,applied:action==='apply'},null,2));}
 finally{process.removeListener('SIGINT',cancel);process.removeListener('SIGTERM',cancel);}
}
