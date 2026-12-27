import './kharkivAtlas.css';

// Labels use the same normalized XY coordinates as the streaming manifest.
const names = {
  shevchenkivskyi: ['Шевченковский', 40, 45],
  industrialnyi: ['Индустриальный', 60.4, 59.1],
  saltivskyi: ['Салтовский', 51.6, 49.5],
  nemyshlianskyi: ['Немышлянский', 54.4, 55.5],
  kyivskyi: ['Киевский', 48.8, 43.4],
  kholodnohirskyi: ['Холодногорский', 35.56, 50],
  novobavarskyi: ['Новобаварский', 36.37, 58.15],
  osnovianskyi: ['Основянский', 42.96, 60.78],
  slobidskyi: ['Слободской', 50.5, 59],
};
const clamp = (x, min, max) => Math.min(max, Math.max(min, x));

export function enableKharkivAtlas(root, viewport, player, src, atlas) {
  const hud = root.querySelector('.player-glass-hud');
  if (!hud || !atlas) return;
  const { manifest, getTexture } = atlas;
  const { ratio, districts } = manifest;
  const areas = districts.filter(d => names[d.id]);
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'kh-open';
  button.setAttribute('aria-haspopup', 'dialog');
  button.title = 'Карта Харькова (J)';
  button.innerHTML = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M2 5l7-3 6 3 7-3v17l-7 3-6-3-7 3ZM9 2v17M15 5v17"/></svg><span></span>';
  hud.append(button);
  const dialog = document.createElement('dialog');
  dialog.className = 'kh-map';
  dialog.setAttribute('aria-label','Карта Харькова');
  dialog.innerHTML = `
    <canvas aria-label="Карта районов и позиция игрока"></canvas>
    <div class="kh-top">
      <strong>Харьков</strong>
      <select aria-label="Район"><option value="">Весь город</option></select>
      <button data-all type="button">Вся карта</button>
    </div>
    <button class="kh-close" type="button" aria-label="Закрыть карту" autofocus>×</button>
    <div class="kh-zoom">
      <button data-plus type="button" aria-label="Приблизить">+</button>
      <button data-minus type="button" aria-label="Отдалить">−</button>
    </div>
    <button type="button" class="kh-me"><i></i><span></span></button>
    <small>© OpenStreetMap contributors</small>`;
  document.body.append(dialog);
  const find = s => dialog.querySelector(s);
  const canvas = find('canvas'), ctx = canvas.getContext('2d'), select = find('select');
  for (const d of areas) select.add(new Option(names[d.id][0], d.id));
  const image = new Image();
  let width, height, size, left, top, fit, frame = 0, timer = 0, version = 0;
  let mode = 'city', active = false;
  const pointers = new Map(), textures = new Map();

  function label() {
    const title = names[viewport.dataset.activeDistrict]?.[0] || 'Пригород';
    button.querySelector('span').textContent = title;
    button.setAttribute('aria-label', 'Открыть карту Харькова, ' + title);
    find('.kh-me span').textContent = 'Я здесь · ' + title;
  }
  viewport.addEventListener('mn:district-change', label);
  label();

  function schedule() {
    if (!frame && active) frame = requestAnimationFrame(draw);
  }
  image.onload = schedule;
  function screen(d) {
    return [left+d.x*size/100, top+d.y*size*ratio/100, d.w*size/100, d.h*size*ratio/100];
  }
  // The atlas shares the pack cache. Decode only after the user stops panning.
  function release(id) {
    const rec = textures.get(id);
    rec.controller.abort();
    rec.image?.removeAttribute('src');
    rec.asset?.release();
    textures.delete(id);
  }
  async function details(epoch) {
    const wanted = new Set();
    const queue = [];
    if (size >= Math.max(3000, 3 * Math.max(width,height))) {
      for (const d of districts) {
        const [x,y,w,h] = screen(d);
        if (x + w <= 0 || y + h <= 0 || x >= width || y >= height) continue;
        wanted.add(d.id);
        if (!textures.has(d.id)) queue.push(d);
      }
    }
    for (const id of textures.keys()) if (!wanted.has(id)) release(id);
    const worker = async () => {
      while (active && epoch === version && queue.length) {
        const d = queue.shift();
        const rec = { controller: new AbortController(), d };
        textures.set(d.id, rec);
        try {
          const asset = await getTexture(d.id, true, rec.controller.signal, false);
          if (textures.get(d.id) !== rec) { asset.release(); continue; }
          rec.asset = asset;
          rec.image = new Image();
          rec.image.src = asset.url;
          await rec.image.decode();
          rec.ready = true;
          schedule();
        } catch {
          if (textures.get(d.id) === rec) release(d.id);
          // The overview remains usable even with no connection.
        }
      }
    };
    schedule();
    await Promise.all([worker(), worker()]);
  }
  function draw() {
    frame = 0;
    ctx.fillStyle = '#16292b';
    ctx.fillRect(0,0,width,height);
    if (image.naturalWidth) ctx.drawImage(image,left,top,size,size*ratio);
    for (const rec of textures.values()) if (rec.ready) ctx.drawImage(rec.image, ...screen(rec.d));
    ctx.beginPath();
    for (const d of areas) for (const p of d.polygons) for (const ring of p) {
      ring.forEach(([x,y],i) => ctx[i ? 'lineTo' : 'moveTo'](left+size*x/100,top+size*ratio*y/100));
      ctx.closePath();
    }
    ctx.lineJoin = 'round';
    ctx.setLineDash([6,4]);
    ctx.strokeStyle = '#1c4d4a9e';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.setLineDash([]);
    const px = left + player.x * size/100, py = top + player.y * size*ratio/100;
    const boxes = [[px,py,15]];
    ctx.font = 'bold 12px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (size >= 780) for (const d of areas) {
      const [text,x,y] = names[d.id], a=left+size*x/100, b=top+size*ratio*y/100;
      const half = ctx.measureText(text).width/2;
      if (a<half || a>width-half || b<15 || b>height-15 ||
        boxes.some(([u,v,r])=>Math.abs(a-u)<r+half+7 && Math.abs(b-v)<24)) continue;
      boxes.push([a,b,half]);
      ctx.strokeStyle = '#fffefa';
      ctx.lineWidth = 4;
      ctx.strokeText(text,a,b);
      ctx.fillStyle = '#153d38';
      ctx.fillText(text,a,b);
    }
    ctx.beginPath(); ctx.arc(px,py,14,0,Math.PI*2);
    ctx.fillStyle = '#1460e43d'; ctx.fill();
    ctx.beginPath(); ctx.arc(px,py,7,0,Math.PI*2);
    ctx.fillStyle = '#1768fa'; ctx.fill();
    ctx.lineWidth=3; ctx.strokeStyle='#fff'; ctx.stroke();
  }
  function move(x,y,s) {
    size=clamp(s,fit,Math.max(fit,14000));
    left=size<width ? (width-size)/2 : clamp(x,width-size,0);
    top=size*ratio<height ? (height-size*ratio)/2 : clamp(y,height-size*ratio,0);
    schedule();
    clearTimeout(timer);
    const epoch=++version;
    timer=setTimeout(()=>details(epoch),150);
  }
  function center(x,y,s) {
    s=clamp(s,fit,Math.max(fit,14000));
    move(width/2-s*x/100,height/2-s*ratio*y/100,s);
  }
  function focus(target) {
    mode=target;
    find('[data-all]').textContent = target==='all' ? 'К городу' : 'Вся карта';
    const area=areas.find(d=>d.id===target);
    select.value=area?.id || '';
    if (target==='all') center(50,50,fit);
    else if (target==='me') center(player.x,player.y,Math.max(5200,width*5));
    else if (area) center(area.x+area.w/2,area.y+area.h/2,Math.min(width*82/area.w,height*70/area.h/ratio));
    else center(46.4,52,Math.min(width/.43,height/.39));
  }
  function resize() {
    if (!active) return;
    const x=(width/2-left)*100/size, y=(height/2-top)*100/size/ratio;
    width=canvas.clientWidth; height=canvas.clientHeight;
    fit=Math.min(width,height/ratio);
    const scale=Math.min(devicePixelRatio || 1,2);
    canvas.width=Math.round(width*scale); canvas.height=Math.round(height*scale);
    ctx.setTransform(scale,0,0,scale,0,0);
    if (mode==='free' && Number.isFinite(x)) center(x,y,size);
    else focus(mode);
  }
  function zoom(factor,x=width/2,y=height/2,dx=0,dy=0) {
    mode='free';
    find('[data-all]').textContent='Вся карта';
    const s=clamp(size*factor,fit,Math.max(fit,14000));
    move(x+dx-(x-left)*s/size, y+dy-(y-top)*s/size,s);
  }
  function touch() {
    const [a,b]=pointers.values();
    return b ? [(a[0]+b[0])/2,(a[1]+b[1])/2,Math.max(1,Math.hypot(a[0]-b[0],a[1]-b[1]))] : [...a,1];
  }
  canvas.onpointerdown=e=>{
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,[e.offsetX,e.offsetY]);
  };
  canvas.onpointermove=e=>{
    if (!pointers.has(e.pointerId)) return;
    const [a,b,r]=touch();
    pointers.set(e.pointerId,[e.offsetX,e.offsetY]);
    const [x,y,t]=touch();
    zoom(t/r,a,b,x-a,y-b);
  };
  canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=e=>pointers.delete(e.pointerId);
  canvas.onwheel=e=>{e.preventDefault();zoom(Math.exp(clamp(-e.deltaY*.002,-.7,.7)),e.offsetX,e.offsetY);};
  canvas.ondblclick=e=>zoom(1.7,e.offsetX,e.offsetY);
  find('[data-plus]').onclick=()=>zoom(1.5);
  find('[data-minus]').onclick=()=>zoom(1/1.5);
  find('[data-all]').onclick=()=>focus(mode==='all'?'city':'all');
  find('.kh-me').onclick=()=>focus('me');
  select.onchange=()=>focus(select.value || 'city');
  find('.kh-close').onclick=()=>dialog.close();
  const observer=new ResizeObserver(resize);
  function close() {
    if (!active) return;
    active=false; version++; pointers.clear();
    observer.disconnect(); clearTimeout(timer);
    cancelAnimationFrame(frame); frame=0;
    for (const id of textures.keys()) release(id);
    canvas.width=canvas.height=1;
  }
  function open() {
    if (active || window.__MN_INTERIOR_ACTIVE__ || window.__MN_PLAYER_CONTROLS_LOCKED__ ||
        window.__MN_INVENTORY_OPEN__ || window.__MN_HOUSE_SPAWN_PICKER_ACTIVE__ ||
        document.querySelector('dialog[open]')) return;
    dialog.showModal();
    window.dispatchEvent(new CustomEvent('mn:kharkiv-map-open'));
    active=true; mode='city';
    if (!image.src) image.src=src;
    resize();
    observer.observe(canvas);
  }
  function key(e) {
    if (e.code==='KeyJ' && !e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey &&
        !e.target.closest?.('input,textarea,select,[contenteditable="true"]')) {
      if (active) dialog.close();
      else if (button.getClientRects().length) open();
    }
    if (active && e.key!=='Tab') e.stopImmediatePropagation();
  }
  dialog.addEventListener('click', e=>e.stopPropagation());
  dialog.onclose=close;
  button.onclick=open;
  window.addEventListener('keydown',key,true);
  return ()=>{
    close();
    window.removeEventListener('keydown',key,true);
    viewport.removeEventListener('mn:district-change',label);
    dialog.remove(); button.remove();
  };
}
