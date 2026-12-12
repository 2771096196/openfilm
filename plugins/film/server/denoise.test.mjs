import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {startDenoise,denoiseRoutes} from './denoise.mjs';
import {DEFAULTS,sourceKey} from '../lib/denoise/settings.mjs';
import {readProjectFilm} from './film.mjs';

test('denoise reuses identical normalized requests while queuing changed settings and sources separately',async()=>{
 const root=await mkdtemp(join(tmpdir(),'denoise-reuse-'));let release;const gate=new Promise(resolve=>{release=resolve;}),calls=[],ids=[];let active=0,maxActive=0;
 const processor=async(_root,clip,config)=>{active++;maxActive=Math.max(maxActive,active);calls.push({clip,config});try{if(calls.length===1)await gate;return{sourceKey:sourceKey(clip),settings:config,seenSrc:clip.src};}finally{active--;}};
 const action=async(id,method='GET')=>{let value;await denoiseRoutes({method},{writeHead(){},end(body){value=JSON.parse(body);}},root,`denoise/${id}`);return value;};
 try{
  const initial='<section><video id="a" src="one.mp4#t=0,1"></video></section>';await writeFile(join(root,'film.html'),initial);
  const original=(await readProjectFilm(root)).value.tracks[0].clips[0];
  const first=await startDenoise(root,'a',{noise:10},undefined,{processor});ids.push(first.id);
  const duplicate=await startDenoise(root,'a',{...DEFAULTS},undefined,{processor});assert.equal(duplicate.id,first.id,'omitted defaults normalize to the running job');
  await assert.rejects(startDenoise(root,'a',{noise:99},undefined,{processor}),e=>e.status===400,'invalid values are rejected before task reuse');
  const changed=await startDenoise(root,'a',{noise:20},undefined,{processor});ids.push(changed.id);assert.notEqual(changed.id,first.id);
  const edited='<section><video id="a" src="two.mp4#t=0.2,1"></video></section>';await writeFile(join(root,'film.html'),edited);
  await assert.rejects(startDenoise(root,'a',DEFAULTS,sourceKey(original),{processor}),/changed/,'a stale expected source is never hidden by a prior job');
  const sourceChanged=await startDenoise(root,'a',DEFAULTS,undefined,{processor});ids.push(sourceChanged.id);assert.notEqual(sourceChanged.id,first.id);
  const newDuplicate=await startDenoise(root,'a',{},undefined,{processor});assert.equal(newDuplicate.id,sourceChanged.id);
  assert.equal(calls.length,1,'changed requests wait in the single worker queue');release();
  for(let tick=0;tick<100&&!(await action(sourceChanged.id)).result;tick++)await new Promise(resolve=>setImmediate(resolve));
  assert.equal((await action(first.id)).result.settings.noise,10);assert.equal((await action(changed.id)).result.settings.noise,20);assert.equal((await action(sourceChanged.id)).result.seenSrc,'two.mp4');
  assert.equal(calls.length,3);assert.equal(maxActive,1);assert.equal(await readFile(join(root,'film.html'),'utf8'),edited,'processing jobs never apply automatically');
 }finally{release();await Promise.all(ids.map(id=>action(id,'DELETE').catch(()=>{})));await rm(root,{recursive:true,force:true});}
});
