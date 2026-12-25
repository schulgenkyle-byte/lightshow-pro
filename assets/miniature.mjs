// Orthographic architectural model. Front elevation and trim come from the
// photograph. Sides, landscaped base and roof depth are inferred in model space.
const {abs,max,min,cos,sin,PI,sqrt,round}=Math;
const tau=2*PI;
const clamp=(x,l,h)=>min(h,max(l,x));
const c2d=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c.getContext('2d')};
const colors=[
  ['#78bdff','#234bff','#a875ff','#f04eff','#fff2eb'],
  ['#fff0cb','#ffb452','#ff8338'],
  ['#fd1e40','#ff3859','#fff1ce','#10df89'],
  ['#38fead','#09d9ff','#374aff','#aa61ff'],
  ['#ff163e','#ff1844','#fffafa']
];
const sprites=new Map();
function glow(color,kind){
  const id=color+kind;
  if(sprites.has(id))return sprites.get(id);
  const g=c2d(96,96), fill=g.createRadialGradient(48,48,0,48,48,48);
  if(kind==='led'){
    for(const [offset,value] of [[0,'#ffffff'],[.085,'#ffffff'],[.108,color],[.17,color+'e0'],[.25,color+'80'],[.48,color+'30'],[.77,color+'0c'],[1,color+'00']])fill.addColorStop(offset,value);
  }else{
    fill.addColorStop(0,color);fill.addColorStop(.36,color+'82');fill.addColorStop(1,color+'00');
  }
  g.fillStyle=fill;g.fillRect(0,0,96,96);sprites.set(id,g.canvas);
  return g.canvas;
}
function linear(ctx,x,y,u,v,...stops){
  const g=ctx.createLinearGradient(x,y,u,v);
  stops.forEach((c,i)=>g.addColorStop(i/(stops.length-1),c));return g;
}
function rng(){
  let s=3711;
  return ()=>{s=(Math.imul(1664525,s)+1013904223)>>>0;return s/4294967296};
}
function material(image){
  const g=c2d(image.width,image.height);
  g.drawImage(image,0,0);
  const pixels=g.getImageData(0,0,image.width,image.height),p=pixels.data;
  let avg=0;
  for(let i=0;i<p.length;i+=64)avg+=p[i+1];
  const gain=clamp(145/(avg*64/p.length),.84,2.1);
  for(let i=0;i<p.length;i+=4){
    const level=gain*(.28*p[i]+.58*p[i+1]+.14*p[i+2]);
    p[i]=.115*level+p[i]*gain*.136+3;
    p[i+1]=.14*level+p[i+1]*gain*.15+5;
    p[i+2]=.19*level+p[i+2]*gain*.20+10;
  }
  g.putImageData(pixels,0,0);
  return g.canvas;
}
const v3=(x,y,z=0)=>[x,y,z];
const mix=(a,b,q)=>a.map((v,i)=>v+(b[i]-v)*q);
export function miniature(canvas,image,model){
  const ctx=canvas.getContext('2d',{alpha:false});
  const texture=material(image);
  const {left,right,base,W,H}=model,scale=1000/(right-left);
  const X=x=>(x-left)*scale-500,Y=y=>(y-base)*scale;
  const ridge=model.top.map(([x,y])=>v3(X(x),Y(y)));
  const front=[[-500,0,0],...ridge,[500,0,0]];
  const roof=model.lights.map(([x,y,u,v])=>[v3(X(x),Y(y),10),v3(X(u),Y(v),10)]);
  const openings=model.features.map(({x,y,w,h,type})=>({l:X(x),r:X(x+w),t:Y(y),b:Y(y+h),type}));
  const high=-min(...ridge.map(p=>p[1])), depth=clamp(high*.64,265,380);
  const garden=[],tracks=[],bushes=[],walks=[];
  const random=rng();
  for(const {l,r,type} of openings){
    if(type!=='window')walks.push([l-9,r+9]);
  }
  if(!walks.length)walks.push([-43,43]);
  const clear=(x,r)=>walks.every(([a,b])=>x+r<a||x-r>b);
  for(let x=-474;x<=480;x+=62){
    const r=22+random()*17;
    if(clear(x,r+4))bushes.push([x,r,40+random()*17]);
  }
  for(const [l,r] of walks){
    for(const x of [l-8,r+8])for(let z=66;z<260;z+=42)garden.push([x,-9,z]);
  }
  for(let x=-541;x<=541;x+=20)if(clear(x,15))garden.push([x,-7,245]);
  for(let z=210;z>-depth;z-=26)for(let x of [-555,555])garden.push([x,-6,z]);
  for(const [x,r,z] of bushes){
    for(let i=0;i<12;i++){
      const a=tau*random(),f=random()*.87;
      garden.push([x+cos(a)*f*r,-r*(.66+.88*sin(a)*f),z+sqrt(1-f*f)*r]);
    }
  }
  for(const [a,b] of roof)tracks.push([a,b,0]);
  for(const {l,r,t,b,type} of openings){
    const a=l-5,d=r+5,u=t-5,v=min(0,b+5);
    tracks.push([[a,v,6],[a,u,6],1],[[a,u,6],[d,u,6],1],[[d,u,6],[d,v,6],1]);
    if(type==='window')tracks.push([[d,v,6],[a,v,6],1]);
  }
  let angle,backdrop,project,px,paint=[],washPoints=[];
  function build(yaw){
    angle=yaw;
    const w=canvas.width,h=canvas.height, g=c2d(w,h), rand=rng();
    const phi=yaw*PI/180, c=cos(phi),s=sin(phi),tilt=(6+abs(yaw)*.235)*PI/180;
    const st=sin(tilt),ct=cos(tilt);
    px=min(w/(1360+abs(s)*240),h/(high+300+abs(s)*320));
    const ox=w*.5-s*px*(depth-210)/2,oy=h*.50+px*(high*.5+(depth-240)*st*.5-15);
    project=([x,y,z])=>[ox+(c*x-s*z)*px,oy+(y*ct+st*(c*z+s*x))*px];
    function path(pts){
      g.beginPath();pts.forEach((p,i)=>{let [x,y]=project(p);i?g.lineTo(x,y):g.moveTo(x,y)});
    }
    function line(a,b,color,weight=1){
      path([a,b]);g.lineWidth=max(.5,weight*px);g.strokeStyle=color;g.stroke();
    }
    function face(pts,fill,border){
      path(pts);g.closePath();g.fillStyle=fill;g.fill();
      if(border){g.strokeStyle=border;g.lineWidth=max(.65,px);g.stroke()}
    }
    function spot(x,y,rx,ry,color,alpha){
      g.globalAlpha=alpha;g.drawImage(glow(color,''),x-rx,y-ry,rx*2,ry*2);g.globalAlpha=1;
    }
    function plane(x0,x1,z0,z1,y=0){
      return [[x0,y,z0],[x1,y,z0],[x1,y,z1],[x0,y,z1]];
    }
    g.fillStyle=linear(g,0,0,0,h,'#060710','#121926','#06080d');g.fillRect(0,0,w,h);
    spot(w*.49,h*.38,w*.62,h*.59,'#364a76',.66);
    for(let i=0;i<205;i++){
      g.fillStyle='rgba(203,219,255,'+(.08+rand()*.46)+')';
      const r=rand()**3*w*.00145+.28;
      g.beginPath();g.arc(rand()*w,rand()*h*.73,r,0,tau);g.fill();
    }
    spot(w/2,oy,w*.53,px*290,'#000000',.97);
    spot(w/2,oy+px*62,w*.47,px*155,'#000000',1);
    const pad=plane(-575,575,-depth-60,265,3);
    for(let j=0;j<4;j++){
      let a=pad[j],b=pad[(j+1)%4],d=a.map((t,k)=>k===1?t+26:t),e=b.map((t,k)=>k===1?t+26:t);
      face([a,b,e,d],j===2?'#161923':'#0e111b','#1c2330');
      line(d,e,'#485472',1.1);
    }
    face(pad,linear(g,0,oy-px*165,0,oy+px*95,'#0a121d','#223134','#131e24'),'#556274');
    for(let i=0;i<1650;i++){
      const x=1140*rand()-570,z=rand()*(depth+315)-depth-55;
      line([x,2,z],[x+2,2,z],rand()>.5?'#87967244':'#03030666',1.1);
    }
    for(const [l,r] of walks){
      face(plane(l,r,-2,264),linear(g,0,oy-px*55,0,oy+px*125,'#1a1e28','#3b414e','#212736'),'#6b7589');
      for(let z=65;z<260;z+=65)line([l,0,z],[r,0,z],'#10131b',1.5);
      if(r-l>170)line([(r+l)/2,0,0],[(r+l)/2,0,264],'#10131b',1.5);
    }
    face(plane(-520,520,-depth-18,15,-1),'#00020890');
    // Outer walls, fascia and shingle courses. Draw the far slopes first.
    const side=s<0?-1:1, end=side===1?ridge.at(-1):ridge[0],e=side*500;
    const sy=end[1];
    face([[e,sy,0],[e,sy,-depth],[e,0,-depth],[e,0,0]],linear(g,0,oy+sy*px,0,oy,'#141b2e','#303849','#151a28'),'#323847');
    for(let y=sy+9;y<0;y+=9)line([e,y,0],[e,y,-depth],'#a0b2d52e',1);
    for(let z of [-depth,-3])line([e,sy,z],[e,0,z],'#5a6371',4);
    const rr=side===1?ridge:[...ridge].reverse();
    for(let i=1;i<rr.length;i++){
      const a=rr[i-1],b=rr[i],u=[a[0],a[1],-depth],v=[b[0],b[1],-depth];
      const [x,y]=project(a),[x1,y1]=project(b);
      const rise=(b[1]-a[1])/max(1,abs(b[0]-a[0]));
      const fill=rise<-.26?'#101625':linear(g,x,y,x1,y1,'#333d53','#1e2532','#293449');
      face([a,b,v,u],fill,'#45506a');
      const rows=round(Math.hypot(a[0]-b[0],a[1]-b[1])/9);
      for(let j=1;j<rows;j++)line(mix(a,b,j/rows),mix(u,v,j/rows),'#070a11aa',1.3);
      for(let j=1;j<16;j++)line(mix(a,u,j/16),mix(b,v,j/16),'#c9d6ed12',.9);
    }
    // Texture mapping is an orthographic projection of the photographed facade.
    g.save();path(front);g.clip();
    g.setTransform(c*px,s*st*px,0,ct*px,ox,oy);
    g.drawImage(texture,X(0),Y(0),W*scale,H*scale);
    g.fillStyle=linear(g,-500,0,500,0,'#00072025','#15224700','#080f2120');g.fillRect(-501,-high-2,1002,high+4);
    for(const {l,r,t,b,type} of openings){
      if(type!=='window')continue;
      const ww=r-l,hh=b-t;
      g.fillStyle=linear(g,l,t,r,b,'#ffe0ac88','#d28b4955','#ffcca788');
      g.fillRect(l,t,ww,hh);
      g.strokeStyle='#1b1d29';g.lineWidth=2.6;
      g.beginPath();g.moveTo(l,(t+b)/2);g.lineTo(r,(t+b)/2);
      if(ww>.7*hh){g.moveTo((l+r)/2,t);g.lineTo((l+r)/2,b)}
      g.stroke();
    }
    g.restore();
    line([-500,0,0],[500,0,0],'#070a11',4);
    for(let [a,b] of roof){
      line([a[0],a[1]+6,4],[b[0],b[1]+6,4],'#03060888',9);
      line(a,b,'#343a48',7);line(a,b,'#697585',1.6);
    }
    // Landscaping is cached with the architectural surfaces, never redrawn per bulb.
    for(const [x,r,z] of bushes){
      const [u,v]=project([x,-r*.58,z]);spot(u,v+r*.55*px,r*1.7*px,r*.62*px,'#01040b',.95);
      for(let j=0;j<138;j++){
        const a=tau*rand(),d=sqrt(rand()),t=sin(a)*d;
        g.fillStyle=t<-.28?['#233e38','#243438','#1a302a'][j%3]:['#111f22','#0b1618','#0c1a1e'][j%3];
        g.beginPath();g.arc(u+cos(a)*d*r*px,v+.87*t*r*px,max(1,px*r*.16),0,tau);g.fill();
      }
    }
    backdrop=g.canvas;
    paint=[];
    // Low landscape fixtures throw colored light back onto the house.
    washPoints=[];
    for(let x=-445;x<500;x+=148){
      if(!clear(x,10))continue;
      const [u,v]=project([x,-34,1]);
      washPoints.push([u,v,Math.min(140,high*.45)*px,x]);
    }
    for(const [a,b,zone] of tracks){
      const len=Math.hypot(b[0]-a[0],b[1]-a[1]),count=max(2,round(len/(zone?10:8.2)));
      for(let i=0;i<=count;i++){
        let point=mix(a,b,i/count),[x,y]=project(point);
        paint.push({x,y,zone,phase:point[0]/175+point[1]/380,group:Math.floor((point[0]+520)/64),wash:i%4===0});
      }
    }
    for(let i=0;i<garden.length;i++){
      const p=garden[i],[x,y]=project(p);
      paint.push({x,y,zone:2,phase:p[0]/200+p[2]/200,group:floorBand(p[0]),wash:i%3===0});
    }
  }
  function floorBand(x){return Math.floor((x+520)/83)}
  function draw({yaw,palette,time,strength,zones,motion,original}){
    const w=canvas.width,h=canvas.height;
    if(original){
      const k=min(w/image.width,h/image.height);
      ctx.fillStyle='#090c12';ctx.fillRect(0,0,w,h);
      ctx.drawImage(image,(w-image.width*k)/2,(h-image.height*k)/2,image.width*k,image.height*k);
      return;
    }
    if(!backdrop||angle!==yaw||backdrop.width!==w||backdrop.height!==h)build(yaw);
    ctx.drawImage(backdrop,0,0);
    const tones=colors[palette];
    ctx.globalCompositeOperation='lighter';
    const shift=motion==='still'?0:time*.83;
    if(zones[2])for(let [x,y,height,position] of washPoints){
      const color=tones[palette===1?1:0];
      ctx.globalAlpha=clamp(strength*(.14+.06*sin(shift*2-position/150)),0,.25);
      ctx.drawImage(glow(color,''),x-82*px,y-height,164*px,1.46*height);
    }
    let i=0;
    for(let {x,y,zone,phase,group,wash} of paint){
      i++;
      if(!zones[zone])continue;
      const band=zone===1?2:zone===2?1:0;
      const idx=palette===0?(zone===1?4:zone===2?2:[0,1,2,1][(group+40)%4]):
          palette===1?(zone===1?0:group%2):palette===4?(zone===1?2:0):(group+band+40)%tones.length;
      const color=tones[idx]||tones[0], s=sin(phase*2-shift*2);
      const f=motion==='still'?1:motion==='twinkle'?.68+.31*sin(time*(1.1+i%4)+i*126.3):.57+.19*s+.24*((s+1)/2)**4;
      const lum=clamp(strength*f,0,1.25);
      if(wash){
        const rx=(zone===0?66:zone===1?42:49)*px,ry=zone===0?rx:zone===1?rx:rx*.5;
        ctx.globalAlpha=min(1,lum*(zone===0?.3:zone===1?.14:.13));
        ctx.drawImage(glow(color,''),x-rx,y-ry+(zone===0?rx*.19:0),rx*2,ry*2);
      }
      const radius=max(4,px*(zone===0?19:zone===1?14:13))*(.75+.28*lum);
      ctx.globalAlpha=min(1,lum*(zone===1?.78:zone===2?.93:1.18));
      ctx.drawImage(glow(color,'led'),x-radius,y-radius,2*radius,2*radius);
    }
    ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
  }
  return draw;
}
