import test from 'node:test';
import assert from 'node:assert/strict';
import { normalize } from '@openfilm/film/finishing/develop/settings';
import { addOpticsTool, developToolGroup, requestDevelopTool, takeDevelopTool } from './develop-tool.ts';

test('optical cards attach one manual effect at 25 while preserving other controls',()=>{
 const original=normalize({exposure:.4,manualLocks:['exposure']});
 for(const [id,key] of [['black-mist','blackMist'],['glow','glow'],['white-mist','whiteMist']]){
  const next=addOpticsTool(original,id);assert.equal(developToolGroup(id),'optics');
  assert.deepEqual(next.optics[key],{enabled:true,amount:25,radius:35,threshold:70});
  assert.equal(next.exposure,.4);assert.deepEqual(next.manualLocks,['exposure','optics']);
  assert.equal(original.optics[key].enabled,false);assert.equal(original.optics[key].amount,0);
  assert.deepEqual(addOpticsTool(next,id),next,'repeated cards do not stack or create new values');
 }
 assert.equal(addOpticsTool(original,'curves'),null);
});

test('re-adding preserves enabled zero and bypassed amounts, radius and threshold',()=>{
 const off=normalize({enabled:false,disabledGroups:['optics','curves'],optics:{blackMist:{enabled:false,amount:47,radius:61,threshold:83}}});
 const next=addOpticsTool(off,'black-mist');assert.equal(next.enabled,true);assert.deepEqual(next.disabledGroups,['curves']);
 assert.deepEqual(next.optics.blackMist,{enabled:true,amount:47,radius:61,threshold:83});
 const zero=normalize({optics:{glow:{enabled:true,amount:0,radius:54,threshold:89}},manualLocks:['optics']});
 assert.deepEqual(addOpticsTool(zero,'glow'),zero,'a deliberately enabled zero stays zero');
 assert.equal(addOpticsTool(normalize({optics:{glow:{enabled:false,amount:0}}}),'glow').optics.glow.amount,25,'off and zero is explicitly re-added');
});

test('drop focus maps optical card IDs to their stored group on the target only',()=>{
 requestDevelopTool('optical-target','white-mist');requestDevelopTool('mask-target','brush');
 assert.equal(takeDevelopTool('unrelated'),null);assert.equal(takeDevelopTool('optical-target'),'optics');
 assert.equal(takeDevelopTool('mask-target'),'masks');assert.equal(takeDevelopTool('optical-target'),null);
});
