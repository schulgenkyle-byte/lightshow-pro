// LightShow Pro • shared navigation, interactive score, studios and rehearsal sheet
const $ = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const menu = $('#menu'), links = $('#links');
function setMenu(open) {
  links.classList.toggle('open',open);
  menu.setAttribute('aria-expanded',String(open));
}
menu.onclick=()=>setMenu(!links.classList.contains('open'));
document.addEventListener('click',event=>{
  if (!menu.contains(event.target)) setMenu(false);
  if (!event.target.closest('#edit, #palette')) hideEditor();
});
document.addEventListener('keydown',e=>{
  if (e.key==='Escape') {
    if (links.classList.contains('open')) { setMenu(false); menu.focus(); }
    if ($('#palette') && !$('#palette').hidden) {hideEditor();$('#edit').focus();}
  }
});
function hideEditor(){
  if ($('#palette')) {$('#palette').hidden=true;$('#edit').setAttribute('aria-expanded','false');}
}
function chooseStudio(name) {
  for (const b of all('[data-open]')) b.setAttribute('aria-pressed',String(b.dataset.open===name));
  for (const pane of all('[data-pane]')) pane.hidden=pane.dataset.pane!==name;
}
for (const button of all('[data-open]')) button.onclick=()=>chooseStudio(button.dataset.open);
function handleStudioLink(){
  const hash=location.hash;
  if((hash==='#home-sandbox'||hash==='#tesla-sandbox')&&$('[data-pane]')){
    chooseStudio(hash.slice(1,-8));
    $(hash).scrollIntoView();
  }
}
window.addEventListener('hashchange',handleStudioLink);
if ($('#story')) setupStory();
handleStudioLink();

function setupStory(){
  const story=$('#story'), pin=$('.pin'), scene=$('#scene'), photos=all('#scene img');
  const play=$('#toggle'), time=$('#time'), clock=$('#stamp'), edit=$('#edit'), tray=$('#palette');
  const modes=all('.modes button'), palette=all('#palette button');
  const intro=[
    ['One song. One street.','Choreograph a light show for your house, your Tesla, or both.'],
    ['1 to 15 Teslas. One beat.','Build a custom Tesla light show. Edit the cues in 3D and plan a USB drive for each car.'],
    ['Your house. Every beat.','Preview outdoor lights set to music, from the first window to the last arch.']
  ];
  const names=['The handoff','The split','The lantern'];
  const chapters=[
    [['Start in the driveway.','One car takes the first beat. The others answer from either side.'],
     ['Pass it to the house.','Follow the light from the garage to the peak of the roof.'],
     ['Let the windows answer.','Hold back the headlights. Leave room for the house.'],
     ['Bring it all together.','One last cue for the entire street. Try a different accent with Edit cue.']],
    [['Start in the center.','Hold the outside cars in reserve.'],
     ['Split the lineup.','Send the accent from the center to the edges.'],
     ['Reverse the chase.','Bring the light back to the lead car.'],
     ['Land on one beat.','Let every car answer together, then try your own pattern in 3D.']],
    [['Light one window.','Start upstairs, with a single pool of warm light.'],
     ['Trace the roof.','Run a line of light along the gables.'],
     ['Move into the yard.','Pass the accent through the arches from left to right.'],
     ['Light the whole house.','Bring every zone back together. Try the same idea on a photo of your home.']]
  ];
  const fx=$('#pools'), gable=$('#gable'), eaves=$('#eaves'), arches=$('#arches');
  const coords=[
    [[446,586],[564,584],[742,625],[937,625],[1105,584],[1230,584]],
    [[264,543],[395,540],[512,530],[650,530],[761,563],[925,563],[1041,541],[1174,538],[1307,534],[1441,534]],
    [[477,323],[784,295],[851,295],[1195,320],[404,495],[500,495]]
  ];
  let mode=Number(scene.dataset.mode), cells=[], current=0, start=null, raf, last=-1, tint=[0,0,2,0];
  let serial=0;
  const reduced=matchMedia('(prefers-reduced-motion:reduce)');
  const wave=$('.bar');
  const bars=Array.from({length:78},(_,i)=>{
    const bar=document.createElement('span');
    bar.style.height=(7+27*Math.pow(.5+.5*Math.sin(i*.47)*Math.cos(i*1.47),1.7))+'px';
    wave.append(bar);return bar;
  });
  function setLights(){
    fx.replaceChildren();cells=[];
    for(const [x,y] of [...(mode===2?[]:coords[mode]),...(mode===1?[]:coords[2])]){
      const light=document.createElementNS('http://www.w3.org/2000/svg','ellipse');
      for(const [k,v] of Object.entries({cx:x,cy:y,rx:mode===1?81:100,ry:mode===1?60:94,fill:'url(#pool)'})) light.setAttribute(k,v);
      fx.append(light);cells.push(light);
    }
  }
  const clamp=x=>Math.max(0,Math.min(1,x));
  const pulse=(x,center,width)=>Math.exp(-(((x-center)/width)**2));
  function stroke(path,amount){
    path.setAttribute('stroke-dasharray',clamp(amount)*100+' 101');
    path.style.opacity=amount>0?1:0;
  }
  function draw(t){
    current=clamp(t/16)*16;
    const ch=Math.min(3,Math.floor(current/4)), p=(current-4*ch)/4, reveal=current<.42;
    const key=mode*10+(reveal?4:ch);
    if (last!==key){
      last=key;
      const [title,subtitle]=reveal?intro[mode]:chapters[mode][ch];
      $('#headline').textContent=title; $('#caption').textContent=subtitle;
      $('#kicker').textContent=(reveal?'LightShow Pro':('0'+(ch+1)+' / 04'))+'   ·   '+names[mode];
      $('#editLabel').textContent='Cue 0'+(ch+1)+'  ·  Accent color';
      palette.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===tint[ch])));
      document.documentElement.style.setProperty('--accent',palette[tint[ch]].style.getPropertyValue('--tone'));
    }
    const base=1-.55*clamp(current/1.6)+.55*clamp((current-12)/3);
    photos[mode].style.opacity=String(base);
    cells.forEach((cell,i)=>{
      let amount=0;
      const windowLight=mode===2 || (mode===0 && i>=6);
      if (ch===3) amount=.2+.6*pulse(p,.66,.24);
      else if(windowLight){
        if((ch===2 && mode===0)||(mode===2 && ch===0)) amount=pulse(p,([.5,.2,.24,.65,.77,.85])[i%6],.18);
      }else{
        const group=Math.floor(i/2),distance=Math.abs(group-(mode===1?2:1));
        if(ch===0)amount=pulse(p,distance===0?.3:.64,.19)*(mode===1&&distance!==0?0:1);
        if(mode===1&&ch===1)amount=pulse(p,.12+distance*.33,.17);
        if(mode===1&&ch===2)amount=pulse(p,.8-distance*.33,.17);
        if(mode===0&&ch===1)amount=pulse(p,0,.22);
      }
      cell.style.opacity=String(amount);
    });
    const house=mode!==1, finale=ch===3;
    stroke(gable,house?(finale?clamp(p*3):ch===1?clamp(p*1.65):0):0);
    stroke(eaves,house?(finale?clamp(p*2.1):ch===1?clamp((p-.24)*1.4):0):0);
    stroke(arches,house?(finale?clamp(p*1.6):ch===2?clamp(p*1.15):0):0);
    time.value=String(current);
    clock.textContent='0:'+String(Math.floor(current)).padStart(2,'0')+' / 0:16';
    wave.style.setProperty('--pos',(100*current/16)+'%');
    bars.forEach((b,i)=>b.classList.toggle('lit',i<current/16*bars.length));
  }
  function pause(){
    start=null;cancelAnimationFrame(raf);play.firstElementChild.className='triangle';
    play.setAttribute('aria-label',current>=16?'Replay light show':'Play light show');
  }
  function tick(ms){
    if(start===null)return;
    draw((ms-start)/1000);
    if(current>=16)pause();else raf=requestAnimationFrame(tick);
  }
  play.onclick=()=>{
    if(start!==null){pause();return;}
    if(current>=15.99)draw(0);
    start=performance.now()-current*1000;
    play.firstElementChild.className='pause';play.setAttribute('aria-label','Pause light show');
    raf=requestAnimationFrame(tick);
  };
  time.oninput=()=>{pause();draw(+time.value)};
  edit.onclick=()=>{
    pause();
    if(!tray.hidden){hideEditor();return}
    const chapter=Math.min(3,Math.floor(current/4));
    draw(4*chapter+[1.24,3.16,2.4,2.66][chapter]);
    tray.hidden=false;edit.setAttribute('aria-expanded','true');
  };
  palette.forEach((b,i)=>b.onclick=()=>{
    tint[Math.min(3,Math.floor(current/4))]=i;last=-1;draw(current);
  });
  modes.forEach((b,i)=>b.onclick=async()=>{
    const version=++serial;
    const next=photos[i];
    if(!next.hasAttribute('src')){
      const slug=['both','tesla','house'][i];
      next.sizes='(max-width:680px) 135vw, 100vw';
      next.srcset='/media/'+slug+'-small.webp 900w, /media/'+slug+'.webp 1672w';
      next.src=next.dataset.src;
    }
    try {await next.decode()}catch{}
    if(version!==serial)return;
    if(!next.naturalWidth){$('#caption').textContent='Scene unavailable. Check the connection and try again.';next.removeAttribute('src');return}
    mode=i;scene.dataset.mode=String(mode);
    modes.forEach((node,j)=>node.setAttribute('aria-pressed',String(i===j)));
    photos.forEach((img,j)=>img.hidden=i!==j);
    chooseStudio(i===2?'home':'tesla');
    last=-1;setLights();draw(current);
  });
  let pending=false;
  function syncScroll(){
    pending=false;
    const available=story.offsetHeight-pin.offsetHeight;
    if(available<=1||reduced.matches)return;
    const top=story.getBoundingClientRect().top;
    if(top+story.offsetHeight<0||top>innerHeight){pause();return;}
    const ratio=clamp(($('#links').parentElement.offsetHeight-top)/available);
    pause();hideEditor();draw(ratio*16);
  }
  window.addEventListener('scroll',()=>{if(!pending){pending=true;requestAnimationFrame(syncScroll)}},{passive:true});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
  setLights();draw(0);
}

const count=$('#count');
if(count){
  let formation=7;
  function update(){
    const n=+count.value;
    $('#counts').textContent=n===1?'1 USB drive · 1 FSEQ part · 1 audio file':n+' USB drives · '+n+' FSEQ parts · '+n+' audio files';
    $('#planner-note').textContent=n===formation?'Matches the 3D lineup.':'Planning only. The 3D preview shows '+formation+(formation===1?' car.':' cars.');
    const rows=Array.from({length:n},(_,i)=>{
      const num=String(i+1).padStart(2,'0');
      return '<div><strong>Car '+num+'</strong><span>USB '+num+'</span><span>□ FSEQ</span><span>□ Audio</span></div>';
    });
    $('#assign').innerHTML=rows.join('');
  }
  count.onchange=()=>{document.dispatchEvent(new CustomEvent('lineuprequest',{detail:{count:+count.value}}));update()};
  document.addEventListener('lineupchange',e=>{formation=e.detail.count;count.value=String(formation);update()});
  $('#print').onclick=()=>{$('#sheet').open=true; window.print()};
  update();
}
function mount(el,path){
  if(!el)return;
  const run=()=>import(path).catch(()=>{
    const msg=document.createElement('p');msg.textContent='The studio could not load. Refresh this page to try again.';el.prepend(msg);
  });
  if(!('IntersectionObserver' in window))return run();
  const obs=new IntersectionObserver(entries=>{
    if(entries.some(e=>e.isIntersecting)){obs.disconnect();run()}
  },{rootMargin:'280px'});
  obs.observe(el);
}
mount($('[data-tesla-3d-studio]'),'/assets/tesla.js');
mount($('[data-home-sandbox]'),'/assets/house.js');
