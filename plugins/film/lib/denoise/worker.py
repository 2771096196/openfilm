"""Local FastDVDnet inference. Reviewed upstream model, five-frame context, halo tiles.
No network and no pickle code execution; weights_only=True. MIT upstream in vendor/.
"""
import argparse,json,sys,os,subprocess,signal,time,math
from pathlib import Path
sys.path.insert(0,str(Path(__file__).parent/'vendor'))
import numpy as np
import torch
import torch.nn.functional as F
from models import FastDVDnet

def model_at(weights,device):
    net=FastDVDnet().to(device)
    state=torch.load(weights,map_location='cpu',weights_only=True)
    net.load_state_dict({k.removeprefix('module.'):v for k,v in state.items()},strict=True)
    net.eval()
    return net

def infer(model,frames,sigma,device,tile=320):
    # A cut has no temporal relationship: replace far-away neighbors by the central frame.
    scale=255 if frames[2].dtype==np.uint8 else 65535 if frames[2].dtype==np.uint16 else 1
    frames=[f.astype(np.float32)/scale for f in frames]
    center=frames[2]
    frames=[center if np.mean(np.abs(f-center))>40/255 else f for f in frames]
    h,w,_=center.shape
    stack=torch.from_numpy(np.concatenate(frames,axis=2).transpose(2,0,1).copy()).float().unsqueeze(0)
    # Spatial halo is retained until after both temporal denoising stages.
    halo=64
    stack=F.pad(stack,(halo,halo,halo,halo),mode='reflect' if min(h,w)>halo else 'replicate')
    output=np.empty((h,w,3),np.float32)
    with torch.inference_mode():
      for y in range(0,h,tile):
       for x in range(0,w,tile):
        ch,cw=min(tile,h-y),min(tile,w-x)
        patch=stack[:,:,y:y+ch+2*halo,x:x+cw+2*halo]
        ph,pw=patch.shape[-2:];patch=F.pad(patch,(0,(-pw)%4,0,(-ph)%4),mode='replicate').to(device)
        noise=torch.full((1,1,*patch.shape[-2:]),sigma/255,device=device)
        out=model(patch,noise).clamp(0,1)[0,:,halo:halo+ch,halo:halo+cw].permute(1,2,0).cpu().numpy()
        output[y:y+ch,x:x+cw]=out
    return output

def main():
 p=argparse.ArgumentParser();p.add_argument('--job',required=True);a=p.parse_args();j=json.loads(Path(a.job).read_text())
 torch.set_num_threads(4)
 device='mps' if j['settings']['device']=='auto' and torch.backends.mps.is_available() else 'cpu'
 model=model_at(j['weights'],device)
 file=j['input'];start=j['start'];duration=j['duration'];fps=j['fps'];w=j['width'];h=j['height'];ff=j.get('ffmpeg','ffmpeg')
 high=j.get('bitDepth',8)>8;pix='rgb48le' if high else 'rgb24';dtype=np.dtype('<u2') if high else np.uint8;frame_bytes=w*h*3*(2 if high else 1);scale=65535 if high else 255
 dec=subprocess.Popen([ff,'-v','error','-ss',str(start),'-i',file,'-t',str(duration),'-map','0:v:0','-an','-vf',f'scale={w}:{h},setsar=1','-r',str(fps),'-pix_fmt',pix,'-f','rawvideo','pipe:1'],stdout=subprocess.PIPE,stderr=subprocess.PIPE)
 enc=subprocess.Popen([ff,'-v','error','-y','-f','rawvideo','-pix_fmt',pix,'-s',f'{w}x{h}','-framerate',str(fps),'-i','pipe:0','-ss',str(start),'-i',file,'-map','0:v:0','-map','1:a:0?','-vf','scale=out_color_matrix=bt709:out_range=tv,setsar=1','-c:v','libx265' if high else 'libx264','-preset','fast','-crf','16',*(['-tag:v','hvc1','-x265-params','log-level=error'] if high else []),'-pix_fmt','yuv420p10le' if high else 'yuv420p','-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-color_range','tv','-c:a','aac','-b:a','192k','-af','asetpts=PTS-STARTPTS','-t',str(duration),'-movflags','+faststart',j['output']],stdin=subprocess.PIPE,stderr=subprocess.PIPE)
 def abort(*_):raise InterruptedError('Cancelled')
 signal.signal(signal.SIGTERM,abort);signal.signal(signal.SIGINT,abort)
 frames={};read=0;eof=False;i=0;t0=time.monotonic()
 try:
  while True:
   while read<=i+2 and not eof:
    data=dec.stdout.read(frame_bytes)
    if not data:eof=True;break
    if len(data)!=frame_bytes:raise RuntimeError('Incomplete decoded video frame')
    frames[read]=np.frombuffer(data,dtype).reshape(h,w,3).copy();read+=1
   if i>=read:break
   context=[frames[max(0,min(read-1,i+k))] for k in [-2,-1,0,1,2]]
   result=infer(model,context,j['settings']['noise'],device)
   amount=j['settings']['strength']/100
   result=result*amount+(frames[i].astype(np.float32)/scale)*(1-amount)
   enc.stdin.write(np.clip(np.rint(result*scale),0,scale).astype(dtype).tobytes())
   i+=1
   for old in list(frames):
    if old<i-2:del frames[old]
   print(json.dumps({'phase':'infer','frame':i,'progress':min(.97,i/max(1,math.ceil(duration*fps))*.97),'device':device}),flush=True)
  enc.stdin.close();enc.wait();dec.wait()
  if enc.returncode or dec.returncode:raise RuntimeError((enc.stderr.read()+dec.stderr.read()).decode(errors='replace')[-3000:])
  if not i:raise RuntimeError('No decoded frames')
  print(json.dumps({'phase':'done','progress':1,'frames':i,'seconds':time.monotonic()-t0,'device':device,'model':'FastDVDnet clipped-noise','context':5,'tile':320,'halo':64,'bitDepth':10 if high else 8}),flush=True)
 finally:
  for child in [dec,enc]:
   if child.poll() is None:child.terminate()
  for child in [dec,enc]:
   try:child.wait(timeout=5)
   except subprocess.TimeoutExpired:child.kill();child.wait()
if __name__=='__main__':main()
