import {fitRigid,smoothTrajectory,cropPlan} from './motion.mjs';
const video=document.createElement('video');video.muted=true;video.preload='auto';video.src='./media.mp4';document.body.append(video);
const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
const out=document.createElement('canvas'),paint=out.getContext('2d');
const fg=document.createElement('canvas'),front=fg.getContext('2d');
let cv,config,fps,previous,motions=[],plan,aw,ah;
const once=(el,name)=>new Promise((ok,fail)=>{el.addEventListener(name,ok,{once:true});el.addEventListener('error',()=>fail(new Error('Cannot decode video')),{once:true});});
async function seek(i){const t=Math.min(i/fps,Math.max(0,video.duration-.0001));if(Math.abs(video.currentTime-t)>.00001){const ready=once(video,'seeked');video.currentTime=t;await ready;}if(video.readyState<2)await once(video,'loadeddata');}
window.stabilizeReady=async(c,f)=>{
 config=c;fps=f;
 if(video.readyState<1)await once(video,'loadedmetadata');
 const script=document.createElement('script');script.src='./opencv.js';document.head.append(script);await once(script,'load');
 // Older OpenCV builds are self-resolving thenables, not native Promises. Awaiting those loops forever.
 const module=window.cv;cv=module instanceof Promise?await module:module;
 if(!cv.Mat)await new Promise(ok=>{cv.onRuntimeInitialized=()=>ok();});
 aw=384;ah=Math.round(video.videoHeight/video.videoWidth*aw/2)*2;canvas.width=aw;canvas.height=ah;
 out.width=fg.width=video.videoWidth;out.height=fg.height=video.videoHeight;
 paint.imageSmoothingQuality=front.imageSmoothingQuality='high';
 return {width:out.width,height:out.height};
};
window.stabilizeAnalyze=async i=>{
 await seek(i);ctx.drawImage(video,0,0,aw,ah);
 const rgba=cv.imread(canvas),gray=new cv.Mat();cv.cvtColor(rgba,gray,cv.COLOR_RGBA2GRAY);rgba.delete();
 let motion=null;
 if(previous){
  const p=new cv.Mat(),q=new cv.Mat(),status=new cv.Mat(),error=new cv.Mat();const mask=new cv.Mat(ah,aw,cv.CV_8UC1,new cv.Scalar(255));
  try{
   if(config.region==='background')cv.rectangle(mask,new cv.Point(aw*.3,ah*.15),new cv.Point(aw*.7,ah*.95),new cv.Scalar(0),-1);
   cv.goodFeaturesToTrack(previous,p,220,.015,7,mask,7,false,.04);
   if(p.rows>=8){
    cv.calcOpticalFlowPyrLK(previous,gray,p,q,status,error,new cv.Size(21,21),3,new cv.TermCriteria(cv.TermCriteria_EPS|cv.TermCriteria_COUNT,30,.01));
    const points=[];
    for(let j=0;j<p.rows;j++)if(status.data[j]&&error.data32F[j]<25){const x=p.data32F[j*2]-aw/2,y=p.data32F[j*2+1]-ah/2,u=q.data32F[j*2]-aw/2,v=q.data32F[j*2+1]-ah/2;if(Math.abs(u)<aw/2-2&&Math.abs(v)<ah/2-2)points.push({x,y,u,v});}
    motion=fitRigid(points,config.motion==='rigid');
   }
  }finally{p.delete();q.delete();status.delete();error.delete();mask.delete();previous.delete();}
 }else motion={x:0,y:0,a:0,inliers:0,points:0};
 previous=gray;motions.push(motion);
 return {tracked:!!motion,inliers:motion?.inliers??0};
};
window.stabilizePlan=()=>{
 previous?.delete();previous=null;
 const solved=smoothTrajectory(motions,fps,aw,ah,config);
 plan=cropPlan(solved.transforms,aw,ah,config);
 return {...solved.summary,zoom:plan.zoom,cropPercent:plan.cropPercent,limited:plan.limited,maxCorrectionRotationDegrees:Math.max(...plan.transforms.map(m=>Math.abs(m.a)))*180/Math.PI,maxCorrectionPixels:Math.max(...plan.transforms.map(m=>Math.hypot(m.x*out.width/aw,m.y*out.height/ah))),width:out.width,height:out.height,analysisWidth:aw,method:'OpenCV pyramidal LK + robust rigid fit + symmetric trajectory smoothing'};
};
window.stabilizeDiagnostics=()=>({motions,transforms:plan.transforms});
function feather(){
 const w=fg.width,h=fg.height,e=Math.max(8,Math.round(w*.009));front.globalCompositeOperation='destination-in';
 for(const [x0,y0,x1,y1] of [[0,0,e,0],[w,0,w-e,0],[0,0,0,e],[0,h,0,h-e]]){const g=front.createLinearGradient(x0,y0,x1,y1);g.addColorStop(0,'#0000');g.addColorStop(1,'#000');front.fillStyle=g;front.fillRect(0,0,w,h);}
 front.globalCompositeOperation='source-over';
}
window.stabilizeFrame=async i=>{
 await seek(i);const w=out.width,h=out.height,m=plan.transforms[Math.min(i,plan.transforms.length-1)];
 paint.setTransform(1,0,0,1,0,0);paint.clearRect(0,0,w,h);
 if(config.border==='blur'){paint.save();paint.filter=`blur(${Math.max(12,w*.012)}px)`;paint.drawImage(video,-w*.06,-h*.06,w*1.12,h*1.12);paint.restore();}
 front.setTransform(1,0,0,1,0,0);front.clearRect(0,0,w,h);front.drawImage(video,0,0,w,h);if(config.border==='blur')feather();
 paint.save();paint.translate(w/2+m.x*w/aw,h/2+m.y*h/ah);paint.rotate(m.a);paint.scale(plan.zoom,plan.zoom);paint.drawImage(fg,-w/2,-h/2);paint.restore();
 return out.toDataURL('image/png').split(',')[1];
};
