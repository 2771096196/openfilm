import test from 'node:test';import assert from 'node:assert/strict';
import {fitRigid,compose,inverse,smoothTrajectory,requiredZoom,cropPlan} from './motion.mjs';
import {DEFAULTS,settings,sourceKey,resultFields,toggleFields,sourceInterval} from './settings.mjs';
test('robust rigid fit recovers both rotation signs while excluding a moving subject',()=>{
 for(const angle of [-.015,.015]){const points=[];for(let y=-70;y<=70;y+=20)for(let x=-150;x<=150;x+=30)points.push({x,y,u:Math.cos(angle)*x-Math.sin(angle)*y+2,v:Math.sin(angle)*x+Math.cos(angle)*y-1});
  for(let i=0;i<20;i++)points.push({x:i,y:i*.5,u:i+30,v:i*.5-15});
  const m=fitRigid(points);assert.ok(m.inliers>=80);assert.ok(Math.abs(m.a-angle)<1e-6);assert.ok(Math.abs(m.x-2)<1e-6);assert.ok(Math.abs(m.y+1)<1e-6);
 }
});
test('flat/too few features are rejected',()=>{assert.equal(fitRigid([]),null);assert.equal(fitRigid(Array(7).fill({x:0,y:0,u:1,v:1})),null);});
test('translation-only never rotates',()=>{const points=[];for(let i=0;i<50;i++)points.push({x:i*2,y:i%5,u:i*2+2,v:i%5+1});assert.equal(fitRigid(points,false).a,0);});
test('constant pan is retained including clip edges',()=>{
 const m=Array.from({length:100},()=>({x:1,y:.3,a:0}));const solved=smoothTrajectory(m,30,384,216,DEFAULTS);
 assert.ok(solved.transforms.every(t=>Math.hypot(t.x,t.y)<1e-8));
});
test('symmetric stabilization reduces synthetic high frequency shake',()=>{
 const motions=[];let last={x:0,y:0,a:0};for(let i=0;i<180;i++){const p={x:i*.3+4*Math.sin(i*1.2),y:2*Math.sin(i*.8),a:.005*Math.sin(i)};motions.push(compose(p,inverse(last)));last=p;}
 const solved=smoothTrajectory(motions,30,384,216,{...DEFAULTS,strength:80});assert.ok(solved.summary.estimatedJitterAfter<solved.summary.estimatedJitterBefore*.35);
});
test('auto and too-small fixed crops protect every output corner',()=>{
 const motions=[{x:20,y:-12,a:.04},{x:-30,y:5,a:-.03}];
 for(const border of ['auto','fixed']){const p=cropPlan(motions,384,216,{...DEFAULTS,border,crop:1});assert.ok(p.transforms.every(m=>requiredZoom(m,384,216)<=p.zoom+1e-6));if(border==='fixed')assert.ok(p.limited);}
 assert.equal(cropPlan([{x:0,y:0,a:0}],384,216,DEFAULTS).zoom,1);
});
test('invalid motion breaks a segment without bridging a cut',()=>{const p=smoothTrajectory([{x:1,y:0,a:0},null,{x:1,y:0,a:0}],30,384,216,DEFAULTS);assert.equal(p.summary.segments,2);assert.equal(p.transforms.length,3);});
test('reversible trims keep the original mapping and unrelated attributes',()=>{
 const c={id:'x',src:'assets/raw.mp4',time:[8,12],speed:.7,at:20,attrs:{foo:'bar'}};
 const r={sourceKey:sourceKey(c),original:c.src,src:'assets/stabilized/out.mp4',start:8,end:12,settings:DEFAULTS,summary:{}};
 const applied={...c,...resultFields(c,r)};applied.time=[1,3];
 assert.deepEqual(sourceInterval(applied,20),{src:c.src,start:9,end:11});
 const original={...applied,...toggleFields(applied,false)};assert.deepEqual(original.time,[9,11]);
 const back={...original,...toggleFields(original,true)};assert.deepEqual(back.time,[1,3]);assert.equal(back.attrs.foo,'bar');
 assert.throws(()=>resultFields({...c,time:[9,12]},r),/changed/);assert.throws(()=>toggleFields({...back,time:[0,5]},true),/beyond/);
 assert.equal(toggleFields(back,false,true).attrs['data-stabilize'],undefined);
});
test('settings validate finite bounds and named choices',()=>{assert.throws(()=>settings({motion:'perspective'}));assert.throws(()=>settings({crop:NaN}));assert.throws(()=>settings({crop:30}));assert.equal(settings({border:'blur'}).border,'blur');});
