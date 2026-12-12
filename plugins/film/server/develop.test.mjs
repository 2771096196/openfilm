import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {applyOps} from './ops.mjs';import {readProjectFilm} from './film.mjs';import {applyDevelop,findDevelopClip} from './develop.mjs';import {sourceKey,developOf} from '../lib/develop/settings.mjs';
test('development persists in film.html, rejects stale/locked writes, leaves independent tracks untouched',async()=>{const root=await mkdtemp(join(tmpdir(),'develop-'));try{await writeFile(join(root,'film.html'),'<section><video id="a" src="one.mp4#t=3,8" speed="2" volume="0.3"></video></section><section><iframe id="hud" src="hud.html#t=0,5"></iframe></section>');const before=await readProjectFilm(root),clip=findDevelopClip(before.value,'a'),change={settings:{exposure:.3,masks:[{type:'radial',id:'face',exposure:.2}]},sourceKey:sourceKey(clip)};const out=applyOps(structuredClone(before.value),[{op:'props',edits:[{clip:'a',prop:'develop',value:change}]}]);assert.deepEqual(out.tracks[1],before.value.tracks[1]);assert.equal(out.tracks[0].clips[0].speed,2);await applyDevelop(root,'a',change);const after=findDevelopClip((await readProjectFilm(root)).value,'a');assert.equal(developOf(after).exposure,.3);assert.deepEqual(after.time,[3,8]);await assert.rejects(applyDevelop(root,'a',change),/改变/);const locked=structuredClone(out);locked.tracks[0].locked=true;assert.throws(()=>applyOps(locked,[{op:'props',edits:[{clip:'a',prop:'develop',value:{reset:true}}]}]),/Unlock/);await applyDevelop(root,'a',{reset:true});assert.equal(developOf(findDevelopClip((await readProjectFilm(root)).value,'a')),null);assert.ok(!(await readFile(join(root,'film.html'),'utf8')).includes('data-develop'));}finally{await rm(root,{recursive:true,force:true});}});
test('AI API preserves protected human settings unless an explicit force was requested',async()=>{const root=await mkdtemp(join(tmpdir(),'develop-mixed-'));try{await writeFile(join(root,'film.html'),'<section><video id="a" src="a.mp4#t=0,1"></video></section>');await applyDevelop(root,'a',{settings:{exposure:.4,manualLocks:['exposure']}});await applyDevelop(root,'a',{settings:{exposure:1,shadows:20}});let c=findDevelopClip((await readProjectFilm(root)).value,'a');assert.equal(developOf(c).exposure,.4);assert.equal(developOf(c).shadows,20);assert.deepEqual(developOf(c).manualLocks,['exposure']);await applyDevelop(root,'a',{settings:{exposure:1},force:true});c=findDevelopClip((await readProjectFilm(root)).value,'a');assert.equal(developOf(c).exposure,1);}finally{await rm(root,{recursive:true,force:true});}});


const opticsFixture={blackMist:{enabled:true,amount:22,radius:18,threshold:65},glow:{enabled:true,amount:31,radius:44,threshold:72},whiteMist:{enabled:false,amount:12,radius:28,threshold:68}};
async function currentDevelop(root){return developOf(findDevelopClip((await readProjectFilm(root)).value,'a'));}
test('API partial optics patches keep sibling effects and inner fields while whole-group manual protection still applies',async()=>{
 const root=await mkdtemp(join(tmpdir(),'develop-optics-api-'));
 try{
  await writeFile(join(root,'film.html'),'<section><video id="a" src="one.mp4#t=3,8" speed="2" volume="0.3" style="filter: brightness(1.1)"></video></section><section><iframe id="hud" src="hud.html#t=0,5"></iframe></section>');
  await applyDevelop(root,'a',{settings:{optics:opticsFixture,exposure:.3}});
  await applyDevelop(root,'a',{settings:{optics:{glow:{amount:67}}}});
  let saved=await currentDevelop(root);assert.deepEqual(saved.optics,{...opticsFixture,glow:{...opticsFixture.glow,amount:67}});
  await applyDevelop(root,'a',{settings:{optics:{whiteMist:{amount:27},blackMist:{radius:24}}}});
  saved=await currentDevelop(root);assert.deepEqual(saved.optics.whiteMist,{...opticsFixture.whiteMist,amount:27},'an amount-only patch does not enable a disabled effect');assert.deepEqual(saved.optics.blackMist,{...opticsFixture.blackMist,radius:24});assert.deepEqual(saved.optics.glow,{...opticsFixture.glow,amount:67});
  await applyDevelop(root,'a',{settings:{manualLocks:['optics']}});const protectedOptics=(await currentDevelop(root)).optics;
  await applyDevelop(root,'a',{settings:{optics:{glow:{amount:99}},exposure:.6}});saved=await currentDevelop(root);assert.deepEqual(saved.optics,protectedOptics);assert.equal(saved.exposure,.6);assert.ok(saved.manualLocks.includes('optics'));
  await applyDevelop(root,'a',{settings:{optics:{glow:{amount:45}}},force:true});saved=await currentDevelop(root);assert.deepEqual(saved.optics,{...protectedOptics,glow:{...protectedOptics.glow,amount:45}});assert.ok(saved.manualLocks.includes('optics'));
  const clip=findDevelopClip((await readProjectFilm(root)).value,'a');assert.deepEqual(clip.time,[3,8]);assert.equal(clip.speed,2);assert.equal(clip.style,'filter: brightness(1.1)');
 }finally{await rm(root,{recursive:true,force:true});}
});
test('CLI delegates raw nested optics patches to the same merge and manual-lock path as the API',async()=>{
 const root=await mkdtemp(join(tmpdir(),'develop-optics-cli-'));
 try{
  await writeFile(join(root,'film.html'),'<section><video id="a" src="a.mp4#t=0,2"></video></section>');await applyDevelop(root,'a',{settings:{optics:opticsFixture}});
  const bin=fileURLToPath(new URL('bin/openfilm.mjs',import.meta.resolve('openfilm/package.json'))),apply=(patch,force=false)=>execFileSync(process.execPath,[bin,'develop','apply','--project',root,'--clip','a','--settings',JSON.stringify(patch),...(force?['--force']:[])],{cwd:root,encoding:'utf8'});
  apply({optics:{glow:{amount:61},whiteMist:{amount:25}}});let saved=await currentDevelop(root);assert.deepEqual(saved.optics,{...opticsFixture,glow:{...opticsFixture.glow,amount:61},whiteMist:{...opticsFixture.whiteMist,amount:25}});
  await applyDevelop(root,'a',{settings:{manualLocks:['optics']}});const protectedOptics=(await currentDevelop(root)).optics;apply({optics:{glow:{amount:99}}});assert.deepEqual((await currentDevelop(root)).optics,protectedOptics);
  apply({optics:{glow:{amount:45}}},true);saved=await currentDevelop(root);assert.deepEqual(saved.optics,{...protectedOptics,glow:{...protectedOptics.glow,amount:45}});assert.ok(saved.manualLocks.includes('optics'));
  const before=await readFile(join(root,'film.html'),'utf8');assert.throws(()=>apply([]),/settings object/);assert.equal(await readFile(join(root,'film.html'),'utf8'),before,'invalid CLI settings never rewrite the film');
 }finally{await rm(root,{recursive:true,force:true});}
});
