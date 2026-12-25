import {detectRoof} from './roof.mjs';
import {detectOpenings} from './openings.mjs';

const {min,max,abs,round,floor}=Math;
const quantile=(values,q)=>values.slice().sort((a,b)=>a-b)[floor((values.length-1)*q)];
const clamp=(v,lo,hi)=>max(lo,min(v,hi));
function simplify(points,epsilon){
  const [x,y]=points[0], [u,v]=points[points.length-1],len=Math.hypot(u-x,v-y)||1;
  let error=epsilon,cut;
  for(let i=1;i<points.length-1;i++){
    const [a,b]=points[i], d=abs((a-x)*(v-y)-(b-y)*(u-x))/len;
    if(d>error){cut=i;error=d}
  }
  if(!cut)return [points[0],points[points.length-1]];
  return [...simplify(points.slice(0,cut+1),epsilon).slice(0,-1),...simplify(points.slice(cut),epsilon)];
}

// Keep the largest contiguous building. Allow windows, doors and columns to
// join sections, but don't use a standalone wall as evidence for a house.
function building({labels,width:w,height:h}){
  const seen=new Uint8Array(w*h),pending=new Int32Array(w*h);
  let best=0,body=[];
  for(let i=0;i<seen.length;i++){
    if(seen[i]||![2,26].includes(labels[i]))continue;
    let n=1,score=0;
    seen[i]=1;pending[0]=i;
    for(let j=0;j<n;j++){
      const k=pending[j], x=k%w;
      if(labels[k]===26||labels[k]===2)score+=1-Math.abs(x/w-.5);
      for(let a of [x?k-1:-1,x<w-1?k+1:-1,k-w,k+w]){
        if(a>=0&&a<w*h&&!seen[a]&&[2,26,9,15,43].includes(labels[a])){
          pending[n++]=a;seen[a]=1;
        }
      }
    }
    if(score>best){best=score;body=pending.slice(0,n)}
  }
  if(best<w*h*.046)return null;
  const top=Array(w).fill(h),bottom=Array(w).fill(0),counts=Array(w).fill(0);
  for(const i of body){
    const x=i%w,y=floor(i/w);counts[x]++;top[x]=min(top[x],y);bottom[x]=max(bottom[x],y+1);
  }
  const enough=n=>n>max(2,quantile(counts,.9)*.18);
  const left=counts.findIndex(enough),right=w-1-counts.slice().reverse().findIndex(enough);
  if(right-left<w*.245)return null;
  const base=quantile(bottom.slice(left,right+1),.73);
  const peak=quantile(top.slice(left,right+1),.04);
  if(base-peak<h*.105||base-peak>(right-left)*1.4||peak<1&&base>=h-1)return null;
  return {left,right,base,peak,top};
}

export function facade(img,mask){
  const W=img.width,H=img.height,sx=W/mask.width,sy=H/mask.height;
  let house=building(mask);
  if(!house)return null;
  const roof=detectRoof(img);
  let left=round((house.left+.8)*sx),right=round((house.right+.1)*sx),base=round(house.base*sy);
  const span=right-left;
  const sample=x=>quantile(house.top.slice(max(0,round(x/sx)-2),min(mask.width,round(x/sx)+3)),.5)*sy;
  const lines=roof.lines.filter(([a,b,c,d])=>c>a&&a>left-span*.09&&c<right+span*.09&&
      max(b,d)<base-span*.052&&min(b,d)>house.peak*sy-span*.17&&
      (b+d)/2>sample((a+c)/2)-span*.072);
  if(!lines.length&&house.peak<2)return null;
  // Snap the semantic contour to long, straight roof edges. Use the
  // segmentation wherever another roof section rises above those edges.
  const profile=[];
  const slopes=lines.filter(([a,b,c,d])=>abs(d-b)>.16*(c-a));
  const xs=new Set([left,right]);
  for(let i=left;i<right;i+=max(1,round(sx)))xs.add(i);
  for(const [a,b,c,d] of slopes){xs.add(clamp(round(a),left,right));xs.add(clamp(round(c),left,right))}
  for(const x of [...xs].sort((a,b)=>a-b)){
    let y=sample(x);
    if(y>=base)y=profile.length?profile[profile.length-1][1]:house.peak*sy;
    let edge=Infinity;
    for(const [a,b,c,d] of slopes){
      if(x<a-1||x>c+1)continue;
      const t=b+(d-b)*(x-a)/(c-a);
      if(t<y+span*.025&&t>y-span*.09)edge=min(edge,t);
    }
    y=isFinite(edge)?edge:y+sy*.55;
    profile.push([x,round(clamp(y,0,base-span*.07))]);
  }
  const top=simplify(profile,span*.012);
  const holes=detectOpenings(img,lines).filter(({x,y,w,h})=>x>=left-1&&x+w<right+2&&
      y>sample(x+w/2)+span*.008&&y+h<=base+span*.046&&w<span*.54&&h<span*.48);
  const features=holes.map(({x,y,w,h,type})=>({x,y,w,h:min(h,base-y),type})).filter(a=>a.h>3);
  let lights=lines.map(l=>l.map(round));
  // Complete interrupted straight eaves only where there is still a wall
  // underneath them. A second gable or tree shouldn't create a floating line.
  if(!slopes.length&&lights.length){
    const ordered=lights.slice().sort((a,b)=>a[0]-b[0]);
    const first=ordered[0], last=ordered.at(-1);
    for(const [line,k,limit] of [[first,0,left],[last,2,right]]){
      const [a,b,c,d]=line;
      const distance=abs(limit-line[k]);
      if(c-a<span*.19||distance>span*.34||distance<span*.01)continue;
      const y=round(b+(limit-a)*(d-b)/(c-a));
      if(y>=base-span*.05||y<sample(limit)-span*.018||sample((limit+line[k])/2)>y)continue;
      line[k]=limit;line[k+1]=y;
    }
  }
  if(!lights.length||lights.reduce((n,l)=>n+l[2]-l[0],0)<span*.27){
    lights=top.slice(1).map(([x,y],i)=>[...top[i],x,y]).filter(([a,b,c,d])=>c-a>span*.035);
  }
  if(!lights.length)return null;
  return {W,H,left,right,base,top,lights,features};
}
