import { FilesetResolver, FaceLandmarker, PoseLandmarker } from './vision/vision_bundle.mjs';
import { Renderer } from './vendor/renderer.js';
import { MaskPainter } from './vendor/mask.js';
import { computeFace } from './vendor/face.js';
import { buildWarps, faceUniforms, blurScaleFor } from './vendor/warp.js';
import { stabilizeTrack } from './tracking.mjs';
import { bodyWarps } from './body.mjs';
import { sampledCoverage } from './diagnostics.mjs';

const video = document.createElement('video');
video.muted = true; video.preload = 'auto'; video.playsInline = true;
document.body.append(video);
const canvas = document.createElement('canvas'); document.body.append(canvas);
const subject = document.createElement('canvas');
let faceModel, poseModel, renderer, painter, config, fps, inspectOnly=false;
const frames = [];
let faces, poses, bodyPresence, legPresence;

async function model(Class, files, path, extra) {
  const options = { baseOptions: { modelAssetPath: new URL(path, import.meta.url).href, delegate: 'GPU' },
    runningMode: 'VIDEO', ...extra };
  try { return await Class.createFromOptions(files, options); }
  catch { return Class.createFromOptions(files, { ...options, baseOptions: { ...options.baseOptions, delegate: 'CPU' } }); }
}
window.portraitReady = async (options, rate, inspect = false) => {
  config = options; fps = rate; inspectOnly=inspect;
  const files = await FilesetResolver.forVisionTasks(new URL('./vision/wasm', import.meta.url).href);
  if (inspectOnly || config.smooth || config.whiten || config.brighten || config.glow || config.faceSlim) {
    faceModel = await model(FaceLandmarker, files, './models/face_landmarker.task', { numFaces: 1,
      minFaceDetectionConfidence: 0.5, minFacePresenceConfidence: 0.5, minTrackingConfidence: 0.5 });
  }
  if (inspectOnly || config.bodySlim || config.legs) {
    poseModel = await model(PoseLandmarker, files, './models/pose_landmarker_lite.task', { numPoses: 1, outputSegmentationMasks: !!(inspectOnly||config.bodySlim||config.legs),
      minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5 });
  }
  await new Promise((ok, fail) => {
    const timer = setTimeout(() => fail(new Error('Video decode timed out')), 30000);
    video.onloadeddata = () => { clearTimeout(timer); ok(); };
    video.onerror = () => { clearTimeout(timer); fail(new Error('Cannot decode the prepared video')); };
    video.src = new URL('./media.mp4', import.meta.url).href;
  });
  if(!inspectOnly){renderer = new Renderer(canvas); renderer.resize(video.videoWidth, video.videoHeight);
  painter = new MaskPainter(512); painter.setAspect(video.videoWidth / video.videoHeight);}
  return { width: video.videoWidth, height: video.videoHeight, duration: video.duration };
};

async function seek(index) {
  const time = Math.min(index / fps + 0.001, video.duration - 0.001);
  if (Math.abs(video.currentTime - time) > 0.00001) await new Promise((ok, fail) => {
    const timer = setTimeout(() => fail(new Error(`Cannot seek frame ${index}`)), 15000);
    video.onseeked = () => { clearTimeout(timer); ok(); };
    video.currentTime = time;
  });
}
window.portraitAnalyze = async (index, sourceIndex=index) => {
  await seek(sourceIndex);
  const stamp = sourceIndex / fps * 1000 + 1;
  let points = faceModel?.detectForVideo(video, stamp).faceLandmarks?.[0],faceMode=points?.length>=478?'global':null,roiAttempted=false,headWidthPx=0;
  let facePoints = points?.length >= 478 ? points.flatMap((p) => [p.x,p.y]) : null;
  const poseResult = poseModel?.detectForVideo(video, stamp);
  const pose = poseResult?.landmarks?.[0];

  const segmentation = poseResult?.segmentationMasks?.[0];
  if (segmentation) {
    subject.width = segmentation.width; subject.height = segmentation.height;
    const data = segmentation.getAsFloat32Array(), rgba = new Uint8ClampedArray(data.length * 4);
    for (let i=0;i<data.length;i++) { rgba[i*4]=rgba[i*4+1]=rgba[i*4+2]=Math.round(data[i]*255); rgba[i*4+3]=255; }
    subject.getContext('2d').putImageData(new ImageData(rgba,subject.width,subject.height),0,0);
  }
  for (const mask of poseResult?.segmentationMasks ?? []) mask.close();
  frames[index] = { frame:sourceIndex,faceMode,roiAttempted,headWidthPx,poseDetected:!!pose?.length, face: facePoints, pose: segmentation && pose?.length >= 33 ? pose : null,
    mask: segmentation ? subject.toDataURL('image/png') : null };
};
window.portraitInspection = (start=0) => {
 const aspect=video.videoWidth/video.videoHeight;
 const observations=frames.map(record=>{
  const face=computeFace(record.face,aspect);let faceWidthPx=0,faceHeightPx=0;
  if(record.face){const xs=record.face.filter((_,i)=>i%2===0),ys=record.face.filter((_,i)=>i%2===1);faceWidthPx=Math.round((Math.max(...xs)-Math.min(...xs))*video.videoWidth);faceHeightPx=Math.round((Math.max(...ys)-Math.min(...ys))*video.videoHeight);}
  return {frame:record.frame,face:!!face,faceMode:record.faceMode,roiAttempted:record.roiAttempted,headWidthPx:record.headWidthPx,faceWidthPx,faceHeightPx,pose:record.poseDetected,body:bodyWarps(record.pose,aspect,{bodySlim:100,legs:0}).length>0,legs:bodyWarps(record.pose,aspect,{bodySlim:0,legs:100}).length>0};
 });
 return sampledCoverage(observations,{fps,width:video.videoWidth,height:video.videoHeight,duration:video.duration,start,config,evaluated:{face:!!faceModel,body:!!poseModel,legs:!!poseModel}});
};
window.portraitStabilize = () => {
  faces = stabilizeTrack(frames.map(f=>f.face),fps);
  poses = stabilizeTrack(frames.map(f=>f.pose ? f.pose.flatMap(p=>[p.x,p.y]) : null),fps,{maxGap:0});
  const aspect=video.videoWidth/video.videoHeight;
  bodyPresence=stabilizeTrack(frames.map(f=>bodyWarps(f.pose,aspect,{bodySlim:100,legs:0}).length?[0,0]:null),fps,{maxGap:0});
  legPresence=stabilizeTrack(frames.map(f=>bodyWarps(f.pose,aspect,{bodySlim:0,legs:100}).length?[0,0]:null),fps,{maxGap:0});
  return { faceObserved: faces.observed, faceGapsFilled: faces.filled, faceSegments: faces.segments,
    poseObserved: poses.observed, poseSegments: poses.segments, bodyEligible: bodyPresence.observed, legsEligible: legPresence.observed };
};
window.portraitFrame = async (index) => {
  await seek(index);
  const record=frames[index], facePoints=faces.points[index];
  const flat=poses.points[index];
  const trackedPose=record.pose && flat ? record.pose.map((p,i)=>({...p,x:flat[i*2],y:flat[i*2+1]})) : null;
  if(record.mask){
    const image=new Image();image.src=record.mask;await image.decode();
    subject.width=image.width;subject.height=image.height;subject.getContext('2d').drawImage(image,0,0);
  } else { subject.width=1;subject.height=1; }
  renderer.uploadSubject(subject);
  const aspect = video.videoWidth / video.videoHeight;
  const face = computeFace(facePoints, aspect);
  const body = bodyWarps(trackedPose, aspect, { bodySlim: config.bodySlim * Math.min(poses.weights[index],bodyPresence.weights[index]), legs: 0 });
  const legs = bodyWarps(trackedPose, aspect, { bodySlim: 0, legs: config.legs * Math.min(poses.weights[index],legPresence.weights[index]) });
  const params = { smooth: config.smooth / 100, texture: config.texture / 100, even: config.smooth / 300,
    whiten: config.whiten / 100, skinBright: config.brighten / 100, sharpen: 0,
    bright: 0, warmth: 0, vibrance: 0, contrast: 0, glow: config.glow / 100, vignette: 0, grain: 0,
    slim: config.faceSlim / 100 * 0.65 * faces.weights[index], chin: 0, eyes: 0, nose: 0, lips: 0,
    eyeBright: 0, underEye: 0, lipColor: [0,0,0], lipAmount: 0, blushColor: [0,0,0], blushAmount: 0 };
  renderer.uploadSource(video, video.videoWidth, video.videoHeight);
  renderer.uploadMask(painter.paint(facePoints));
  renderer.render({ params, warps: [...buildWarps(face, params), ...body, ...legs], face: faceUniforms(face, face ? faces.weights[index] : 0),
    blurScale: blurScaleFor(face, video.videoHeight, 1), time: index / fps, mirror: 0, compare: -1, showMask: false });
  const error = renderer.glError(); if (error) throw new Error(`GPU error ${error}`);
  return { png: canvas.toDataURL('image/png').split(',')[1], face: Boolean(record.face && face), body: body.length > 0, legs: legs.length > 0 };
};
