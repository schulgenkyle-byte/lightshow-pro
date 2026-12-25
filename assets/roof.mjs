// Estimate visible eaves from a front-facing photo. Work in pixel coordinates
// throughout; no prior outline, camera metadata or remote service is required.
const abs = Math.abs, min = Math.min, max = Math.max, round = Math.round;
const length = a => Math.hypot(a.x2-a.x1, a.y2-a.y1);
const at = (a,x) => a.y1 + (x-a.x1)*a.s;
function segment(x1, x2, s, b, strength, fill) {
  return {x1, x2, y1:s*x1+b, y2:s*x2+b, s, strength, fill};
}
function candidates({data, width:w, height:h}) {
  const n=w*h, src=new Float32Array(n), gray=new Float32Array(n);
  const mag=new Float32Array(n), tilt=new Float32Array(n);
  const limit=Math.min(h-3,round(.79*h));
  for(let i=0;i<n;i++) src[i]=.28*data[i*4]+.56*data[i*4+1]+.16*data[i*4+2];
  for(let i=w+1;i<n-w-1;i++){
    gray[i]=(4*src[i]+2*(src[i-1]+src[i+1]+src[i-w]+src[i+w])+src[i-w-1]+src[i-w+1]+src[i+w-1]+src[i+w+1])/16;
  }
  // Vote near each gradient's normal only. Centre the x coordinate so rounding
  // a slope to the nearest half-degree does not fragment a long fascia.
  const step=Math.PI/360, last=123, nAngles=last*2+1, bins=Math.ceil((h+w)*.5)+8;
  const acc=new Float32Array(nAngles*bins), ctab=[], stab=[];
  for(let k=0;k<nAngles;k++){
    ctab[k]=Math.cos((k-last)*step); stab[k]=Math.sin((k-last)*step);
  }
  let votes=0;
  for(let y=2;y<=limit;y++) for(let x=2;x<w-2;x++){
    const i=y*w+x;
    const gx=gray[i+1]-gray[i-1],gy=gray[i+w]-gray[i-w];
    const m=Math.sqrt(gx*gx+gy*gy);
    if(m<8 || abs(gy)<.31*m) continue;
    votes++;
    const a=Math.atan(-gx/gy);
    mag[i]=m; tilt[i]=a;
    const lo=max(0,round(a/step)+last-15), hi=min(nAngles-1,round(a/step)+last+15);
    const score=min(1,Math.sqrt(m/58));
    for(let k=lo;k<=hi;k++){
      const rho=round(((y-h/2)*ctab[k]-(x-w/2)*stab[k])*.5+bins*.5);
      acc[k*bins+rho]+=score;
    }
  }
  // Dense noise can produce coincidental lines at nearly every angle.
  if(votes>.64*w*limit)return {unique:[],gray};
  const peaks=[];
  for(let k=2;k<nAngles-2;k++){
    for(let j=2;j<bins-2;j++){
      const i=k*bins+j, v=acc[i];
      if(v<w*.055 || v<=acc[i-1] || v<acc[i+1])continue;
      if(v<acc[i-bins]||v<=acc[i+bins]||v<acc[i-2*bins]||v<acc[i+2*bins])continue;
      peaks.push({k,j,v});
    }
  }
  const result=[];
  // Splitting the votes back into contiguous segments prevents wires, foliage
  // and disconnected window frames from becoming one long string of lights.
  function supports(s,b,radius) {
    const a=Math.atan(s), cos=Math.cos(a), width=radius/cos, items=[];
    for(let x=2;x<w-2;x++){
      const pred=s*x+b;
      let best=0, picked=0;
      for(let y=max(2,Math.ceil(pred-width));y<=min(limit,Math.floor(pred+width));y++){
        const i=y*w+x;
        if(!mag[i]||abs(tilt[i]-a)>.160)continue;
        const m=mag[i]/(1+abs(pred-y)*.31*cos);
        if(m>best){best=m;picked=y}
      }
      if(best)items.push([x,picked,mag[w*picked+x]]);
    }
    return items;
  }
  for(const {k,j} of peaks.sort((a,b)=>b.v-a.v).slice(0,425)){
    const s=stab[k]/ctab[k], b=h/2+(2*j-bins)/ctab[k]-s*w/2;
    const pts=supports(s,b,1.65);
    let start=0;
    for(let end=1;end<=pts.length;end++){
      if(end<pts.length&&pts[end][0]-pts[end-1][0]<=max(4,w*.010*ctab[k]))continue;
      const x0=pts[start][0], x1=pts[end-1][0], num=end-start;
      const first=start;start=end;
      if(x1-x0<w*.043 || num<(x1-x0)*.62) continue;
      let sx=0,sy=0,xx=0,xy=0,total=0;
      for(let t=first;t<end;t++){
        const [x,y,m]=pts[t], weight=Math.sqrt(min(m,100));
        sx+=x*weight;sy+=y*weight;xx+=x*x*weight;xy+=x*y*weight;total+=weight;
      }
      const slope=(xy*total-sx*sy)/(xx*total-sx*sx);
      const intercept=(sy-sx*slope)/total;
      const seg=segment(x0,x1,slope,intercept,(total/num)**2,num/(x1-x0+1));
      if(seg.strength<11 || seg.fill<.54 || length(seg)<w*.052)continue;
      let dev=0;
      for(let t=first;t<end;t++)dev+=abs(at(seg,pts[t][0])-pts[t][1]);
      dev=dev/num/Math.hypot(1,slope);
      seg.quality=Math.sqrt(min(seg.strength,98)/80)*seg.fill/(1+dev*.4);
      seg.score=length(seg)*(.3+seg.quality);
      result.push(seg);
    }
  }
  const unique=[];
  for(const a of result.sort((a,b)=>b.score-a.score)){
    if(unique.some(b=>{
      const left=max(a.x1,b.x1),right=min(a.x2,b.x2);
      if(right-left<.43*min(a.x2-a.x1,b.x2-b.x1))return false;
      const gap=max(abs(at(a,left)-at(b,left)),abs(at(a,right)-at(b,right)));
      return gap<w*.013*Math.hypot(1,a.s);
    }))continue;
    unique.push(a);
  }
  return {unique,gray};
}
function gables(segments,w,h) {
  const a=segments.filter(l=>abs(l.s)>.30&&l.quality>.295);
  const proposals=[];
  for(const l of a) for(const r of a){
    if (l.s>=0 || r.s<=0 || r.x1<l.x1 || r.x2<l.x2)continue;
    if(abs(l.x2-r.x1)>.030*w||abs(l.y2-r.y1)>.030*w)continue;
    const x=(at(r,0)-at(l,0))/(l.s-r.s), y=at(l,x);
    const span=r.x2-l.x1, ratio=-l.s/r.s;
    if(ratio>2.2||ratio<.45||span<w*.098||y<h*.006||y>h*.55 || x<l.x1+w*.032||x>r.x2-w*.032)continue;
    if(max(l.y1,r.y2)>h*.735 || max(l.y1,r.y2)-y<.028*w)continue;
    const quality=Math.sqrt(l.quality*r.quality);
    proposals.push({x,y,l,r,span,score:Math.sqrt(l.score*r.score)*quality**.4*(1-abs(Math.log(ratio))*.42)});
  }
  const peaks=[];
  for(const p of proposals.sort((a,b)=>b.score-a.score)){
    if(peaks.some(q=>abs(p.x-q.x)<.26*max(p.span,q.span)&&abs(p.y-q.y)<.15*w))continue;
    if(p.score<12)continue;
    if(peaks.some(q=>p.y>q.y+min(h*.33,w*.22)&&(p.x<w*.18||p.x>w*.82)))continue;
    peaks.push(p);
  }
  return peaks.slice(0,6);
}
function horizontals(lines,w,h,gray) {
  const horiz=[];
  for(const l of lines) {
    const span=l.x2-l.x1,mid=(l.y1+l.y2)*.5;
    if(abs(l.s)>.127||span<w*.085||l.quality<.245||mid>h*.655||mid<h*.09)continue;
    // An eave has vertical architectural edges below it. Counting repeated
    // directional gradients distinguishes it from fences and driveway seams.
    let columns=0, count=0, edge=0, contrast=0;
    for(let x=l.x1;x<=l.x2;x+=3) {
      const y=round(at(l,x));
      let v=0,vy=0;
      for(let k=4;k<min(w*.115,h-y-3);k+=2) {
        const i=(y+k)*w+x;
        const gx=abs(gray[i+1]-gray[i-1]),gy=abs(gray[i+w]-gray[i-w]);
        if(gx>gy*2&&gx>14)v++;
        vy++;
      }
      if (v>vy*.19) columns++;
      const center=y*w+x,diff=gray[center+2*w]-gray[center-2*w];
      edge+=Math.sign(diff);contrast+=min(1,abs(diff)/50);
      count++;
    }
    const wall=min(1,columns/count*6);
    const strength=.3+.4*abs(edge/count)+.3*contrast/count;
    const level=Math.exp(-abs(l.s)*13);
    const loc=Math.exp(-1.8*abs(mid/h-.39));
    const center=Math.exp(-.8*abs(.5-(l.x1+l.x2)/(2*w)));
    const value=l.score*(.18+.82*wall)*strength*level*loc*center;
    horiz.push({...l,value,wall,mid});
  }
  return horiz.sort((a,b)=>b.value-a.value);
}
export function detectRoof(img){
  const {width:w,height:h}=img;
  if(w<60 || h<50 || img.data.length<4*w*h)return {lines:[],confidence:0};
  const {unique,gray}=candidates(img);
  const peaks=gables(unique,w,h), hs=horizontals(unique,w,h,gray);
  const output=[];
  const put=(x,y,x2,y2)=>output.push([x,y,x2,y2].map(v=>Math.round(v*10)/10));
  for(const {l,r,x,y} of peaks) {
    put(l.x1,l.y1,x,y);put(x,y,r.x2,r.y2);
  }
  const main=hs[0];
  // Prefer gutters that meet a rake over nearby parallel shingle seams.
  if(peaks.length){
    for(const l of hs){
      let distance=w;
      for(const p of peaks)for(const [x,y] of [[p.l.x1,p.l.y1],[p.r.x2,p.r.y2]]){
        const dx=max(0,x-l.x2,l.x1-x);
        distance=min(distance,abs(y-at(l,x))+.28*dx);
      }
      l.distance=distance;
      l.rank=l.value/(1+distance/(.012*w));
    }
    hs.sort((a,b)=>b.rank-a.rank);
  }
  let confidence=peaks.length?min(.98,.42+peaks.reduce((n,p)=>n+p.score,0)/230):0;
  const eaves=[];
  if(main)for(const l of hs){
    if(peaks.length) {
      if(l.distance>.026*w)continue;
      if(l.value<6 || l.x2-l.x1<w*.10)continue;
    }else{
      if(l.value<max(9,.18*main.value)||abs(main.mid-l.mid)>.06*w||l.x2-l.x1<w*.135)continue;
    }
    let gaps=[[l.x1,l.x2]];
    for(const [lo,hi] of [...peaks.filter(p=>l.mid>=p.y-w*.01&&l.mid<=max(p.l.y1,p.r.y2)+.032*w).map(p=>[p.l.x1,p.r.x2]),...eaves]){
      gaps=gaps.flatMap(([a,b])=>[[a,min(b,lo)],[max(a,hi),b]].filter(([x,y])=>y-x>w*.052));
    }
    for(const [a,b] of gaps){
      put(a,at(l,a),b,at(l,b));eaves.push([a,b]);
    }
  }
  if(!peaks.length && main && output.length){
    confidence=min(.87,.22+main.value/250);
    if(eaves.reduce((n,[a,b])=>n+b-a,0)<w*.29 || main.value<20)confidence=0;
  }
  return {lines:confidence>0?output:[],confidence};
}
