import './kharkivAtlas.css';

// Labels use the same normalized XY coordinates as the streaming manifest.
const cityLabels = {
  kharkiv: {
    shevchenkivskyi: ['Шевченковский', 40, 45],
    industrialnyi: ['Индустриальный', 60.4, 59.1],
    saltivskyi: ['Салтовский', 51.6, 49.5],
    nemyshlianskyi: ['Немышлянский', 54.4, 55.5],
    kyivskyi: ['Киевский', 48.8, 43.4],
    kholodnohirskyi: ['Холодногорский', 35.56, 50],
    novobavarskyi: ['Новобаварский', 36.37, 58.15],
    osnovianskyi: ['Основянский', 42.96, 60.78],
    slobidskyi: ['Слободской', 50.5, 59],
  },
  zaporizhzhia: {
    oleksandrivskyi: ['Александровский', 48.16, 66.08],
    zavodskyi: ['Заводский', 47.95, 37.86],
    kosmichnyi: ['Космический', 55.99, 84.87],
    dniprovskyi: ['Днепровский', 18.91, 45.98],
    voznesenivskyi: ['Вознесеновский', 36.4, 61.83],
    khortytskyi: ['Хортицкий', 16.43, 67.07],
    shevchenkivskyi: ['Шевченковский', 60.68, 55.97],
  },
  kyiv: {
    darnytskyi: ['Дарницкий', 73.82, 52.46],
    dniprovskyi: ['Днепровский', 56.39, 42.76],
    desnianskyi: ['Деснянский', 65.8, 37.1],
    obolonskyi: ['Оболонский', 38.34, 26.92],
    podilskyi: ['Подольский', 38.27, 36.29],
    holosiivskyi: ['Голосеевский', 50.31, 60.2],
    sviatoshynskyi: ['Святошинский', 24.43, 41.07],
    pecherskyi: ['Печерский', 52.98, 50.37],
    shevchenkivskyi: ['Шевченковский', 41.55, 42.16],
    solomianskyi: ['Соломенский', 42.5, 50.14],
  },
  dnipro: {
    novokodatskyi: ['Новокодакский', 27.84, 45.06],
    amur_nyzhnodniprovskyi: ['Амур-Нижнеднепровский', 44.16, 23.59],
    samarskyi: ['Самарский', 76.01, 68.96],
    sobornyi: ['Соборный', 64.9, 61.45],
    shevchenkivskyi: ['Шевченковский', 49.94, 81.33],
    chechelivskyi: ['Чечеловский', 44.38, 67],
    industrialnyi: ['Индустриальный', 70.49, 23.92],
    tsentralnyi: ['Центральный', 57.03, 43.09],
  },
};
const clamp = (x, min, max) => Math.min(max, Math.max(min, x));

// Older Home bundles pass the map URL in place of a city descriptor.
export function enableKharkivAtlas(root, viewport, player, mapSrc, atlas) {
  if (!atlas) return;
  return enableCityAtlas(root, viewport, player, { id: 'kharkiv', name: 'Харьков' }, {
    ...atlas,
    overviewUrl: atlas.overviewUrl || mapSrc,
    packed: atlas.packed ?? true,
  });
}

export function enableCityAtlas(root, viewport, player, city, atlas) {
  const hud = root.querySelector('.player-glass-hud');
  if (!hud || !atlas) return;
  const { manifest, getTexture, overviewUrl, packed } = atlas;
  const { ratio, districts } = manifest;
  const names = manifest.areas?.length
    ? Object.fromEntries(manifest.areas.map(a => [a.id, a.label]))
    : cityLabels[city.id] || {};
  const areas = manifest.areas?.length ? manifest.areas
    : districts.filter(d => d.kind === 'district' && names[d.id]);
  const places = (manifest.places || []).map((p,i) => ({...p, id:'place_'+i}))
    .sort((a,b) => a.name.localeCompare(b.name, 'ru', {numeric:true}));
  if (!areas.length) return;
  const cityTitle = city.name;
  const minX = Math.min(...areas.map(d=>d.x)), minY = Math.min(...areas.map(d=>d.y));
  const maxX = Math.max(...areas.map(d=>d.x+d.w)), maxY = Math.max(...areas.map(d=>d.y+d.h));
  const bounds = {x:minX, y:minY, w:maxX-minX, h:maxY-minY};
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'kh-open';
  button.setAttribute('aria-haspopup', 'dialog');
  button.title = 'Карта города · ' + cityTitle + ' (J)';
  button.innerHTML = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M2 5l7-3 6 3 7-3v17l-7 3-6-3-7 3ZM9 2v17M15 5v17"/></svg><span></span>';
  hud.append(button);
  const dialog = document.createElement('dialog');
  dialog.className = 'kh-map';
  dialog.dataset.city = city.id;
  dialog.setAttribute('aria-label','Карта города · ' + cityTitle);
  dialog.innerHTML = `
    <canvas aria-label="Карта районов и позиция игрока"></canvas>
    <div class="kh-top">
      <strong></strong>
      <select aria-label="Район"><option value="">Весь город</option></select>
      <button data-all type="button">Вся карта</button>
    </div>
    <button class="kh-close" type="button" aria-label="Закрыть карту" autofocus>×</button>
    <div class="kh-zoom">
      <button data-plus type="button" aria-label="Приблизить">+</button>
      <button data-minus type="button" aria-label="Отдалить">−</button>
    </div>
    <button type="button" class="kh-me"><i></i><span></span></button>
    <div class="kh-status" role="status" hidden>
      <span></span><button type="button" hidden>Повторить</button>
    </div>
    <small><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a></small>`;
  document.body.append(dialog);
  const find = s => dialog.querySelector(s);
  const canvas = find('canvas'), ctx = canvas.getContext('2d'), select = find('select');
  find('strong').textContent = cityTitle;
  for (const d of areas) if (d.kind === 'district') select.add(new Option(names[d.id][0], d.id));
  if (places.length) {
    select.setAttribute('aria-label','Районы и населённые пункты');
    for (const [kind, title] of [['local','Места в городе'],['suburb','Пригород']]) {
      const group = document.createElement('optgroup');
      group.label = title;
      for (const p of places) if (p.kind === kind) group.append(new Option(p.name, p.id));
      if (group.children.length) select.append(group);
    }
  }
  const controls = [...dialog.querySelectorAll('.kh-top,.kh-zoom,.kh-close,.kh-me,small')];
  const image = new Image();
  let width, height, size, left, top, fit, frame = 0, timer = 0, version = 0;
  let mode = 'city', active = false;
  const pointers = new Map(), textures = new Map();

  function label() {
    const title = names[viewport.dataset.playerDistrict ?? viewport.dataset.activeDistrict]?.[0] || 'Пригород';
    button.querySelector('span').textContent = title;
    button.setAttribute('aria-label', 'Открыть карту · ' + cityTitle + ', ' + title);
    find('.kh-me span').textContent = 'Я здесь · ' + title;
  }
  viewport.addEventListener('mn:district-change', label);
  label();

  function schedule() {
    if (!frame && active) frame = requestAnimationFrame(draw);
  }
  const status = find('.kh-status'), retry = status.querySelector('button');
  function loadOverview() {
    status.hidden = false;
    retry.hidden = true;
    status.querySelector('span').textContent = 'Загрузка карты…';
    image.src = overviewUrl;
  }
  retry.onclick = loadOverview;
  image.onload = () => { status.hidden = true; schedule(); };
  image.onerror = () => {
    status.hidden = false;
    retry.hidden = false;
    status.querySelector('span').textContent = 'Не удалось загрузить карту';
  };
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
    if (size >= (packed ? Math.max(3000, 3 * Math.max(width,height)) : 4100)) {
      for (const d of districts) {
        const [x,y,w,h] = screen(d);
        if (x + w <= 0 || y + h <= 0 || x >= width || y >= height) continue;
        if (!packed && Math.max(w,h) < 280) continue;
        queue.push(d);
      }
      if (!packed) {
        // The unpacked cities use large standalone assets. Bound their decoded memory.
        const cost = d => {
          const [x,y,w,h]=screen(d);
          return Math.hypot(Math.max(0,x-width/2,width/2-x-w), Math.max(0,y-height/2,height/2-y-h))
            + (d.kind==='district'?0:1);
        };
        queue.sort((a,b)=>cost(a)-cost(b));
        queue.splice(3);
      }
      for (const d of queue) {
        wanted.add(d.id);
      }
    }
    for (const id of textures.keys()) if (!wanted.has(id)) release(id);
    const worker = async () => {
      while (active && epoch === version && queue.length) {
        const d = queue.shift();
        if (textures.has(d.id)) continue;
        const rec = { controller: new AbortController(), d };
        textures.set(d.id, rec);
        try {
          const asset = await getTexture(d.id, true, rec.controller.signal, false);
          if (textures.get(d.id) !== rec) { asset.release(); continue; }
          rec.asset = asset;
          rec.image = new Image();
          rec.image.src = asset.url;
          await rec.image.decode();
          if (textures.get(d.id) !== rec) continue;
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
    // Keep district artwork above countryside regardless of network response order.
    const priority = rec => rec.d.kind==='district' ? 2 : rec.d.kind==='settlement' ? 1 : 0;
    const visible = [...textures.values()].filter(r=>r.ready).sort((a,b)=>priority(a)-priority(b));
    for (const rec of visible) ctx.drawImage(rec.image, ...screen(rec.d));
    const selected = areas.find(d=>d.id===mode);
    if (selected) {
      ctx.beginPath();
      for (const poly of selected.polygons) for (const ring of poly) {
        ring.forEach(([x,y],i)=>ctx[i?'lineTo':'moveTo'](left+size*x/100,top+size*ratio*y/100));
        ctx.closePath();
      }
      ctx.fillStyle = '#1173c51a';
      ctx.fill('evenodd');
      ctx.strokeStyle = '#1267ae';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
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
    const reserved = controls.map(el=>el.getBoundingClientRect());
    ctx.font = 'bold 12px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const point = places.find(p=>p.id === mode);
    const labels = areas.filter(a=>a.kind==='district').map(d=>names[d.id]);
    const localThreshold = labels.length ? 1700 : 480;
    for (const p of places) {
      if (p === point || size < (p.kind === 'local' ? localThreshold : 550)) continue;
      labels.push([p.name,...p.point]);
    }
    if (point) {
      const [x,y] = point.point;
      const a = left+size*x/100, b = top+size*ratio*y/100;
      ctx.beginPath(); ctx.arc(a,b,6,0,Math.PI*2);
      ctx.fillStyle = '#b44818'; ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
      boxes.push([a,b,9]);
      labels.unshift([point.name,x,y-28*100/(size*ratio)]);
    }
    for (const [text,x,y] of labels) {
      const a=left+size*x/100, b=top+size*ratio*y/100;
      const half = ctx.measureText(text).width/2;
      if (a<half || a>width-half || b<15 || b>height-15 ||
        reserved.some(r=>a+half+4>r.left && a-half-4<r.right && b+10>r.top && b-10<r.bottom) ||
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
    const place=places.find(p=>p.id===target);
    select.value=place?.id || (area?.kind === 'district' ? area.id : '');
    if (target==='all') center(50,50,fit);
    else if (target==='me') center(player.x,player.y,Math.max(5200,width*5));
    else if (place) {
      // Keep places near the edge clear of the toolbar, even on a tall screen.
      const [x,y]=place.point;
      center(x,y,Math.max(3600,width*4,8500/(ratio*Math.min(y,100-y))));
    }
    else if (area) center(area.x+area.w/2,area.y+area.h/2,Math.min(width*82/area.w,height*70/area.h/ratio));
    else center(bounds.x+bounds.w/2,bounds.y+bounds.h/2,
      Math.min(width*91/bounds.w,height*83/(bounds.h*ratio)));
  }
  function resize() {
    if (!active) return;
    const x=(width/2-left)*100/size, y=(height/2-top)*100/size/ratio;
    width=canvas.clientWidth; height=canvas.clientHeight;
    fit=Math.min(width,height/ratio);
    // Keep the marker clear of the toolbar when viewing an outlying settlement.
    const inset=Math.min(78,height*.22);
    const yAtFit=(height-fit*ratio)/2+player.y*fit*ratio/100;
    if (yAtFit<inset || yAtFit>height-inset) {
      const offset=Math.abs(player.y/100-.5);
      if (offset>0) fit=Math.min(fit,(height/2-inset)/(offset*ratio));
    }
    const scale=Math.min(devicePixelRatio || 1,2);
    canvas.width=Math.round(width*scale); canvas.height=Math.round(height*scale);
    ctx.setTransform(scale,0,0,scale,0,0);
    if (mode==='free' && Number.isFinite(x)) center(x,y,size);
    else focus(mode);
  }
  function zoom(factor,x=width/2,y=height/2,dx=0,dy=0) {
    mode='free';
    select.value='';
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
    window.dispatchEvent(new CustomEvent('mn:city-map-open'));
    active=true; mode='city';
    if (!image.src || (image.complete && !image.naturalWidth)) loadOverview();
    resize();
    const px=left+player.x*size/100, py=top+player.y*size*ratio/100;
    if (px<12 || px>width-12 || py<72 || py>height-72) focus('all');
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
    image.onload=image.onerror=null;
    image.removeAttribute('src');
    window.removeEventListener('keydown',key,true);
    viewport.removeEventListener('mn:district-change',label);
    dialog.remove(); button.remove();
  };
}
