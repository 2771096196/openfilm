import { clamp,CHANNELS } from './settings.mjs';
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
/** Shape-preserving cubic Hermite interpolation: no overshoot between adjacent control points. */
export function curveAt(pts,x){
 const n=pts.length,d=[],t=[];for(let i=0;i<n-1;i++)d[i]=(pts[i+1][1]-pts[i][1])/(pts[i+1][0]-pts[i][0]);
 t[0]=d[0];t[n-1]=d[n-2];for(let i=1;i<n-1;i++){const a=pts[i][0]-pts[i-1][0],b=pts[i+1][0]-pts[i][0];t[i]=d[i-1]*d[i]<=0?0:3*(a+b)/((2*b+a)/d[i-1]+(b+2*a)/d[i]);}
 const i=Math.min(n-2,Math.max(0,pts.findIndex((p,j)=>j&&x<=p[0])-1));
 if(x<=0)return pts[0][1];if(x>=1)return pts[n-1][1];const h=pts[i+1][0]-pts[i][0],u=(x-pts[i][0])/h;
 return clamp((2*u**3-3*u*u+1)*pts[i][1]+(u**3-2*u*u+u)*h*t[i]+(-2*u**3+3*u*u)*pts[i+1][1]+(u**3-u*u)*h*t[i+1]);
}
const levels=(v,l)=>l.outBlack+(l.outWhite-l.outBlack)*Math.pow(clamp((v-l.black)/(l.white-l.black)),1/l.gamma);
const hue=(p,q,t)=>{t=(t+1)%1;return t<1/6?p+(q-p)*6*t:t<.5?q:t<2/3?p+(q-p)*(2/3-t)*6:p;};
export function hslToRgb([h,s,l]){if(!s)return [l,l,l];const q=l<.5?l*(1+s):l+s-l*s,p=2*l-q;return [hue(p,q,h+1/3),hue(p,q,h),hue(p,q,h-1/3)];}
export function rgbToHsl([r,g,b]){const hi=Math.max(r,g,b),lo=Math.min(r,g,b),d=hi-lo,l=(hi+lo)/2;if(d<1e-8)return [0,0,l];return [((hi===r?(g-b)/d+(g<b?6:0):hi===g?(b-r)/d+2:(r-g)/d+4)/6),d/(1-Math.abs(2*l-1)),l];}
const linear=v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
const encoded=v=>v<=.0031308?12.92*v:1.055*v**(1/2.4)-.055;
export function correct(rgb,s){
 let c=rgb.map((v,i)=>encoded(Math.max(0,linear(v)*2**s.exposure*Math.exp((i===0?s.temperature*.003+s.tint*.0008:i===1?-s.tint*.0016:-s.temperature*.003+s.tint*.0008)))));
 const y=clamp(c[0]*.2126+c[1]*.7152+c[2]*.0722),sh=1-smooth(.05,.65,y),hi=smooth(.35,.95,y);
 const lift=(s.shadows*sh+s.highlights*hi)*.0025+(s.blacks*(1-smooth(0,.3,y))+s.whites*smooth(.7,1,y))*.002;
 const splits=[0,...s.splits,1];let para=0;for(let i=0;i<4;i++){const mid=(splits[i]+splits[i+1])/2,w=(splits[i+1]-splits[i])*.8;para+=s.parametric[i]*Math.exp(-(((y-mid)/w)**2))*.0018;}
 c=c.map(v=>clamp((v-.5)*(1+s.contrast*.008)+.5+lift+para));
 // A display-referred veil compensation, deliberately separate from exposure.
 c=c.map(v=>clamp((v-.04*s.dehaze/100)/(1-.12*s.dehaze/100)));
 c=c.map((v,i)=>curveAt(s.curves[CHANNELS[i+1]],levels(curveAt(s.curves.rgb,levels(v,s.levels.rgb)),s.levels[CHANNELS[i+1]])));
 let [h,sat,l]=rgbToHsl(c),dh=0,ds=0,dl=0,ws=0;
 for(const p of s.pointColors){const ref=rgbToHsl(p.color),delta=Math.abs(h-ref[0]),hd=Math.min(delta,1-delta)*360,w=Math.exp(-((hd/p.hueRange)**2)-(((sat-ref[1])/p.satRange)**2)-(((l-ref[2])/p.lumRange)**2));h=(h+p.adjust[0]*.5*w/360+1)%1;sat=clamp(sat*(1+p.adjust[1]*w/100));l=clamp(l+p.adjust[2]*w/200);}
 const centers=[0,30,60,120,180,240,270,300];Object.values(s.hsl).forEach((v,i)=>{const delta=Math.abs(h*360-centers[i]),d=Math.min(delta,360-delta),w=Math.exp(-((d/25)**2));dh+=v[0]*.5*w;ds+=v[1]*w;dl+=v[2]*w;ws+=w;});
 h=(h+dh/Math.max(ws,1)/360+1)%1;sat=clamp(sat*(1+ds/Math.max(ws,1)/100));l=clamp(l+dl/Math.max(ws,1)/200);
 sat=clamp(sat*(1+s.saturation/100)*(1+s.vibrance/100*(1-sat)));c=hslToRgb([h,sat,l]);
 const b=s.balance/100*.25,edge=.1+s.blending/100*.35,w0=1-smooth(.5+b-edge,.5+b+edge,l),w2=smooth(.5+b-edge,.5+b+edge,l),wm=4*l*(1-l);
 [s.wheels.shadows,s.wheels.midtones,s.wheels.highlights].forEach((w,k)=>{const weight=[w0,wm,w2][k],t=hslToRgb([w[0]/360,1,.5]);c=c.map((v,i)=>clamp(v+(t[i]-.5)*w[1]/100*.32*weight+w[2]/100*.2*weight));});
 if(s.profile==='neutral')c=c.map(v=>clamp((v-.5)*.92+.5));
 if(s.profile==='portrait'){const y=c[0]*.2126+c[1]*.7152+c[2]*.0722;c=c.map((v,i)=>clamp(y+(v-y)*.94+(i===0?.008:i===2?-.004:0)));}
 if(s.profile==='landscape'){const y=c[0]*.2126+c[1]*.7152+c[2]*.0722;c=c.map(v=>clamp((y+(v-y)*1.12-.5)*1.06+.5));}
 if(s.monochrome||s.profile==='monochrome'){const y=c[0]*.2126+c[1]*.7152+c[2]*.0722;c=[y,y,y];}
 return c;
}
export function makeLut(s,size=33){const out=new Float32Array(size**3*4);let i=0;for(let b=0;b<size;b++)for(let g=0;g<size;g++)for(let r=0;r<size;r++){const c=correct([r/(size-1),g/(size-1),b/(size-1)],s);out.set([...c,1],i);i+=4;}return out;}
export function scopes(data,w,h){const hist=Array.from({length:4},()=>Array(256).fill(0)),wave=new Uint32Array(128*128);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4;if(data[i+3]===0)continue;const l=Math.round(data[i]*.2126+data[i+1]*.7152+data[i+2]*.0722);for(let k=0;k<3;k++)hist[k][data[i+k]]++;hist[3][l]++;wave[(127-Math.round(l/255*127))*128+Math.min(127,Math.floor(x/w*128))]++;}return {hist,wave};}
export function autoSettings(samples){const hist=Array(256).fill(0);let n=0;for(const s of samples)for(let i=0;i<256;i++){hist[i]+=s[i];n+=s[i];}const q=p=>{let sum=0;for(let i=0;i<256;i++){sum+=hist[i];if(sum>=n*p)return i/255;}return 1;};const mid=q(.5),dark=q(.1),bright=q(.98);return {exposure:Math.round(clamp(Math.log2(.45/Math.max(.05,mid)),-1,1)*100)/100,shadows:dark<.1?18:0,highlights:bright>.95?-20:0,whites:bright<.65?10:0,blacks:dark>.2?-8:0};}
/** Conservative gray-world estimate on non-clipped, low-chroma mid/high tones only. */
export function whiteBalanceEstimate(buffers){const sum=[0,0,0];let count=0;for(const data of buffers)for(let i=0;i<data.length;i+=4){const c=[data[i],data[i+1],data[i+2]],hi=Math.max(...c),lo=Math.min(...c);if(lo<30||hi>235||hi-lo>55)continue;const weight=1-(hi-lo)/Math.max(1,hi);c.forEach((n,k)=>sum[k]+=n*weight);count++;}if(count<200)return null;return {temperature:Math.round(clamp(300*Math.log((sum[2]+1)/(sum[0]+1)),-35,35)),tint:Math.round(clamp(600*Math.log((sum[1]+1)/((sum[0]+sum[2])/2+1)),-35,35)),whiteBalance:'auto'};}
