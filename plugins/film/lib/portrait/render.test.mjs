import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { launch, serve } from '../host.mjs';

test('GPU neutral settings and missing face do not whiten or blur skin-coloured background', async () => {
  const site = await serve(fileURLToPath(new URL('.', import.meta.url)));
  const browser = await launch();
  try {
    const page = await browser.newPage(); await page.goto(site.url);
    const result = await page.evaluate(async (url) => {
      const { Renderer } = await import(url + 'vendor/renderer.js');
      const source = document.createElement('canvas'); source.width = 128; source.height = 128;
      const ctx = source.getContext('2d');
      ctx.fillStyle = '#c78e72'; ctx.fillRect(0,0,128,128);
      for(let x=0;x<128;x+=4) { ctx.fillStyle = x%8 ? '#cb967c':'#ae775e'; ctx.fillRect(x,0,2,128); }
      const original = ctx.getImageData(0,0,128,128).data;
      const mask = document.createElement('canvas'); mask.width=128;mask.height=128;
      const output = document.createElement('canvas'), r = new Renderer(output); r.resize(128,128);
      r.uploadSource(source,128,128);r.uploadMask(mask);
      const p = {smooth:0,texture:0.7,even:0,whiten:0,skinBright:0,sharpen:0,bright:0,warmth:0,vibrance:0,contrast:0,glow:0,vignette:0,grain:0,eyeBright:0,underEye:0,lipColor:[0,0,0],lipAmount:0,blushColor:[0,0,0],blushAmount:0};
      const face = {confidence:0,eyeL:[0,0,0,0],eyeR:[0,0,0,0],cheekL:[0,0,0,0],cheekR:[0,0,0,0]};
      const read = (params) => {
        r.render({params,face,warps:[],blurScale:2,time:0,mirror:0,compare:-1,showMask:false});
        const c=document.createElement('canvas');c.width=128;c.height=128;const dc=c.getContext('2d');dc.drawImage(output,0,0);
        const got=dc.getImageData(0,0,128,128).data;
        let max=0;for(let i=0;i<got.length;i++)max=Math.max(max,Math.abs(got[i]-original[i]));return max;
      };
      const neutral=read(p), noFace=read({...p,smooth:1,whiten:1,skinBright:1,glow:1,even:1});
      const subject=document.createElement('canvas');subject.width=128;subject.height=128;
      const sc=subject.getContext('2d');sc.fillStyle='white';sc.fillRect(40,0,48,128);r.uploadSubject(subject);
      r.render({params:p,face,warps:[{cx:.5,cy:.5,r:.42,dx:.08,dy:0,mode:2}],blurScale:2,time:0,mirror:0,compare:-1,showMask:false});
      const c=document.createElement('canvas');c.width=128;c.height=128;const dc=c.getContext('2d');dc.drawImage(output,0,0);
      const got=dc.getImageData(0,0,128,128).data;let background=0,subjectChange=0,extended=0;
      for(let i=0;i<got.length;i++){const x=Math.floor(i/4)%128;const delta=Math.abs(got[i]-original[i]);
        if(x<25||x>105)background=Math.max(background,delta);else subjectChange=Math.max(subjectChange,delta);
        if(x>=90&&x<=98)extended=Math.max(extended,delta);}
      return {neutral,noFace,background,subjectChange,extended};
    },site.url + '/');
    assert.ok(result.neutral <= 1, JSON.stringify(result));
    assert.ok(result.noFace <= 1, JSON.stringify(result));
    assert.ok(result.background <= 1, JSON.stringify(result));
    assert.ok(result.subjectChange > 2, JSON.stringify(result));
    assert.ok(result.extended > 2, 'A shaped silhouette can extend into the neighbouring background');
  } finally { await browser.close(); await site.close(); }
});
