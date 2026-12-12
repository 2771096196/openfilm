import { normalize } from '@openfilm/film/finishing/develop/settings';

export const OPTICS_TOOLS = { 'black-mist':'blackMist', glow:'glow', 'white-mist':'whiteMist' } as const;
export const OPTICS_LABELS = { blackMist:'黑柔', glow:'辉光', whiteMist:'白柔' } as const;
export type OpticsKey = typeof OPTICS_TOOLS[keyof typeof OPTICS_TOOLS];
export function opticsToolKey(type:string):OpticsKey|null {return Object.hasOwn(OPTICS_TOOLS,type)?OPTICS_TOOLS[type as keyof typeof OPTICS_TOOLS]:null;}
export function developToolGroup(type:string):string {return opticsToolKey(type)?'optics':['radial','linear','brush','skin','luma'].includes(type)?'masks':type;}
/** A manual card attaches one stored effect, or re-enables its existing controls without stacking it. */
export function addOpticsTool(settings:any,type:string):any|null {
  const key=opticsToolKey(type);if(!key)return null;
  const next=normalize(settings),current=next.optics[key];
  next.enabled=true;next.disabledGroups=next.disabledGroups.filter((group:string)=>group!=='optics');
  next.optics[key]={...current,enabled:true,amount:current.enabled||current.amount>0?current.amount:25};
  next.manualLocks=[...new Set([...next.manualLocks,'optics'])];
  return next;
}

/** Native and pointer-card drops share the same target resolution in Studio and in isolated UI checks. */
export function subscribeDevelopToolDrops(apply:(type:string,target:Element|null)=>boolean):()=>void {
  const hover=(event:DragEvent)=>{if(event.dataTransfer?.types.includes('application/x-openfilm-develop')&&(event.target as Element)?.closest?.('[data-block-id]')){event.preventDefault();event.dataTransfer.dropEffect='copy';}};
  const drop=(event:DragEvent)=>{const type=event.dataTransfer?.getData('application/x-openfilm-develop');if(type&&apply(type,event.target as Element|null)){event.preventDefault();event.stopPropagation();}};
  const pointerDrop=(event:Event)=>{const detail=(event as CustomEvent<{type:string;x:number;y:number}>).detail;if(detail)apply(detail.type,document.elementFromPoint(detail.x,detail.y));};
  window.addEventListener('openfilm-develop-drop',pointerDrop);document.addEventListener('dragover',hover,true);document.addEventListener('drop',drop,true);
  return()=>{window.removeEventListener('openfilm-develop-drop',pointerDrop);document.removeEventListener('dragover',hover,true);document.removeEventListener('drop',drop,true);};
}

/** Remember a drop while the destination inspector is mounting. */
const pending=new Map<string,string>();
const listeners=new Set<()=>void>();
export function requestDevelopTool(clipId:string,group:string):void {pending.set(clipId,developToolGroup(group));for(const listener of listeners)listener();}
export function takeDevelopTool(clipId:string):string|null {const group=pending.get(clipId)??null;pending.delete(clipId);return group;}
export function subscribeDevelopTool(listener:()=>void):()=>void {listeners.add(listener);return()=>{listeners.delete(listener);};}
