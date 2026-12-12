import test from 'node:test';
import assert from 'node:assert/strict';
import { sampleFrames, sampledCoverage, portraitState } from './diagnostics.mjs';
import { settings, draftFields, resultFields, sourceKey, toggleFields } from './settings.mjs';

test('sampled inspection stays bounded, avoids duplicates and reports eligibility without claiming applied effects',()=>{
 assert.deepEqual(sampleFrames(.03,30,12),[0]);
 const frames=sampleFrames(2,30,12);assert.equal(frames.length,12);assert.equal(new Set(frames).size,12);assert.ok(frames.every(f=>f>=0&&f<60));
 assert.throws(()=>sampleFrames(2,30,0));assert.throws(()=>sampleFrames(2,30,61));assert.throws(()=>sampleFrames(0,30));
 const c=sampledCoverage([{frame:0,face:false,pose:true,body:true,legs:false},{frame:30,face:true,faceMode:'roi',roiAttempted:true,faceWidthPx:48,pose:true,body:true,legs:false}],{fps:30,width:1920,height:1080,duration:2,start:10,config:settings({smooth:30,bodySlim:8,legs:6})});
 assert.equal(c.face,1);assert.equal(c.faceRoi,1);assert.equal(c.faceGlobal,0);assert.equal(c.body,2);assert.equal(c.legs,0);assert.equal(c.smallFace,1);assert.equal(c.observations[1].sourceTime,11);
 assert.deepEqual(c.effects.applied,[]);assert.deepEqual(c.effects.eligible,['smooth','bodySlim']);assert.deepEqual(c.effects.unavailable,['legs']);
 assert.ok(c.reasons.includes('face_partial_coverage'));assert.ok(c.reasons.includes('small_face'));assert.ok(c.reasons.includes('standing_legs_not_eligible'));
});
test('actual media status distinguishes ungenerated, stale, enabled, disabled and draft changes',()=>{
 const clip={id:'p',src:'p.mp4',time:[2,4]};
 assert.equal(portraitState(clip,settings()).phase,'unprocessed');
 assert.equal(portraitState({...clip,attrs:{'data-portrait':'broken'}},settings()).phase,'stale');
 const config=settings({smooth:30});const made={...clip,...resultFields(clip,{sourceKey:sourceKey(clip),original:clip.src,src:'made.mp4',start:2,end:4,settings:config})};
 assert.equal(portraitState(made,config).phase,'enabled');assert.equal(portraitState(made,config).dirty,false);
 const pending={...made,...draftFields(made,{smooth:40})};assert.equal(portraitState(pending,settings({smooth:40})).dirty,true);
 const off={...pending,...toggleFields(pending,false)};assert.equal(portraitState(off,config).phase,'disabled');assert.equal(portraitState(off,config).reusable,true);
});

test('not evaluating a model is not reported as a missed person or missing limb',()=>{
 const c=sampledCoverage([{frame:0,face:true,faceMode:'global',faceWidthPx:260,pose:false,body:false,legs:false}],{fps:30,duration:1,config:settings({smooth:30}),evaluated:{face:true,body:false,legs:false}});
 assert.equal(c.reasons.includes('no_pose_landmarks'),false);assert.equal(c.reasons.includes('body_not_eligible'),false);assert.equal(c.reasons.includes('standing_legs_not_eligible'),false);
});
