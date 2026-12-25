// The paths below are measured against the uncropped 1672 x 941 house plate.
// Layout, image and lighting use the same transform at every device width.
document.querySelectorAll('[data-home-sandbox]').forEach(initHouse);

function initHouse(root) {
  const get = key => root.querySelector('[data-' + key + ']');
  const all = key => Array.from(root.querySelectorAll('[data-' + key + ']'));
  const canvas = get('canvas');
  const context = canvas?.getContext('2d', { alpha: false });
  if (!context) return;
  const play = get('play-toggle'), sound = get('sound-toggle'), bpm = get('bpm-slider');
  const hud = get('hud-status'), readout = get('beat-readout'), dot = get('pulse-dot');
  const width = 1672, height = 941;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const zone = name => root.querySelector('[data-zone="' + name + '"]');
  if (!zone('arches') && zone('trees')) {
    const button = zone('trees').cloneNode(false);
    button.textContent = 'Arches';
    button.dataset.zone = 'arches';
    zone('trees').before(button);
  }

  const colors = {
    redice: ['#ff193f', '#5ac7ff', '#e7f6ff'],
    holiday: ['#ff1040', '#03e786', '#ffb932'],
    gameday: ['#ff660c', '#089eff', '#f2faff'],
    cyber: ['#ff13aa', '#13dcff', '#a456ff']
  };
  const pairing = { holiday: 'holiday', gameday: 'gameday', neon: 'redice', cyber: 'cyber' };
  const zones = Object.fromEntries(all('zone').map(button =>
    [button.dataset.zone, button.getAttribute('aria-pressed') !== 'false']));
  let preset = 'holiday', palette = 'redice', tempo = Number(bpm.value);
  let playing = !motion.matches, audible = false;
  let audio, visible = false, loaded = false, failed = false;
  let beat = 0, previousBeat = -1, lastFrame = null, pending = null;

  // Rasterize the bulb cores and falloff once instead of blurring hundreds
  // of canvas strokes on every frame. Soft pools use a separate sprite.
  const sprites = new Map();
  function glow(color, bulb = true) {
    const key = color + bulb;
    if (sprites.has(key)) return sprites.get(key);
    const blob = document.createElement('canvas');
    blob.width = blob.height = 72;
    const c = blob.getContext('2d');
    const gradient = c.createRadialGradient(36, 36, 0, 36, 36, 36);
    gradient.addColorStop(0, bulb ? '#fffdf7' : color);
    gradient.addColorStop(.08, color);
    gradient.addColorStop(.18, color + (bulb ? '9a' : 'cc'));
    gradient.addColorStop(.45, color + (bulb ? '33' : '55'));
    gradient.addColorStop(1, color + '00');
    c.fillStyle = gradient;
    c.fillRect(0, 0, 72, 72);
    sprites.set(key, blob);
    return blob;
  }

  const paths = [];
  function strand(group, points, pitch = 9) {
    const path = new Path2D();
    const bulbs = [];
    path.moveTo(...points[0]);
    let length = 0, next = 0;
    for (let n = 1; n < points.length; n++) {
      const [x, y] = points[n-1], [u, v] = points[n];
      path.lineTo(u, v);
      const distance = Math.hypot(u-x, v-y);
      while (next < length + distance) {
        const t = (next - length) / distance;
        bulbs.push([x + t * (u-x), y + t * (v-y)]);
        next += pitch;
      }
      length += distance;
    }
    paths.push({group, path, bulbs});
  }
  strand('roofline', [[252,398],[526,398],[637,320],[748,402],[919,402],[1083,273],[1255,410],[1255,421],[1428,421]]);
  strand('roofline', [[523,355],[820,131],[1038,300]]);
  strand('roofline', [[382,274],[416,274],[475,233],[546,284],[613,284]]);
  strand('roofline', [[1014,278],[1074,278],[1083,273],[1273,273]]);
  const windows = [[454,294,43,56],[758,249,58,95],[826,249,56,95],[1178,294,38,52],
    [378,446,45,95],[428,446,47,95],[479,446,45,95]];
  for (const [x,y,w,h] of windows) {
    strand('windows', [[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]],10);
  }
  strand('garage', [[773,607],[773,453],[1149,453],[1149,607]]);
  strand('garage', [[1221,606],[1221,456],[1357,456],[1357,606]]);
  for (const x of [303,563,719,1188,1382]) strand('garage',[[x,603],[x,523]],9);
  for (const [x,y,u,v,top] of [[121,650,203,637,605],[203,637,256,626,598],
    [253,614,298,623,593],[1422,618,1477,626,587],[1478,626,1545,637,598],[1545,637,1631,647,606]]) {
    strand('arches', Array.from({length:31}, (_,n) => {
      const angle = Math.PI * n / 30;
      const t = (1-Math.cos(angle))/2;
      const base = y + t * (v-y);
      return [x + (u-x)*t, base - Math.sin(angle)*(base-top)];
    }), 8);
  }
  for (const [x,y,base] of [[126,240,588],[1632,239,576]]) {
    strand('trees', Array.from({length:78}, (_,n) => [
      x + Math.sin(n * 1.65) * 8, y + (base-y)*n/77
    ]), 9);
  }

  // Paint the static image only on a resize or a change of active zones.
  const plate = document.createElement('canvas');
  const still = plate.getContext('2d', {alpha:false});
  const photo = new Image();
  function resize() {
    if (!loaded || !canvas.clientWidth) return;
    const px = Math.min(width, Math.round(canvas.clientWidth * Math.min(devicePixelRatio || 1, 2)));
    if (canvas.width !== px || plate.width !== px) {
      canvas.width = plate.width = px;
      canvas.height = plate.height = Math.round(px*height/width);
      preparePlate();
    }
    draw();
  }
  function preparePlate() {
    if (!loaded) return;
    still.setTransform(plate.width/width,0,0,plate.height/height,0,0);
    still.fillStyle = '#00050e';
    still.fillRect(0,0,width,height);
    still.globalAlpha = .74;
    still.drawImage(photo,0,0,width,height);
    still.globalAlpha = 1;
    still.lineJoin = still.lineCap = 'round';
    for (const {path,group} of paths) {
      if (group === 'garage' || group === 'windows') continue;
      still.strokeStyle = zones[group] ? '#0409147a' : '#040914d6';
      still.lineWidth = group === 'trees' ? 19 : 8;
      still.stroke(path);
    }
    still.fillStyle = zones.windows ? '#0709185f' : '#070918bc';
    for (const rect of windows) still.fillRect(...rect);
  }

  // Each scene uses the same elapsed-beat clock. Changing tempo updates
  // the speed without resetting the phase or moving any of the paths.
  function cue(x,y,phase) {
    const across = x/width, rise = (650-y)/520;
    if (preset === 'holiday') return phase*.61 + rise*1.5 + across*.42;
    if (preset === 'gameday') return phase*.48 + (across < .5 ? 0 : 1);
    if (preset === 'cyber') return phase*.7 - across*2.6 + rise*.24;
    return phase*.44 - Math.abs(across-.5)*4.7;
  }
  function draw() {
    if (!loaded) return;
    const c = context;
    c.setTransform(1,0,0,1,0,0);
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
    c.drawImage(plate,0,0);
    c.setTransform(canvas.width/width,0,0,canvas.height/height,0,0);
    c.globalCompositeOperation = 'lighter';
    const tones = colors[palette];
    const lights = tones.map(t => glow(t)), glowPools = tones.map(t => glow(t,false));
    const count = preset === 'gameday' || preset === 'neon' ? 2 : 3;
    const pulse = Math.pow(1 - beat%1,3);
    const spot = (x,y,w,h,level) => {
      const value = cue(x,y,beat);
      const i = ((Math.floor(value)%count)+count)%count;
      c.globalAlpha = level * (.77 + .23*pulse);
      c.drawImage(glowPools[i],x-w/2,y-h/2,w,h);
    };
    if (zones.windows) for (const [x,y,w,h] of windows) spot(x+w/2,y+h/2,w*2.6,h*1.8,.57);
    if (zones.garage) for (const x of [303,563,719,1188,1382]) spot(x,588,104,245,.72);
    if (zones.arches) for (const x of [190,1510]) spot(x,645,300,105,.47);
    if (zones.roofline || zones.garage) {
      for (let x = 340; x < 1480; x += 190) spot(x,722,260,305,.16);
    }
    for (const {group,bulbs} of paths) {
      if (!zones[group]) continue;
      const size = group === 'trees' ? 26 : 31;
      for (const [x,y] of bulbs) {
        const value = cue(x,y,beat);
        const i = ((Math.floor(value)%count)+count)%count;
        const wave = .5 - .5 * Math.cos(value*Math.PI*2);
        c.globalAlpha = .28 + wave*.46 + pulse*.20;
        c.drawImage(lights[i],x-size/2,y-size/2,size,size);
      }
    }
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = '#ffffff29';
    c.fillRect(0,height-5,width,5);
    c.fillStyle = tones[1];
    c.fillRect(0,height-5,width*(beat%4)/4,5);
  }

  function click(index) {
    if (!audible || audio?.state !== 'running') return;
    const t = audio.currentTime;
    const oscillator = audio.createOscillator(), gain = audio.createGain();
    oscillator.frequency.setValueAtTime(index%4 ? 122 : 182,t);
    oscillator.frequency.exponentialRampToValueAtTime(52,t+.08);
    gain.gain.setValueAtTime(.0001,t);
    gain.gain.exponentialRampToValueAtTime(.19,t+.004);
    gain.gain.exponentialRampToValueAtTime(.0001,t+.12);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(t);
    oscillator.stop(t+.13);
  }
  function frame(time) {
    pending = requestAnimationFrame(frame);
    if (lastFrame !== null && time-lastFrame < 1000/32) return;
    if (lastFrame !== null) beat += (time-lastFrame)*tempo/60000;
    lastFrame = time;
    const index = Math.floor(beat);
    if (index !== previousBeat) {
      previousBeat = index;
      click(index);
      readout.textContent = 'BEAT ' + (1 + index%4) + ' / 4';
    }
    if (dot) dot.style.transform = 'scale(' + (1 + .45*Math.pow(1-beat%1,4)) + ')';
    draw();
  }
  function transport() {
    const run = playing && visible && !document.hidden && loaded;
    if (run && pending === null) pending = requestAnimationFrame(frame);
    if (!run && pending !== null) {
      cancelAnimationFrame(pending);
      pending = lastFrame = null;
    }
  }
  function sync() {
    for (const [key,value] of [['preset',preset],['palette',palette],['zone',null]]) {
      for (const button of all(key)) {
        const active = key === 'zone' ? zones[button.dataset.zone] : button.dataset[key] === value;
        button.setAttribute('aria-pressed',String(active));
        button.classList.toggle('is-active-blue',active);
      }
    }
    get('bpm-val').textContent = tempo + ' BPM';
    if (!failed) hud.textContent = [
      root.querySelector('[data-preset="'+preset+'"]').textContent,
      root.querySelector('[data-palette="'+palette+'"]').textContent,
      tempo + ' BPM'
    ].join(' · ');
    play.textContent = playing ? 'Pause' : 'Play';
    sound.textContent = audible ? 'Beat on' : 'Beat off';
    sound.setAttribute('aria-pressed',String(audible));
    sound.classList.toggle('is-active-blue',audible);
    draw();
    transport();
  }
  for (const button of all('preset')) button.addEventListener('click', () => {
    preset = button.dataset.preset;
    palette = pairing[preset];
    sync();
  });
  for (const button of all('palette')) button.addEventListener('click', () => {
    palette = button.dataset.palette;
    sync();
  });
  for (const button of all('zone')) button.addEventListener('click', () => {
    const key = button.dataset.zone;
    zones[key] = !zones[key];
    preparePlate();
    sync();
  });
  bpm.addEventListener('input', () => { tempo = Number(bpm.value); sync(); });
  play.addEventListener('click', () => { playing = !playing; sync(); });
  sound.addEventListener('click', async () => {
    audible = !audible;
    if (audible) {
      try {
        audio ||= new (window.AudioContext || window.webkitAudioContext)();
        if (audio.state !== 'running') await audio.resume();
      } catch {
        audible = false;
        sound.disabled = true;
        sound.title = 'Audio is unavailable on this device.';
      }
    }
    sync();
  });
  document.addEventListener('visibilitychange',transport);
  motion.addEventListener?.('change', e => { if (e.matches) { playing = false; sync(); } });
  photo.onload = () => { loaded = true; resize(); transport(); };
  photo.onerror = () => {
    failed = true;
    hud.textContent = 'House image unavailable. Reload to try again.';
    root.querySelectorAll('button,input').forEach(el => el.disabled = true);
  };
  const start = () => { if (!photo.src) photo.src = '/media/house.webp'; };
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) { start(); resize(); }
      transport();
    });
    observer.observe(root);
  } else { visible = true; start(); }
  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(canvas);
  else window.addEventListener('resize',resize);
  sync();
}
