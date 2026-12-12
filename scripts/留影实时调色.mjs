/** Project-local photo insert. Deploy unchanged at assets/交互/留影实时调色.mjs. */
import {paintDevelop,disposeDevelop} from '../../__film/develop/runtime.mjs';
import {sourceAt} from '../../__film/film-doc.mjs';

const previews=new Map();
let viewport,video,record,loadedURL='',paintedKey='',inflight=null,queue=Promise.resolve(),revision=0,lastShutter=null,lastClip=null,backgroundBefore=null;
const failed=new Set();
const photo=()=>document.querySelector('img.photo-image');
const preview=()=>document.querySelector('.preview');
const readParent=()=>{try{return parent!==window?parent.__filmEditor?.stage?.clips?.():null;}catch{return null;}};
function snapshot(shutter){
 const clips=readParent();if(!Array.isArray(clips))return null;
 const clip=clips.filter(c=>c.kind==='video'&&c.row&&!c.hidden&&!c.disabled&&!c.row.disabled&&!c.missing&&Number.isFinite(c.at)&&Number.isFinite(c.end)&&shutter>=c.at-1e-6&&shutter<c.end-1e-6).sort((a,b)=>(a.track??0)-(b.track??0)||b.at-a.at)[0];
 if(!clip?.span)return null;
 const time=sourceAt(clip.span,Math.max(0,shutter-clip.at),clip.row,clip.native);if(!Number.isFinite(time))return null;
 const row={...clip.row,attrs:{...(clip.row.attrs??{})}};
 if(previews.has(clip.id))row.attrs['data-develop']=JSON.stringify(previews.get(clip.id));
 let base;try{base=parent.document.baseURI;}catch{return null;}
 const url=new URL(clip.row.src,base);url.hash='';
 const style=document.createElement('div').style;style.cssText=row.style??'';
 // Stage.look() wears temporary CSS on the live source; row.style is the persisted fallback.
 const own=clip.el?.style;
 const look=Object.fromEntries(['filter','object-fit','object-position','clip-path','border-radius'].map(key=>[key,own?.getPropertyValue(key)||style.getPropertyValue(key)]));
 const key=JSON.stringify([clip.id,url.href,time,row.attrs['data-develop']??null,look]);
 return {clipId:clip.id,row,url:url.href,time,look,key};
}
function ensureElements(){
 if(viewport?.isConnected)return;
 const image=photo(),surface=preview();if(!image||!surface)throw new Error('photo image or preview container is missing');
 viewport=document.createElement('div');viewport.dataset.livePhoto='';viewport.setAttribute('aria-hidden','true');
 viewport.style.cssText='position:absolute;left:160px;top:58px;width:1600px;height:900px;overflow:hidden;background:#101820;box-shadow:0 7px 28px #050c1455;border:1px solid #f0e9d78a;display:none;pointer-events:none';
 video=document.createElement('video');video.muted=true;video.playsInline=true;video.preload='auto';video.setAttribute('muted','');video.setAttribute('playsinline','');
 video.style.cssText='position:absolute;inset:0;width:100%;height:100%;object-fit:contain;pointer-events:none';viewport.append(video);image.before(viewport);
 backgroundBefore={image:surface.style.backgroundImage,color:surface.style.backgroundColor,visibility:image.style.visibility};
}
function showLive(){const image=photo(),surface=preview();viewport.style.display='block';if(image)image.style.visibility='hidden';if(surface){surface.style.backgroundImage='none';surface.style.backgroundColor='#101820ec';}}
function fallback(reason,key='static'){
 if(viewport)viewport.style.display='none';const image=photo(),surface=preview();if(image)image.style.visibility=backgroundBefore?.visibility??'';
 if(surface&&backgroundBefore){surface.style.backgroundImage=backgroundBefore.image;surface.style.backgroundColor=backgroundBefore.color;}
 if(reason&&!failed.has(key)){failed.add(key);console.warn('[留影实时调色] 使用可用静态留影：',reason);}
 return {live:false,fallback:true,reason:reason?String(reason):'standalone'};
}
function until(event,ready,timeout=10000){
 if(ready())return Promise.resolve();
 return new Promise((resolve,reject)=>{let timer;const clean=()=>{clearTimeout(timer);video.removeEventListener(event,done);video.removeEventListener('error',error);};const done=()=>{if(!ready())return;clean();resolve();};const error=()=>{clean();reject(new Error(video.error?.message??'video could not be decoded'));};video.addEventListener(event,done);video.addEventListener('error',error);timer=setTimeout(()=>{clean();reject(new Error(`${event} timed out`));},timeout);done();});
}
async function loadSource(url){
 if(loadedURL!==url){disposeDevelop(record??{});record=null;loadedURL='';video.pause();video.src=url;video.load();await until('loadeddata',()=>video.readyState>=2);loadedURL=url;}
 else await until('loadeddata',()=>video.readyState>=2);
}
async function seek(time){
 const target=Math.max(0,Number.isFinite(video.duration)?Math.min(time,Math.max(0,video.duration-1e-4)):time);
 if(Math.abs(video.currentTime-target)>.002){const settled=until('seeked',()=>!video.seeking&&Math.abs(video.currentTime-target)<.002&&video.readyState>=2);video.currentTime=target;await settled;}
 video.pause();return target;
}
/** Call and await from photo.frame(). This decoder never seeks or plays the parent film. */
export async function refreshPhoto(shutterTime){
 const shutter=Number(shutterTime);if(!Number.isFinite(shutter)||shutter<0)return fallback('invalid shutter time','bad-time');lastShutter=shutter;
 let next;try{next=snapshot(shutter);}catch(error){revision++;return fallback(error,'snapshot');}
 if(!next){revision++;paintedKey='';return fallback(readParent()?'快门时刻没有可用视频片段':null,'no-source');}
 lastClip=next.clipId;
 if(next.key===paintedKey&&viewport?.isConnected){if(inflight&&inflight.key!==next.key)revision++;showLive();return {live:true,clipId:next.clipId,sourceTime:video.currentTime};}
 if(inflight?.key===next.key&&inflight.token===revision)return inflight.promise;
 const token=++revision;
 const work=async()=>{
  if(token!==revision)return {live:false,superseded:true};
  try{
   ensureElements();await loadSource(next.url);if(token!==revision)return {live:false,superseded:true};
   const time=await seek(next.time);if(token!==revision)return {live:false,superseded:true};
   for(const [key,value]of Object.entries(next.look))value?video.style.setProperty(key,value):video.style.removeProperty(key);
   // Geometry belongs to the photo rectangle, not the parent clip's transport/fades.
   video.style.objectFit=next.look['object-fit']||'contain';video.style.opacity='1';video.style.visibility='visible';
   if(record?.id!==`photo:${next.clipId}`){disposeDevelop(record??{});record={id:`photo:${next.clipId}`,kind:'video',el:video,shown:true,row:next.row};}else record.row=next.row;
   paintDevelop(record);paintedKey=next.key;showLive();return {live:true,clipId:next.clipId,sourceTime:time};
  }catch(error){if(token!==revision)return {live:false,superseded:true};paintedKey='';return fallback(error,next.key);}
 };
 const promise=queue.catch(()=>{}).then(work);queue=promise;inflight={key:next.key,promise,token};
 try{return await promise;}finally{if(inflight?.promise===promise)inflight=null;}
}
function onPreview(event){
 if(event.data?.type!=='openfilm-develop-preview'||typeof event.data.clipId!=='string')return;
 try{const valid=event.currentTarget===parent?(event.source===parent.parent||event.source===parent):event.source===parent;if(!valid)return;}catch{return;}
 if(event.data.settings)previews.set(event.data.clipId,event.data.settings);else previews.delete(event.data.clipId);
 if(event.data.clipId===lastClip&&lastShutter!=null)void refreshPhoto(lastShutter);
}
window.addEventListener('message',onPreview);
try{if(parent!==window)parent.addEventListener('message',onPreview);}catch{}
window.addEventListener('pagehide',()=>{revision++;disposeDevelop(record??{});video?.pause();try{if(parent!==window)parent.removeEventListener('message',onPreview);}catch{}},{once:true});
