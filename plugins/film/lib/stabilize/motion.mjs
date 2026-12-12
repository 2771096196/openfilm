const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const median=a=>{const x=[...a].sort((a,b)=>a-b);return x.length?x[Math.floor(x.length/2)]:0;};
export function fitRigid(points,rotate=true) {
  if(points.length<8)return null;
  let best=[];
  const accept=m=>points.filter(p=>Math.hypot(Math.cos(m.a)*p.x-Math.sin(m.a)*p.y+m.x-p.u,Math.sin(m.a)*p.x+Math.cos(m.a)*p.y+m.y-p.v)<1.8);
  if(!rotate)best=accept({a:0,x:median(points.map(p=>p.u-p.x)),y:median(points.map(p=>p.v-p.y))});
  else for(let i=0;i<100;i++){
    const p=points[(i*17)%points.length],q=points[(i*37+7)%points.length];
    if(Math.hypot(q.x-p.x,q.y-p.y)<20)continue;
    const a=Math.atan2(q.v-p.v,q.u-p.u)-Math.atan2(q.y-p.y,q.x-p.x);
    if(Math.abs(a)>.08)continue;
    const x=p.u-Math.cos(a)*p.x+Math.sin(a)*p.y,y=p.v-Math.sin(a)*p.x-Math.cos(a)*p.y;
    const inliers=accept({x,y,a});if(inliers.length>best.length)best=inliers;
  }
  if(best.length<8||best.length/points.length<.3)return null;
  const mean=k=>best.reduce((s,p)=>s+p[k],0)/best.length;
  const px=mean('x'),py=mean('y'),qx=mean('u'),qy=mean('v');
  let a=0;if(rotate){let dot=0,cross=0;for(const p of best){dot+=(p.x-px)*(p.u-qx)+(p.y-py)*(p.v-qy);cross+=(p.x-px)*(p.v-qy)-(p.y-py)*(p.u-qx);}a=Math.atan2(cross,dot);}
  return {x:qx-Math.cos(a)*px+Math.sin(a)*py,y:qy-Math.sin(a)*px-Math.cos(a)*py,a,inliers:best.length,points:points.length};
}
export function compose(a,b){const c=Math.cos(a.a),s=Math.sin(a.a);return {x:c*b.x-s*b.y+a.x,y:s*b.x+c*b.y+a.y,a:a.a+b.a};}
export function inverse(m){const c=Math.cos(m.a),s=Math.sin(m.a);return {x:-c*m.x-s*m.y,y:s*m.x-c*m.y,a:-m.a};}
const identity=()=>({x:0,y:0,a:0});
export function smoothTrajectory(motions,fps,width,height,config) {
  let state=identity(),segment=0;
  const path=motions.map((m,i)=>{if(!m||Math.hypot(m.x,m.y)>width*.12||Math.abs(m.a)>.08){state=identity();segment++;}else state=compose(m,state);return {...state,segment};});
  const radius=Math.max(1,Math.round(fps*(.12+config.strength/100*.9))),k=config.strength/100;
  const transforms=path.map((p,i)=>{
    if(!k)return identity();
    const total=identity();let weight=0;
    // Do not truncate a symmetric window at the clip edge: linear extrapolation preserves an intentional pan.
    let lo=i,hi=i;while(lo>0&&path[lo-1].segment===p.segment)lo--;while(hi+1<path.length&&path[hi+1].segment===p.segment)hi++;
    const extrapolate=(j,start,end)=>{const q={},mid=(start+end)/2,count=end-start+1;let variance=0;for(let n=start;n<=end;n++)variance+=(n-mid)**2;
      for(const key of ['x','y','a']){let mean=0,cov=0;for(let n=start;n<=end;n++){mean+=path[n][key];cov+=(n-mid)*path[n][key];}q[key]=mean/count+(j-mid)*(variance?cov/variance:0);}return q;};
    const sample=j=>j>=lo&&j<=hi?path[j]:j<lo?extrapolate(j,lo,Math.min(hi,lo+radius)):extrapolate(j,Math.max(lo,hi-radius),hi);
    for(let j=i-radius;j<=i+radius;j++){const q=sample(j),w=radius+1-Math.abs(j-i);for(const key of ['x','y','a'])total[key]+=q[key]*w;weight+=w;}
    for(const key of ['x','y','a'])total[key]/=weight||1;
    const correction=compose(total,inverse(p));
    return {x:clamp(correction.x*k,-width*.12,width*.12),y:clamp(correction.y*k,-height*.12,height*.12),a:config.motion==='translate'?0:clamp(correction.a*k,-config.maxRotation*Math.PI/180,config.maxRotation*Math.PI/180)};
  });
  const rms=a=>Math.sqrt(a.reduce((s,x)=>s+x*x,0)/Math.max(1,a.length));
  const differences=a=>a.slice(1).map((x,i)=>x-a[i]);
  const roughness=a=>rms(differences(differences(a)));
  const before=Math.hypot(roughness(path.map(x=>x.x)),roughness(path.map(x=>x.y)));
  const stabilized=path.map((p,i)=>compose(transforms[i],p));
  const after=Math.hypot(roughness(stabilized.map(x=>x.x)),roughness(stabilized.map(x=>x.y)));
  return {transforms,summary:{frames:motions.length,tracked:motions.filter(Boolean).length,segments:segment+1,estimatedJitterBefore:before,estimatedJitterAfter:after}};
}
export function requiredZoom(m,w,h){
  // Inverse-transform each output corner. Scaling the source about its center must contain all corners.
  const inv=inverse(m),c=Math.cos(inv.a),s=Math.sin(inv.a);let z=1;
  for(const x of [-w/2,w/2])for(const y of [-h/2,h/2])z=Math.max(z,Math.abs(c*x-s*y+inv.x)/(w/2),Math.abs(s*x+c*y+inv.y)/(h/2));
  return z;
}
export function cropPlan(transforms,w,h,config){
 const needed=Math.max(1,...transforms.map(m=>requiredZoom(m,w,h)));
 const max=1/(1-config.crop/100);
 const zoom=config.border==='auto'?Math.min(needed>1.00001?needed+0.003:1,1/(1-.25)):config.border==='fixed'?max:1;
 // A fixed crop can be small: reduce stabilization rather than reveal black. Auto is capped at 25%.
 const adjusted=transforms.map(m=>{if(config.border==='blur'||requiredZoom(m,w,h)<=zoom)return m;let lo=0,hi=1;for(let i=0;i<20;i++){const k=(lo+hi)/2;if(requiredZoom({x:m.x*k,y:m.y*k,a:m.a*k},w,h)<=zoom)lo=k;else hi=k;}return {x:m.x*lo,y:m.y*lo,a:m.a*lo};});
 return {transforms:adjusted,zoom,cropPercent:(1-1/zoom)*100,limited:adjusted.some((m,i)=>m!==transforms[i])};
}
