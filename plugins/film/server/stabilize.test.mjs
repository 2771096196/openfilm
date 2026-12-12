import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';import {join} from 'node:path';import {tmpdir} from 'node:os';
import {readProjectFilm} from './film.mjs';import {applyStabilization,startStabilization,stabilizationRoutes} from './stabilize.mjs';
import {applyOps} from './ops.mjs';import {sourceKey,DEFAULTS} from '../lib/stabilize/settings.mjs';
test('server applies one clip and refuses stale results',async()=>{
 const root=await mkdtemp(join(tmpdir(),'film-stabilize-'));
 try{
 await writeFile(join(root,'film.html'),'<!doctype html><html><body><section><video id="x" src="a.mp4#t=2,5" at="3" speed="0.5"></video><video id="other" src="b.mp4#t=0,2" at="12"></video></section></body></html>');
 const before=await readProjectFilm(root),c=before.value.tracks[0].clips[0],other=structuredClone(before.value.tracks[0].clips[1]);
 const result={sourceKey:sourceKey(c),original:'a.mp4',src:'assets/stabilized/result.mp4',start:2,end:5,settings:DEFAULTS,summary:{}};
 await applyStabilization(root,'x',{result});const after=await readProjectFilm(root);assert.deepEqual(after.value.tracks[0].clips[1],other);assert.equal(after.value.tracks[0].clips[0].at,3);assert.equal(after.value.tracks[0].clips[0].speed,.5);
 await assert.rejects(applyStabilization(root,'x',{result}),/changed/);
 await applyStabilization(root,'x',{mode:'reset'});assert.equal((await readProjectFilm(root)).value.tracks[0].clips[0].src,'a.mp4');
 }finally{await rm(root,{recursive:true,force:true});}
});
test('normal inspector edit pipeline keeps locked tracks protected',()=>{
 const value={stage:{w:1920,h:1080},tracks:[{locked:true,clips:[{id:'x',src:'a.mp4',time:[0,2]}]}]};
 assert.throws(()=>applyOps(value,[{op:'props',edits:[{clip:'x',prop:'stabilize',value:{mode:'reset'}}]}]),/Unlock/);
});
test('stale requests are refused and queued cancellation never applies',async()=>{
 const root=await mkdtemp(join(tmpdir(),'film-stabilize-cancel-'));
 try{const html='<section><video id="x" src="missing.mp4#t=0,1"></video></section>';await writeFile(join(root,'film.html'),html);
  await assert.rejects(startStabilization(root,'x',DEFAULTS,'stale'),/changed/);
  const job=await startStabilization(root,'x',DEFAULTS);let response;
  await stabilizationRoutes({method:'DELETE'},{writeHead(){},end(s){response=JSON.parse(s);}},root,`stabilize/${job.id}`);
  assert.equal(response.status,'cancelled');assert.equal(response.result,undefined);assert.equal(await readFile(join(root,'film.html'),'utf8'),html);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('stabilization reuses only identical normalized source/settings and validates before reuse',async()=>{
 const root=await mkdtemp(join(tmpdir(),'stabilize-reuse-'));let release;const gate=new Promise(resolve=>{release=resolve;}),calls=[],ids=[];let active=0,maxActive=0;
 const processor=async(_root,clip,config)=>{active++;maxActive=Math.max(maxActive,active);calls.push({clip,config});try{if(calls.length===1)await gate;return{sourceKey:sourceKey(clip),settings:config,seenTime:clip.time};}finally{active--;}};
 const action=async(id,method='GET')=>{let result;await stabilizationRoutes({method},{writeHead(){},end(body){result=JSON.parse(body);}},root,`stabilize/${id}`);return result;};
 try{
  const initial='<section><video id="a" src="a.mp4#t=0,2"></video></section>';await writeFile(join(root,'film.html'),initial);
  const original=(await readProjectFilm(root)).value.tracks[0].clips[0];
  const first=await startStabilization(root,'a',{strength:45},undefined,{processor});ids.push(first.id);
  const duplicate=await startStabilization(root,'a',{...DEFAULTS},undefined,{processor});assert.equal(duplicate.id,first.id);
  await assert.rejects(startStabilization(root,'a',{motion:'invalid'},undefined,{processor}),e=>e.status===400,'invalid settings do not receive an unrelated existing job');
  const changed=await startStabilization(root,'a',{motion:'translate',strength:60},undefined,{processor});ids.push(changed.id);assert.notEqual(changed.id,first.id);
  const edited='<section><video id="a" src="a.mp4#t=0.5,2"></video></section>';await writeFile(join(root,'film.html'),edited);
  await assert.rejects(startStabilization(root,'a',DEFAULTS,sourceKey(original),{processor}),/changed/);
  const newSource=await startStabilization(root,'a',DEFAULTS,undefined,{processor});ids.push(newSource.id);assert.notEqual(newSource.id,first.id);
  const newDuplicate=await startStabilization(root,'a',{},undefined,{processor});assert.equal(newDuplicate.id,newSource.id);
  assert.equal(calls.length,1);release();
  for(let tick=0;tick<100&&!(await action(newSource.id)).result;tick++)await new Promise(resolve=>setImmediate(resolve));
  assert.equal((await action(first.id)).result.settings.motion,'rigid');assert.equal((await action(changed.id)).result.settings.motion,'translate');assert.equal((await action(changed.id)).result.settings.strength,60);assert.deepEqual((await action(newSource.id)).result.seenTime,[.5,2]);
  assert.equal(calls.length,3);assert.equal(maxActive,1);assert.equal(await readFile(join(root,'film.html'),'utf8'),edited);
 }finally{release();await Promise.all(ids.map(id=>action(id,'DELETE').catch(()=>{})));await rm(root,{recursive:true,force:true});}
});
