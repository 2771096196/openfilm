import * as React from 'react';
import { useLanguage } from 'openfilm/studio/react';
import type { Clip } from '@openfilm/film/page';
import { Section } from './inspector-fields';
import { InspectorReadOnly } from './InspectorWorkspace';
import { PRESETS, EFFECTS, portraitOf, sourceKey, inspectionKey, draftOf, draftFields, active, settings } from '@openfilm/film/finishing/portrait/settings';
import { portraitState, effectsReport } from '@openfilm/film/finishing/portrait/diagnostics';
import { denoiseOf } from '@openfilm/film/finishing/denoise/settings';

type Strength='smooth'|'whiten'|'brighten'|'glow'|'faceSlim'|'bodySlim'|'legs'|'texture';
type Values=Record<Strength,number>&{disabledEffects:string[]};
type Coverage={frames:number;face:number;pose?:number;body:number;legs:number;sampled?:boolean;faceGlobal?:number;faceRoi?:number;smallFace?:number;faceWidthPx?:{min:number;median:number;max:number}|null;evaluated?:{face:boolean;body:boolean;legs:boolean};detection?:{face:number;body:number;legs:number;evaluated?:{face:boolean;body:boolean;legs:boolean}}};
type Result={sourceKey:string;inspectionKey?:string;analyzed?:boolean;src?:string;settings:Values;coverage:Coverage};
type Job={id:string;status:string;phase:string;progress:number;result?:Result;error?:string};
async function request<T>(path:string,method='GET',body?:unknown):Promise<T>{const r=await fetch(path,{method,...(body!==undefined?{headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{})});const json=await r.json();if(!r.ok)throw new Error(json.error||`Request failed (${r.status})`);return json;}
export function PortraitSection({projectId,clip,onCommit}:{projectId:string;clip:Clip;onCommit:(change:Record<string,unknown>)=>Promise<string|null>}){
 const zh=useLanguage()==='zh-CN',text=(cn:string,en:string)=>zh?cn:en;
 const locked=React.useContext(InspectorReadOnly),applied=portraitOf(clip),draft=draftOf(clip),later=!!denoiseOf(clip)?.enabled;
 const [values,setValues]=React.useState<Values>(()=>draft??applied?.settings??structuredClone(PRESETS.natural));
 const [preset,setPreset]=React.useState(draft||applied?'custom':'natural'),[job,setJob]=React.useState<Job|null>(null),[inspection,setInspection]=React.useState<Result|null>(null),[mode,setMode]=React.useState<'inspect'|'process'>('process'),[error,setError]=React.useState(''),[busy,setBusy]=React.useState(false);
 const mounted=React.useRef(true),cancelled=React.useRef(false),current=React.useRef(values),latest=React.useRef({clip,onCommit,locked});current.current=values;latest.current={clip,onCommit,locked};
 const lastStrength=React.useRef<Record<Strength,number>>({...values}),submitted=React.useRef(new Set<string>()),draftQueue=React.useRef<Promise<void>>(Promise.resolve()),savedDraft=React.useRef(clip.attrs?.['data-portrait-draft']),draftOwner=React.useRef(clip.id);
 const appliedSettings=JSON.stringify(applied?.settings??null),draftSettings=clip.attrs?.['data-portrait-draft']??null;
 React.useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 React.useEffect(()=>{const p=portraitOf(clip),d=draftOf(clip),next=d??p?.settings??structuredClone(PRESETS.natural);if(draftOwner.current!==clip.id){draftOwner.current=clip.id;submitted.current.clear();}const ownEcho=submitted.current.delete(JSON.stringify(next));if(ownEcho)return;savedDraft.current=clip.attrs?.['data-portrait-draft'];current.current=next;lastStrength.current={...next};setValues(next);setPreset(d||p?'custom':'natural');},[clip.id,appliedSettings,draftSettings]);
 const state=portraitState(clip,values),saved=draft??applied?.settings??settings(PRESETS.natural),unsaved=JSON.stringify(values)!==JSON.stringify(saved);
 const labels:Record<string,string>=zh?{smooth:'磨皮',whiten:'美白',brighten:'提亮',glow:'柔光',faceSlim:'瘦脸',bodySlim:'瘦身',legs:'拉腿',texture:'保留纹理'}:{smooth:'Smooth skin',whiten:'Whiten skin',brighten:'Brighten skin',glow:'Soft glow',faceSlim:'Slim face',bodySlim:'Slim body',legs:'Lengthen legs',texture:'Keep texture'};
 const update=(next:Values)=>{current.current=next;setValues(next);setPreset('custom');};
 const commit=async(change:Record<string,unknown>)=>{const failed=await latest.current.onCommit(change);if(failed)throw new Error(failed);};
 const persist=(next=current.current)=>{
  if(latest.current.locked||later||busy)return Promise.resolve();
  const config=settings(next),key=JSON.stringify(config),owner=latest.current.clip.id,write=latest.current.onCommit;
  const work=async()=>{if(!mounted.current||latest.current.clip.id!==owner)return;
   const live=latest.current.clip,fields=draftFields(live,config);if(fields.attrs['data-portrait-draft']===savedDraft.current)return;
   submitted.current.add(key);if(submitted.current.size>16)submitted.current.delete(submitted.current.values().next().value!);try{setError('');const failed=await write({mode:'settings',settings:config});if(failed)throw new Error(failed);if(mounted.current&&latest.current.clip.id===owner)savedDraft.current=fields.attrs['data-portrait-draft'];}
   catch(e){submitted.current.delete(key);if(mounted.current&&latest.current.clip.id===owner)setError(e instanceof Error?e.message:String(e));}
  };const saved=draftQueue.current.then(work,work);draftQueue.current=saved;return saved;
 };
 const generate=async(inspect:boolean)=>{
  cancelled.current=false;setMode(inspect?'inspect':'process');setBusy(true);setJob(null);setError('');
  const selected=latest.current.clip,config=settings(current.current) as Values;
  try{
   await draftQueue.current;if(!mounted.current)return;if(inspectionKey(latest.current.clip)!==inspectionKey(selected))throw new Error(text('片段已改变，请重新选择。','The clip changed. Select it again.'));
   const attrs={...latest.current.clip.attrs};if(savedDraft.current===undefined)delete attrs['data-portrait-draft'];else attrs['data-portrait-draft']=savedDraft.current;
   const initial={...latest.current.clip,attrs},initialKey=sourceKey(initial);let expected=initialKey;
   if(!inspect){await commit({mode:'settings',settings:config});expected=sourceKey({...initial,...draftFields(initial,config)});}
   let next=await request<Job>(`/api/plugins/film/projects/${encodeURIComponent(projectId)}/portrait${inspect?'/analyze':''}`,'POST',{clipId:initial.id,sourceKey:expected,settings:config,samples:12});
   if(!mounted.current)return;setJob(next);
   while(['queued','running'].includes(next.status)){await new Promise(r=>setTimeout(r,650));if(!mounted.current)return;next=await request<Job>(`/api/plugins/film/projects/${encodeURIComponent(projectId)}/portrait/${next.id}`);setJob(next);}
   if(next.status==='failed')throw new Error(next.error);
   if(next.status==='done'&&next.result&&!cancelled.current){
    if(inspect){if(inspectionKey(latest.current.clip)!==next.result.inspectionKey)throw new Error(text('片段已改变，请重新检测。','The clip changed. Detect again.'));setInspection(next.result);}
    else{const nowKey=sourceKey(latest.current.clip);if(latest.current.locked||(nowKey!==expected&&nowKey!==initialKey)||next.result.sourceKey!==expected)throw new Error(text('片段或待处理参数已改变，请重新生成。','The clip or draft controls changed. Generate again.'));await commit({result:next.result});}
   }
  }catch(e){if(mounted.current)setError(e instanceof Error?e.message:String(e));}finally{if(mounted.current)setBusy(false);}
 };
 const button='rounded-md bg-[var(--bg-field)] px-2.5 py-1.5 text-[11px] hover:bg-[var(--bg-hover)] disabled:opacity-40';
 const validInspection=inspection?.inspectionKey===inspectionKey(clip)?inspection:null;
 const coverage=validInspection?.coverage??applied?.coverage as Coverage|undefined;
 const eligibleCoverage=coverage?.detection?.evaluated?.face&&coverage.detection.evaluated.body&&coverage.detection.evaluated.legs?{...coverage,...coverage.detection}:coverage?.sampled?coverage:null;
 const report=eligibleCoverage?effectsReport(eligibleCoverage,values):null;
 const status=state.phase==='enabled'?state.dirty||draft||unsaved?text('已应用上一版；当前参数待重新生成','Previous version applied; current controls need regeneration'):text('已应用 · 正在显示处理副本','Applied · showing processed copy')
  :state.phase==='disabled'?text('整体效果已关闭；参数和副本保留','Overall effect is off; controls and copy retained')
  :state.phase==='stale'?text('人像缓存与当前媒体不匹配，请先检查后续处理层','Portrait cache does not match the current media; check later layers')
  :draft||unsaved?text('参数已设置，尚未生成人像效果','Controls set; portrait effect has not been generated'):text('未生成人像效果；滑块暂时只设置参数','No portrait effect generated; sliders currently set controls only');
 return <Section id="portrait" title={text('人像增强','Portrait enhancement')}>
  <div role="status" data-portrait-state={state.phase} className="space-y-2 rounded border border-white/10 bg-[var(--bg-field)] p-2 text-[11px]">
   <label className="flex items-center justify-between gap-3"><span>{text('人像效果 FX','Portrait effect FX')}</span><input type="checkbox" role="switch" aria-label={text('人像效果总开关','Portrait effect switch')} checked={!!applied?.enabled} disabled={locked||busy||later||!applied||(!applied.enabled&&!state.reusable)} onChange={e=>{setError('');void commit({mode:e.target.checked?'processed':'original'}).catch(err=>setError(String(err)));}}/></label>
   <p>{status}</p>{!applied&&<p className="text-[10px] text-[var(--text-muted)]">{text('先“仅检测人物”，确认可用部位，再“生成并应用”。生成后总开关可即时对比。','Detect people first, review usable areas, then Generate and apply. The whole-effect switch compares instantly after generation.')}</p>}
   {unsaved&&<p className="text-[10px] text-amber-300">{text('拖动中／尚未保存的参数','Dragging / controls not yet saved')}</p>}
   {applied&&!state.reusable&&<p className="text-[10px] text-amber-300">{text('当前裁切超出保留副本范围，需重新生成。','The trim exceeds the retained copy; regenerate.')}</p>}
  </div>
  <button disabled={busy} className={button+' w-full'} onClick={()=>void generate(true)}>{text('仅检测人物 · 不改画面','Detect people only · no image change')}</button>
  <fieldset disabled={locked||busy||later||state.phase==='stale'} className="space-y-3 min-w-0">
   <label className="flex items-center justify-between gap-2 text-[11px]">{text('效果预设','Preset')}<select aria-label={text('人像增强预设','Portrait preset')} className="rounded bg-[var(--bg-field)] px-2 py-1.5" value={preset} onChange={e=>{const p=e.target.value;setPreset(p);if(p!=='custom'){const next=structuredClone(PRESETS[p as keyof typeof PRESETS]) as Values;current.current=next;setValues(next);void persist(next);}}}><option value="natural">{text('自然轻修','Natural')}</option><option value="beauty">{text('明显美颜','Beauty')}</option><option value="custom">{text('自定义','Custom')}</option></select></label>
   {[...EFFECTS,'texture'].map(effect=>{const key=effect as Strength,on=key==='texture'||values[key]>0&&!values.disabledEffects.includes(key),unavailable=report?.unavailable.includes(key);return <div key={key} className="text-[11px]"><label className="mb-1 flex items-center gap-1.5">
    {key!=='texture'&&<input type="checkbox" aria-label={`${labels[key]} ${text('开关','enabled')}`} checked={on} onChange={e=>{const enable=e.target.checked,next={...current.current,disabledEffects:enable?current.current.disabledEffects.filter(k=>k!==key):[...new Set([...current.current.disabledEffects,key])]};if(enable&&next[key]===0)next[key]=lastStrength.current[key]||PRESETS.natural[key]||20;update(next);void persist(next);}}/>}<span className="flex-1">{labels[key]}</span><output>{values[key]}{!on?text(' · 关',' · off'):''}</output></label>
    <input className="w-full accent-[var(--accent)]" aria-label={`${text('人像增强', 'Portrait enhancement')} · ${labels[key]}`} type="range" min="0" max="100" step="1" disabled={!on} value={values[key]} onChange={e=>{const n=Number(e.target.value);if(n>0)lastStrength.current[key]=n;update({...current.current,[key]:n});}} onPointerUp={()=>void persist()} onKeyUp={()=>void persist()}/>
    {unavailable&&<p className="text-[10px] text-amber-300">{key==='bodySlim'?text('本次检测未得到可用肩／髋轮廓','No usable shoulder/hip outline in this detection'):key==='legs'?text('本次检测未得到完整站立腿部','No complete standing legs in this detection'):text('本次检测未得到可用脸关键点','No usable face landmarks in this detection')}</p>}
   </div>;})}
   <button className={button+' w-full bg-[var(--accent)] text-black'} disabled={!active(values)} onClick={()=>void generate(false)}>{applied?text('重新生成并应用当前参数','Regenerate and apply current controls'):text('生成并应用人像效果','Generate and apply portrait effect')}</button>
  </fieldset>
  {later&&<p className="text-[10px] text-amber-300">{text('请先恢复后面的 AI 降噪层，再更改底下的人像处理；“仅检测”仍可使用。','Restore the later AI denoising layer before changing portrait processing; detection remains available.')}</p>}
  {busy&&<div role="status" aria-live="polite" className="space-y-2 text-[11px]"><p>{mode==='inspect'?text('正在本机采样检测','Detecting samples locally'):text('正在本机生成人像副本','Generating portrait copy locally')} · {Math.round((job?.progress??0)*100)}%</p><progress className="w-full" value={job?.progress??0} max="1"/>{job&&<button className={button} onClick={()=>{cancelled.current=true;void request(`/api/plugins/film/projects/${encodeURIComponent(projectId)}/portrait/${job.id}`,'DELETE').catch(e=>setError(String(e)));}}>{text('取消','Cancel')}</button>}</div>}
  {applied&&<div className="flex flex-wrap gap-2"><button className={button} disabled={busy||locked||later} onClick={()=>void commit({mode:'reset'}).catch(e=>setError(String(e)))}>{text('恢复源片段并移除副本关联','Restore source and remove copy link')}</button></div>}
  {coverage&&<div className="space-y-1.5 rounded border border-white/10 p-2 text-[10.5px] text-[var(--text-muted)]"><p>{coverage.sampled?text('采样检测（不是整段逐帧覆盖）','Sampled detection (not full-frame coverage)'):text('已生成副本的逐帧覆盖','Generated copy frame coverage')}：{coverage.frames} {text('个时刻／帧','samples / frames')}</p><p>{coverage.sampled?text('可用脸','Usable face'):text('脸部渲染','Rendered face')} {coverage.face}/{coverage.frames} · {coverage.sampled?text('可用身体','Usable torso'):text('身体渲染','Rendered body')} {coverage.body}/{coverage.frames} · {coverage.sampled?text('完整站立腿部','Standing legs'):text('腿部渲染','Rendered legs')} {coverage.legs}/{coverage.frames}</p>
   {coverage.faceWidthPx&&<p>{text('检测到的脸宽约','Detected face width about')} {coverage.faceWidthPx.min}–{coverage.faceWidthPx.max}px{coverage.smallFace?text('；远景微调可能难以察觉。','; small-face adjustments may be subtle.'):''}</p>}
   {!coverage.face&&(coverage.sampled||coverage.evaluated?.face)&&<p>{text('未获得可用脸关键点。背影、遮挡、人物过小或虚焦都可能造成此结果；这不等于画面里没有人。脸部效果会跳过，不会用全画面模糊代替。','No usable face landmarks. Back views, occlusion, small subjects or defocus may cause this; it does not mean no person is visible. Face effects are skipped rather than replaced by full-frame blur.')}</p>}
   {!coverage.body&&eligibleCoverage&&<p>{text('瘦身需要可靠的肩部／髋部轮廓，侧身过窄或遮挡时会跳过。','Body slimming needs reliable shoulder/hip geometry; narrow side views or occlusion are skipped.')}</p>}
   {!coverage.legs&&eligibleCoverage&&<p>{text('拉腿需要完整、接近竖直的站立腿部；坐姿、缺脚或低置信度时会跳过。','Leg lengthening needs complete near-vertical standing legs; seated, cut-off or uncertain legs are skipped.')}</p>}
   {!eligibleCoverage&&<p>{text('此副本未检测全部部位，零帧不代表未识别人；请用“仅检测人物”查看当前可用部位。','This copy did not detect every body area. Zero rendered frames do not prove missing detections; use Detect people to inspect current eligibility.')}</p>}
  </div>}
  {error&&<p role="alert" className="break-words text-[11px] text-red-400">{error}</p>}
  <p className="text-[10px] leading-relaxed text-[var(--text-faint)]">{text('单项开关和强度是待处理参数：松手后随片段保存，生成后才改变画面。关闭保留强度，整体 FX 开关只切换已生成副本。原片、声音、片段位置和速度保留。','Individual switches and strengths are draft controls: saved on release, pixels change after generation. Off retains strengths. The whole FX switch only toggles a retained generated copy. Original, sound, clip placement and speed stay.')}</p>
 </Section>;
}
