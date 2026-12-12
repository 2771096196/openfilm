import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attrsOf, groupsOf, pasteAttrs, type AttrClip, type AttrGroup } from './clip-attrs.ts';
import { declared, withDeclarations } from '@openfilm/film/page';
import { maskCss, maskDefault, maskOf, maskStrokeOf } from './clip-mask.ts';

const ALL = new Set<AttrGroup>(['place', 'blend', 'volume', 'fade']);
const video = (id: string, more: Partial<AttrClip> = {}): AttrClip => ({ id, src: `${id}.mp4`, ...more } as AttrClip);

test('a clip\'s attributes: its place, its blending, its volume and its fades', () => {
  const red = video('red', { box: { x: 10, y: 20, w: 960, h: 540, r: 5 }, style: 'opacity: 0.5; mix-blend-mode: screen; border-radius: 8px', volume: 0.4, overrides: [{ fade: [0.5, 1] }] as never });
  const attrs = attrsOf(red);
  assert.deepEqual(attrs.place, { x: 10, y: 20, w: 960, h: 540, r: 5 });
  assert.deepEqual(attrs.blend, { opacity: '0.5', mode: 'screen' });
  assert.equal(attrs.volume, 0.4);
  assert.deepEqual(attrs.fade, [0.5, 1]);
  assert.deepEqual(groupsOf(attrs), ['place', 'blend', 'develop', 'grade', 'volume', 'fade'], 'no mask, none offered');
  assert.deepEqual(groupsOf(attrsOf({ id: 'bed', src: 'bed.wav' } as AttrClip)), ['volume', 'fade'], 'a sound has no picture');
});

test('pasted: the ticked groups, onto clips that can take them; the rest of a style stays; a fade fits the clip', () => {
  const attrs = attrsOf(video('red', { box: { x: 10, y: 20, w: 960, h: 540 }, style: 'opacity: 0.5', volume: 0.4, overrides: [{ fade: [2, 2] }] as never }));
  const blue = { loc: 'film.html#0.2', clip: video('blue', { style: 'filter: blur(2px)' }), lengthS: 6 };
  const bed = { loc: 'film.html#1.0', clip: { id: 'bed', src: 'bed.wav' } as AttrClip, lengthS: 3 };
  assert.deepEqual(pasteAttrs(attrs, ALL, [blue, bed]), [
    { loc: 'film.html#0.2', prop: 'box', value: { x: 10, y: 20, w: 960, h: 540 } },
    { loc: 'film.html#0.2', prop: 'style', value: 'filter: blur(2px); opacity: 0.5' },
    { loc: 'film.html#0.2', prop: 'volume', value: 0.4 },
    { loc: 'film.html#0.2', prop: 'fade', value: [2, 2] },
    { loc: 'film.html#1.0', prop: 'volume', value: 0.4 },
    { loc: 'film.html#1.0', prop: 'fade', value: [1.5, 1.5] },
  ]);
  /* only the place ticked; the clip copied from is left alone */
  assert.deepEqual(pasteAttrs(attrs, new Set(['place']), [blue, { loc: 'film.html#0.0', clip: video('red'), lengthS: 6 }]), [
    { loc: 'film.html#0.2', prop: 'box', value: { x: 10, y: 20, w: 960, h: 540 } },
  ]);
  /* a clip with no place of its own copied: the target's goes too (it is back to its default) */
  assert.deepEqual(pasteAttrs(attrsOf(video('plain')), new Set(['place']), [blue]), [{ loc: 'film.html#0.2', prop: 'box', value: null }]);
});

test('a mask and its stroke are pasted, drawn again in the target\'s box; its faded edges and the rest of its style stay', () => {
  const box = { x: 0, y: 0, w: 960, h: 540 };
  const shape = { ...maskDefault('ellipse', box), x: 30, feather: 10 };
  const stroke = { position: 'outside' as const, width: 4, color: '#ffffff' };
  const masked = withDeclarations('opacity: 0.8', maskCss(() => undefined, shape, box, stroke) as Record<string, string | null>);
  const attrs = attrsOf(video('red', { box, style: masked }));
  assert.deepEqual(groupsOf(attrs), ['place', 'blend', 'mask', 'develop', 'grade', 'volume', 'fade']);
  /* the target, square, with faded edges of its own */
  const edges = withDeclarations('filter: blur(2px)', { 'mask-image': 'linear-gradient(to right, transparent 0%, #000 10%)', 'mask-composite': null });
  const blue = { loc: 'film.html#0.2', clip: video('blue', { box: { x: 0, y: 0, w: 500, h: 500 }, style: edges }), lengthS: 6 };
  const [edit] = pasteAttrs(attrs, new Set(['mask']), [blue]);
  assert.equal(edit?.prop, 'style');
  const style = String(edit!.value);
  const read = (prop: string) => declared(style, prop);
  const got = maskOf(read('mask-image'), read('mask-composite'), { w: 500, h: 500 })!;
  for (const [k, v] of Object.entries(shape)) {
    if (typeof v === 'number') assert.ok(Math.abs((got as unknown as Record<string, number>)[k]! - v) < 0.05, `${k}: the same, in % of its box`);
    else assert.equal((got as unknown as Record<string, unknown>)[k], v);
  }
  assert.deepEqual(maskStrokeOf(read('filter')), stroke);
  assert.match(read('filter') ?? '', /^blur\(2px\) /, 'its own filter kept');
  assert.match(read('mask-image') ?? '', /^linear-gradient\(to right, transparent 0%, #000 10%\), /, 'its faded edges kept, above the mask');
  assert.equal(read('opacity'), undefined, 'blending not ticked');
});

test('a line of words onto others: its style and its animation, each on its own; what it has not set goes back to the page\'s own', () => {
  const words = (id: string, overrides: unknown[]): AttrClip => ({ id, src: 'saved/openfilm/text-plain/index.html', overrides } as unknown as AttrClip);
  const red = words('red', [
    { at: ':root', style: { '--color': '#ff0000', '--stroke': '6px', '--size': '80vh', '--in': 'pop', '--in-time': '0.4s' } },
    { at: '.t', text: 'Hello' },
  ]);
  const attrs = attrsOf(red);
  assert.deepEqual(attrs.text, { look: { '--color': '#ff0000', '--stroke': '6px', '--size': '80vh' }, motion: { '--in': 'pop', '--in-time': '0.4s' } });
  assert.deepEqual(groupsOf(attrs), ['place', 'blend', 'grade', 'text', 'textMotion', 'fade']);
  assert.equal(attrsOf(video('v')).text, null, 'a video has no words');
  const blue = { loc: 'film.html#0.1', clip: words('blue', [
    { at: ':root', style: { '--font': 'Serif', '--glow': '4px', '--out': 'fade' } },
    { at: '.t', text: 'World', runs: [{ from: 0, to: 2, style: { color: '#00ff00', fontStyle: 'italic' } }] },
    { fade: [0.5, 0] },
  ]), lengthS: 3 };
  assert.deepEqual(pasteAttrs(attrs, new Set(['text']), [blue]), [{ loc: 'film.html#0.1', prop: 'overrides', value: [
    { at: ':root', style: { '--out': 'fade', '--color': '#ff0000', '--stroke': '6px', '--size': '80vh' } },
    /* its words stay; their own color gives way to the look's */
    { at: '.t', text: 'World', runs: [{ from: 0, to: 2, style: { fontStyle: 'italic' } }] },
    { fade: [0.5, 0] },
  ] }]);
  assert.deepEqual(pasteAttrs(attrs, new Set(['textMotion']), [blue]), [{ loc: 'film.html#0.1', prop: 'overrides', value: [
    { at: ':root', style: { '--font': 'Serif', '--glow': '4px', '--in': 'pop', '--in-time': '0.4s' } },
    { at: '.t', text: 'World', runs: [{ from: 0, to: 2, style: { color: '#00ff00', fontStyle: 'italic' } }] },
    { fade: [0.5, 0] },
  ] }]);
  /* onto a video: nothing of the words */
  assert.deepEqual(pasteAttrs(attrs, new Set(['text', 'textMotion']), [{ loc: 'film.html#0.2', clip: video('v'), lengthS: 3 }]), []);
});

import { normalize, sourceKey } from '@openfilm/film/finishing/develop/settings';
import { applyOps } from '@openfilm/film/page';
import { lockedEdits } from './track-lock.ts';
test('development copies every normalized setting as an independent snapshot, without processing media', () => {
  const settings = normalize({ enabled: false, disabledGroups: ['curves', 'masks', 'optics'], amount: 72, exposure: .4, temperature: 11, vignette: -9, grain: 7,
    curves: { rgb: [[0, 0], [.5, .58], [1, 1]], b: [[0, .02], [1, .94]] },
    levels: { r: { black: .03, white: .95, gamma: 1.1 } }, hsl: { orange: [3, -10, 12] },
    wheels: { shadows: [210, 9, 2] }, pointColors: [{ color: [.7, .5, .3], adjust: [0, 8, 2] }],
    optics: { blackMist: { enabled: false, amount: 43, radius: 61, threshold: 84 }, glow: { enabled: true, amount: 0 }, whiteMist: { enabled: true, amount: 27, radius: 49, threshold: 76 } },
    manualLocks: ['curves', 'masks', 'optics'], masks: [{ type: 'brush', id: 'skin', strokes: [{ size: .02, points: [[.4, .3], [.42, .31]] }], exposure: .2 }],
  });
  const source = video('source', { attrs: { 'data-develop': JSON.stringify(settings), 'data-portrait': 'SOURCE-PORTRAIT-CACHE', 'data-stabilize': 'SOURCE-STABILIZE-CACHE', 'data-denoise': 'SOURCE-DENOISE-CACHE' } });
  const copy = attrsOf(source);
  assert.deepEqual(copy.develop, settings);
  assert.doesNotMatch(JSON.stringify(copy), /SOURCE-.*-CACHE/);
  const targets = ['one', 'two'].map((id, i) => ({ loc: `film.html#0.${i}`, clip: video(id), lengthS: 4 }));
  const edits = pasteAttrs(copy, new Set(['develop']), targets);
  assert.equal(edits.length, 2);
  const first = (edits[0]!.value as { settings: typeof settings }).settings;
  const second = (edits[1]!.value as { settings: typeof settings }).settings;
  assert.deepEqual(first, settings);
  assert.deepEqual(first.disabledGroups, ['curves', 'masks', 'optics']);
  first.disabledGroups.pop();
  assert.deepEqual(second.disabledGroups, ['curves', 'masks', 'optics']);
  assert.deepEqual(first.optics, settings.optics);
  assert.ok(first.manualLocks.includes('optics'));
  first.optics.blackMist.radius=99;
  assert.equal(second.optics.blackMist.radius,61);
  assert.equal((copy.develop as typeof settings).optics.blackMist.radius,61);
  first.curves.rgb[1][1] = .7;
  first.masks[0].strokes[0].points[0][0] = .8;
  assert.equal(second.curves.rgb[1][1], .58);
  assert.equal((copy.develop as typeof settings).masks[0].strokes[0].points[0][0], .4);
  assert.equal(JSON.parse(source.attrs!['data-develop']!).curves.rgb[1][1], .58);
});

test('the edit pipeline pastes development only, retaining target media, trims, geometry, audio and detection caches', () => {
  const copy = attrsOf(video('source', { attrs: { 'data-develop': JSON.stringify(normalize({ exposure: .6, manualLocks: ['exposure'] })) } }));
  const target = { ...video('target'), src: 'assets/portrait/own.mp4', time: [2, 5], at: 7, speed: .8, volume: .3,
    box: { x: 30, y: 10, w: 1080, h: 1920 }, style: 'clip-path: inset(2%); filter: saturate(.9)',
    attrs: { 'data-link': 'target-link', 'data-portrait': 'TARGET-CACHE', 'data-stabilize': 'TARGET-STABILIZE', 'data-note': 'keep' },
  };
  const planned = pasteAttrs(copy, new Set(['develop']), [{ loc: 'film.html#0.0', clip: target, lengthS: 3.75 }]);
  assert.equal(planned.length, 1);
  assert.equal(planned[0]!.prop, 'develop');
  assert.equal((planned[0]!.value as { sourceKey: string }).sourceKey, sourceKey(target));
  const before = { tracks: [{ clips: [target] }] };
  const result = applyOps(structuredClone(before), [{ op: 'props', edits: planned.map(({ prop, value }) => ({ clip: 'target', prop, value })) }]);
  const after = result.tracks[0]!.clips[0]!;
  const attrs = { ...after.attrs };
  assert.equal(JSON.parse(attrs['data-develop']).exposure, .6);
  delete attrs['data-develop'];
  assert.deepEqual({ ...after, attrs }, target);
  assert.deepEqual(lockedEdits(planned, { tracks: [{ locked: true }] }), planned, 'the existing single-write UI guard refuses the complete batch');
});

test('legacy color/LUT paste leaves target crop, shadow and mask stroke intact', () => {
  const box = { x: 0, y: 0, w: 960, h: 540 }, shape = maskDefault('ellipse', box);
  const sourceStroke = { position: 'inside' as const, width: 2, color: '#f00' };
  const targetStroke = { position: 'outside' as const, width: 5, color: '#fff' };
  const sourceBase = 'filter: brightness(1.12) contrast(1.07) url("data:image/svg+xml,%3Csvg%3E%3C/svg%3E#creative") drop-shadow(8px 8px 2px #000)';
  const targetBase = 'clip-path: inset(2% 3%); object-position: 35% 40%; filter: saturate(.8) drop-shadow(1px 2px 4px #123)';
  const sourceStyle = withDeclarations(sourceBase, maskCss((prop) => declared(sourceBase, prop), shape, box, sourceStroke)!);
  const targetStyle = withDeclarations(targetBase, maskCss((prop) => declared(targetBase, prop), shape, box, targetStroke)!);
  const copy = attrsOf(video('source', { box, style: sourceStyle }));
  const [edit] = pasteAttrs(copy, new Set(['grade']), [{ loc: 'film.html#0.0', clip: video('target', { box, style: targetStyle }), lengthS: 4 }]);
  const after = String(edit!.value), filter = declared(after, 'filter');
  assert.match(filter!, /brightness\(1.12\) contrast\(1.07\)/);
  assert.match(filter!, /#creative/);
  assert.match(filter!, /drop-shadow\(1px 2px 4px #123\)/);
  assert.doesNotMatch(filter!, /8px 8px|saturate\(.8\)/);
  assert.deepEqual(maskStrokeOf(filter), targetStroke);
  for (const prop of ['mask-image', 'mask-composite', 'clip-path', 'object-position']) assert.equal(declared(after, prop), declared(targetStyle, prop), prop);
  const [both] = pasteAttrs(copy, new Set(['mask', 'grade']), [{ loc: 'film.html#0.0', clip: video('target', { box, style: targetStyle }), lengthS: 4 }]);
  const combined = declared(String(both!.value), 'filter');
  assert.deepEqual(maskStrokeOf(combined), sourceStroke, 'explicit mask group takes its own stroke while grading stays independent');
  assert.match(combined!, /brightness\(1.12\)/);
  assert.match(combined!, /drop-shadow\(1px 2px 4px #123\)/);
});

test('neutral copies can clear chosen adjustments without erasing other target attributes or strokes', () => {
  const plain = attrsOf(video('plain'));
  const target = video('target', { attrs: { 'data-develop': JSON.stringify(normalize({ exposure: .3 })), 'data-portrait': 'keep' }, style: 'filter: contrast(1.2) drop-shadow(1px 1px 2px #000); opacity: .8' });
  const planned = pasteAttrs(plain, new Set(['develop', 'grade']), [{ loc: 'film.html#0.1', clip: target, lengthS: 4 }]);
  const develop = planned.find((e) => e.prop === 'develop')!;
  assert.equal((develop.value as { reset: boolean }).reset, true);
  assert.equal(planned.some((e) => ['src', 'time', 'start', 'end', 'attrs', 'speed', 'volume'].includes(e.prop)), false);
  const style = String(planned.find((e) => e.prop === 'style')!.value);
  assert.equal(declared(style, 'filter'), 'drop-shadow(1px 1px 2px #000)');
  assert.equal(declared(style, 'opacity'), '.8');
});

test('unsupported media and unreadable development do not receive or clear development', () => {
  const copy = attrsOf(video('source', { attrs: { 'data-develop': JSON.stringify(normalize({ exposure: .4 })) } }));
  assert.deepEqual(pasteAttrs(copy, new Set(['develop', 'grade']), [
    { loc: 'film.html#1.0', clip: { id: 'sound', src: 'sound.wav' }, lengthS: 4 },
    { loc: 'film.html#2.0', clip: { id: 'hud', src: 'hud.html' }, lengthS: 4 },
  ]), [], 'pages have CSS looks, but no pixel-development pipeline');
  const invalid = attrsOf(video('bad', { attrs: { 'data-develop': '{broken' } }));
  assert.equal(groupsOf(invalid).includes('develop'), false);
  assert.deepEqual(pasteAttrs(invalid, new Set(['develop']), [{ loc: 'film.html#0.1', clip: video('other'), lengthS: 4 }]), []);
});

test('portrait parameter paste creates a target draft and never copies processed media or detection tracks',async()=>{
 const { settings, sourceKey: portraitSourceKey, resultFields, draftOf }=await import('@openfilm/film/finishing/portrait/settings');
 const base=video('source',{src:'original.mp4',time:[1,4]});
 const processed={...base,...resultFields(base,{sourceKey:portraitSourceKey(base),original:base.src,src:'assets/portrait/SOURCE-CACHE.mp4',start:1,end:4,settings:settings({smooth:60,faceSlim:15,disabledEffects:['faceSlim']}),coverage:{face:100,tracks:'SOURCE-TRACKS'}})};
 const copy=attrsOf(processed);assert.ok(groupsOf(copy).includes('portrait'));
 assert.doesNotMatch(JSON.stringify(copy),/SOURCE-CACHE|SOURCE-TRACKS/);
 const target={...video('target',{src:'target-original.mp4',time:[12,15]}),attrs:{'data-link':'own'}};
 const edits=pasteAttrs(copy,new Set(['portrait']),[{loc:'film.html#0.0',clip:target,lengthS:3}]);
 const after=applyOps({tracks:[{clips:[target]}]},[{op:'props',edits:edits.map(({prop,value})=>({clip:'target',prop,value}))}]).tracks[0].clips[0];
 assert.equal(draftOf(after).smooth,60);assert.deepEqual(draftOf(after).disabledEffects,['faceSlim']);
 assert.equal(after.src,target.src);assert.deepEqual(after.time,target.time);assert.equal(after.attrs['data-link'],'own');assert.equal(after.attrs['data-portrait'],undefined);
 const second=pasteAttrs(copy,new Set(['portrait']),[{loc:'film.html#0.1',clip:video('other'),lengthS:3}]);
 (edits[0]!.value as {settings:{disabledEffects:string[]}}).settings.disabledEffects.pop();
 assert.deepEqual((second[0]!.value as {settings:{disabledEffects:string[]}}).settings.disabledEffects,['faceSlim']);
 assert.equal(groupsOf(attrsOf(video('neutral'))).includes('portrait'),false);
 assert.deepEqual(pasteAttrs(copy,new Set(['portrait']),[{loc:'film.html#0.1',clip:{id:'page',src:'title.html'},lengthS:3}]),[]);
});

test('portrait controls can be copied through a later denoise layer and pasted as a draft without changing either cache',async()=>{
 const { settings, sourceKey: portraitKey, resultFields: portraitResult, parametersOf }=await import('@openfilm/film/finishing/portrait/settings');
 const { sourceKey: denoiseKey, resultFields: denoiseResult }=await import('@openfilm/film/finishing/denoise/settings');
 const source=video('source',{time:[0,2]});const p={...source,...portraitResult(source,{sourceKey:portraitKey(source),original:source.src,src:'portrait-source.mp4',start:0,end:2,settings:settings({smooth:45})})};
 const layered={...p,...denoiseResult(p,{sourceKey:denoiseKey(p),original:p.src,src:'denoise-source.mp4',start:0,end:2,settings:{}})};
 const copy=attrsOf(layered);assert.equal(copy.portrait!.smooth,45);assert.doesNotMatch(JSON.stringify(copy),/portrait-source|denoise-source/);
 const t=video('target',{time:[0,2]});const target={...t,...denoiseResult(t,{sourceKey:denoiseKey(t),original:t.src,src:'target-denoise.mp4',start:0,end:2,settings:{}})};
 const planned=pasteAttrs(copy,new Set(['portrait']),[{loc:'film.html#0.0',clip:target,lengthS:2}]);
 const after=applyOps(structuredClone({tracks:[{clips:[target]}]}),[{op:'props',edits:planned.map(({prop,value})=>({clip:'target',prop,value}))}]).tracks[0].clips[0];
 assert.equal(parametersOf(after).smooth,45);const attrs={...after.attrs};delete attrs['data-portrait-draft'];assert.deepEqual({...after,attrs},target);
 assert.throws(()=>applyOps({tracks:[{locked:true,clips:[target]}]},[{op:'props',edits:planned.map(({prop,value})=>({clip:'target',prop,value}))}]),/Unlock/);
});

test('legacy grade attribute paste keeps bypass ID/amount without source shadows, and clears stale/invalid bypass values',async()=>{
 const {GRADE_BYPASS_PROP,gradeStateOf,withGradeState}=await import('./grade-state.ts');const grade={sat:.8};
 const source=video('source-off',{style:withDeclarations('filter: brightness(1.1) drop-shadow(8px 8px 2px #000)',{[GRADE_BYPASS_PROP]:'filters/warm-film 0.26'})});
 const target=video('target',{style:'clip-path: inset(3%); filter: contrast(.9) drop-shadow(1px 2px 3px #123)'});
 const copied=attrsOf(source);assert.equal(copied.gradeBypass,'filters/warm-film 0.26');
 const edits=pasteAttrs(copied,new Set(['grade']),[{loc:'film.html#0.1',clip:target,lengthS:3}]);const style=String(edits.find(e=>e.prop==='style')!.value),read=(key:string)=>declared(style,key);
 assert.deepEqual(gradeStateOf(read),{id:'filters/warm-film',amount:.26,enabled:false});assert.equal(read('clip-path'),'inset(3%)');assert.equal(read('filter'),'brightness(1.1) drop-shadow(1px 2px 3px #123)');
 const enabled=withGradeState(read,{...gradeStateOf(read)!,enabled:true},grade);assert.match(enabled.filter!,/data-look='filters\/warm-film 0.26'/);assert.match(enabled.filter!,/drop-shadow\(1px 2px 3px #123\)$/);
 const invalid={...copied,gradeBypass:'url(https://evil) 0.2'};const safe=pasteAttrs(invalid,new Set(['grade']),[{loc:'film.html#0.1',clip:target,lengthS:3}]);assert.equal(declared(String(safe[0].value),GRADE_BYPASS_PROP),undefined);
});
