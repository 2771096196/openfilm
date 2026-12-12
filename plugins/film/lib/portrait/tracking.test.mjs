import test from 'node:test';import assert from 'node:assert/strict';
import {stabilizeTrack} from './tracking.mjs';
test('brief gaps interpolate between matching tracks; long absence has no stale face',()=>{
 const t=stabilizeTrack([[.1,.2],[.11,.2],null,[.13,.2],null,null,null,null,[.14,.2],[.15,.2]],12);
 assert.equal(t.filled,1);assert.ok(t.points[2]);assert.equal(t.points[5],null);
 assert.ok(t.weights[3]<1);assert.ok(t.weights[8]<1);
});
test('symmetric smoothing reduces jitter without delaying linear movement',()=>{
 const raw=Array.from({length:30},(_,i)=>[.2+i*.005+(i%2?.003:-.003),.4]);
 const t=stabilizeTrack(raw,30);let before=0,after=0;
 for(let i=4;i<26;i++){const expected=.2+i*.005;before+=Math.abs(raw[i][0]-expected);after+=Math.abs(t.points[i][0]-expected);}
 assert.ok(after<before*.4);assert.ok(t.weights.every(x=>x===1));
});
test('a jump between people is not interpolated; absent pose masks are never filled',()=>{
 const t=stabilizeTrack([[.1,.2],null,[.8,.2]],30);assert.equal(t.points[1],null);
 const p=stabilizeTrack([[.1,.2],null,[.11,.2]],30,{maxGap:0});assert.equal(p.points[1],null);
});
