export const DEFAULTS = { motion:'rigid', border:'auto', strength:45, crop:5, maxRotation:3, region:'background' };
export function settings(value={}) {
  if (!value || typeof value!=='object' || Array.isArray(value)) throw new Error('Stabilization settings must be an object');
  const out={...DEFAULTS};
  for(const [key,v] of Object.entries(value)) {
    if(!(key in out)) throw new Error(`Unknown stabilization control: ${key}`);
    const choices={motion:['translate','rigid'],border:['auto','fixed','blur'],region:['background','all']}[key];
    if(choices) {if(!choices.includes(v))throw new Error(`Invalid ${key}`);out[key]=v;}
    else {const max={strength:100,crop:25,maxRotation:10}[key];if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>max)throw new Error(`${key}: 0–${max}`);out[key]=v;}
  }
  return out;
}
export const sourceKey=c=>JSON.stringify([c.id,c.src,c.time??null,c.attrs??null]);
export function stabilizationOf(c) {
  try { const p=JSON.parse(c?.attrs?.['data-stabilize']??'null');
    if(p?.version!==1 || typeof p.original!=='string'||typeof p.processed!=='string'||!Number.isFinite(p.start)||!Number.isFinite(p.end)||p.start<0||p.end<=p.start) return null;
    if(c.src!==(p.enabled?p.processed:p.original))return null;
    return {...p,settings:settings(p.settings)};
  }catch{return null;}
}
export function sourceInterval(c,duration) {
  const p=stabilizationOf(c),offset=p?.enabled?p.start:0;
  const start=offset+(c.time?.[0]??0),end=offset+(c.time?.[1]??(p?.enabled?p.end-p.start:duration));
  if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<=start||end>duration+.05)throw new Error('Invalid stabilization source interval');
  return {src:p?.original??c.src,start,end:Math.min(end,duration)};
}
export function resultFields(c,r) {
  if(sourceKey(c)!==r.sourceKey)throw new Error('The source or trim changed. Generate stabilization again.');
  const p={version:1,original:r.original,processed:r.src,start:r.start,end:r.end,enabled:true,settings:settings(r.settings),summary:r.summary};
  return {src:r.src,time:[0,r.end-r.start],attrs:{...c.attrs,'data-stabilize':JSON.stringify(p)}};
}
export function toggleFields(c,enabled,reset=false) {
  const p=stabilizationOf(c);if(!p)throw new Error('Restore the later portrait layer before changing underlying stabilization');
  const delta=p.enabled===enabled?0:enabled?-p.start:p.start;
  const time=[(c.time?.[0]??0)+delta,(c.time?.[1]??(p.enabled?p.end-p.start:p.end))+delta];
  if(enabled&&(time[0]<-.001||time[1]>p.end-p.start+.001))throw new Error('Trim extends beyond the stabilized range. Generate again.');
  const attrs={...c.attrs};if(reset)delete attrs['data-stabilize'];else attrs['data-stabilize']=JSON.stringify({...p,enabled});
  return {src:enabled?p.processed:p.original,time,attrs};
}
