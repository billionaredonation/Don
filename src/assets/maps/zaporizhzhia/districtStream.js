import manifest from './district-assets/manifest.json';
import waterMask from './district-assets/water.svg?url';
import { enableNaturalRiverWater } from './naturalRiverWater.js';
import { enableCityWater } from './universalCityWater.js';
import './districtStream.css';

import texture0 from './district-assets/dniprovskyi-mobile.webp?url';
import texture1 from './district-assets/dniprovskyi.webp?url';
import texture2 from './district-assets/khortytskyi-mobile.webp?url';
import texture3 from './district-assets/khortytskyi.webp?url';
import texture4 from './district-assets/kosmichnyi-mobile.webp?url';
import texture5 from './district-assets/kosmichnyi.webp?url';
import texture6 from './district-assets/oleksandrivskyi-mobile.webp?url';
import texture7 from './district-assets/oleksandrivskyi.webp?url';
import texture8 from './district-assets/shevchenkivskyi-mobile.webp?url';
import texture9 from './district-assets/shevchenkivskyi.webp?url';
import texture10 from './district-assets/voznesenivskyi-mobile.webp?url';
import texture11 from './district-assets/voznesenivskyi.webp?url';
import texture12 from './district-assets/zavodskyi-mobile.webp?url';
import texture13 from './district-assets/zavodskyi.webp?url';
const urls = {
  './district-assets/dniprovskyi-mobile.webp': texture0,
  './district-assets/dniprovskyi.webp': texture1,
  './district-assets/khortytskyi-mobile.webp': texture2,
  './district-assets/khortytskyi.webp': texture3,
  './district-assets/kosmichnyi-mobile.webp': texture4,
  './district-assets/kosmichnyi.webp': texture5,
  './district-assets/oleksandrivskyi-mobile.webp': texture6,
  './district-assets/oleksandrivskyi.webp': texture7,
  './district-assets/shevchenkivskyi-mobile.webp': texture8,
  './district-assets/shevchenkivskyi.webp': texture9,
  './district-assets/voznesenivskyi-mobile.webp': texture10,
  './district-assets/voznesenivskyi.webp': texture11,
  './district-assets/zavodskyi-mobile.webp': texture12,
  './district-assets/zavodskyi.webp': texture13
};
const districts = manifest.districts;
export function isDistrictStreaming(cityId) {
  if (cityId !== 'zaporizhzhia' || new URLSearchParams(location.search).has('mnLegacyMap')) return false;
  try { return localStorage.getItem('mn:legacy-map') !== '1'; } catch { return true; }
}
const urlFor = (id, mobile) => urls[`./district-assets/${id}${mobile ? '-mobile' : ''}.webp`];
function insideRing(x, y, ring) {
  let inside = false;
  for (let i=0,j=ring.length-1;i<ring.length;j=i++) {
    const [a,b]=ring[i], [c,d]=ring[j];
    if ((b>y)!==(d>y) && x<(c-a)*(y-b)/(d-b)+a) inside=!inside;
  }
  return inside;
}
function insideDistrict(x,y,d) { return d.polygons.some(p=>insideRing(x,y,p[0])&&!p.slice(1).some(r=>insideRing(x,y,r))); }
function distance(x,y,d) {
  if(insideDistrict(x,y,d))return 0;
  let best=Infinity;
  for(const p of d.polygons) for(const ring of p) for(let i=1;i<ring.length;i++) {
    const [a,b]=ring[i-1],[c,e]=ring[i], dx=c-a,dy=(e-b)*manifest.ratio;
    const t=Math.max(0,Math.min(1,((x-a)*dx+(y-b)*manifest.ratio*dy)/(dx*dx+dy*dy||1)));
    best=Math.min(best,Math.hypot(x-a-dx*t,(y-b)*manifest.ratio-dy*t));
  }
  return best;
}
export function enableDistrictStream(viewport, { city, mapSrc, playerPosition, mobile=false }={}) {
  if(!viewport||!isDistrictStreaming(city?.id))return ()=>{};
  const stage=viewport.closest('.gta-map-stage');
  const layer=document.createElement('div'); layer.className='mn-district-layer'; layer.setAttribute('aria-hidden','true');
  viewport.prepend(layer);
  const attribution=document.createElement('span');attribution.className='mn-district-attribution';attribution.textContent='© OpenStreetMap contributors';stage?.append(attribution);
  const water=viewport.querySelector('.gta-map-animated-water');
  let dead=false, failed=false, started=false, running=0, queue=[], wanted=new Set(), activeId=null, last=null;
  let stopWater=()=>{}, fallbackWater=()=>{};
  const records=new Map();
  const fallback=()=>{
    if(dead||failed)return; failed=true;
    for(const rec of records.values()){clearTimeout(rec.timer);clearTimeout(rec.timeout);rec.el.onload=rec.el.onerror=null;rec.el.remove();}
    records.clear();queue=[];wanted.clear();
    layer.style.backgroundImage=`url(${JSON.stringify(mapSrc)})`;layer.style.backgroundSize='contain';layer.style.backgroundPosition='center';
    stopWater();if(water){water.classList.remove('is-ready');water.style.removeProperty('--mn-water-mask');}
    fallbackWater=enableCityWater(viewport,{city,mapSrc});
    viewport.dataset.districtStream='fallback';
  };
  if(water){water.style.setProperty('--mn-water-mask',`url(${JSON.stringify(waterMask)})`);water.classList.add('is-ready');try{stopWater=enableNaturalRiverWater(viewport,{material:city.waterMaterial||'water'});}catch(e){console.warn('[district-stream] water',e);}}
  function remove(rec){clearTimeout(rec.timer);clearTimeout(rec.timeout);rec.el.onload=rec.el.onerror=null;rec.el.remove();rec.el.removeAttribute('src');records.delete(rec.id);}
  function pump(){
    if(dead||failed)return;
    while(running<2&&queue.length){
      const d=queue.shift();if(!wanted.has(d.id)||records.has(d.id))continue;
      const el=new Image();el.className='mn-district-image';el.alt='';el.decoding='async';el.draggable=false;
      Object.assign(el.style,{left:`${d.x}%`,top:`${d.y}%`,width:`${d.w}%`,height:`${d.h}%`});
      const rec={id:d.id,el,status:'loading',timer:0,timeout:0};records.set(d.id,rec);running++;
      function finish(ok){
        if(dead||failed||rec.status!=='loading')return;clearTimeout(rec.timeout);running--;el.onload=el.onerror=null;
        if(!ok){remove(rec);console.warn('[district-stream] failed',d.id);fallback();return;}
        rec.status='ready';if(!wanted.has(d.id)){remove(rec);pump();return;}
        layer.append(el);requestAnimationFrame(()=>requestAnimationFrame(()=>{if(!dead&&records.get(d.id)===rec)el.classList.add('is-visible');}));
        if(!started){started=true;viewport.dataset.districtStream='ready';if(last)update(last,true);}
        pump();
      }
      el.onload=()=>finish(true);el.onerror=()=>finish(false);rec.timeout=setTimeout(()=>finish(false),20000);
      el.src=urlFor(d.id,mobile)||urlFor(d.id,false)||'';
    }
  }
  function update(detail,force=false){
    if(dead||failed)return;
    const x=Number(detail.x),y=Number(detail.y);if(!Number.isFinite(x)||!Number.isFinite(y))return;
    if(!force&&last&&Math.hypot(x-last.x,y-last.y)<0.12&&Math.abs(Number(detail.scale||1)-last.scale)<.02)return;
    last={x,y,scale:Number(detail.scale||1)};
    const ranked=districts.map(d=>({d,dist:distance(x,y,d)})).sort((a,b)=>a.dist-b.dist);
    const primary=ranked[0].d;activeId=primary.id;viewport.dataset.activeDistrict=activeId;
    const ww=Number(detail.worldWidth)||viewport.clientWidth||1200, wh=Number(detail.worldHeight)||viewport.clientHeight||760;
    const scale=Math.max(.2,Number(detail.scale)||1.5);
    // Use actual visible world radius plus anticipatory margin; always load nearest district first.
    const radius=Math.min(24,Math.max(3,Math.hypot((stage?.clientWidth||800)/ww,(stage?.clientHeight||500)/wh*manifest.ratio)*50/scale+2));
    wanted=new Set(ranked.filter((v,i)=>i===0||v.dist<=radius).map(v=>v.d.id));
    // On entry, enqueue only the player's district until it has loaded.
    queue=ranked.filter(v=>wanted.has(v.d.id)&&!records.has(v.d.id)&&(started||v.d.id===primary.id)).map(v=>v.d);
    for(const rec of records.values()){
      const dist=ranked.find(v=>v.d.id===rec.id)?.dist??Infinity;
      if(wanted.has(rec.id)||dist<=radius+3){clearTimeout(rec.timer);rec.timer=0;if(rec.status==='ready')rec.el.classList.add('is-visible');continue;}
      if(rec.status==='ready'&&!rec.timer){rec.el.classList.remove('is-visible');rec.timer=setTimeout(()=>{rec.timer=0;if(!wanted.has(rec.id)&&!dead)remove(rec);},650);}
    }
    pump();
  }
  function onCamera(e){if(e.detail?.cityId===city.id)update(e.detail);}
  function onTeleport(e){update({...last,...e.detail},true);}
  window.addEventListener('mn:map-camera-focus',onCamera);window.addEventListener('mn:player-teleport',onTeleport);
  viewport.dataset.districtStream='loading';
  update({x:playerPosition?.x??50,y:playerPosition?.y??50},true);
  // Refresh after initial decoding (including if the player stands still), and track camera/resize.
  const interval=setInterval(()=>{if(last)update(last,true);},350);
  return ()=>{dead=true;clearInterval(interval);window.removeEventListener('mn:map-camera-focus',onCamera);window.removeEventListener('mn:player-teleport',onTeleport);for(const rec of [...records.values()])remove(rec);stopWater();fallbackWater();if(water){water.classList.remove('is-ready');water.style.removeProperty('--mn-water-mask');}layer.remove();attribution.remove();delete viewport.dataset.districtStream;delete viewport.dataset.activeDistrict;};
}
