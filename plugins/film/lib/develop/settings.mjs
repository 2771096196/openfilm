/** Versioned, display-referred SDR video development. All coordinates and curves are normalized. */
export const CHANNELS = ['rgb','r','g','b'];
export const COLORS = ['red','orange','yellow','green','aqua','blue','purple','magenta'];
export const OPTICS=['blackMist','glow','whiteMist'];
export const OPTIC_DEFAULTS={enabled:false,amount:0,radius:35,threshold:70};
export const GROUPS=['basic','curves','levels','hsl','point','wheels','detail','masks','optics'];
export const GROUP_FIELDS={basic:['profile','monochrome','whiteBalance','temperature','tint','exposure','contrast','highlights','shadows','whites','blacks','vibrance','saturation'],curves:['curves','parametric','splits'],levels:['levels'],hsl:['hsl'],point:['pointColors'],wheels:['wheels','blending','balance'],detail:['texture','clarity','dehaze','sharpness','vignette','grain','grainSize','grainRoughness'],masks:['masks'],optics:['optics']};
export const DEFAULTS = { optics:Object.fromEntries(OPTICS.map(k=>[k,{...OPTIC_DEFAULTS}])),version:1, enabled:true, disabledGroups:[], amount:100, protectManual:true, manualLocks:[], profile:'color', monochrome:false, whiteBalance:'as-shot', vignette:0, grain:0, grainSize:25, grainRoughness:50, pointColors:[], temperature:0, tint:0, exposure:0, contrast:0,
 highlights:0, shadows:0, whites:0, blacks:0, vibrance:0, saturation:0, texture:0, clarity:0, dehaze:0, sharpness:0,
 curves:Object.fromEntries(CHANNELS.map(k=>[k,[[0,0],[1,1]]])), parametric:[0,0,0,0], splits:[.25,.5,.75],
 levels:Object.fromEntries(CHANNELS.map(k=>[k,{black:0,white:1,gamma:1,outBlack:0,outWhite:1}])),
 hsl:Object.fromEntries(COLORS.map(k=>[k,[0,0,0]])), wheels:{shadows:[0,0,0],midtones:[0,0,0],highlights:[0,0,0]}, blending:50, balance:0, masks:[] };
const RANGES={vignette:[-100,100],grain:[0,100],grainSize:[0,100],grainRoughness:[0,100],amount:[0,100],temperature:[-100,100],tint:[-100,100],exposure:[-5,5],contrast:[-100,100],highlights:[-100,100],shadows:[-100,100],whites:[-100,100],blacks:[-100,100],vibrance:[-100,100],saturation:[-100,100],texture:[-100,100],clarity:[-100,100],dehaze:[-100,100],sharpness:[0,100],blending:[0,100],balance:[-100,100]};
export const clamp=(n,a=0,b=1)=>Math.min(b,Math.max(a,n));
const num=(n,a,b,name)=>{if(typeof n!=='number'||!Number.isFinite(n)||n<a||n>b)throw new Error(`${name}: expected ${a}…${b}`);return n;};
const vector=(v,len,a,b,name)=>{if(!Array.isArray(v)||v.length!==len)throw new Error(`${name}: expected ${len} values`);return v.map(n=>num(n,a,b,name));};
/** @param {any} input @returns {any} */
export function normalize(input={}) {
 if(!input||typeof input!=='object'||Array.isArray(input))throw new Error('Invalid develop settings');
 const out=structuredClone(DEFAULTS);
 for(const key of Object.keys(input))if(!Object.hasOwn(out,key))throw new Error(`Unknown develop control: ${key}`);
 if(input.optics!==undefined){
  if(!input.optics||typeof input.optics!=='object'||Array.isArray(input.optics))throw new Error('Invalid optical diffusion settings');
  for(const [name,values]of Object.entries(input.optics)){
   if(!OPTICS.includes(name))throw new Error(`Unknown optical effect: ${name}`);
   if(!values||typeof values!=='object'||Array.isArray(values))throw new Error(`Invalid ${name} settings`);
   for(const [key,value]of Object.entries(values)){
    if(!Object.hasOwn(OPTIC_DEFAULTS,key))throw new Error(`Unknown ${name} control: ${key}`);
    if(key==='enabled'){if(typeof value!=='boolean')throw new Error(`Invalid ${name} switch`);out.optics[name].enabled=value;}
    else out.optics[name][key]=num(value,0,100,`${name}.${key}`);
   }
  }
 }
 if(input.disabledGroups!==undefined){if(!Array.isArray(input.disabledGroups)||input.disabledGroups.some(g=>!GROUPS.includes(g)))throw new Error('Invalid effect group');out.disabledGroups=[...new Set(input.disabledGroups)];}
 if(input.profile!==undefined){if(!['color','neutral','portrait','landscape','monochrome'].includes(input.profile))throw new Error('Invalid profile');out.profile=input.profile;}
 if(input.whiteBalance!==undefined){if(!['as-shot','custom','auto','daylight','cloudy','shade','tungsten','fluorescent'].includes(input.whiteBalance))throw new Error('Invalid white balance');out.whiteBalance=input.whiteBalance;}
 if(input.monochrome!==undefined){if(typeof input.monochrome!=='boolean')throw new Error('Invalid monochrome switch');out.monochrome=input.monochrome;}
 if(input.pointColors!==undefined){if(!Array.isArray(input.pointColors)||input.pointColors.length>8)throw new Error('At most 8 point colors');out.pointColors=input.pointColors.map(p=>({id:String(p.id??'point').slice(0,80),color:vector(p.color,3,0,1,'point color'),hueRange:num(p.hueRange??30,1,180,'hue range'),satRange:num(p.satRange??.5,.01,1,'saturation range'),lumRange:num(p.lumRange??.5,.01,1,'luminance range'),adjust:vector(p.adjust??[0,0,0],3,-100,100,'point adjustment')}));}
 if(input.version!==undefined&&input.version!==1)throw new Error('Unsupported develop version');
 if(input.enabled!==undefined){if(typeof input.enabled!=='boolean')throw new Error('enabled must be boolean');out.enabled=input.enabled;}
 if(input.protectManual!==undefined){if(typeof input.protectManual!=='boolean')throw new Error('protectManual must be boolean');out.protectManual=input.protectManual;}
 if(input.manualLocks!==undefined){if(!Array.isArray(input.manualLocks)||input.manualLocks.some(k=>!Object.hasOwn(DEFAULTS,k)||['version','enabled','manualLocks','protectManual'].includes(k)))throw new Error('Invalid manual locks');out.manualLocks=[...new Set(input.manualLocks)];}
 for(const [key,[a,b]] of Object.entries(RANGES))if(input[key]!==undefined)out[key]=num(input[key],a,b,key);
 for(const key of CHANNELS){
  if(input.curves?.[key]){const pts=input.curves[key];if(!Array.isArray(pts)||pts.length<2||pts.length>32)throw new Error('Curve requires 2…32 points');out.curves[key]=pts.map(p=>vector(p,2,0,1,'curve'));if(pts[0][0]!==0||pts.at(-1)[0]!==1||pts.some((p,i)=>i&&p[0]-pts[i-1][0]<.001))throw new Error('Curve x must increase from 0 to 1');}
  if(input.levels?.[key]){const l={...out.levels[key],...input.levels[key]};for(const k of Object.keys(l))if(!Object.hasOwn(out.levels[key],k))throw new Error('Unknown level control');for(const k of ['black','white','outBlack','outWhite'])num(l[k],0,1,k);num(l.gamma,.1,10,'gamma');if(l.white-l.black<.001||l.outWhite<l.outBlack)throw new Error('Levels white must exceed black');out.levels[key]=l;}
 }
 for(const group of ['curves','levels'])if(input[group])for(const key of Object.keys(input[group]))if(!CHANNELS.includes(key))throw new Error(`Unknown ${group} channel`);
 for(const k of COLORS)if(input.hsl?.[k])out.hsl[k]=vector(input.hsl[k],3,-100,100,'HSL');
 if(input.hsl)for(const k of Object.keys(input.hsl))if(!COLORS.includes(k))throw new Error('Unknown HSL color');
 for(const k of ['shadows','midtones','highlights'])if(input.wheels?.[k]){const w=vector(input.wheels[k],3,-100,360,'wheel');num(w[0],0,360,'wheel hue');num(w[1],0,100,'wheel saturation');num(w[2],-100,100,'wheel luminance');out.wheels[k]=w;}
 if(input.parametric)out.parametric=vector(input.parametric,4,-100,100,'parametric');
 if(input.splits){out.splits=vector(input.splits,3,.01,.99,'splits');if(out.splits.some((n,i)=>i&&n-out.splits[i-1]<.05))throw new Error('Tone splits must be ordered, 5% apart');}
 if(input.masks!==undefined){if(!Array.isArray(input.masks)||input.masks.length>8)throw new Error('At most 8 masks');out.masks=input.masks.map(maskOf);}
 return out;
}
/** @param {any} m @returns {any} */
export function maskOf(m){
 if(!m||!['radial','linear','brush','skin','luma'].includes(m.type))throw new Error('Unknown local mask');
 const out={id:String(m.id??'mask').slice(0,80),name:String(m.name??m.type).slice(0,80),type:m.type,enabled:m.enabled!==false,invert:!!m.invert,opacity:m.opacity??100,feather:m.feather??50,
  center:m.center??[.5,.5],radius:m.radius??[.3,.35],end:m.end??[.7,.7],range:m.range??[.2,.8],strokes:m.strokes??[],exposure:m.exposure??0,temperature:m.temperature??0,tint:m.tint??0,saturation:m.saturation??0,contrast:m.contrast??0};
 num(out.opacity,0,100,'mask opacity');num(out.feather,0,100,'mask feather');vector(out.center,2,0,1,'center');vector(out.radius,2,.005,2,'radius');vector(out.end,2,0,1,'gradient end');vector(out.range,2,0,1,'mask range');if(out.range[0]>out.range[1])throw new Error('Invalid mask range');
 num(out.exposure,-5,5,'mask exposure');for(const k of ['temperature','tint','saturation','contrast'])num(out[k],-100,100,k);
 if(!Array.isArray(out.strokes)||out.strokes.length>256)throw new Error('Too many brush strokes');
 let total=0;out.strokes=out.strokes.map(s=>{if(!Array.isArray(s.points)||(total+=s.points.length)>20000)throw new Error('Too many brush points');return {erase:!!s.erase,size:num(s.size??.03,.002,.5,'brush size'),points:s.points.map(p=>vector(p,2,0,1,'brush point'))};});
 return out;
}
export function developOf(clip){try{return clip?.attrs?.['data-develop']?normalize(JSON.parse(clip.attrs['data-develop'])):null;}catch{return null;}}
export const sourceKey=clip=>JSON.stringify([clip.id,clip.src,clip.time??null,clip.attrs?.['data-develop']??null]);
export function developFields(clip,change){if(change.sourceKey&&sourceKey(clip)!==change.sourceKey)throw new Error('片段已改变，请重新选择后重试');const attrs={...clip.attrs};if(change.reset)delete attrs['data-develop'];else attrs['data-develop']=JSON.stringify(normalize(change.settings));return {attrs};}
export function effective(s){if(!s)return s;const out={...s,disabledGroups:[]};for(const g of s.disabledGroups??[])for(const key of GROUP_FIELDS[g]??[])out[key]=structuredClone(DEFAULTS[key]);return out;}
export function resetGroup(s,group){if(!GROUPS.includes(group))throw new Error('Invalid effect group');const next=structuredClone(s);for(const key of GROUP_FIELDS[group])next[key]=structuredClone(DEFAULTS[key]);return normalize(next);}
/** Only enabled, nonzero optical controls need neighborhood processing. */
export function activeOptics(s){return !!(s?.enabled&&s.amount>0&&!s.disabledGroups?.includes('optics')&&OPTICS.some(k=>s.optics?.[k]?.enabled&&s.optics[k].amount>0));}
export function active(s){if(!s?.enabled||s.amount<=0)return false;const visible=effective(s);visible.optics=Object.fromEntries(OPTICS.map(k=>[k,visible.optics?.[k]?.enabled&&visible.optics[k].amount>0?visible.optics[k]:{...OPTIC_DEFAULTS}]));return JSON.stringify({...visible,enabled:true,amount:100,protectManual:true,manualLocks:[],whiteBalance:'as-shot'})!==JSON.stringify(DEFAULTS);}
