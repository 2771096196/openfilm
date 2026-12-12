/** Diagnostic facts shared by local analysis, the inspector and the agent CLI. No identity recognition. */
import { EFFECTS, effective, portraitOf, settings, toggleFields } from './settings.mjs';
const FACE_EFFECTS = new Set(['smooth','whiten','brighten','glow','faceSlim']);
export function sampleFrames(duration,fps,count=12) {
 if(!Number.isFinite(duration)||duration<=0||!Number.isFinite(fps)||fps<=0)throw new Error('Invalid inspection interval');
 if(!Number.isInteger(count)||count<1||count>60)throw new Error('Inspection samples must be 1–60');
 const total=Math.max(1,Math.ceil(duration*fps-.0001)),n=Math.min(count,total);
 return Array.from({length:n},(_,i)=>Math.min(total-1,Math.floor((i+.5)*total/n)));
}
export function effectsReport(coverage,options) {
 const config=effective(options),available=EFFECTS.filter(k=>FACE_EFFECTS.has(k)?coverage.face>0:k==='bodySlim'?coverage.body>0:coverage.legs>0);
 const requested=EFFECTS.filter(k=>config[k]>0);
 const eligible=requested.filter(k=>available.includes(k));
 return {available,requested,eligible,applied:coverage.sampled?[]:eligible,unavailable:requested.filter(k=>!available.includes(k))};
}
export function diagnosticReasons(c) {
 const reasons=[];
 if(c.evaluated?.face!==false&&!c.face)reasons.push('no_face_landmarks');else if(c.evaluated?.face!==false&&c.face<c.frames)reasons.push('face_partial_coverage');
 if(c.smallFace)reasons.push('small_face');
 if(c.evaluated?.body!==false&&c.pose===0)reasons.push('no_pose_landmarks');
 if(c.evaluated?.body!==false&&!c.body)reasons.push('body_not_eligible');
 if(c.evaluated?.legs!==false&&!c.legs)reasons.push('standing_legs_not_eligible');
 return reasons;
}
export function sampledCoverage(observations,{fps,width,height,duration,start=0,config,evaluated={face:true,body:true,legs:true}}={}) {
 const count=k=>observations.filter(o=>o[k]).length;
 const faces=observations.filter(o=>o.face&&o.faceWidthPx>0),widths=faces.map(o=>o.faceWidthPx).sort((a,b)=>a-b);
 const c={frames:observations.length,face:count('face'),faceGlobal:observations.filter(o=>o.face&&o.faceMode==='global').length,faceRoi:observations.filter(o=>o.face&&o.faceMode==='roi').length,roiAttempted:count('roiAttempted'),pose:count('pose'),body:count('body'),legs:count('legs'),smallFace:faces.filter(o=>o.faceWidthPx<64).length,
  faceWidthPx:widths.length?{min:widths[0],median:widths[Math.floor(widths.length/2)],max:widths.at(-1)}:null,
  fps,width,height,sourceDuration:duration,sampled:true,evaluated,observations:observations.map(o=>({...o,sourceTime:start+o.frame/fps}))};
 c.reasons=diagnosticReasons(c);if(config)c.effects=effectsReport(c,config);return c;
}
/** The state of the actual retained media is independent from ungenerated panel parameters. */
export function portraitState(clip,draft) {
 const p=portraitOf(clip);
 const phase=p?(p.enabled?'enabled':'disabled'):clip?.attrs?.['data-portrait']?'stale':'unprocessed';
 let reusable=!!p;try{if(p)toggleFields(clip,true);}catch{reusable=false;}
 return {phase,applied:p,dirty:!!p&&JSON.stringify(settings(draft))!==JSON.stringify(p.settings),reusable};
}
