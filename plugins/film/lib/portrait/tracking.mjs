/** Offline, symmetric smoothing: removes detection jitter without a causal filter's motion lag. */
export function stabilizeTrack(input, fps, { maxGap = Math.min(3, Math.round(fps * 0.12)), jump = 0.16 } = {}) {
  const points = input.map((v) => v ? Array.from(v) : null);
  const center = (v) => {
    let x=0,y=0;for(let i=0;i<v.length;i+=2){x+=v[i];y+=v[i+1];}return [x/(v.length/2),y/(v.length/2)];
  };
  const distance = (a,b) => {const p=center(a),q=center(b);return Math.hypot(p[0]-q[0],p[1]-q[1]);};
  let filled = 0;
  for (let i=1;i<points.length-1;i++) {
    if (points[i] || !points[i-1]) continue;
    let end=i;while(end<points.length&&!points[end])end++;
    const a=points[i-1],b=points[end];
    if(b && end-i<=maxGap && a.length===b.length && distance(a,b)<jump) {
      for(let k=i;k<end;k++){const t=(k-i+1)/(end-i+1);points[k]=a.map((v,j)=>v+(b[j]-v)*t);filled++;}
    }
    i=end-1;
  }
  const output=points.map(()=>null),weights=points.map(()=>0);
  const radius=Math.max(1,Math.min(4,Math.round(fps*0.07))),fade=Math.max(2,Math.ceil(fps*0.16));
  let segments=0;
  for(let start=0;start<points.length;start++){
    if(!points[start])continue;
    let end=start+1;
    while(end<points.length&&points[end]&&points[end].length===points[start].length&&distance(points[end-1],points[end])<=jump)end++;
    segments++;
    for(let i=start;i<end;i++){
      const sum=new Array(points[i].length).fill(0);let total=0;
      // At boundaries keep the measured location; an asymmetric window would add motion lag.
      const r=Math.min(radius,i-start,end-i-1);
      for(let k=i-r;k<=i+r;k++){const w=radius+1-Math.abs(k-i);total+=w;for(let p=0;p<sum.length;p++)sum[p]+=points[k][p]*w;}
      output[i]=sum.map(v=>v/total);
      const before=start===0?1:Math.min(1,(i-start+1)/fade);
      const after=end===points.length?1:Math.min(1,(end-i)/fade);
      weights[i]=Math.min(before,after);
    }
    start=end-1;
  }
  return {points:output,weights,filled,segments,observed:input.filter(Boolean).length};
}
