import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyOps } from './ops.mjs';
import { readProjectFilm } from './film.mjs';
import { findPortraitClip, applyPortrait, startPortrait, portraitRoutes, portraitRequestKey } from './portrait.mjs';
import { PRESETS, sourceKey, portraitOf } from '../lib/portrait/settings.mjs';

test('portrait operations persist as HTML attributes, restore accurately and reject concurrent source changes', async () => {
  const root = await mkdtemp(join(tmpdir(),'portrait-test-'));
  try {
    await writeFile(join(root,'film.html'), '<section><video id="one" src="assets/one.mp4#t=4,8" volume="0.4" speed="2"></video><video id="two" src="assets/two.mp4" at="2"></video></section>');
    const before = await readProjectFilm(root), clip = findPortraitClip(before.value,'one');
    const result = { sourceKey: sourceKey(clip), original: clip.src, src:'assets/portrait/test.mp4', start:4,end:8,settings:PRESETS.natural };
    const op = { op:'props', edits:[{clip:'one',prop:'portrait',value:{result}}] };
    const changed = applyOps(structuredClone(before.value),[op]);
    assert.equal(changed.tracks[0].clips[0].volume,.4);
    assert.deepEqual(changed.tracks[0].clips[1], before.value.tracks[0].clips[1]);
    await applyPortrait(root,'one',{result});
    const after = await readProjectFilm(root), enhanced = findPortraitClip(after.value,'one');
    assert.equal(portraitOf(enhanced).enabled,true);
    assert.deepEqual(enhanced.time,[0,4]);
    const text = await readFile(join(root,'film.html'),'utf8');
    await assert.rejects(applyPortrait(root,'one',{result}),/changed/);
    assert.equal(await readFile(join(root,'film.html'),'utf8'),text);
    await applyPortrait(root,'one',{mode:'reset'});
    const restored = findPortraitClip((await readProjectFilm(root)).value,'one');
    assert.equal(restored.src,clip.src); assert.deepEqual(restored.time,[4,8]); assert.equal(restored.speed,2); assert.equal(restored.volume,.4);
  } finally { await rm(root,{recursive:true,force:true}); }
});
test('locked tracks, absent clips and stale requests are rejected before processing', async () => {
  assert.throws(() => findPortraitClip({tracks:[{locked:true,clips:[{id:'a',src:'a.mp4'}]}]},'a'),/Unlock/);
  assert.throws(() => findPortraitClip({tracks:[]},'gone'),/no longer/);
  const root = await mkdtemp(join(tmpdir(),'portrait-stale-'));
  try {
    await writeFile(join(root,'film.html'),'<section><video id="a" src="a.mp4#t=0,1"></video></section>');
    await assert.rejects(startPortrait(root,'a',PRESETS.natural,'stale'),/changed/);
    assert.equal(await portraitRoutes({}, {}, root, 'other'),false);
  } finally { await rm(root,{recursive:true,force:true}); }
});

test('cancelled queued job does not change the film or apply a result', async () => {
  const root = await mkdtemp(join(tmpdir(),'portrait-cancel-'));
  try {
    const html = '<section><video id="a" src="missing.mp4#t=0,1"></video></section>';
    await writeFile(join(root,'film.html'),html);
    const job = await startPortrait(root,'a',PRESETS.natural);
    let response;
    const res = { writeHead(){}, end(s){ response=JSON.parse(s); } };
    await portraitRoutes({method:'DELETE'},res,root,`portrait/${job.id}`);
    assert.equal(response.status,'cancelled');
    assert.equal(response.result,undefined);
    assert.equal(await readFile(join(root,'film.html'),'utf8'),html);
  } finally { await rm(root,{recursive:true,force:true}); }
});

test('parameter edits are reversible draft attributes and detection may read locked tracks',async()=>{
 const clip={id:'a',src:'a.mp4',time:[4,8],volume:.4,attrs:{'data-note':'keep'}};
 assert.equal(findPortraitClip({tracks:[{locked:true,clips:[clip]}]},'a',{readOnly:true}),clip);
 const value={tracks:[{clips:[clip]}]};
 const changed=applyOps(structuredClone(value),[{op:'props',edits:[{clip:'a',prop:'portrait',value:{mode:'settings',settings:{smooth:65,disabledEffects:['smooth']}}}]}]);
 const after=changed.tracks[0].clips[0],attrs={...after.attrs};
 const draft=JSON.parse(attrs['data-portrait-draft']);assert.equal(draft.settings.smooth,65);assert.deepEqual(draft.settings.disabledEffects,['smooth']);delete attrs['data-portrait-draft'];
 assert.deepEqual({...after,attrs},clip);
 assert.throws(()=>applyOps({tracks:[{locked:true,clips:[clip]}]},[{op:'props',edits:[{clip:'a',prop:'portrait',value:{mode:'settings',settings:{smooth:20}}}]}]),/Unlock/i);
 const root=await mkdtemp(join(tmpdir(),'portrait-inspect-'));
 try{await writeFile(join(root,'film.html'),'<section><video id="a" src="a.mp4"></video></section>');await assert.rejects(startPortrait(root,'a',{},undefined,{analyzeOnly:true,samples:0}),/1–60/);}
 finally{await rm(root,{recursive:true,force:true});}
});

test('job reuse distinguishes settings, source/draft changes and sample plans',()=>{
 const clip={id:'a',src:'a.mp4',time:[0,1]};
 assert.equal(portraitRequestKey(clip,{smooth:20}),portraitRequestKey(clip,{smooth:20,texture:70,disabledEffects:[]}));
 assert.notEqual(portraitRequestKey(clip,{smooth:20}),portraitRequestKey(clip,{smooth:50}));
 assert.notEqual(portraitRequestKey(clip,{},true,4),portraitRequestKey(clip,{},true,12));
 assert.notEqual(portraitRequestKey(clip,{}),portraitRequestKey({...clip,time:[0,2]},{}));
 assert.notEqual(portraitRequestKey(clip,{}),portraitRequestKey({...clip,attrs:{'data-portrait-draft':'edited'}},{}));
 assert.throws(()=>portraitRequestKey(clip,{unknown:10}),/Unknown portrait/);
});
