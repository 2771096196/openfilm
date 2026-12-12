import * as React from 'react';
import {useLanguage} from 'openfilm/studio/react';
import type {Clip} from '@openfilm/film/page';
import {Section} from './inspector-fields';
import {InspectorReadOnly} from './InspectorWorkspace';
import {DEFAULTS,stabilizationOf,sourceKey,settings as normalizeStabilize} from '@openfilm/film/finishing/stabilize/settings';
import {portraitOf} from '@openfilm/film/finishing/portrait/settings';
import {denoiseOf} from '@openfilm/film/finishing/denoise/settings';
type Values=typeof DEFAULTS;
type Result={sourceKey:string;summary:{tracked:number;frames:number;cropPercent:number;limited:boolean;estimatedJitterBefore:number;estimatedJitterAfter:number}};
type Job={id:string;status:string;progress:number;phase:string;result?:Result;error?:string};
async function request<T>(path:string,method='GET',body?:unknown):Promise<T>{const r=await fetch(path,{method,...(body!==undefined?{headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{})});const data=await r.json();if(!r.ok)throw new Error(data.error||`Request failed (${r.status})`);return data;}
export function StabilizeSection({projectId,clip,onCommit}:{projectId:string;clip:Clip;onCommit:(change:Record<string,unknown>)=>Promise<string|null>}){
 const zh=useLanguage()==='zh-CN',text=(cn:string,en:string)=>zh?cn:en;
 const locked=React.useContext(InspectorReadOnly),applied=stabilizationOf(clip);
 const [values,setValues]=React.useState<Values>(()=>applied?.settings??{...DEFAULTS});
 const [job,setJob]=React.useState<Job|null>(null),[busy,setBusy]=React.useState(false),[error,setError]=React.useState('');
 const mounted=React.useRef(true),cancelled=React.useRef(false),latest=React.useRef({clip,onCommit,locked});latest.current={clip,onCommit,locked};
 React.useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 const appliedSettingsKey=JSON.stringify(applied?.settings??null);
 React.useEffect(()=>{setValues(applied?.settings??{...DEFAULTS});},[appliedSettingsKey]);
 const later=!!denoiseOf(clip)?.enabled||!!portraitOf(clip)?.enabled||!!clip.attrs?.['data-stabilize']&&!applied;
 const button='rounded-md bg-[var(--bg-field)] px-2.5 py-1.5 text-[11px] hover:bg-[var(--bg-hover)] disabled:opacity-40';
 const commit=async(change:Record<string,unknown>)=>{try{const failed=await latest.current.onCommit(change);if(failed)throw new Error(failed);}catch(e){setError(e instanceof Error?e.message:String(e));}};
 const generate=async()=>{
  setBusy(true);setError('');cancelled.current=false;
  try{
   let next=await request<Job>(`/api/plugins/film/projects/${encodeURIComponent(projectId)}/stabilize`,'POST',{clipId:clip.id,sourceKey:sourceKey(clip),settings:values});
   if(!mounted.current)return;setJob(next);
   while(['queued','running'].includes(next.status)){await new Promise(r=>setTimeout(r,650));if(!mounted.current)return;next=await request<Job>(`/api/plugins/film/projects/${encodeURIComponent(projectId)}/stabilize/${next.id}`);setJob(next);}
   if(next.status==='failed')throw new Error(next.error);
   if(next.result&&next.status==='done'&&!cancelled.current){if(latest.current.locked||sourceKey(latest.current.clip)!==next.result.sourceKey)throw new Error(text('片段已改变，请重新生成。','The clip changed. Generate again.'));const failed=await latest.current.onCommit({result:next.result});if(failed)throw new Error(failed);}
  }catch(e){if(mounted.current)setError(e instanceof Error?e.message:String(e));}finally{if(mounted.current)setBusy(false);}
 };
 const select=(key:keyof Values,label:string,options:[string,string][])=> <label className="flex items-center justify-between gap-2 text-[11px]">{label}<select aria-label={label} className="max-w-[68%] rounded bg-[var(--bg-field)] px-2 py-1.5" value={values[key]} onChange={e=>setValues(v=>({...v,[key]:e.target.value}))}>{options.map(([value,name])=><option key={value} value={value}>{name}</option>)}</select></label>;
 const slider=(key:'strength'|'crop'|'maxRotation',label:string,max:number)=> <label className="block text-[11px]"><span className="flex justify-between"><span>{label}</span><output>{values[key]}{key==='maxRotation'?'°':'%'}</output></span><input className="w-full accent-[var(--accent)]" aria-label={label} type="range" min="0" max={max} step="1" value={values[key]} onChange={e=>setValues(v=>({...v,[key]:Number(e.target.value)}))}/></label>;
 const dirty=!!applied&&JSON.stringify(values)!==JSON.stringify(applied.settings);
 const summary=job?.result?.summary??applied?.summary;
 return <Section id="stabilize" title={text('视频去抖','Video stabilization')}>
  <div className="flex flex-wrap items-center gap-2 text-[11px]" data-effect-controls="stabilize"><button className={button} aria-label={text('视频去抖效果开关','Enable video stabilization')} aria-pressed={!!applied?.enabled} disabled={locked||busy||later||!applied} title={text('关闭保留参数与缓存','Bypass keeps parameters and cache')} onClick={()=>void commit({mode:applied?.enabled?'original':'processed'})}>fx {applied?.enabled?'✓':'—'}</button><span role="status" className="text-[var(--text-muted)]">{busy?text('生成中','Processing'):!applied?text('未生成 · 尚未生效','Not generated · not applied'):!applied.enabled?text('已关闭 · 参数保留','Bypassed · settings retained'):dirty?text('已启用上次结果 · 新参数待生成','Previous result active · regenerate changes'):text('已启用','Enabled')}</span><button className={button} onClick={()=>{try{localStorage.setItem('openfilm.stabilize.parameters',JSON.stringify(values));setError('');}catch(e){setError(String(e));}}}>{text('复制参数','Copy settings')}</button><button className={button} disabled={locked||busy} onClick={()=>{try{const raw=localStorage.getItem('openfilm.stabilize.parameters');if(!raw)throw new Error(text('先复制去抖参数','Copy stabilization settings first'));setValues(normalizeStabilize(JSON.parse(raw)));setError('');}catch(e){setError(String(e));}}}>{text('粘贴参数','Paste settings')}</button></div>

  <fieldset disabled={locked||busy||later} className="space-y-3 min-w-0">
   {select('motion',text('运动校正','Motion'),[['translate',text('只校正平移','Translation only')],['rigid',text('平移 + 旋转','Translation + rotation')]])}
   {select('border',text('画幅处理','Framing'),[['auto',text('自动裁剪（固定画幅）','Automatic fixed crop')],['fixed',text('自选裁剪幅度','User fixed crop')],['blur',text('保留画幅 · 模糊羽化补边','Full frame · blurred feathered fill')]])}
   {slider('strength',text('去抖强度','Strength'),100)}
   {values.motion==='rigid'&&slider('maxRotation',text('旋转校正上限','Rotation limit'),10)}
   {values.border==='fixed'&&slider('crop',text('裁剪幅度','Crop'),25)}
   {select('region',text('检测范围','Detection'),[['background',text('优先背景（避开中间人物）','Prefer background')],['all',text('全画面','Whole frame')]])}
   <button className={`${button} w-full bg-[var(--accent)] text-black`} onClick={()=>void generate()}>{text('生成并应用去抖','Generate and apply')}</button>
  </fieldset>
  {later&&<p className="text-[10px] text-[var(--text-muted)]">{text('请先关闭后续人像／降噪层，再修改去抖并重新生成。','Restore the later portrait layer before adjusting stabilization, then regenerate portrait enhancement.')}</p>}
  {busy&&<div role="status" aria-live="polite" className="space-y-2 text-[11px]"><p>{text('本机去抖','Stabilizing locally')} · {Math.round((job?.progress??0)*100)}%</p><progress className="w-full" value={job?.progress??0} max="1"/>{job&&<button className={button} onClick={()=>{cancelled.current=true;void request(`/api/plugins/film/projects/${encodeURIComponent(projectId)}/stabilize/${job.id}`,'DELETE').catch(e=>setError(String(e)));}}>{text('取消','Cancel')}</button>}</div>}
  {applied&&<div className="flex flex-wrap gap-2"><button disabled={locked||busy||later} className={button} onClick={()=>void commit({mode:applied.enabled?'original':'processed'})}>{applied.enabled?text('对比去抖前','Show original'):text('显示去抖后','Show stabilized')}</button><button disabled={locked||busy||later} className={button} onClick={()=>void commit({mode:'reset'})}>{text('移除去抖','Remove effect')}</button></div>}
  {summary&&<p className="text-[10px] text-[var(--text-muted)]">{text('有效运动跟踪','Motion tracked')} {Math.round(summary.tracked/summary.frames*100)}% · {text('裁剪','Crop')} {summary.cropPercent.toFixed(1)}%{summary.limited?text(' · 已限制去抖以保护画幅',' · correction limited to protect frame'):''}</p>}
  {error&&<p role="alert" className="text-[11px] text-red-400 break-words">{error}</p>}
  <p className="text-[10px] leading-relaxed text-[var(--text-faint)]">{text('只处理所选片段，保留原片与声音。自动裁剪保持整段画幅固定；自选裁剪不足时降低校正幅度；模糊补边保留更多视野。修改选项后需重新生成。','Selected clip only; original and sound are retained. Auto crop stays fixed. A small user crop limits correction. Blurred fill keeps more of the view. Generate again after changing options.')}</p>
 </Section>;
}
