import test from 'node:test';
import assert from 'node:assert/strict';
import { bodyWarps } from './body.mjs';
test('missing/occluded poses and zero settings never distort the picture', () => {
  assert.deepEqual(bodyWarps(null, 1, { bodySlim: 100, legs: 100 }), []);
  const p = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.1 }));
  assert.deepEqual(bodyWarps(p, 1, { bodySlim: 100, legs: 100 }), []);
});
test('torso narrows toward its center, leg handles lengthen down, displacement stays bounded', () => {
  const p = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 }));
  for (const [i,x,y] of [[11,.35,.2],[12,.65,.2],[23,.4,.5],[24,.6,.5],[25,.4,.68],[26,.6,.68],[27,.4,.86],[28,.6,.86]]) p[i] = { x,y,visibility: 1 };
  const w = bodyWarps(p, 1, { bodySlim: 100, legs: 100 });
  assert.equal(w.length, 10); assert.ok(w[0].dx > 0 && w[1].dx < 0);
  assert.ok(w.slice(6).every((a) => a.dy > 0));
  assert.ok(w.every((a) => Math.hypot(a.dx,a.dy) <= a.r*.2+1e-9));
  assert.deepEqual(bodyWarps(p, 1, { bodySlim: 0, legs: 0 }), []);
});
