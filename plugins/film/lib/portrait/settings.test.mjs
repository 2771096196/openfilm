import test from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS, settings, active, sourceKey, resultFields, sourceInterval, toggleFields } from './settings.mjs';

test('all effects independently disable, invalid settings fail', () => {
  assert.equal(active(settings()), false);
  assert.equal(active(settings({ legs: 1 })), true);
  assert.throws(() => settings({ smooth: NaN }));
  assert.throws(() => settings({ smooth: 101 }));
  assert.throws(() => settings({ arbitrary: 5 }));
});
test('trim, split, compare and reset preserve original source seconds and unrelated attrs', () => {
  const clip = { id: 'a', src: 'assets/person.mp4', time: [12, 18], speed: 2, volume: 0.5, attrs: { 'data-link': 'sound' } };
  const result = { sourceKey: sourceKey(clip), original: clip.src, src: 'assets/portrait/test.mp4', start: 12, end: 18, settings: PRESETS.natural };
  const made = { ...clip, ...resultFields(clip, result) };
  assert.equal(made.speed, 2); assert.equal(made.volume, 0.5);
  assert.equal(made.attrs['data-link'], 'sound');
  made.time = [2, 5];
  assert.deepEqual(sourceInterval(made, 40), { src: clip.src, start: 14, end: 17 });
  const off = { ...made, ...toggleFields(made, false) };
  assert.deepEqual(off.time, [14, 17]);
  assert.deepEqual(toggleFields(off, true).time, [2, 5]);
  const reset = toggleFields(made, false, true);
  assert.deepEqual(reset.attrs, { 'data-link': 'sound' });
  assert.deepEqual(reset.time, [14, 17]);
  off.time = [10, 17];
  assert.throws(() => toggleFields(off, true));
  assert.throws(() => resultFields({ ...clip, time: [12, 20] }, result));
});

test('effect switches retain intensity, drafts retain media, and changed draft rejects stale output', async () => {
  const { effective, draftFields, draftOf } = await import('./settings.mjs');
  const v=settings({smooth:65,faceSlim:18,disabledEffects:['faceSlim','smooth','smooth']});
  assert.equal(v.smooth,65);assert.deepEqual(v.disabledEffects,['smooth','faceSlim']);
  assert.equal(effective(v).smooth,0);assert.equal(active(v),false);
  assert.throws(()=>settings({disabledEffects:['texture']}),/switch/);
  const clip={id:'p',src:'source.mp4',time:[2,5],speed:2,attrs:{'data-link':'keep'}};
  const drafted={...clip,...draftFields(clip,v)};
  assert.equal(drafted.src,clip.src);assert.deepEqual(drafted.time,clip.time);assert.equal(drafted.speed,2);
  assert.deepEqual(draftOf(drafted),v);assert.equal(drafted.attrs['data-link'],'keep');
  const result={sourceKey:sourceKey(drafted),original:clip.src,src:'assets/portrait/made.mp4',start:2,end:5,settings:v};
  const edited={...drafted,...draftFields(drafted,{smooth:66})};
  assert.throws(()=>resultFields(edited,result),/draft controls changed/);
  const made={...drafted,...resultFields(drafted,result)};
  assert.equal(draftOf(made),null);assert.equal(made.attrs['data-link'],'keep');
  assert.equal(JSON.parse(made.attrs['data-portrait']).settings.smooth,65);
  assert.throws(()=>resultFields(drafted,{...result,analyzed:true,src:undefined}),/Detection alone/);
  const off={...made,...toggleFields(made,false)};
  assert.equal(JSON.parse(off.attrs['data-portrait']).settings.smooth,65);
});
