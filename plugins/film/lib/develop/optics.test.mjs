import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {launch,listenLocal} from '../host.mjs';
import {DEFAULTS,normalize,effective,active,activeOptics,resetGroup,developFields} from './settings.mjs';

test('optical controls default off, validate strictly and preserve values through both bypass levels',()=>{
 const defaults={enabled:false,amount:0,radius:35,threshold:70};const old=normalize({exposure:.4});assert.deepEqual(old.optics,{blackMist:defaults,glow:defaults,whiteMist:defaults});
 assert.equal(active(normalize()),false);assert.equal(active(normalize({optics:{glow:{radius:90,threshold:10}}})),false);assert.equal(active(normalize({optics:{glow:{enabled:true,amount:0}}})),false);assert.equal(active(normalize({optics:{glow:{enabled:false,amount:75}}})),false);
 const s=normalize({exposure:.4,manualLocks:['optics'],optics:{blackMist:{enabled:true,amount:25,radius:60,threshold:45},glow:{enabled:true,amount:40}}});assert.equal(activeOptics(s),true);const before=structuredClone(s);
 const bypass=normalize({...s,disabledGroups:['optics']});assert.equal(activeOptics(bypass),false);assert.deepEqual(effective(bypass).optics,DEFAULTS.optics);assert.deepEqual(bypass.optics,s.optics);assert.equal(effective(bypass).exposure,.4);
 const reset=resetGroup(s,'optics');assert.deepEqual(reset.optics,DEFAULTS.optics);assert.equal(reset.exposure,.4);assert.deepEqual(s,before);
 const fields=developFields({id:'a',src:'a.mp4',time:[2,4]},{settings:s});assert.deepEqual(JSON.parse(fields.attrs['data-develop']).optics,s.optics);
 for(const input of [null,[],{unknown:{}},{glow:null},{glow:[]},{glow:{enabled:1}},{glow:{amount:-1}},{glow:{radius:NaN}},{glow:{threshold:101}},{glow:{power:4}}])assert.throws(()=>normalize({optics:input}));
});

test('actual GPU optical diffusion spreads highlights, responds to radius/threshold and leaves neutral/bypassed renders on one pass',{timeout:120000},async()=>{
 const server=createServer(async(req,res)=>{if(req.url==='/'){res.setHeader('content-type','text/html');res.end('<script type="module">import{DevelopRenderer}from"/gpu.mjs";import{normalize}from"/settings.mjs";window.gpu=new DevelopRenderer();window.DevelopRenderer=DevelopRenderer;window.normalize=normalize;</script>');return;}try{res.setHeader('content-type','text/javascript');res.end(await readFile(new URL('.'+req.url,import.meta.url)));}catch{res.writeHead(404);res.end();}});const port=await listenLocal(server);let browser;
 try{
  browser=await launch();const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(`http://127.0.0.1:${port}`);await page.waitForFunction(()=>window.gpu);
  const result=await page.evaluate(()=>{
   const g=window.gpu.gl,originalDraw=g.drawArrays.bind(g);let passes=0;g.drawArrays=(...args)=>{passes++;originalDraw(...args);};
   const canvas=document.createElement('canvas');canvas.width=canvas.height=128;const ctx=canvas.getContext('2d');const out=document.createElement('canvas');out.width=out.height=128;const paint=out.getContext('2d');
   const source=(brightness=255,size=128)=>{canvas.width=canvas.height=size;ctx.fillStyle='rgb(0,0,0)';ctx.fillRect(0,0,size,size);ctx.fillStyle=`rgb(${brightness},${brightness},${brightness})`;ctx.fillRect(size*60/128,size*60/128,size*8/128,size*8/128);return canvas;};
   const draw=(settings,brightness=255,size=128)=>{source(brightness,size);passes=0;out.width=out.height=size;paint.drawImage(window.gpu.draw(canvas,window.normalize(settings)),0,0);const data=[...paint.getImageData(0,0,size,size).data],at=(x,y)=>data[(Math.floor(y)*size+Math.floor(x))*4];return {data,passes,near:at(size*70/128,size*.5),outer:at(size*76/128,size*.5),far:at(4,4),spread:data.filter((v,i)=>i%4===0&&v>1).length,glError:g.getError()};};
   const fx=(key,patch={})=>({optics:{[key]:{enabled:true,amount:100,radius:75,threshold:50,...patch}}});
   const neutral=draw({}),allocatedOnNeutral=!!window.gpu.diffusion,zero=draw(fx('glow',{amount:0})),off=draw(fx('glow',{enabled:false}));
   const glow=draw(fx('glow')),black=draw(fx('blackMist')),white=draw(fx('whiteMist')),small=draw(fx('glow',{radius:10})),large=draw(fx('glow',{radius:100}));
   const lowThreshold=draw(fx('glow',{threshold:30}),200),highThreshold=draw(fx('glow',{threshold:90}),200),mediumNeutral=draw({},200);
   const bypass=draw({...fx('glow'),disabledGroups:['optics']}),masterOff=draw({...fx('glow'),enabled:false}),masterZero=draw({...fx('glow'),amount:0});
   const graded=draw({exposure:.5,masks:[{type:'radial',center:[.5,.5],radius:[.2,.2],exposure:.3}]}),gradedNoHighlights=draw({exposure:.5,masks:[{type:'radial',center:[.5,.5],radius:[.2,.2],exposure:.3}],optics:{glow:{enabled:true,amount:100,threshold:100}}});
   const halfAmount=draw({...fx('glow'),amount:50});const largeResolution=draw(fx('glow'),255,256),cappedResolution=draw(fx('glow'),255,1024);
   // Marker in one corner catches a second vertical flip when intermediate framebuffer textures are composed.
   source();ctx.fillStyle='rgb(210,20,20)';ctx.fillRect(0,0,8,8);out.width=out.height=128;paint.drawImage(window.gpu.draw(canvas,window.normalize(fx('glow'))),0,0);const top=[...paint.getImageData(2,2,1,1).data],bottom=[...paint.getImageData(2,125,1,1).data];
   const fallbackRenderer=new window.DevelopRenderer(),getExtension=fallbackRenderer.gl.getExtension.bind(fallbackRenderer.gl);fallbackRenderer.gl.getExtension=name=>name==='EXT_color_buffer_float'?null:getExtension(name);source();paint.drawImage(fallbackRenderer.draw(canvas,window.normalize(fx('glow'))),0,0);const fallback={near:paint.getImageData(70,64,1,1).data[0],error:fallbackRenderer.gl.getError(),float:fallbackRenderer.diffusion.float};fallbackRenderer.dispose();
   const summary=v=>({passes:v.passes,near:v.near,outer:v.outer,far:v.far,spread:v.spread,glError:v.glError});
   const identical=(a,b)=>a.data.every((v,i)=>v===b.data[i]),maxDifference=(a,b)=>Math.max(...a.data.map((v,i)=>Math.abs(v-b.data[i])));
   return {neutral:summary(neutral),allocatedOnNeutral,zeroNeutral:identical(zero,neutral),zeroPasses:zero.passes,offNeutral:identical(off,neutral),offPasses:off.passes,glow:summary(glow),black:summary(black),white:summary(white),small:summary(small),large:summary(large),lowThreshold:summary(lowThreshold),highThreshold:summary(highThreshold),highThresholdNeutralDifference:maxDifference(highThreshold,mediumNeutral),bypassNeutral:identical(bypass,neutral),bypassPasses:bypass.passes,masterOffNeutral:identical(masterOff,neutral),masterZeroNeutral:identical(masterZero,neutral),gradedDifference:maxDifference(graded,gradedNoHighlights),halfAmount:summary(halfAmount),largeResolution:summary(largeResolution),cappedResolution:summary(cappedResolution),fallback,top,bottom,allErrors:[neutral,zero,off,glow,black,white,small,large,lowThreshold,highThreshold,bypass,masterOff,masterZero,graded,gradedNoHighlights,halfAmount,largeResolution,cappedResolution].map(v=>v.glError)};
  });
  console.log(result);assert.deepEqual(errors,[]);assert.equal(result.allocatedOnNeutral,false,'disabled defaults allocate no optical framebuffer or program');assert.equal(result.neutral.passes,1);assert.ok(result.zeroNeutral&&result.offNeutral&&result.bypassNeutral&&result.masterOffNeutral&&result.masterZeroNeutral);assert.equal(result.zeroPasses,1);assert.equal(result.offPasses,1);assert.equal(result.bypassPasses,1);
  assert.ok(result.glow.near>result.neutral.near+5,'bloom reaches pixels outside the actual highlight');assert.ok(result.black.near>result.neutral.near,'black mist still scatters neighboring highlights');assert.ok(result.glow.near>result.black.near,'black mist protects dark neighbors more strongly');assert.equal(result.black.far,0);assert.ok(result.white.far>=8,'white mist intentionally lifts black levels without replacing neighborhood bloom');
  assert.ok(result.large.outer>result.small.outer+2,'larger radius spreads into the outer neighborhood');assert.ok(result.large.spread>result.small.spread);assert.ok(result.lowThreshold.near>result.highThreshold.near+5);assert.ok(result.highThresholdNeutralDifference<=1);assert.ok(result.gradedDifference<=1,'color corrections and local masks survive the optical framebuffer pipeline');
  assert.ok(Math.abs(result.halfAmount.near-result.glow.near*.5)<=1,'master amount blends the complete grade plus optics only once');assert.ok(Math.abs(result.largeResolution.spread/256**2-result.glow.spread/128**2)<.001,'normalized spread area matches across image scales');assert.ok(Math.abs(result.cappedResolution.spread/1024**2-result.glow.spread/128**2)<.004,'working-resolution cap preserves the normalized diffusion radius');assert.ok(result.fallback.near>5&&result.fallback.error===0&&!result.fallback.float,'RGBA8 fallback still performs real neighborhood diffusion');assert.ok(result.top[0]>result.top[1]*3);assert.ok(result.bottom[0]<2);assert.ok(result.allErrors.every(e=>e===0));
 }finally{await browser?.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
