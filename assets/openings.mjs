// Axis-aligned facade openings. Use only edges present in the photograph.
// The worker supplies one reduced RGBA raster and the roof sections it found.
export function detectOpenings(img, roofLines = []) {
  const {data, width: W, height: H} = img, N = W*H;
  if (!data || W < 100 || H < 80 || N > 1e6) return [];
  const grey = new Uint8Array(N), sums = new Int32Array(N);
  for (let y=0,k=0; y<H; y++) {
    let sum = 0;
    for (let x=0; x<W; x++,k++) {
      grey[k] = (data[k*4]*2+data[k*4+1]*5+data[k*4+2])>>3;
      sum += grey[k]; sums[k] = sum + (y ? sums[k-W] : 0);
    }
  }
  const daylight=sums[N-1]/N>88;
  const extent = Math.min(W,H*1.6);
  const roof = roofLines.filter(l=>l.length>=4 && Math.abs(l[2]-l[0])>extent*.03);
  const roofAt = new Float32Array(W).fill(H);
  for(const [x,y,a,b] of roof) {
    for(let i=Math.max(0,Math.floor(Math.min(x,a)));i<=Math.min(W-1,Math.max(x,a));i++) {
      roofAt[i]=Math.min(roofAt[i],y+(b-y)*(i-x)/(a-x));
    }
  }
  const seen = new Uint8Array(N), stack = new Int32Array(N), blurred = new Uint8Array(N);
  const boxes=[];
  const sat=v=>Math.max(0,Math.min(1,v));
  // Contrast along a border, crossing from outside to inside. Sample several
  // offsets so a lit reveal or thin frame can still produce a strong border.
  function border(i,step,cross,len,pol) {
    let strong=0, total=0, contrast=0;
    for(let t=1;t<len-1;t++) {
      let p=i+t*step, v=0;
      for(let off=-2;off<=2;off++) {
        const j=p+off*cross;
        v=Math.max(v,(grey[j+cross*2]-grey[j-cross*2])*pol);
      }
      strong+=sat((v-8)/34);
      contrast+=Math.min(v,130);total++;
    }
    return strong/total*.7 + sat(contrast/total/85)*.3;
  }
  function propose(x,y,w,h,fill,pol) {
    if(w<extent*.024||h<extent*.036||w>extent*.37||h>extent*.29 ||
       x<5||y<Math.max(5,H*.09)||x+w>=W-5||y+h>=H-5||y+h>H*.91||
       y>H*.75||w/h<.275||w/h>2.75||fill<.59) return;
    const roofY=roofAt[x+(w>>1)];
    if (pol===1) {
      if(!daylight && (y>H*.626 || y+h>H*.748 || (w<extent*.034&&y>H*.47)))return;
      if(daylight && y<H*.34 && roofY===H)return;
      const j=((y+h*.5)|0)*W+((x+w*.5)|0);
      if(data[j*4+2] > data[j*4]+18 && data[j*4+2]>188)return;
    }
    // An eave may run below upper-story windows and dormers.
    if (roofY<H && y+h < roofY - .115*extent) return;
    if(w/h>1.68 && (h<extent*.058||y+h<H*.48))return;
    if(daylight && pol===1 && w<extent*.14) {
      let min=255,max=0;
      for(let j=y+4;j<y+h-4;j+=3)for(let i=x+4;i<x+w-4;i+=3){
        const v=grey[i+j*W]; min=Math.min(v,min);max=Math.max(v,max);
      }
      if(max-min<24)return;
    }
    const left=border(y*W+x,W,1,h,pol),right=border(y*W+x+w-1,W,-1,h,pol);
    if(Math.min(left,right)<.32)return;
    const up=border(y*W+x,1,W,w,pol),down=border((y+h-1)*W+x,1,-W,w,pol);
    if(Math.min(up,down)<.19)return;
    const mean=(left+right+up+down)/4;
    const weakest=Math.min(left,right,up,down);
    const aspect=w/h;
    let score=mean*.42+weakest*.20+sat((fill-.50)*2)*.25+sat((h+w)/extent*5)*.13;
    if(roof.length && roofY>=H)score-=.07;
    if(y+h>H*.83)score-=.06;
    if(aspect>1.6&&h<extent*.09)score-=.10;
    if((x<.04*W||x+w>W*.96))score-=.07;
    if(aspect<.34)score-=.045;
    if(score<.55)return;
    boxes.push({x,y,w,h,score,pol});
  }
  // Threshold components over a blur pyramid. With both polarities, dark
  // glazing in daylight and bright rooms at night are treated alike.
  let pass=0;
  for (const radius of [1,3]) {
    for(let y=0,k=0;y<H;y++) {
      const top=Math.max(0,y-radius)-1,bot=Math.min(H-1,y+radius);
      for(let x=0;x<W;x++,k++) {
        const l=Math.max(0,x-radius)-1,r=Math.min(W-1,x+radius);
        const s=sums[bot*W+r]-(l>=0?sums[bot*W+l]:0)-
          (top>=0?sums[top*W+r]-(l>=0?sums[top*W+l]:0):0);
        blurred[k]=s/((r-l)*(bot-top));
      }
    }
    for(const threshold of [40,73,105,132,157,180,201,222]) {
      pass++;
      for(let seed=0;seed<N;seed++) {
        if(seen[seed]===pass)continue;
        const bright=blurred[seed]>=threshold;
        let start=0,end=1,x0=W,x1=0,y0=H,y1=0;
        stack[0]=seed;seen[seed]=pass;
        while(start<end) {
          const k=stack[start++],y=(k/W)|0,x=k-W*y;
          if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;
          if(x && seen[k-1]!==pass&&(blurred[k-1]>=threshold)===bright){seen[k-1]=pass;stack[end++]=k-1;}
          if(x<W-1 && seen[k+1]!==pass&&(blurred[k+1]>=threshold)===bright){seen[k+1]=pass;stack[end++]=k+1;}
          if(y && seen[k-W]!==pass&&(blurred[k-W]>=threshold)===bright){seen[k-W]=pass;stack[end++]=k-W;}
          if(y<H-1 && seen[k+W]!==pass&&(blurred[k+W]>=threshold)===bright){seen[k+W]=pass;stack[end++]=k+W;}
        }
        if(end>extent*extent*.0005)propose(x0,y0,x1-x0+1,y1-y0+1,end/((x1-x0+1)*(y1-y0+1)),bright?1:-1);
      }
    }
  }
  // A garage door can have the same luminance as pavement or trim. Match
  // long continuous jambs, then check the lintel, ground and door surface.
  const jambs=[];
  const sample=(i,s)=>Math.max(Math.abs(grey[i+s]-grey[i-s]), Math.abs(grey[i+s+s]-grey[i-s-s]));
  const minDoor=Math.ceil(extent*.078),maxDoor=Math.ceil(extent*.204);
  for(let x=3;x<W-3;x++){
    let start=0,last=0,sum=0;
    for(let y=Math.floor(.20*H);y<H-2;y++){
      const i=x+W*y;
      const edge=sample(i,1);
      if(edge>22 && edge>sample(i,W)*.68) {
        if(!start)start=y;
        last=y;sum+=sat(edge/70);
      }
      if(start && (y-last>5 || y===H-3)){
        if(last-start>minDoor*.87 && last>H*.50 && sum/(last-start)>.46) {
          jambs.push({x,start,last,strength:sum});
        }
        start=last=sum=0;
      }
    }
  }
  jambs.sort((a,b)=>b.strength-a.strength);
  const sides=[];
  for(const a of jambs){
    if(!sides.some(b=>Math.abs(a.x-b.x)<4 && Math.abs(a.start-b.start)<12))sides.push(a);
    if(sides.length>=70)break;
  }
  function coverage(i,s,step,n,mag=52) {
    let q=0;
    for(let k=0;k<n;k++,i+=step)q+=sat((sample(i,s)-5)/mag);
    return q/n;
  }
  function rail(x,y,w,mag){
    let max=0,at=y;
    for(let d=-6;d<=5;d++){
      if(y+d<3 || y+d>=H-3)continue;
      const score=coverage(x+(y+d)*W,W,1,w,mag);
      if(score>max){max=score;at=y+d;}
    }
    return {score:max,at};
  }
  for(const a of sides)for(const b of sides){
    const x=a.x,w=b.x-x;
    if(w<extent*.14||w>extent*.414)continue;
    const y=Math.max(a.start,b.start),y2=Math.min(a.last,b.last),h=y2-y;
    if (h<minDoor || h>maxDoor || w/h<1.21 || w/h>2.76 || y2<H*.51 || y2>H*.875)continue;
    if(Math.abs(a.start-b.start)>15 || Math.abs(a.last-b.last)>20)continue;
    const roofY=roofAt[x+(w>>1)];
    if(roofY<H && y<roofY-5)continue;
    const t=rail(x,y,w,47);
    let d=rail(x,y2,w,32);
    // Night scenes may mirror both sides on a glossy drive. Look for
    // a horizontal threshold before extending the jambs into a reflection.
    if(!daylight){
      if(y>H*.58)continue;
      for(let j=y+Math.max(minDoor,Math.ceil(w/2.65));j<y2-5;j+=3){
        const line=rail(x,j,w,29);
        if(line.score>.37){d=line;break;}
      }
    }
    if(d.at-t.at<minDoor*.83)continue;
    if(t.score<.40 || d.score<.24)continue;
    const l=coverage(x+W*y,1,W,h),r=coverage(x+w+W*y,1,W,h);
    if(Math.min(l,r)<.44)continue;
    // Exclude pairs that span a second opening or adjacent porch.
    let divided=false;
    for(let i=x+9;i<x+w-9;i+=2){
      const mid=Math.floor(y+.32*(d.at-y));
      if(coverage(i+W*mid,1,W,d.at-mid-3,70)>.62){divided=true;break;}
    }
    if(divided)continue;
    let texture=0,steps=0;
    for(let j=y+Math.round(.28*(d.at-y));j<d.at-4;j+=3)for(let i=x+6;i<x+w-6;i+=3){
      texture+=sat(sample(j*W+i,1)/47);steps++;
    }
    if(texture/steps>.21)continue;
    const score=(t.score+d.score+l+r)/4;
    if(score<.595)continue;
    boxes.push({x,y:t.at,w,h:d.at-t.at,score:Math.min(.94,.60+.38*score),pol:-1,garage:true});
  }
  // Bound the pairwise work on images with hundreds of repeated details.
  if (boxes.length > 256) {
    boxes.sort((a,b)=>b.score-a.score);
    boxes.length=256;
  }
  const area=b=>b.w*b.h;
  const intersect=(a,b)=>Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x))*
    Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));
  for (const a of boxes) {
    let repeats=0,peer=false;
    for (const b of boxes) {
      if(a===b||a.pol!==b.pol)continue;
      const overlap=intersect(a,b);
      if(overlap/Math.max(area(a),area(b))>.72) repeats++;
      if(!overlap && Math.abs(a.y-b.y)<a.h*.11 && Math.abs(a.h-b.h)<a.h*.15 &&
         Math.abs(a.w-b.w)<a.w*.32)peer=true;
    }
    a.confidence=Math.min(.99,a.score+Math.min(.085,repeats*.025)+(peer ? .07 : 0));
  }
  boxes.sort((a,b)=>b.confidence-a.confidence+Math.log(area(b)/area(a))*.07);
  const out=[];
  for (const a of boxes) {
    if(a.confidence<.74 || out.some(b=>intersect(a,b)/Math.min(area(a),area(b))>.26))continue;
    let {x,y,w,h,confidence}=a;
    const low=y+h>H*.57 || (y+h>H*.54 && h>extent*.135);
    const garage=a.garage || (low && w>extent*.14 && w/h>1.12 && h>extent*.078);
    const nearCenter=Math.abs(x+w*.5-W*.5)<W*.18;
    const door=low && w/h<.70 && w/h>.30 && h>extent*(nearCenter ? .09 : .104);
    const type=garage ? 'garage' : door ? 'door' : 'window';
    out.push({x,y,w,h,type,confidence});
    if(out.length>=18)break;
  }
  // Adjacent panes with shared edges form a single window. Keep distinct
  // windows separate when the reveal is wider than a narrow mullion.
  for (const vertical of [true,false]) {
    let changed=true;
    while(changed){
      changed=false;
      for(let i=0;i<out.length;i++){
        const a=out[i];
        if(a.type==='garage')continue;
        for(let j=i+1;j<out.length;j++){
          const b=out[j];
          if(b.type==='garage')continue;
          const x=Math.min(a.x,b.x),y=Math.min(a.y,b.y);
          const w=Math.max(a.x+a.w,b.x+b.w)-x,h=Math.max(a.y+a.h,b.y+b.h)-y;
          const gap=vertical?h-a.h-b.h:w-a.w-b.w;
          if(gap>extent*.013 || h>extent*.205 || w>extent*.212)continue;
          if(vertical && (Math.abs(a.x-b.x)>3 || Math.abs(a.w-b.w)>a.w*.16 || w/h<.29))continue;
          if(!vertical && (Math.abs(a.y-b.y)>5||Math.abs(a.h-b.h)>a.h*.17||w/h>2.48))continue;
          Object.assign(a,{x,y,w,h,type:'window',confidence:Math.max(a.confidence,b.confidence)});
          out.splice(j,1);changed=true;break;
        }
      }
    }
  }
  return out;
}
