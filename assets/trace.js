// Local photo studio. Only fixed, same-origin application assets are requested.
import {miniature} from './miniature.mjs';
const root=document.querySelector('#house-photo');
const $=selector=>root.querySelector(selector);
const buttons=selector=>Array.from(root.querySelectorAll(selector));
const action=name=>$('[data-do="'+name+'"]');
const canvas=$('canvas'),file=$('[type=file]'),turn=$('[data-turn]'),light=$('#hp-bright');
const palettes=buttons('.hp-tones button'),zones=buttons('.hp-zones button'),motions=buttons('[data-fx]');
const msg=$('.hp-msg'),pending=$('.hp-busy'),reduce=matchMedia('(prefers-reduced-motion:reduce)');
const state={time:0,strength:.82,motion:reduce.matches?'still':'wave',zones:[true,true,true],yaw:18,palette:0,original:false};
const pressed=(el,on)=>el.setAttribute('aria-pressed',String(on));
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
let visible=false,render,frame=0,previous=0,paused=false,busy=false,task=0,worker,timeout;
let example,user=false,seen=false,hasOpenings=false;

function request(){
  if(visible&&!frame&&render&&!busy)frame=requestAnimationFrame(tick);
}
function tick(now){
  frame=0;
  if(!visible||busy||!render)return;
  const playing=!state.original&&!paused&&state.motion!=='still'&&state.strength&&state.zones.some(Boolean);
  if(playing&&previous&&now-previous<40){request();return}
  if(playing)state.time+=Math.min(.08,(now-(previous||now))/1000);
  previous=playing?now:0;
  render(state);
  if(playing)request();
}
function fit(){
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h)return;
  const r=Math.min(2.7,Math.max(1.45,window.devicePixelRatio||1),1560/w);
  if(canvas.width!==Math.round(w*r)||canvas.height!==Math.round(h*r)){
    canvas.width=Math.round(w*r);canvas.height=Math.round(h*r);request();
  }
}
function ui(){
  action('remove').hidden=!user;
  action('choose').querySelector('span').textContent=user?'Change photo':'Use my photo';
  $('[data-house]').textContent=user?'Your home':'Sample house';
  pressed(action('original'),state.original);pressed(action('model'),!state.original);
  canvas.setAttribute('aria-label',(state.original?'Original photo of ':'3D light preview of ')+(user?'your house':'a sample house'));
  action('play').setAttribute('aria-label',paused?'Play lights':'Pause lights');
  action('play').querySelector('path').setAttribute('d',paused?'M7 5v14l11-7z':'M8 5v14M16 5v14');
  for(const el of buttons('button,input[type=range]'))el.disabled=busy||(!render&&!['choose','remove'].includes(el.dataset.do));
  action('cancel').disabled=false;
  action('play').disabled=busy||!render||state.motion==='still';
  zones[1].hidden=!hasOpenings;$('.hp-zones p').hidden=hasOpenings||!render;
  palettes.forEach((b,i)=>pressed(b,i===state.palette));
  $('[data-name]').textContent=palettes[state.palette].getAttribute('aria-label');
  motions.forEach(b=>pressed(b,b.dataset.fx===state.motion));
  zones.forEach((b,i)=>pressed(b,state.zones[i]));
  turn.value=state.yaw;turn.setAttribute('aria-valuetext',state.yaw===0?'Front':Math.abs(state.yaw)+' degrees '+(state.yaw<0?'left':'right'));
  $('output').textContent=light.value+'%';
  request();
}
function edit(){
  state.original=false;ui();
}
function show(photo,model,isUser){
  const draw=miniature(canvas,photo,model);
  render=draw;user=isUser;
  state.original=false;state.yaw=18;state.time=0;
  hasOpenings=model.features.length>0;
  if(isUser){
    state.zones=[true,hasOpenings,true];
    if(!state.strength){light.value=82;state.strength=.82}
  }else state.zones[1]=hasOpenings;
  fit();ui();
}
async function sample(){
  const ticket=task;
  try{
    if(!example){
      const img=new Image();img.src='/media/house-day.webp';
      const [,model]=await Promise.all([img.decode(),fetch('/assets/example.json').then(r=>r.json())]);
      example={img,model};
    }
    if(ticket===task&&!busy&&!user)show(example.img,example.model,false);
  }catch{
    if(ticket===task&&!user)msg.textContent='The sample couldn’t load. Choose a photo or reload the page.';
  }
}
new IntersectionObserver(entries=>{
  visible=entries[0].isIntersecting;
  if(visible&&!seen){seen=true;sample()}
  if(!visible)previous=0;
  request();
},{rootMargin:'100px 0px'}).observe(root);
new ResizeObserver(fit).observe(canvas);
function resize(source,limit,raw=false){
  const c=document.createElement('canvas');
  const w=source.naturalWidth||source.width,h=source.naturalHeight||source.height;
  const k=Math.min(1,limit/Math.max(w,h));
  c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));
  const g=c.getContext('2d',{willReadFrequently:raw});
  g.imageSmoothingQuality='high';
  g.drawImage(source,0,0,c.width,c.height);
  return raw?g.getImageData(0,0,c.width,c.height):c;
}
function finish(reason=''){
  ++task;clearTimeout(timeout);
  worker?.terminate();worker=null;
  busy=false;pending.hidden=true;canvas.setAttribute('aria-busy','false');
  msg.textContent=reason;
  ui();
  if(!render)sample();
}
const retry='Couldn’t load the house renderer. Check your connection and try again in a recent browser.';
async function choose(f){
  if(!f||busy)return;
  if(!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>20*1024*1024){
    msg.textContent='Choose a JPG, PNG or WebP file up to 20 MB.';return;
  }
  const ticket=++task;
  busy=true;pending.hidden=false;canvas.setAttribute('aria-busy','true');msg.textContent='';
  const status=$('.hp-busy span');
  status.textContent='Preparing your photo…';ui();
  timeout=setTimeout(()=>finish('This took too long. Try a smaller photo or check your connection.'),60000);
  try{
    const src=new Image(),url=URL.createObjectURL(f);
    try{src.src=url;await src.decode()}finally{URL.revokeObjectURL(url)}
    if(ticket!==task)return;
    if(Math.max(src.width,src.height)<320||Math.min(src.width,src.height)<180){
      finish('Try a larger photo with the whole house in focus.');return;
    }
    const img=resize(src,640,true),small=resize(src,257,true),photo=resize(src,1600);
    status.textContent='Finding the house on your device…';
    try{
      worker=new Worker(new URL('./house-worker.mjs',import.meta.url),{type:'module'});
      worker.onerror=()=>{if(task===ticket)finish(retry)};
      worker.onmessage=({data})=>{
        if(task!==ticket)return;
        if(data.step){status.textContent='Fitting the roof and lights…';return}
        if(data.failed){finish(retry);return}
        if(!data.model){
          finish('We couldn’t isolate the house. Try a straight-on daylight photo with the roof, sky and a little lawn visible.');return;
        }
        try{
          show(photo,data.model,true);finish();
          if(root.getBoundingClientRect().top<0&&root.getBoundingClientRect().bottom>0){
            $('.hp-scene').scrollIntoView({behavior:reduce.matches?'instant':'smooth',block:'nearest'});
          }
        }catch{finish('This photo couldn’t be rendered. Try a smaller image.')}
      };
      worker.postMessage({img,small},[img.data.buffer,small.data.buffer]);
    }catch{finish(retry)}
  }catch{if(ticket===task)finish('That image couldn’t be opened. Try another JPG, PNG or WebP.')}
}
action('cancel').onclick=()=>finish();
action('choose').onclick=()=>file.click();
file.onchange=()=>{const f=file.files[0];file.value='';choose(f)};
action('remove').onclick=()=>{
  ++task;user=false;msg.textContent='';render=null;
  canvas.width=canvas.width;
  ui();sample();
};
action('original').onclick=()=>{state.original=true;ui()};
action('model').onclick=edit;
action('play').onclick=()=>{paused=!paused;edit()};
action('center').onclick=()=>{state.yaw=0;edit()};
palettes.forEach((b,i)=>b.onclick=()=>{state.palette=i;edit()});
motions.forEach(b=>b.onclick=()=>{state.motion=b.dataset.fx;paused=false;edit()});
zones.forEach((b,i)=>b.onclick=()=>{state.zones[i]=!state.zones[i];edit()});
light.oninput=()=>{state.strength=light.valueAsNumber/100;edit()};
turn.oninput=()=>{state.yaw=turn.valueAsNumber;edit()};
let drag;
canvas.onpointerdown=e=>{
  if(!busy&&render&&e.isPrimary&&e.button===0){
    canvas.setPointerCapture(e.pointerId);drag={x:e.clientX,yaw:state.yaw};
  }
};
canvas.onpointermove=e=>{
  if(!drag||!canvas.hasPointerCapture(e.pointerId))return;
  const dx=e.clientX-drag.x;
  if(Math.abs(dx)<3)return;
  const yaw=clamp(Math.round(drag.yaw+dx*104/canvas.clientWidth),-38,38);
  if(yaw!==state.yaw){state.yaw=yaw;edit()}
};
canvas.onlostpointercapture=()=>drag=null;
action('save').onclick=()=>{
  if(!render||busy)return;
  edit();render(state);
  const id=task;
  canvas.toBlob(blob=>{
    if(id!==task||!blob)return;
    const a=document.createElement('a');
    a.href=URL.createObjectURL(blob);a.download='LightShow-Home.png';
    document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),15000);
  },'image/png');
};
ui();
