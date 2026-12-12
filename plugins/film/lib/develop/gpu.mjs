import { normalize,effective,activeOptics } from './settings.mjs';
import { makeLut } from './color.mjs';
const VERT=`#version 300 es
in vec2 position;out vec2 uv;void main(){uv=(position+1.)*.5;gl_Position=vec4(position,0,1);}`;
const FRAG=`#version 300 es
precision highp float;precision highp sampler3D;precision highp sampler2DArray;in vec2 uv;out vec4 frag;
uniform sampler2D image;uniform sampler3D lut;uniform sampler2DArray masks;
uniform vec2 pixel;uniform float amount,textureAmount,clarity,sharpness,vignette,grain,grainSize,grainRoughness,noiseSeed;
uniform int maskCount;uniform vec4 local[8],spec[8],extra[8];
vec3 linearize(vec3 c){c=max(c,vec3(0.));return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c));}
vec3 encode(vec3 c){c=max(c,vec3(0.));return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(vec3(.0031308),c));}
float luma(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
vec3 rgb2hsv(vec3 c){vec4 K=vec4(0.,-1./3.,2./3.,-1.);vec4 p=mix(vec4(c.bg,K.wz),vec4(c.gb,K.xy),step(c.b,c.g));vec4 q=mix(vec4(p.xyw,c.r),vec4(c.r,p.yzx),step(p.x,c.r));float d=q.x-min(q.w,q.y);return vec3(abs(q.z+(q.w-q.y)/(6.*d+1e-10)),d/(q.x+1e-10),q.x);}
void main(){vec2 p=vec2(uv.x,1.-uv.y);vec4 raw=texture(image,p);vec3 c=texture(lut,raw.rgb*(32./33.)+vec3(.5/33.)).rgb;
 vec3 small=(texture(image,p+vec2(pixel.x,0)).rgb+texture(image,p-vec2(pixel.x,0)).rgb+texture(image,p+vec2(0,pixel.y)).rgb+texture(image,p-vec2(0,pixel.y)).rgb)*.25;
 vec3 broad=(texture(image,p+pixel*vec2(12,0)).rgb+texture(image,p-pixel*vec2(12,0)).rgb+texture(image,p+pixel*vec2(0,12)).rgb+texture(image,p-pixel*vec2(0,12)).rgb)*.25;
 float edge=luma(raw.rgb-small);float gate=1.-smoothstep(.05,.2,abs(edge));c+=edge*(textureAmount*.65+sharpness)*gate+ (luma(raw.rgb-broad))*clarity*.65*gate;
 for(int i=0;i<8;i++){if(i>=maskCount)break;float a=texture(masks,vec3(p,float(i))).r;vec4 q=spec[i];
 if(q.x==3.){vec3 hsv=rgb2hsv(raw.rgb);float cb=.5+dot(raw.rgb,vec3(-.168736,-.331264,.5)),cr=.5+dot(raw.rgb,vec3(.5,-.418688,-.081312));a*=smoothstep(.28,.34,cb)*(1.-smoothstep(.53,.59,cb))*smoothstep(.51,.55,cr)*(1.-smoothstep(.74,.8,cr))*smoothstep(.08,.18,hsv.y)*(1.-smoothstep(.75,.95,hsv.y));}
 if(q.x==4.){float y=luma(raw.rgb),f=max(.003,q.w*.2);a*=(q.y<=0.?1.:smoothstep(q.y-f,q.y+f,y))*(q.z>=1.?1.:1.-smoothstep(q.z-f,q.z+f,y));}
 if(local[i].w<0.)a=1.-a;a*=abs(local[i].w);
 vec3 changed=encode(linearize(c)*exp2(local[i].x)*exp(vec3(local[i].y*.003+local[i].z*.0008,-local[i].z*.0016,-local[i].y*.003+local[i].z*.0008)));float l=luma(changed);changed=mix(vec3(l),changed,1.+extra[i].x);changed=(changed-.5)*(1.+extra[i].y*.8)+.5;c=mix(c,changed,clamp(a,0.,1.));}
 float distance=length((p-.5)*vec2(1.,1.));c+=vignette*smoothstep(.15,.7,distance)*.4;
 vec2 cell=floor(p*vec2(1920.,1920.*pixel.x/pixel.y)/(1.+grainSize*3.));float noise=fract(sin(dot(cell+vec2(noiseSeed),vec2(12.9898,78.233)))*43758.5453)-.5;float fine=fract(sin(dot(cell*2.+noiseSeed,vec2(39.346,11.135)))*23746.125)-.5;float y=luma(c);c+=mix(fine,noise,grainRoughness)*grain*.16*sqrt(max(0.,y*(1.-y)))*2.;
 frag=vec4(mix(raw.rgb,clamp(c,0.,1.),amount),raw.a);}`;
function shader(gl,type,source){const sh=gl.createShader(type);gl.shaderSource(sh,source);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(sh));return sh;}
/** GPU renderer shared by live playback, exact export and the inspector's sample editor. */
export class DevelopRenderer {
 constructor(){this.canvas=document.createElement('canvas');const gl=this.gl=this.canvas.getContext('webgl2',{premultipliedAlpha:false,preserveDrawingBuffer:true,alpha:true});if(!gl)throw new Error('视频显影需要 WebGL 2');const pr=this.program=gl.createProgram();gl.attachShader(pr,shader(gl,gl.VERTEX_SHADER,VERT));gl.attachShader(pr,shader(gl,gl.FRAGMENT_SHADER,FRAG));gl.bindAttribLocation(pr,0,'position');gl.linkProgram(pr);if(!gl.getProgramParameter(pr,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(pr));gl.useProgram(pr);const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);const pos=gl.getAttribLocation(pr,'position');gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0);
 this.image=this.tex(0,gl.TEXTURE_2D);this.lut=this.tex(1,gl.TEXTURE_3D);this.masks=this.tex(2,gl.TEXTURE_2D_ARRAY);gl.uniform1i(this.u('image'),0);gl.uniform1i(this.u('lut'),1);gl.uniform1i(this.u('masks'),2);this.key='';this.cache=new Map();}
 u(name){return this.gl.getUniformLocation(this.program,name);}
 tex(unit,target){const g=this.gl;g.activeTexture(g.TEXTURE0+unit);const t=g.createTexture();g.bindTexture(target,t);g.texParameteri(target,g.TEXTURE_MIN_FILTER,g.LINEAR);g.texParameteri(target,g.TEXTURE_MAG_FILTER,g.LINEAR);g.texParameteri(target,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE);g.texParameteri(target,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE);if(target===g.TEXTURE_3D)g.texParameteri(target,g.TEXTURE_WRAP_R,g.CLAMP_TO_EDGE);return t;}
 configure(values){const key=JSON.stringify(values);if(key===this.key)return;const s=effective(normalize(values)),g=this.gl;this.key=key;this.settings=s;g.useProgram(this.program);const lutKey=JSON.stringify(Object.fromEntries(Object.entries(s).filter(([k])=>!['masks','enabled','amount','texture','clarity','sharpness','protectManual','manualLocks','whiteBalance','vignette','grain','grainSize','grainRoughness','optics'].includes(k))));let lut=this.cache.get(lutKey);if(!lut){lut=makeLut(s);this.cache.set(lutKey,lut);if(this.cache.size>6)this.cache.delete(this.cache.keys().next().value);}g.activeTexture(g.TEXTURE1);g.bindTexture(g.TEXTURE_3D,this.lut);g.texImage3D(g.TEXTURE_3D,0,g.RGBA16F,33,33,33,0,g.RGBA,g.FLOAT,lut);
 const size=256,raw=new Uint8Array(size*size*8),locals=new Float32Array(32),specs=new Float32Array(32),extras=new Float32Array(32);let n=0;
 for(const m of s.masks.filter(m=>m.enabled)){const canvas=document.createElement('canvas');canvas.width=canvas.height=size;const ctx=canvas.getContext('2d');ctx.scale(size,size);ctx.fillStyle='white';
 if(m.type==='radial'){ctx.save();ctx.translate(...m.center);ctx.scale(...m.radius);const grad=ctx.createRadialGradient(0,0,Math.max(.001,1-m.feather/100),0,0,1);grad.addColorStop(0,'white');grad.addColorStop(1,'transparent');ctx.fillStyle=grad;ctx.fillRect(-1,-1,2,2);ctx.restore();}
 else if(m.type==='linear'){let end=m.end;if(Math.hypot(end[0]-m.center[0],end[1]-m.center[1])<.005)end=[m.center[0]+.01,m.center[1]];const grad=ctx.createLinearGradient(...m.center,...end);grad.addColorStop(0,'white');grad.addColorStop(1,'transparent');ctx.fillStyle=grad;ctx.fillRect(0,0,1,1);}
 else if(m.type!=='brush')ctx.fillRect(0,0,1,1);
 for(const stroke of m.strokes){ctx.globalCompositeOperation=stroke.erase?'destination-out':'source-over';const pts=stroke.points;for(let i=0;i<pts.length;i++){const a=pts[Math.max(0,i-1)],b=pts[i],steps=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/stroke.size*3));for(let j=0;j<=steps;j++){const x=a[0]+(b[0]-a[0])*j/steps,y=a[1]+(b[1]-a[1])*j/steps,r=stroke.size;const grad=ctx.createRadialGradient(x,y,r*Math.max(.001,1-m.feather/100),x,y,r);grad.addColorStop(0,'white');grad.addColorStop(1,'transparent');ctx.fillStyle=grad;ctx.fillRect(x-r,y-r,r*2,r*2);}}}
 const rgba=ctx.getImageData(0,0,size,size).data;for(let i=0;i<size*size;i++)raw[n*size*size+i]=rgba[i*4+3];locals.set([m.exposure,m.temperature,m.tint,(m.invert?-1:1)*m.opacity/100],n*4);specs.set([m.type==='skin'?3:m.type==='luma'?4:0,m.range[0],m.range[1],m.type==='skin'||m.type==='luma'?m.feather/100:m.saturation/100],n*4);extras.set([m.saturation/100,m.contrast/100,0,0],n*4);n++;}
 g.activeTexture(g.TEXTURE2);g.bindTexture(g.TEXTURE_2D_ARRAY,this.masks);g.texImage3D(g.TEXTURE_2D_ARRAY,0,g.R8,size,size,8,0,g.RED,g.UNSIGNED_BYTE,raw);g.uniform4fv(this.u('local[0]'),locals);g.uniform4fv(this.u('extra[0]'),extras);g.uniform4fv(this.u('spec[0]'),specs);g.uniform1i(this.u('maskCount'),n);g.uniform1f(this.u('amount'),s.enabled?s.amount/100:0);g.uniform1f(this.u('textureAmount'),s.texture/100);g.uniform1f(this.u('clarity'),s.clarity/100);g.uniform1f(this.u('sharpness'),s.sharpness/100);for(const k of ['vignette','grain','grainSize','grainRoughness'])g.uniform1f(this.u(k),s[k]/100);}
 draw(source,settings,time=0){this.configure(settings);const w=source.videoWidth||source.naturalWidth||source.width,h=source.videoHeight||source.naturalHeight||source.height;if(!w||!h)return null;const g=this.gl;if(this.canvas.width!==w||this.canvas.height!==h){this.canvas.width=w;this.canvas.height=h;}
 const optical=activeOptics(this.settings);if(optical){this.diffusion??=new OpticalDiffusion(g);this.diffusion.prepare(w,h);}g.bindFramebuffer(g.FRAMEBUFFER,optical?this.diffusion.base.framebuffer:null);
 g.viewport(0,0,w,h);g.useProgram(this.program);g.uniform1f(this.u('amount'),optical?1:this.settings.enabled?this.settings.amount/100:0);g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,this.image);g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,source);g.uniform2f(this.u('pixel'),1/w,1/h);g.uniform1f(this.u('noiseSeed'),Math.floor(time*30));g.drawArrays(g.TRIANGLE_STRIP,0,4);
 if(optical)this.diffusion.draw(this.image,this.settings);return this.canvas;}

 dispose(){this.gl.getExtension('WEBGL_lose_context')?.loseContext();}
}

// Optical passes are compiled and allocated only after an enabled nonzero effect is used.
// The graded frame is the common input, so inspector samples, playback and export share one pipeline.
const OPTICAL_EXTRACT=`#version 300 es
precision highp float;in vec2 uv;out vec4 frag;uniform sampler2D base;uniform vec2 footprint;uniform float threshold;
vec3 linearize(vec3 c){return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c));}
vec3 highlight(vec2 p){vec4 c=texture(base,p);float y=dot(c.rgb,vec3(.2126,.7152,.0722));float gate=threshold>=.9999?0.:smoothstep(threshold,min(1.,threshold+.18),y);return linearize(c.rgb)*gate*c.a;}
void main(){vec2 d=footprint*.25;vec3 c=(highlight(uv+vec2(d.x,d.y))+highlight(uv+vec2(-d.x,d.y))+highlight(uv+vec2(d.x,-d.y))+highlight(uv-d))*.25;frag=vec4(c,1.);}`;
const OPTICAL_BLUR=`#version 300 es
precision highp float;in vec2 uv;out vec4 frag;uniform sampler2D source;uniform vec2 stepSize;uniform int extent;uniform float weights[49];
void main(){vec3 c=texture(source,uv).rgb*weights[0];for(int i=1;i<=48;i++){if(i>extent)break;vec2 d=stepSize*float(i);c+=(texture(source,uv+d).rgb+texture(source,uv-d).rgb)*weights[i];}frag=vec4(c,1.);}`;
const OPTICAL_COMPOSE=`#version 300 es
precision highp float;in vec2 uv;out vec4 frag;uniform sampler2D base,original,blackBloom,glowBloom,whiteBloom;uniform vec3 strengths;uniform float amount;
vec3 linearize(vec3 c){return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c));}
vec3 encode(vec3 c){c=max(c,vec3(0.));return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(vec3(.0031308),c));}
void main(){vec4 raw=texture(original,vec2(uv.x,1.-uv.y));vec3 graded=texture(base,uv).rgb,c=linearize(graded);float y=dot(graded,vec3(.2126,.7152,.0722));
 // Black mist preserves deep shadows and avoids a global veil; highlight scattering still reaches neighbors.
 float blackGuard=.10+.90*smoothstep(.025,.38,y);c+=texture(blackBloom,uv).rgb*strengths.x*.32*blackGuard;
 // Glow is the brighter linear-light highlight bloom, without global black-level lift.
 c+=texture(glowBloom,uv).rgb*strengths.y*.80;
 // White mist combines a gentler bloom with a small display-referred veil, lifting black levels intentionally.
 c+=texture(whiteBloom,uv).rgb*strengths.z*.48;vec3 finished=clamp(encode(c),0.,1.);finished=mix(finished,vec3(1.),strengths.z*.045);
 frag=vec4(mix(raw.rgb,finished,amount),raw.a);}`;
function opticalProgram(g,fragment){const program=g.createProgram();g.attachShader(program,shader(g,g.VERTEX_SHADER,VERT));g.attachShader(program,shader(g,g.FRAGMENT_SHADER,fragment));g.bindAttribLocation(program,0,'position');g.linkProgram(program);if(!g.getProgramParameter(program,g.LINK_STATUS))throw new Error(g.getProgramInfoLog(program));const locations=new Map();return {program,u(name){if(!locations.has(name))locations.set(name,g.getUniformLocation(program,name));return locations.get(name);}};}
class OpticalDiffusion {
 constructor(g){this.gl=g;this.float=!!g.getExtension('EXT_color_buffer_float');this.extract=opticalProgram(g,OPTICAL_EXTRACT);this.blur=opticalProgram(g,OPTICAL_BLUR);this.compose=opticalProgram(g,OPTICAL_COMPOSE);this.base=this.target(false);this.seed=this.target(true);this.ping=this.target(true);this.outputs=[];this.kernels=new Map();}
 target(floating){const g=this.gl,texture=g.createTexture(),framebuffer=g.createFramebuffer();g.activeTexture(g.TEXTURE3);g.bindTexture(g.TEXTURE_2D,texture);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.LINEAR);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE);return {texture,framebuffer,floating:floating&&this.float,w:0,h:0};}
 resize(target,w,h){if(target.w===w&&target.h===h)return;const g=this.gl;g.activeTexture(g.TEXTURE3);g.bindTexture(g.TEXTURE_2D,target.texture);g.texImage2D(g.TEXTURE_2D,0,target.floating?g.RGBA16F:g.RGBA8,w,h,0,g.RGBA,target.floating?g.HALF_FLOAT:g.UNSIGNED_BYTE,null);g.bindFramebuffer(g.FRAMEBUFFER,target.framebuffer);g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,target.texture,0);if(g.checkFramebufferStatus(g.FRAMEBUFFER)!==g.FRAMEBUFFER_COMPLETE)throw new Error('Optical diffusion framebuffer unavailable');target.w=w;target.h=h;}
 prepare(w,h){this.w=w;this.h=h;const scale=Math.min(1,512/Math.max(w,h));this.bw=Math.max(1,Math.round(w*scale));this.bh=Math.max(1,Math.round(h*scale));this.resize(this.base,w,h);for(const t of [this.seed,this.ping,...this.outputs])this.resize(t,this.bw,this.bh);}
 bind(unit,texture){const g=this.gl;g.activeTexture(g.TEXTURE0+unit);g.bindTexture(g.TEXTURE_2D,texture);}
 pass(program,target,w=this.bw,h=this.bh){const g=this.gl;g.bindFramebuffer(g.FRAMEBUFFER,target?.framebuffer??null);g.viewport(0,0,w,h);g.useProgram(program.program);}
 kernel(radius){const sigma=Math.max(.35,Math.min(this.bw,this.bh)*(.001+.03*(radius/100)**1.25)),key=sigma.toFixed(6);if(this.kernels.has(key))return this.kernels.get(key);const extent=Math.min(48,Math.max(1,Math.ceil(sigma*3))),weights=new Float32Array(49);let sum=0;for(let i=0;i<=extent;i++){weights[i]=Math.exp(-.5*(i/sigma)**2);sum+=weights[i]*(i?2:1);}for(let i=0;i<=extent;i++)weights[i]/=sum;const value={extent,weights};this.kernels.set(key,value);if(this.kernels.size>24)this.kernels.delete(this.kernels.keys().next().value);return value;}
 bloom(effect,slot){const g=this.gl;this.outputs[slot]??=this.target(true);const output=this.outputs[slot];this.resize(output,this.bw,this.bh);
  this.pass(this.extract,this.seed);this.bind(3,this.base.texture);g.uniform1i(this.extract.u('base'),3);g.uniform2f(this.extract.u('footprint'),1/this.bw,1/this.bh);g.uniform1f(this.extract.u('threshold'),effect.threshold/100);g.drawArrays(g.TRIANGLE_STRIP,0,4);
  const k=this.kernel(effect.radius);this.pass(this.blur,this.ping);this.bind(4,this.seed.texture);g.uniform1i(this.blur.u('source'),4);g.uniform1i(this.blur.u('extent'),k.extent);g.uniform1fv(this.blur.u('weights[0]'),k.weights);g.uniform2f(this.blur.u('stepSize'),1/this.bw,0);g.drawArrays(g.TRIANGLE_STRIP,0,4);
  this.pass(this.blur,output);this.bind(4,this.ping.texture);g.uniform2f(this.blur.u('stepSize'),0,1/this.bh);g.drawArrays(g.TRIANGLE_STRIP,0,4);return output.texture;
 }
 draw(original,s){const g=this.gl,keys=['blackMist','glow','whiteMist'],strengths=[],textures=[],shared=new Map();let slot=0;
  for(const key of keys){const effect=s.optics[key],on=effect.enabled&&effect.amount>0;strengths.push(on?effect.amount/100:0);if(!on){textures.push(null);continue;}const fingerprint=`${effect.radius}/${effect.threshold}`;if(!shared.has(fingerprint))shared.set(fingerprint,this.bloom(effect,slot++));textures.push(shared.get(fingerprint));}
  const fallback=textures.find(Boolean);this.pass(this.compose,null,this.w,this.h);this.bind(0,original);this.bind(3,this.base.texture);g.uniform1i(this.compose.u('original'),0);g.uniform1i(this.compose.u('base'),3);
  for(let i=0;i<3;i++)this.bind(6+i,textures[i]??fallback);g.uniform1i(this.compose.u('blackBloom'),6);g.uniform1i(this.compose.u('glowBloom'),7);g.uniform1i(this.compose.u('whiteBloom'),8);g.uniform3fv(this.compose.u('strengths'),strengths);g.uniform1f(this.compose.u('amount'),s.amount/100);g.drawArrays(g.TRIANGLE_STRIP,0,4);
 }
}
