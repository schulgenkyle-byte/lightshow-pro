// The only data source is the local file picker. Nothing is serialized or sent.
const panel = document.querySelector('#photo-trace');
if (panel) mountTrace(panel);

function mountTrace(root) {
  const find = selector => root.querySelector(selector);
  const button = name => find('[data-pt="'+name+'"]');
  const intake = find('.pt-intake'), tools = find('.pt-tools'), status = find('.pt-status');
  const file = find('[type=file]'), color = find('[type=color]');
  const surface = find('canvas'), ctx = surface.getContext('2d');
  const photo = document.createElement('canvas'), background = photo.getContext('2d');
  let runs = [[]], lights = [], pointCount = 0, cursor = null, spacing = 12;
  let playing = false, frame = 0, elapsed = 0, last = 0, visible = true;
  const tip = () => runs[runs.length-1];
  const say = (message,error=false) => {
    status.toggleAttribute('data-error',error);
    status.textContent = message;
  };
  button('pick').onclick = () => file.click();
  async function decode(image) {
    if ('createImageBitmap' in window) return createImageBitmap(image);
    const local = new Image();
    local.src = await new Promise((resolve,reject)=>{
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(image);
    });
    await local.decode();
    return local;
  }
  file.onchange = async () => {
    const image = file.files[0];
    file.value = '';
    if (!image) return;
    if (!/^image\/(jpeg|png|webp)$/.test(image.type) || image.size > 20_000_000)
      return say('Choose a JPG, PNG or WebP photo up to 20 MB.',true);
    button('pick').disabled = true;
    say('Opening photo…');
    let bitmap;
    try {
      // Check the actual raster format before handing data to an image decoder.
      const bytes = new Uint8Array(await image.slice(0,12).arrayBuffer());
      const signature = String.fromCharCode(...bytes);
      if (!signature.startsWith('\xff\xd8\xff') && !signature.startsWith('\x89PNG\r\n\x1a\n') &&
          !(signature.startsWith('RIFF') && signature.slice(8)==='WEBP')) throw Error();
      bitmap = await decode(image);
      const w = bitmap.naturalWidth || bitmap.width, h = bitmap.naturalHeight || bitmap.height;
      if (!w || !h || !ctx || !background) throw Error();
      const scale = Math.min(1720/w,1360/h);
      photo.width = surface.width = Math.max(1,Math.round(w*scale));
      photo.height = surface.height = Math.max(1,Math.round(h*scale));
      background.drawImage(bitmap,0,0,photo.width,photo.height);
      background.fillStyle='rgba(3,5,13,.38)';
      background.fillRect(0,0,photo.width,photo.height);
      spacing = Math.max(photo.width,photo.height)/78;
      intake.hidden = true;
      tools.hidden = false;
      reset();
      surface.focus({preventScroll:true});
    } catch {
      say('This photo could not be opened. Try a different JPG, PNG or WebP image.',true);
    } finally {
      bitmap?.close?.();
      button('pick').disabled = false;
    }
  };
  function rebuild(){
    pointCount = 0;
    lights = [];
    for (const run of runs) {
      if (!run.length) continue;
      pointCount += run.length;
      lights.push(run[0]);
      for(let j=1;j<run.length;j++) {
        const a=run[j-1], b=run[j], dx=b.x-a.x, dy=b.y-a.y;
        const count=Math.max(1,Math.round(Math.hypot(dx,dy)/spacing));
        for(let k=1;k<=count;k++) lights.push({x:a.x+dx*k/count, y:a.y+dy*k/count});
      }
    }
    const runnable = lights.length > 1;
    if (!runnable && playing) playback(false);
    button('new').disabled=!tip().length;
    button('undo').disabled=button('clear').disabled=!pointCount;
    button('play').disabled=!runnable;
    const info=pointCount+' point'+(pointCount===1?'':'s')+' · '+lights.length+' light'+(lights.length===1?'':'s');
    say(!pointCount?'Place your first point on a roof edge or window.':
      !tip().length?info+' · Tap to start a separate run.':
      pointCount===1?info+' · Tap another point to fill the line.':
      info+' · Choose New run to leave a gap between sections.');
    draw();
  }
  function reset(){
    playback(false);
    elapsed=0;cursor=null;runs=[[]];
    rebuild();
  }
  function place(x,y){
    if(pointCount>=240) return say('You’ve reached 240 points. Undo a point or clear the lights to start again.');
    const prev=tip().at(-1);
    if(prev && Math.hypot(prev.x-x,prev.y-y)<spacing*.25) return;
    tip().push({x,y});
    rebuild();
  }
  const clamp=(v,max)=>Math.max(0,Math.min(max,v));
  surface.addEventListener('click',e=>{
    cursor=null;
    const r=surface.getBoundingClientRect();
    if(r.width && r.height)place(clamp((e.clientX-r.left)*surface.width/r.width,surface.width),
      clamp((e.clientY-r.top)*surface.height/r.height,surface.height));
  });
  surface.addEventListener('keydown',e=>{
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter',' '].includes(e.key))return;
    e.preventDefault();
    cursor ??= {x:surface.width/2,y:surface.height/2};
    const step=e.shiftKey?2:spacing;
    cursor.x=clamp(cursor.x+step*((e.key==='ArrowRight')-(e.key==='ArrowLeft')),surface.width);
    cursor.y=clamp(cursor.y+step*((e.key==='ArrowDown')-(e.key==='ArrowUp')),surface.height);
    if(e.key==='Enter'||e.key===' ')place(cursor.x,cursor.y);
    else draw();
  });
  surface.onblur=()=>{cursor=null;draw()};
  button('new').onclick=()=>{if(tip().length)runs.push([]);rebuild()};
  button('undo').onclick=()=>{
    if(!tip().length && runs.length>1) runs.pop();
    else {
      tip().pop();
    }
    rebuild();
  };
  button('clear').onclick=reset;
  button('remove').onclick=()=>{
    playback(false);
    tools.hidden=true;intake.hidden=false;
    photo.width=surface.width=1;photo.height=surface.height=1;
    runs=[[]];lights=[];cursor=null;pointCount=0;
    say('Photo and lights removed.');
    button('pick').focus({preventScroll:true});
  };
  // Soft circular falloff, without a strobe or hard on/off transitions.
  const glow=document.createElement('canvas');
  glow.width=glow.height=64;
  function changeColor(){
    const g=glow.getContext('2d'),c=color.value;
    const gradient=g.createRadialGradient(32,32,0,32,32,32);
    for(const [stop,tint] of [[0,'#ffffff'],[.13,c],[.18,c],[.22,c+'a0'],[.52,c+'45'],[1,c+'00']])
      gradient.addColorStop(stop,tint);
    g.clearRect(0,0,64,64);g.fillStyle=gradient;g.fillRect(0,0,64,64);
    if(!tools.hidden)draw();
  }
  color.oninput=changeColor;
  changeColor();
  function draw(){
    if(tools.hidden)return;
    ctx.drawImage(photo,0,0);
    const radius=spacing*1.25, phase=(elapsed/5200)%1;
    ctx.globalCompositeOperation='lighter';
    lights.forEach(({x,y},i)=>{
      const distance=Math.abs(i/lights.length-phase);
      const strength=Math.exp(-Math.pow(Math.min(distance,1-distance)*6,2));
      ctx.globalAlpha=playing ? .39+.61*strength : 1;
      ctx.drawImage(glow,x-radius,y-radius,radius*2,radius*2);
    });
    ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1;
    const marker=cursor||(!playing && tip().at(-1));
    if(marker){
      ctx.beginPath();ctx.arc(marker.x,marker.y,spacing*.65,0,2*Math.PI);
      ctx.lineWidth=5;ctx.strokeStyle='#0009';ctx.stroke();
      ctx.lineWidth=2;ctx.strokeStyle='#fff';ctx.stroke();
    }
  }
  function animate(time){
    if(time-last>=32){
      elapsed+=time-last;last=time;
      draw();
    }
    frame=requestAnimationFrame(animate);
  }
  function refresh(){
    cancelAnimationFrame(frame);
    if(playing && visible && !document.hidden){
      last=performance.now();frame=requestAnimationFrame(animate);
    }
  }
  function playback(next){
    playing=next;
    button('play').textContent=playing?'Pause chase':'Play chase';
    refresh();
    if(!playing)draw();
  }
  button('play').onclick=()=>playback(!playing);
  document.addEventListener('visibilitychange',refresh);
  if('IntersectionObserver' in window){
    const observer=new IntersectionObserver(entries=>{
      visible=entries.at(-1).isIntersecting;refresh();
    });
    observer.observe(surface);
  }
}
