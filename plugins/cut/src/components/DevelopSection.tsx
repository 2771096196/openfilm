import * as React from 'react';
import type { Clip } from '@openfilm/film/page';
import { Section, useSectionClosed } from './inspector-fields';
import { InspectorReadOnly, InspectorWorkspaceContext } from './InspectorWorkspace';
import { normalize, developOf, sourceKey, COLORS, CHANNELS, GROUPS, resetGroup, clamp, maskOf } from '@openfilm/film/finishing/develop/settings';
import { curveAt, scopes } from '@openfilm/film/finishing/develop/color';
import { takeDevelopTool, subscribeDevelopTool, opticsToolKey, addOpticsTool, developToolGroup, OPTICS_TOOLS, OPTICS_LABELS } from '../lib/develop-tool';
import { ChevronRight, Copy, ClipboardPaste, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { DevelopRenderer } from '@openfilm/film/finishing/develop/gpu';
const btn = 'rounded bg-[var(--bg-field)] px-2 py-1.5 text-[11px] hover:bg-[var(--bg-hover)] disabled:opacity-40';
const post = (clipId: string, settings: unknown) => document.querySelectorAll<HTMLIFrameElement>('iframe[title="film"]').forEach(f => f.contentWindow?.postMessage({ type: 'openfilm-develop-preview', clipId, settings }, '*'));
const names: Record<string, string> = { rgb: 'RGB', r: '红', g: '绿', b: '蓝', red: '红', orange: '橙', yellow: '黄', green: '绿', aqua: '青', blue: '蓝', purple: '紫', magenta: '洋红' };
const EFFECT_CLIPBOARD = 'openfilm.develop.settings.v1';
const groupLabels:Record<string,string>={basic:'光线与颜色',curves:'曲线',levels:'色阶',hsl:'HSL 颜色混合',point:'点颜色',wheels:'颜色分级',detail:'效果与细节',masks:'局部蒙版',optics:'柔光与辉光'};
const maskTypes=['radial','linear','brush','skin','luma'];
const toolCards=[
 ['basic','光线与颜色','曝光 亮度 色温 白平衡 饱和 exposure white balance'],['curves','曲线','RGB curves'],['levels','色阶','levels'],['hsl','HSL 混色器','色相 饱和度 明亮度'],['point','点颜色','取样 选色'],['wheels','颜色分级','色轮 阴影 中间调 高光'],['detail','效果与细节','纹理 清晰度 去朦胧 锐化 晕影 颗粒 detail'],['radial','径向蒙版','局部 椭圆 radial'],['linear','渐变蒙版','线性 linear'],['brush','画笔蒙版','擦除 brush'],['skin','肤色范围','选区 skin'],['luma','亮度范围','选区 luminance'],
 ['black-mist','黑柔','柔光 黑柔镜 高光 扩散 black mist diffusion'],['glow','辉光','柔光 光晕 高光 bloom glow'],['white-mist','白柔','柔光 白柔镜 雾化 高光 扩散 white mist diffusion'],
];
const fingerprint=(v:any)=>JSON.stringify(normalize(v));
const sameParameters=(a:any,b:any)=>JSON.stringify({...normalize(a),manualLocks:[]})===JSON.stringify({...normalize(b),manualLocks:[]});
const readCopiedEffect=()=>{try{const raw=localStorage.getItem(EFFECT_CLIPBOARD);return raw?normalize(JSON.parse(raw)):null;}catch{return null;}};
export function CurveEditor({ points, onChange, onCommit, color = 'white' }: {
    points: number[][];
    onChange: (v: number[][]) => void;
    onCommit: () => void;
    color?: string;
}) {
    const [picked, setPicked] = React.useState(0);
    const current = React.useRef(points);
    current.current = points;
    React.useEffect(() => setPicked(i => Math.min(i, points.length - 1)), [points.length]);
    const move = (e: React.PointerEvent<SVGSVGElement>, add = false) => {
        const box = e.currentTarget.getBoundingClientRect(), x = clamp((e.clientX - box.left) / box.width), y = clamp(1 - (e.clientY - box.top) / box.height);
        let next = points.map(p => [...p]);
        let i = picked;
        if (add) {
            i = next.findIndex(p => Math.hypot(p[0] - x, p[1] - y) < .06);
            if (i < 0 && x <= .001)
                i = 0;
            if (i < 0 && x >= .999)
                i = next.length - 1;
            if (i < 0) {
                if (next.length >= 32)
                    return;
                next.push([x, y]);
                next.sort((a, b) => a[0] - b[0]);
                i = next.findIndex(p => p[0] === x && p[1] === y);
            }
            setPicked(i);
        }
        next[i] = [i === 0 ? 0 : i === next.length - 1 ? 1 : clamp(x, next[i - 1][0] + .001, next[i + 1][0] - .001), y];
        current.current = next;
        onChange(next);
    };
    const path = Array.from({ length: 129 }, (_, i) => `${i ? 'L' : 'M'}${i * 2},${256 - curveAt(points, i / 128) * 256}`).join(' ');
    return <div><svg role="application" aria-label="可拖拽色调曲线" viewBox="0 0 256 256" className="w-full touch-none rounded border border-white/15 bg-black/35" style={{ aspectRatio: '1', maxWidth: 260, margin: '0 auto' }} onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); move(e, true); }} onPointerMove={e => { if (e.buttons === 1)
        move(e); }} onPointerUp={() => onCommit()} onDoubleClick={() => { if (picked > 0 && picked < points.length - 1) {
        onChange(points.filter((_, i) => i !== picked));
        setPicked(0);
        onCommit();
    } }}>
 {[64, 128, 192].map(n => <g key={n} stroke="#ffffff18"><path d={`M${n},0V256M0,${n}H256`}/></g>)}<path d="M0,256L256,0" stroke="#ffffff25"/><path d={path} fill="none" stroke={color} strokeWidth="2"/>{points.map((p, i) => <circle key={i} cx={p[0] * 256} cy={(1 - p[1]) * 256} r={i === picked ? 5 : 3.5} fill={i === picked ? '#fff' : color} stroke="#000"/>)}</svg>
 <div className="mt-1 flex items-center gap-1 text-[10px]">输入<input aria-label="曲线输入" className="w-12 rounded bg-black/20 p-1" type="number" min="0" max="255" value={Math.round((points[picked]?.[0] ?? 0) * 255)} disabled={picked === 0 || picked === points.length - 1} onChange={e => { const n = points.map(p => [...p]); n[picked][0] = clamp(Number(e.target.value) / 255, n[picked - 1][0] + .001, n[picked + 1][0] - .001); onChange(n); }} onBlur={onCommit}/>输出<input aria-label="曲线输出" className="w-12 rounded bg-black/20 p-1" type="number" min="0" max="255" value={Math.round((points[picked]?.[1] ?? 0) * 255)} onChange={e => { const n = points.map(p => [...p]); n[Math.min(picked, n.length - 1)][1] = clamp(Number(e.target.value) / 255); onChange(n); }} onBlur={onCommit}/><span className="ml-auto text-[var(--text-faint)]">双击删除点</span></div></div>;
}
function Wheel({ value, onChange, onCommit, label }: {
    value: number[];
    onChange: (v: number[]) => void;
    onCommit: () => void;
    label: string;
}) { const xy = (e: React.PointerEvent<SVGSVGElement>) => { const r = e.currentTarget.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1; onChange([(Math.atan2(y, x) * 180 / Math.PI + 360) % 360, clamp(Math.hypot(x, y)) * 100, value[2]]); }; return <div className="text-center text-[10px]"><span>{label}</span><svg role="slider" aria-label={label + '色轮'} aria-valuenow={Math.round(value[1])} viewBox="0 0 100 100" className="w-full touch-none rounded-full" style={{ background: 'radial-gradient(circle, #ccc 0%,transparent 72%),conic-gradient(from 90deg,#f33,#ff3,#3f3,#3ff,#33f,#f3f,#f33)' }} onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); xy(e); }} onPointerMove={e => { if (e.buttons === 1)
    xy(e); }} onPointerUp={onCommit}><circle cx={50 + Math.cos(value[0] * Math.PI / 180) * value[1] * .45} cy={50 + Math.sin(value[0] * Math.PI / 180) * value[1] * .45} r="4" fill="none" stroke="white" strokeWidth="2"/></svg><label>亮度<input aria-label={label + '亮度'} className="w-full" type="range" min="-100" max="100" value={value[2]} onChange={e => onChange([value[0], value[1], Number(e.target.value)])} onPointerUp={onCommit} onKeyUp={onCommit}/></label><button className={btn} onClick={() => { onChange([0, 0, 0]); onCommit(); }}>复位</button></div>; }
export function DevelopSection({ projectId, clip, onCommit }: {
    projectId: string;
    clip: Clip;
    onCommit: (change: Record<string, unknown>) => Promise<string | null>;
}) {
    const locked=React.useContext(InspectorReadOnly),saved=developOf(clip);
    const [value,setValue]=React.useState<any>(()=>saved??normalize()),[tab,setTab]=React.useState('basic'),[channel,setChannel]=React.useState('rgb'),[color,setColor]=React.useState('orange'),[mask,setMask]=React.useState(0),[error,setError]=React.useState(''),[busy,setBusy]=React.useState(false),[large,setLarge]=React.useState(false),[erase,setErase]=React.useState(false),[size,setSize]=React.useState(.035),[showMask,setShowMask]=React.useState(true),[eyedropper,setEyedropper]=React.useState<'wb'|'point'|null>(null),[scopeMode,setScopeMode]=React.useState('hist'),[proposal,setProposal]=React.useState<any>(null);
    const [attached,setAttached]=React.useState(Boolean(saved)),[savingOwner,setSavingOwner]=React.useState<string|null>(null),[notice,setNotice]=React.useState(''),[paletteOpen,setPaletteOpen]=React.useState(false),[search,setSearch]=React.useState(''),[clipboardReady,setClipboardReady]=React.useState(()=>Boolean(readCopiedEffect()));
    const pendingManual=React.useRef(new Set<string>()),latest=React.useRef(value),savedRef=React.useRef<any>(saved),attachedRef=React.useRef(Boolean(saved)),source=React.useRef(sourceKey(clip)),latestClip=React.useRef(clip),submitted=React.useRef(new Set<string>()),queue=React.useRef<Promise<boolean>>(Promise.resolve(true)),mounted=React.useRef(true),effectRoot=React.useRef<HTMLDivElement>(null),revealRequested=React.useRef(false),requestGeneration=React.useRef(0);
    latest.current=value;latestClip.current=clip;
    const sourceToken=sourceKey(clip),mediaToken=JSON.stringify([clip.id,clip.src,clip.time??null]);
    const lastMedia=React.useRef(mediaToken),latestMedia=React.useRef(mediaToken);latestMedia.current=mediaToken;
    const saving=savingOwner===mediaToken;
    const frame=React.useRef<HTMLCanvasElement>(null),scope=React.useRef<HTMLCanvasElement>(null),img=React.useRef<HTMLImageElement|null>(null),gpu=React.useRef<DevelopRenderer|null>(null),dialog=React.useRef<HTMLDialogElement>(null),stroke=React.useRef<any>(null),gesture=React.useRef<number[]|null>(null);
    const [sample,setSample]=React.useState(.5),[imageTick,setImageTick]=React.useState(0);
    React.useEffect(()=>{source.current=sourceToken;savedRef.current=saved;attachedRef.current=Boolean(saved);setAttached(Boolean(saved));const incoming=saved??normalize(),ownEcho=submitted.current.has(fingerprint(incoming))&&lastMedia.current===mediaToken;lastMedia.current=mediaToken;
      if(!ownEcho||sameParameters(latest.current,incoming)){latest.current=incoming;setValue(incoming);}if(!ownEcho){setProposal(null);setBusy(false);setSavingOwner(null);pendingManual.current.clear();post(clip.id,null);requestGeneration.current++;}
    },[sourceToken,mediaToken]);
    React.useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;requestGeneration.current++;post(clip.id,null);gpu.current?.dispose();gpu.current=null;img.current=null;};},[clip.id]);
    React.useEffect(()=>{const refresh=()=>setClipboardReady(Boolean(readCopiedEffect()));window.addEventListener('storage',refresh);return()=>window.removeEventListener('storage',refresh);},[]);
    React.useEffect(()=>{const consume=()=>{const group=takeDevelopTool(clip.id);if(!group||!GROUPS.includes(group))return;setTab(group);setPaletteOpen(false);if(group==='masks')setMask(Math.max(0,(latest.current.masks.length??1)-1));revealRequested.current=true;requestAnimationFrame(()=>effectRoot.current?.querySelector<HTMLElement>(`[data-develop-group="${group}"]`)?.scrollIntoView({block:'nearest'}));};const stop=subscribeDevelopTool(consume);consume();return stop;},[clip.id]);
    React.useEffect(()=>{if(!revealRequested.current||!tab)return;revealRequested.current=false;const token=requestAnimationFrame(()=>effectRoot.current?.querySelector<HTMLElement>(`[data-develop-group="${tab}"]`)?.scrollIntoView({block:'nearest'}));return()=>cancelAnimationFrame(token);},[tab,clip.attrs?.['data-develop']]);
    const update=(next:any,manual=true)=>{if(manual){if(next.temperature!==latest.current.temperature||next.tint!==latest.current.tint)next={...next,whiteBalance:'custom'};for(const key of Object.keys(next))if(!['version','enabled','amount','manualLocks','protectManual'].includes(key)&&JSON.stringify(next[key])!==JSON.stringify(latest.current[key]))pendingManual.current.add(key);}latest.current=next;setValue(next);post(clip.id,next);};
    const commit=(next=latest.current,applyProposal=false,attach=false):Promise<boolean>=>{
      if(locked)return Promise.resolve(false);if(proposal&&!applyProposal)return Promise.resolve(false);
      let config:any;try{config=normalize({...next,manualLocks:[...new Set([...next.manualLocks,...pendingManual.current])]});}catch(e){setError(String(e));return Promise.resolve(false);}
      const key=fingerprint(config),capturedManual=[...pendingManual.current],owner=mediaToken,isCurrent=()=>mounted.current&&latestMedia.current===owner;
      const work=async()=>{if(!isCurrent())return false;if((attachedRef.current||!attach)&&key===fingerprint(savedRef.current??normalize())){post(clip.id,null);return true;}setSavingOwner(owner);setError('');submitted.current.add(key);if(submitted.current.size>8)submitted.current.delete(submitted.current.values().next().value!);
        try{const failed=await onCommit({settings:config,sourceKey:source.current});if(failed)throw new Error(failed);if(!isCurrent())return false;savedRef.current=config;attachedRef.current=true;setAttached(true);source.current=sourceKey({...latestClip.current,attrs:{...latestClip.current.attrs,'data-develop':JSON.stringify(config)}});
          const draft=latest.current,merged=sameParameters(draft,config)?config:{...draft,manualLocks:[...new Set([...draft.manualLocks,...config.manualLocks])]};latest.current=merged;setValue(merged);capturedManual.forEach(k=>pendingManual.current.delete(k));if(sameParameters(merged,config))post(clip.id,null);setNotice('已应用到当前片段');return true;
        }catch(e){if(isCurrent()){submitted.current.delete(key);const actual=developOf(latestClip.current)??normalize();savedRef.current=developOf(latestClip.current);latest.current=actual;setValue(actual);pendingManual.current.clear();post(clip.id,null);setError('保存失败：'+String(e)+'。已恢复工程中的参数。');}return false;}finally{if(isCurrent())setSavingOwner(null);}
      };const result=queue.current.then(work,work);queue.current=result;return result;
    };
    const removeEffect=()=>{setProposal(null);pendingManual.current.clear();post(clip.id,null);const owner=mediaToken,isCurrent=()=>mounted.current&&latestMedia.current===owner;const work=async()=>{if(!isCurrent())return false;setSavingOwner(owner);setError('');try{const failed=await onCommit({reset:true,sourceKey:source.current});if(failed)throw new Error(failed);if(!isCurrent())return false;const next=normalize();savedRef.current=null;attachedRef.current=false;latest.current=next;setValue(next);setAttached(false);source.current=sourceKey({...latestClip.current,attrs:Object.fromEntries(Object.entries(latestClip.current.attrs??{}).filter(([k])=>k!=='data-develop'))});setNotice('已移除视频显影，原片与其他效果保留');return true;}catch(e){if(isCurrent())setError('移除失败：'+String(e));return false;}finally{if(isCurrent())setSavingOwner(null);}};queue.current=queue.current.then(work,work);};
    const requestAI=()=>{const generation=++requestGeneration.current;setBusy(true);setError('');void fetch(`/api/plugins/film/projects/${encodeURIComponent(projectId)}/develop/analyze`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({clipId:clip.id})}).then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.error);if(!mounted.current||generation!==requestGeneration.current)return;if(data.sourceKey!==source.current)throw new Error('片段已改变，请重新分析');const previous=structuredClone(latest.current),next=normalize(data.settings);for(const key of pendingManual.current)next[key]=structuredClone(previous[key]);setProposal({...data,previous,protected:[...new Set([...(data.protected??[]),...pendingManual.current])]});update(next,false);setNotice('AI 建议仅在预览中，点击应用后才写入片段');}).catch(e=>{if(mounted.current&&generation===requestGeneration.current)setError('分析失败：'+String(e));}).finally(()=>{if(mounted.current&&generation===requestGeneration.current)setBusy(false);});};
    const field = (key: string, label: string, min = -100, max = 100, step = 1, obj: any = value, change?: (v: number) => void) => <label key={key} className="block text-[11px]"><span className="flex items-center justify-between"><span>{label}</span><input className="w-16 rounded bg-[var(--bg-field)] px-1 py-0.5 text-right" aria-label={label + '数值'} type="number" min={min} max={max} step={step} value={obj[key]} onChange={e => { const n = clamp(Number(e.target.value), min, max); change ? change(n) : update({ ...value, [key]: n }); }} onBlur={() => void commit()}/></span><input className="w-full accent-[var(--accent)]" aria-label={label} type="range" min={min} max={max} step={step} value={obj[key]} onChange={e => { const n = Number(e.target.value); change ? change(n) : update({ ...value, [key]: n }); }} onPointerUp={() => void commit()} onKeyUp={() => void commit()}/></label>;
    const add=(type:string)=>{if(locked)return;const isMask=maskTypes.includes(type),isOptics=Boolean(opticsToolKey(type)),group=developToolGroup(type);if(!GROUPS.includes(group))return;let next=addOpticsTool(latest.current,type)??{...latest.current,enabled:true,disabledGroups:latest.current.disabledGroups.filter((g:string)=>g!==group)};
      if(isMask){if(next.masks.length>=8){setError('最多添加 8 个局部蒙版');return;}next={...next,masks:[...next.masks,maskOf({type,id:crypto.randomUUID(),name:({radial:'径向',linear:'渐变',brush:'画笔',skin:'肤色范围',luma:'亮度范围'} as Record<string,string>)[type],exposure:.25})]};setMask(next.masks.length-1);}
      update(next,isMask||isOptics);setTab(group);setPaletteOpen(false);revealRequested.current=true;void commit(next,false,true).then(ok=>{if(ok)setNotice(`已添加／启用「${isOptics?OPTICS_LABELS[opticsToolKey(type)!]:groupLabels[group]}」`);});
    };
    const suppressCardClick = React.useRef(false), dragCleanup = React.useRef<(() => void) | null>(null);
    React.useEffect(() => () => dragCleanup.current?.(), []);
    const dragCard = (e: React.PointerEvent<HTMLButtonElement>, type: string, label: string) => {
        if (e.button !== 0 || locked)
            return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        const x = e.clientX, y = e.clientY;
        let moved = false, ghost: HTMLDivElement | null = null;
        const cleanup = () => { ghost?.remove(); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', cancel, true); dragCleanup.current = null; };
        const move = (p: PointerEvent) => { if (!moved && Math.hypot(p.clientX - x, p.clientY - y) < 6)
            return; moved = true; suppressCardClick.current = true; if (!ghost) {
            ghost = document.createElement('div');
            ghost.textContent = label + ' → 视频片段';
            Object.assign(ghost.style, { position: 'fixed', pointerEvents: 'none', zIndex: '99999', padding: '8px 12px', borderRadius: '8px', background: '#134d53', border: '1px solid #56d5dc', color: 'white', fontSize: '12px', boxShadow: '0 4px 18px #0007' });
            document.body.append(ghost);
        } ghost.style.left = (p.clientX + 12) + 'px'; ghost.style.top = (p.clientY + 12) + 'px'; };
        const up = (p: PointerEvent) => { if (moved) {
            p.preventDefault();
            const target = document.elementFromPoint(p.clientX, p.clientY);
            if (target?.closest('[data-block-id]'))
                window.dispatchEvent(new CustomEvent('openfilm-develop-drop', { detail: { type, x: p.clientX, y: p.clientY } }));
            else if (target?.closest('[data-develop-add-zone]'))
                add(type);
        } cleanup(); setTimeout(() => { suppressCardClick.current = false; }, 0); };
        const cancel = () => { cleanup(); suppressCardClick.current = false; };
        dragCleanup.current?.();
        dragCleanup.current = cleanup;
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up, true);
        window.addEventListener('pointercancel', cancel, true);
    };
    const changeMask = (patch: any) => { const masks = [...latest.current.masks]; masks[mask] = { ...masks[mask], ...patch }; update({ ...latest.current, masks }); };
    const selected = value.masks[mask];
    const start = clip.time?.[0] ?? 0, end = clip.time?.[1] ?? start + 3;
    const workspace = React.useContext(InspectorWorkspaceContext);
    const [closed] = useSectionClosed('develop', true);
    const showSample = !closed && (!workspace || workspace.active === 'enhance');
    const frameUrl = `/api/projects/${encodeURIComponent(projectId)}/media?what=frame&path=${encodeURIComponent(clip.src)}&ms=${Math.round((start + (end - start) * sample) * 1000)}&w=800`;
    React.useEffect(() => {
        if (!showSample) return;
        const image = new Image();
        image.onload = () => {
            img.current = image;
            setImageTick(n => n + 1);
        };
        image.onerror = () => setError('无法读取片段样本画面');
        image.src = frameUrl;
        return () => {
            image.onload = null;
            image.onerror = null;
            img.current = null;
            gpu.current?.dispose();
            gpu.current = null;
        };
    }, [frameUrl, showSample]);
    React.useEffect(() => { if (large)
        dialog.current?.showModal();
    else
        dialog.current?.close(); }, [large]);
    React.useEffect(() => { if (!img.current)
        return; const id = requestAnimationFrame(() => { try {
        gpu.current ??= new DevelopRenderer();
        const painted = gpu.current.draw(img.current!, value, start+(end-start)*sample);
        if (!painted)
            return;
        const f = frame.current;
        if (f) {
            f.width = painted.width;
            f.height = painted.height;
            f.getContext('2d')!.drawImage(painted, 0, 0);
        }
        const c = scope.current;
        if (c) {
            const tiny = document.createElement('canvas');
            tiny.width = 256;
            tiny.height = 144;
            const ctx = tiny.getContext('2d')!;
            ctx.drawImage(painted, 0, 0, 256, 144);
            const stats = scopes(ctx.getImageData(0, 0, 256, 144).data, 256, 144), out = c.getContext('2d')!;
            out.clearRect(0, 0, c.width, c.height);
            if (scopeMode === 'hist') {
                const peak = Math.max(...stats.hist[3].slice(1, 255), 1);
                ['#e87575', '#86cc8b', '#8ba8e7'].forEach((color, k) => { out.strokeStyle = color; out.beginPath(); stats.hist[k].forEach((v, i) => { const y = 80 - Math.min(80, Math.sqrt(v / peak) * 70); if (!i)
                    out.moveTo(i, y);
                else
                    out.lineTo(i, y); }); out.stroke(); });
            }
            else {
                const d = out.createImageData(256, 80);
                const max = Math.max(...stats.wave, 1);
                for (let y = 0; y < 80; y++)
                    for (let x = 0; x < 256; x++) {
                        const a = stats.wave[Math.floor(y / 80 * 128) * 128 + Math.floor(x / 2)], i = (y * 256 + x) * 4;
                        d.data.set([116, 220, 190, Math.min(255, Math.sqrt(a / max) * 500)], i);
                    }
                out.putImageData(d, 0, 0);
            }
        }
    }
    catch (e) {
        setError(String(e));
    } }); return () => cancelAnimationFrame(id); }, [value, imageTick, scopeMode, large]);
    const xy = (e: React.PointerEvent<SVGSVGElement>) => { const r = e.currentTarget.getBoundingClientRect(); return [clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height)]; };
    const paint = (e: React.PointerEvent<SVGSVGElement>, begin = false) => { if (!selected || locked || !value.enabled || value.disabledGroups.includes('masks') || ['skin', 'luma'].includes(selected.type))
        return; const p = xy(e); if (begin) {
        e.currentTarget.setPointerCapture(e.pointerId);
        gesture.current = p;
        if (selected.type === 'brush') {
            stroke.current = { size, erase, points: [p] };
            changeMask({ strokes: [...selected.strokes, stroke.current] });
        }
        else
            changeMask({ center: p });
    }
    else if (e.buttons === 1) {
        if (selected.type === 'brush') {
            stroke.current = { ...stroke.current, points: [...stroke.current.points, p] };
            const strokes = [...latest.current.masks[mask].strokes];
            strokes[strokes.length - 1] = stroke.current;
            changeMask({ strokes });
        }
        else if (selected.type === 'linear')
            changeMask({ end: p });
        else if (e.shiftKey && gesture.current)
            changeMask({ radius: [Math.max(.005, Math.abs(p[0] - gesture.current[0])), Math.max(.005, Math.abs(p[1] - gesture.current[1]))] });
        else
            changeMask({ center: p });
    } };
    const editor = <div className="relative overflow-hidden rounded bg-black" style={{ aspectRatio: img.current ? `${img.current.width}/${img.current.height}` : '16/9' }}><canvas ref={frame} className="absolute inset-0 h-full w-full"/>{selected && showMask && <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className="absolute inset-0 h-full w-full touch-none" role="application" aria-label="画面局部蒙版编辑器" onPointerDown={e => paint(e, true)} onPointerMove={e => paint(e)} onPointerUp={() => { gesture.current = null; void commit(); }}>{selected.type === 'radial' && <ellipse cx={selected.center[0] * 1000} cy={selected.center[1] * 1000} rx={selected.radius[0] * 1000} ry={selected.radius[1] * 1000} fill="#ef45451a" stroke="#fff" strokeWidth="2"/>}{selected.type === 'linear' && <path d={`M${selected.center[0] * 1000},${selected.center[1] * 1000}L${selected.end[0] * 1000},${selected.end[1] * 1000}`} stroke="white" strokeWidth="3"/>}{selected.type === 'brush' && selected.strokes.map((s: any, i: number) => <polyline key={i} points={s.points.map((p: number[]) => p.map(n => n * 1000).join(',')).join(' ')} fill="none" stroke={s.erase ? '#64b5f680' : '#ff555550'} strokeWidth={s.size * 2000} strokeLinecap="round" strokeLinejoin="round"/>)}</svg>}{eyedropper && <button aria-label={eyedropper === 'point' ? '点击取样点颜色' : '点击中性灰取白平衡'} className="absolute inset-0 cursor-crosshair" onClick={e => { const r = e.currentTarget.getBoundingClientRect(), c = document.createElement('canvas'); c.width = img.current!.width; c.height = img.current!.height; const ctx = c.getContext('2d')!; ctx.drawImage(img.current!, 0, 0); const p = ctx.getImageData(clamp(Math.floor((e.clientX - r.left) / r.width * c.width), 0, c.width - 1), clamp(Math.floor((e.clientY - r.top) / r.height * c.height), 0, c.height - 1), 1, 1).data; if (eyedropper === 'point') {
        const next = { ...value, pointColors: [...value.pointColors, { id: crypto.randomUUID(), color: [p[0] / 255, p[1] / 255, p[2] / 255], hueRange: 30, satRange: .5, lumRange: .5, adjust: [0, 0, 0] }] };
        update(next);
        void commit(next);
        setEyedropper(null);
        setLarge(false);
        setTab('point');
        return;
    } const next = { ...value, temperature: clamp(Math.log((p[2] + 1) / (p[0] + 1)) * 300, -100, 100), tint: clamp(Math.log((p[1] + 1) / ((p[0] + p[2]) / 2 + 1)) * 600, -100, 100) }; update(next); void commit(next); setEyedropper(null); }}/>}</div>;
    const groupContent:Record<string,React.ReactNode>={
basic:<> <div className="flex items-center gap-2 text-[11px]"><span>配置文件</span><select aria-label="显影配置文件" className={btn + ' flex-1 min-w-0'} value={value.profile} onChange={e => { const next = { ...value, profile: e.target.value }; update(next); void commit(next); }}>{[['color', '颜色'], ['neutral', '柔和平面'], ['portrait', '自然人像'], ['landscape', '风景'], ['monochrome', '黑白']].map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select><button aria-pressed={value.monochrome} className={btn} onClick={() => { const next = { ...value, monochrome: !value.monochrome }; update(next); void commit(next); }}>B&amp;W</button></div><div className="space-y-2"><p className="border-b border-white/10 pb-1 text-[12px] font-medium">光线</p>{field('exposure', '曝光 EV', -5, 5, .01)}{['contrast', 'highlights', 'shadows', 'whites', 'blacks'].map((k, i) => field(k, ['对比度', '高光', '阴影', '白色', '黑色'][i]))}<p className="border-b border-white/10 pb-1 pt-2 text-[12px] font-medium">颜色</p><label className="flex justify-between text-[11px]">白平衡<select aria-label="白平衡预设" className={btn} value={value.whiteBalance} onChange={e => { const mode = e.target.value; if (mode === 'auto') {
        requestAI();
        return;
    } const p: Record<string, number[]> = { 'as-shot': [0, 0], custom: [value.temperature, value.tint], daylight: [0, 0], cloudy: [12, 0], shade: [22, 2], tungsten: [-28, 0], fluorescent: [-10, 14] }; const v = p[mode]; const next = { ...value, temperature: v[0], tint: v[1], whiteBalance: mode }; pendingManual.current.add('temperature'); pendingManual.current.add('tint'); update(next, false); void commit(next); }}>{[['as-shot', '原照设置（相对零点）'], ['custom', '自定义'], ['auto', '自动 · 五帧建议'], ['daylight', '日光'], ['cloudy', '阴天'], ['shade', '阴影'], ['tungsten', '钨丝灯'], ['fluorescent', '荧光灯']].map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>{field('temperature', '色温（相对）')}{field('tint', '色调')}{field('vibrance', '自然饱和度')}{field('saturation', '饱和度')}<button className={btn} onClick={() => { setEyedropper('wb'); setLarge(true); }}>白平衡吸管</button></div> </>,
curves:<div className="space-y-2"><select className={btn} aria-label="曲线通道" value={channel} onChange={e => setChannel(e.target.value)}>{CHANNELS.map(k => <option key={k} value={k}>{names[k]}</option>)}</select><button className={btn} onClick={() => { const next = { ...value, curves: { ...value.curves, [channel]: [[0, 0], [1, 1]] } }; update(next); void commit(next); }}>通道复位</button><CurveEditor key={channel} points={value.curves[channel]} color={channel === 'r' ? '#ec9393' : channel === 'g' ? '#88cc9a' : channel === 'b' ? '#8eaeef' : '#dedede'} onChange={points => update({ ...latest.current, curves: { ...latest.current.curves, [channel]: points } })} onCommit={() => void commit()}/>{['暗部', '深色调', '浅色调', '亮部'].map((name, i) => field(String(i), name, -100, 100, 1, value.parametric, n => { const p = [...value.parametric]; p[i] = n; update({ ...value, parametric: p }); }))}{['暗部分界', '中间分界', '亮部分界'].map((name, i) => field(String(i), name, i === 0 ? .01 : value.splits[i - 1] + .05, i === 2 ? .99 : value.splits[i + 1] - .05, .01, value.splits, n => { const p = [...value.splits]; p[i] = n; update({ ...value, splits: p }); }))}</div>,
levels:<div className="space-y-2"><select className={btn} aria-label="色阶通道" value={channel} onChange={e => setChannel(e.target.value)}>{CHANNELS.map(k => <option key={k} value={k}>{names[k]}</option>)}</select>{['black', 'gamma', 'white', 'outBlack', 'outWhite'].map((k, i) => field(k, ['输入黑点', '中间调 Gamma', '输入白点', '输出黑点', '输出白点'][i], k === 'gamma' ? .1 : k === 'white' ? value.levels[channel].black + .001 : k === 'outWhite' ? value.levels[channel].outBlack : 0, k === 'gamma' ? 10 : k === 'black' ? value.levels[channel].white - .001 : k === 'outBlack' ? value.levels[channel].outWhite : 1, .001, value.levels[channel], n => update({ ...value, levels: { ...value.levels, [channel]: { ...value.levels[channel], [k]: n } } })))}</div>,
hsl:<div className="space-y-2"><select className={btn} aria-label="颜色混合通道" value={color} onChange={e => setColor(e.target.value)}>{COLORS.map(k => <option key={k} value={k}>{names[k]}</option>)}</select>{['色相', '饱和度', '明亮度'].map((label, i) => field(String(i), label, -100, 100, 1, value.hsl[color], n => { const h = [...value.hsl[color]]; h[i] = n; update({ ...value, hsl: { ...value.hsl, [color]: h } }); }))}</div>,
point:<div className="space-y-3"><p className="text-[11px]">点颜色 · 用吸管取样，再只调整相近的颜色</p><button disabled={value.pointColors.length >= 8} className={btn} onClick={() => { setEyedropper('point'); setLarge(true); }}>吸管添加点颜色</button>{value.pointColors.map((p: any, i: number) => <div key={p.id} className="space-y-2 rounded border border-white/10 p-2"><div className="flex items-center justify-between"><span style={{ background: `rgb(${p.color.map((n: number) => Math.round(n * 255)).join(',')})` }} className="h-5 w-8 rounded"/><button className={btn} onClick={() => { const next = { ...value, pointColors: value.pointColors.filter((_: any, k: number) => k !== i) }; update(next); void commit(next); }}>删除取样 {i + 1}</button></div>{['色相', '饱和度', '明亮度'].map((name, k) => field(String(k), name, -100, 100, 1, p.adjust, n => { const pts = structuredClone(value.pointColors); pts[i].adjust[k] = n; update({ ...value, pointColors: pts }); }))}{field('hueRange', '色相范围', 1, 180, 1, p, n => { const pts = structuredClone(value.pointColors); pts[i].hueRange = n; update({ ...value, pointColors: pts }); })}{field('satRange', '饱和度范围', .01, 1, .01, p, n => { const pts = structuredClone(value.pointColors); pts[i].satRange = n; update({ ...value, pointColors: pts }); })}{field('lumRange', '亮度范围', .01, 1, .01, p, n => { const pts = structuredClone(value.pointColors); pts[i].lumRange = n; update({ ...value, pointColors: pts }); })}</div>)}</div>,
wheels:<div className="space-y-2"><div className="grid grid-cols-3 gap-3">{['shadows', 'midtones', 'highlights'].map((k, i) => <Wheel key={k} label={['阴影', '中间调', '高光'][i]} value={value.wheels[k]} onChange={v => update({ ...latest.current, wheels: { ...latest.current.wheels, [k]: v } })} onCommit={() => void commit()}/>)}</div>{field('blending', '混合', 0, 100)}{field('balance', '平衡')}</div>,
detail:<div className="space-y-2">{field('texture', '纹理')}{field('clarity', '清晰度')}{field('dehaze', '去朦胧')}{field('vignette', '晕影')}{field('grain', '颗粒', 0, 100)}{value.grain > 0 && <>{field('grainSize', '颗粒大小', 0, 100)}{field('grainRoughness', '颗粒粗糙度', 0, 100)}</>}{field('sharpness', '锐化', 0, 100)}<p className="text-[10px] text-[var(--text-faint)]">AI 视频降噪在“效果”页独立生成，保留原音与原片。</p></div>,
optics:<div className="space-y-3">{Object.entries(OPTICS_TOOLS).map(([tool,key])=>{const effect=value.optics[key],label=OPTICS_LABELS[key];return <div key={key} data-optics-effect={key} className="space-y-2 rounded border border-[var(--border)] p-2">
  <div className="flex items-center gap-2"><button type="button" aria-label={label+'开关'} aria-pressed={effect.enabled} className={`${btn} font-semibold ${effect.enabled?'text-[var(--accent)]':'text-[var(--text-faint)]'}`} onClick={()=>{const next={...latest.current,optics:{...latest.current.optics,[key]:{...latest.current.optics[key],enabled:!effect.enabled}}};update(next);void commit(next,false,true);}}>fx</button><span className="flex-1 text-[11px] font-medium">{label}</span><span className="text-[10px] text-[var(--text-faint)]">{effect.enabled?'已开启':'已关闭 · 参数保留'}</span></div>
  <p className="text-[10px] text-[var(--text-faint)]">{tool==='black-mist'?'克制柔化高光，保留较深黑位。':tool==='glow'?'让亮处向周围形成光晕。':'柔化亮部，增加轻柔雾感。'}</p>
  <fieldset disabled={!effect.enabled} className="min-w-0 space-y-2 disabled:opacity-50">{(['amount','radius','threshold'] as const).map((control,i)=>field(control,label+['强度','扩散范围','高光阈值'][i],0,100,1,effect,n=>update({...latest.current,optics:{...latest.current.optics,[key]:{...latest.current.optics[key],[control]:n}}})))}</fieldset>
 </div>;})}<p className="text-[10px] text-[var(--text-faint)]">三种效果可独立启用。范围越大，光晕越宽；阈值越高，越集中于最亮处。关闭 fx 保留参数。</p></div>,
masks:<div className="space-y-2">{value.masks.length ? <><select aria-label="选择局部蒙版" className={btn} value={mask} onChange={e => setMask(Number(e.target.value))}>{value.masks.map((m: any, i: number) => <option key={m.id} value={i}>{m.name}</option>)}</select>{selected && <><div className="flex gap-2"><label><input type="checkbox" checked={selected.enabled} onChange={e => { changeMask({ enabled: e.target.checked }); void commit(); }}/> 启用</label><label><input type="checkbox" checked={selected.invert} onChange={e => { changeMask({ invert: e.target.checked }); void commit(); }}/> 反选</label><button className={btn} onClick={() => { const next = { ...value, masks: value.masks.filter((_: any, i: number) => i !== mask) }; update(next); setMask(0); void commit(next); }}>删除</button></div>{['opacity', 'feather', 'exposure', 'temperature', 'tint', 'saturation', 'contrast'].map((k, i) => field(k, ['不透明度', '羽化', '局部曝光 EV', '局部色温', '局部色调', '局部饱和度', '局部对比'][i], k === 'exposure' ? -5 : ['opacity', 'feather'].includes(k) ? 0 : -100, k === 'exposure' ? 5 : 100, k === 'exposure' ? .01 : 1, selected, n => changeMask({ [k]: n })))}{selected.type === 'radial' && ['横向半径', '纵向半径'].map((n, i) => field(String(i), n, .005, 1, .005, selected.radius, v => { const r = [...selected.radius]; r[i] = v; changeMask({ radius: r }); }))}{selected.type === 'luma' && ['亮度下限', '亮度上限'].map((n, i) => field(String(i), n, i === 0 ? 0 : selected.range[0], i === 0 ? selected.range[1] : 1, .01, selected.range, v => { const r = [...selected.range]; r[i] = v; changeMask({ range: r }); }))}<p className="text-[10px] text-[var(--text-faint)]">肤色为颜色范围选区。画面内拖动径向中心；Shift 拖动改变大小；渐变从起点拖到终点。画笔支持添加与擦除。</p></>}</> : <p className="text-[11px]">点击上方蒙版卡添加。</p>}</div>
    };
    const toggleGroup=(group:string)=>{const disabled=value.disabledGroups.includes(group),next={...latest.current,disabledGroups:disabled?latest.current.disabledGroups.filter((g:string)=>g!==group):[...latest.current.disabledGroups,group]};update(next);void commit(next,false,true).then(ok=>{if(ok)setNotice(`${groupLabels[group]}${disabled?'已开启':'已关闭，参数已保留'}`);});};
    const restoreGroup=(group:string)=>{const next=resetGroup(latest.current,group);update(next);void commit(next,false,true).then(ok=>{if(ok)setNotice(`已重置「${groupLabels[group]}」`);});};
    const copyEffect=()=>{try{localStorage.setItem(EFFECT_CLIPBOARD,JSON.stringify(normalize(latest.current)));setClipboardReady(true);setNotice('已复制显影参数，可切换片段或工程粘贴');}catch(e){setError('复制失败：'+String(e));}};
    const pasteEffect=()=>{const copied=readCopiedEffect();if(!copied){setError('没有可粘贴的显影参数，请先复制效果');setClipboardReady(false);return;}setProposal(null);pendingManual.current.clear();update(copied);void commit(copied,true,true).then(ok=>{if(ok)setNotice('已粘贴显影参数，原片与时间位置保留');});};
    const resetAll=()=>{setProposal(null);pendingManual.current.clear();const next=normalize({enabled:value.enabled});update(next,false);void commit(next,true,true).then(ok=>{if(ok)setNotice('显影参数已复位');});};
    const groupTitle=(group:string)=>groupLabels[group]??group;
    return <Section id="develop" title="视频显影 · 效果控件">
      <div ref={effectRoot} data-develop-add-zone className="min-w-0 space-y-3" onDragOver={e=>{if(e.dataTransfer.types.includes('application/x-openfilm-develop'))e.preventDefault();}} onDrop={e=>{const type=e.dataTransfer.getData('application/x-openfilm-develop');if(type){e.preventDefault();e.stopPropagation();add(type);}}}>
        <div className="flex items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--bg-field)] px-2 py-2">
          <button type="button" aria-label="视频显影总开关" aria-pressed={attached&&value.enabled} disabled={locked||saving} className={`${btn} font-semibold ${attached&&value.enabled?'text-[var(--accent)]':''}`} onClick={()=>{const next={...latest.current,enabled:!attached||!value.enabled};update(next,false);void commit(next,false,true);}}>fx</button>
          <span className="min-w-0 flex-1 text-[12px] font-medium">视频显影</span>
          <span data-develop-attachment className="text-[10px] text-[var(--text-faint)]">{saving?'保存中…':!attached?'未添加':value.enabled?'已附加':'已关闭'}</span>
          <button type="button" aria-label="重置全部显影" title="重置全部显影" className={btn} disabled={locked||saving||!attached} onClick={resetAll}><RotateCcw size={13}/></button>
          <button type="button" aria-label="移除视频显影" title="移除视频显影" className={btn} disabled={locked||saving||!attached} onClick={removeEffect}><Trash2 size={13}/></button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {!attached&&<button type="button" className={btn} disabled={locked||saving} onClick={()=>add('basic')}>添加到此片段</button>}
          <button type="button" aria-label="复制显影效果" className={btn+' inline-flex items-center gap-1'} disabled={!attached&&!proposal} onClick={copyEffect}><Copy size={12}/>复制效果</button>
          <button type="button" aria-label="粘贴显影效果" className={btn+' inline-flex items-center gap-1'} disabled={locked||saving||!clipboardReady} onClick={pasteEffect}><ClipboardPaste size={12}/>粘贴效果</button>
          <button type="button" data-develop-ai className={btn} disabled={locked||busy||!value.enabled} onClick={requestAI}>{busy?'五帧分析中…':'AI 调色建议'}</button>
        </div>
        <p role="status" aria-live="polite" className="min-h-[16px] text-[10px] text-[var(--text-muted)]">{notice||'选中片段后添加或调整效果；所有参数随工程保存。'}</p>
        {error&&<p role="alert" className="break-words rounded border border-red-400/30 p-2 text-[11px] text-red-400">{error}</p>}
        <label className="flex items-center gap-2 text-[10px]"><input type="checkbox" checked={value.protectManual} disabled={locked} onChange={e=>{const next={...latest.current,protectManual:e.target.checked};update(next,false);void commit(next);}}/>保护手调项 · AI 补调其余参数</label>
        {value.manualLocks.length>0&&<details className="text-[10px]"><summary className="cursor-pointer text-[var(--text-faint)]">已保护 {value.manualLocks.length} 项</summary><div className="mt-1 flex flex-wrap gap-1">{value.manualLocks.map((key:string)=><button key={key} type="button" className={btn} disabled={locked} title="解除此项手调保护" onClick={()=>{const next={...latest.current,manualLocks:latest.current.manualLocks.filter((k:string)=>k!==key)};update(next,false);void commit(next);}}>{({exposure:'曝光',temperature:'色温',tint:'色调',profile:'配置文件',monochrome:'黑白',whiteBalance:'白平衡',vignette:'晕影',grain:'颗粒',grainSize:'颗粒大小',grainRoughness:'颗粒粗糙度',pointColors:'点颜色',curves:'曲线',levels:'色阶',hsl:'HSL',wheels:'色轮',masks:'蒙版',optics:'柔光与辉光',shadows:'阴影',highlights:'高光',whites:'白色',blacks:'黑色',contrast:'对比度',saturation:'饱和度',vibrance:'自然饱和度',disabledGroups:'分组开关'} as Record<string,string>)[key]??key} ×</button>)}</div></details>}
        {proposal&&<div role="status" className="space-y-2 rounded border border-[var(--accent)]/40 p-2 text-[11px]"><p>正在预览 AI 建议 · 尚未写入片段</p><p className="text-[10px] text-[var(--text-faint)]">手调保护 {proposal.protected?.length??0} 项，可以继续微调后应用。</p><div className="flex gap-2"><button type="button" className={btn} disabled={saving||locked} onClick={()=>{void commit(latest.current,true,true).then(ok=>{if(ok)setProposal(null);});}}>应用到此片段</button><button type="button" className={btn} onClick={()=>{pendingManual.current.clear();update(proposal.previous,false);post(clip.id,null);setProposal(null);setNotice('已取消 AI 建议');}}>取消建议</button></div></div>}
        <fieldset disabled={locked||!value.enabled} className="min-w-0">{field('amount','显影总强度',0,100)}</fieldset>
        <div className="rounded-md border border-dashed border-[var(--border)]">
          <button type="button" className="flex w-full items-center gap-2 px-2.5 py-2 text-left text-[11px]" aria-label="添加效果或蒙版" aria-expanded={paletteOpen} onClick={()=>setPaletteOpen(v=>!v)}><Plus size={13}/><span className="flex-1">添加效果 / 蒙版</span><ChevronRight size={12} className={paletteOpen?'rotate-90':''}/></button>
          {paletteOpen&&<div className="space-y-2 border-t border-[var(--border)] p-2"><input type="search" aria-label="搜索显影工具" placeholder="搜索曲线、黑柔、辉光、蒙版…" className="w-full rounded bg-[var(--bg-field)] px-2 py-1.5 text-[11px]" value={search} onChange={e=>setSearch(e.target.value)}/><div className="grid grid-cols-2 gap-1.5">{toolCards.filter(tool=>tool.join(' ').toLowerCase().includes(search.trim().toLowerCase())).map(([id,label])=><button key={id} type="button" data-develop-tool={id} draggable disabled={locked} onPointerDown={e=>dragCard(e,id,label)} onDragStart={e=>e.dataTransfer.setData('application/x-openfilm-develop',id)} className={btn+' text-left'} onClick={()=>{if(!suppressCardClick.current)add(id);}}>{label}</button>)}</div><p className="text-[10px] text-[var(--text-faint)]">点击添加，或拖到时间线目标片段；效果不会重复叠加，蒙版可多次添加。</p></div>}
        </div>
        <div className="overflow-hidden rounded-md border border-[var(--border)]">
          {GROUPS.map(group=>{const on=!value.disabledGroups.includes(group),open=tab===group;return <div key={group} data-develop-group={group} className="border-b border-[var(--border)] last:border-b-0">
            <div className="flex items-center gap-1 bg-[var(--bg-field)] px-1.5 py-1">
              <button type="button" aria-label={groupTitle(group)+'开关'} aria-pressed={on} disabled={locked} className={`${btn} px-1.5 font-semibold ${on?'text-[var(--accent)]':'text-[var(--text-faint)]'}`} onClick={()=>toggleGroup(group)}>fx</button>
              <button type="button" aria-label={'展开'+groupTitle(group)} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-1.5 py-1.5 text-left text-[11px] font-medium" onClick={()=>setTab(open?'':group)}><ChevronRight size={12} className={open?'rotate-90':''}/><span>{groupTitle(group)}</span>{!on&&<span className="ml-auto text-[9px] text-[var(--text-faint)]">已关闭</span>}</button>
              <button type="button" aria-label={'重置'+groupTitle(group)} title={'重置'+groupTitle(group)} disabled={locked} className={btn} onClick={()=>restoreGroup(group)}><RotateCcw size={12}/></button>
            </div>
            {open&&<fieldset disabled={locked||!value.enabled||!on} className="min-w-0 space-y-2 px-2.5 pb-3 pt-2 disabled:opacity-50">{groupContent[group]}</fieldset>}
          </div>;})}
        </div>
        <details className="rounded-md border border-[var(--border)] px-2.5 py-2" open={tab==='masks'||large}>
          <summary className="cursor-pointer text-[11px] font-medium">画面与监看</summary><div className="mt-2 space-y-2">
          <button type="button" className={btn} onClick={()=>setLarge(true)}>放大画面 / 蒙版</button>{!large&&editor}
          <div className="flex items-center gap-2"><select className={btn} aria-label="监看方式" value={scopeMode} onChange={e=>setScopeMode(e.target.value)}><option value="hist">RGB 直方图</option><option value="wave">亮度波形</option></select><span className="text-[9px] text-[var(--text-faint)]">显影样本 · 不含后续滤镜</span></div><canvas ref={scope} width="256" height="80" className="w-full rounded bg-black/30"/><label className="block text-[10px]">样本时间<input aria-label="显影样本时间" className="w-full" type="range" min="0" max="1" step=".02" value={sample} onChange={e=>setSample(Number(e.target.value))}/></label></div>
        </details>
      </div>
      <dialog ref={dialog} onCancel={()=>{setLarge(false);setEyedropper(null);}} className="m-auto w-[min(1000px,90vw)] rounded-xl bg-[#1c1c1c] p-4 text-white backdrop:bg-black/75"><div className="mb-3 flex flex-wrap items-center gap-2 text-[12px]"><span className="mr-auto">{selected?.name??'显影画面'} · 拖动 / 绘制</span><label><input type="checkbox" checked={showMask} onChange={e=>setShowMask(e.target.checked)}/> 显示蒙版</label><label><input type="checkbox" checked={erase} onChange={e=>setErase(e.target.checked)}/> 擦除画笔</label><input aria-label="画笔大小" type="range" min=".005" max=".15" step=".005" value={size} onChange={e=>setSize(Number(e.target.value))}/><button type="button" className={btn} onClick={()=>{setLarge(false);setEyedropper(null);}}>完成</button></div>{large&&editor}</dialog>
    </Section>;
}
