import { enableNaturalRiverWater } from './naturalRiverWater.js';
import { enableCityWater } from './universalCityWater.js';
import './districtStream.css';

import { getCityMapAsset } from './cityMapAssets.js';
import { createTilePackReader } from './districtTilePacks.js';
// Optional configuration files only; never import city scripts or missing assets.
const cityModules = import.meta.glob('../assets/maps/*/district-config.json', { eager: true, import: 'default' });
const packIndexes = import.meta.glob('../assets/maps/*/district-packs.json', { eager: true, import: 'default' });
const packUrls = import.meta.glob('../assets/maps/*/tile-packs/*.mnpack', { eager: true, query: '?url', import: 'default' });
const readPackedTile = createTilePackReader();
function makeConfig(cityId, config) {
  const { manifest, waterSvg = '', correctedVectors = {} } = config || {};
  if (!Array.isArray(manifest?.districts) || !manifest.districts.length || !Number.isFinite(manifest.ratio) || manifest.ratio <= 0) return null;
  const waterMask = manifest.waterAsset
    ? getCityMapAsset(cityId, manifest.waterAsset)
    : '';
  const packIndex = packIndexes[`../assets/maps/${cityId}/district-packs.json`];
  function tileTable(table) {
    const result = new Map();
    if (packIndex?.version !== 1) return result;
    for (const [id, [name, offset, length]] of Object.entries(table || {})) {
      const url = packUrls[`../assets/maps/${cityId}/tile-packs/${name}.mnpack`];
      const size = packIndex.packs?.[name]?.size;
      if (url && size) result.set(id, { url, offset, length, size });
    }
    return result;
  }
  const packedTiles = tileTable(packIndex?.tiles);
  const reducedTiles = tileTable(packIndex?.reduced);
  // Tiles sharing a failed URL should share the cooldown as well.
  const failedPacks = new Map();
  async function readTile(tile, signal) {
    const {url, size, offset, length} = tile;
    const failure = failedPacks.get(url);
    if (failure && failure.until > Date.now()) throw failure.error;
    try {
      const asset = await readPackedTile(url, size, offset, length, signal);
      failedPacks.delete(url);
      return asset;
    } catch (error) {
      if (!signal?.aborted && error.name !== 'AbortError' && (cityId === 'kharkiv' || manifest.areas?.length)) {
        if (!failedPacks.has(url) || failedPacks.get(url).until <= Date.now()) {
          failedPacks.set(url,{until:Date.now()+5000, error});
          console.warn('[district-stream] pack unavailable', url, error);
        }
      }
      throw error;
    }
  }
  const knownIds = new Set(manifest.districts.map(d => d.id));
  const hasTexture = id => Boolean(correctedVectors[id] || packedTiles.has(id) ||
    reducedTiles.has(id) || getCityMapAsset(cityId, id));
function boundSvg(svg, maxSize) {
  const tag = svg.match(/<svg\b[^>]*>/i)?.[0];
  const vb = tag?.match(/\bviewBox=["']([^"']+)["']/i)?.[1]?.trim().split(/[ ,]+/).map(Number);
  if (!tag || vb?.length !== 4 || !(vb[2]>0 && vb[3]>0)) throw new Error('Invalid district SVG viewBox');
  const scale = maxSize / Math.max(vb[2], vb[3]);
  const resized = tag.replace(/\s(?:width|height)=["'][^"']*["']/gi, '').replace(/>$/, ` width="${Math.max(1,Math.round(vb[2]*scale))}" height="${Math.max(1,Math.round(vb[3]*scale))}">`);
  return svg.replace(tag, resized);
}
function hasDistrictAssets() {
  return manifest.districts.some(d => Array.isArray(d.polygons) && d.polygons.length && d.x<100&&d.y<100&&d.x+d.w>0&&d.y+d.h>0 && hasTexture(d.id));
}
async function getTexture(id, mobile, signal, closeView) {
  if (!knownIds.has(id)) throw new Error('Unknown district '+id);
  // The compact distribution covers the entire world. Full detail is optional.
  const reduced = reducedTiles.get(id);
  const packed = packedTiles.get(id);
  const url = getCityMapAsset(cityId,id);
  const maxSize=mobile?3072:4096;
  let svg=correctedVectors[id];
  const preferFull = closeView && !mobile;
  const read = tile => readTile(tile,signal);
  if (reduced && (!preferFull || !(packed || svg || url))) {
    try {
      return await read(reduced);
    } catch (error) {
      if (signal?.aborted || !(packed || svg || url)) throw error;
    }
  }
  if (!svg) {
    if (packed) {
      try {
        return await read(packed);
      } catch (error) {
        if (signal?.aborted) throw error;
        if (preferFull && reduced) return read(reduced);
        if (!url) throw error;
      }
    }
    if (!url) throw new Error('Missing district '+id);
    // Existing registry prefers SVG. Fetch only the requested district, never all seven images.
    if (!/\.svg(?:[?#]|$)/i.test(url) && !url.startsWith('data:image/svg+xml')) return {url,release(){}};
    const response=await fetch(url,{signal});
    if(!response.ok)throw new Error('District HTTP '+response.status);
    svg=await response.text();
  }
  if(signal?.aborted)throw new Error('District request cancelled');
  const blobUrl=URL.createObjectURL(new Blob([boundSvg(svg,maxSize)],{type:'image/svg+xml'}));
  return {url:blobUrl,release(){URL.revokeObjectURL(blobUrl);}};
}

  return { manifest, waterMask, waterSvg, hasDistrictAssets, getTexture, hasTexture, hasPackedTiles:packedTiles.size>0 || reducedTiles.size>0 };
}
const configs = new Map();
for (const [path, config] of Object.entries(cityModules)) {
  try { const id = path.split('/').at(-2); const entry = makeConfig(id, config); if(entry) configs.set(id,entry); }
  catch (error) { console.warn('[district-stream] invalid configuration', path, error); }
}
export function getDistrictAtlas(cityId) {
  const entry = configs.get(cityId);
  if (!entry) return null;
  // A legacy map (or the national fallback) may use a different projection.
  const overviewUrl = getCityMapAsset(cityId, 'atlas-overview') ||
    getCityMapAsset(cityId, 'district-overview');
  if (!overviewUrl) return null;
  const districts = entry.manifest.districts.filter(d =>
    d.x < 100 && d.y < 100 && d.x+d.w > 0 && d.y+d.h > 0 &&
    d.w > 0 && d.h > 0 && d.polygons?.length && entry.hasTexture(d.id));
  if (!districts.length || (!entry.manifest.areas?.length && !districts.some(d => d.kind === 'district'))) return null;
  return {
    manifest: {...entry.manifest, districts}, overviewUrl,
    getTexture: entry.getTexture, packed: entry.hasPackedTiles, waterMask: entry.waterMask,
  };
}
export function isDistrictStreaming(cityId) {
  const config=configs.get(cityId);
  if (!config?.hasDistrictAssets()) return false;
  // Packed maps cannot opt back into a legacy image that may not exist.
  if (config.hasPackedTiles || (!getCityMapAsset(cityId) && getCityMapAsset(cityId,'district-overview'))) return true;
  if (new URLSearchParams(location.search).has('mnLegacyMap')) return false;
  try { return localStorage.getItem('mn:legacy-map') !== '1'; } catch { return true; }
}
function insideRing(x, y, ring) {
  let inside = false;
  for (let i=0,j=ring.length-1;i<ring.length;j=i++) {
    const [a,b]=ring[i], [c,d]=ring[j];
    if ((b>y)!==(d>y) && x<(c-a)*(y-b)/(d-b)+a) inside=!inside;
  }
  return inside;
}
function insideDistrict(x,y,d) { return d.polygons.some(p=>insideRing(x,y,p[0])&&!p.slice(1).some(r=>insideRing(x,y,r))); }
function distance(x,y,d,ratio) {
  if(insideDistrict(x,y,d))return 0;
  let best=Infinity;
  for(const p of d.polygons) for(const ring of p) for(let i=1;i<ring.length;i++) {
    const [a,b]=ring[i-1],[c,e]=ring[i], dx=c-a,dy=(e-b)*ratio;
    const t=Math.max(0,Math.min(1,((x-a)*dx+(y-b)*ratio*dy)/(dx*dx+dy*dy||1)));
    best=Math.min(best,Math.hypot(x-a-dx*t,(y-b)*ratio-dy*t));
  }
  return best;
}
export function enableDistrictStream(viewport, { city, mapSrc, playerPosition, mobile=false }={}) {
  if(!viewport||!isDistrictStreaming(city?.id))return ()=>{};
  const {manifest,waterMask:waterAsset,waterSvg,getTexture}=configs.get(city.id);
  const {ratio}=manifest;
  // Geographic boundaries and the texture grid are independent on newer maps.
  const areas = manifest.areas;
  if (areas?.length) viewport.classList.add('mn-grid-map');
  const districts=manifest.districts.filter(d=>Array.isArray(d.polygons)&&d.polygons.length&&(d.x<100&&d.y<100&&d.x+d.w>0&&d.y+d.h>0)&&configs.get(city.id).hasTexture(d.id));
  if(!districts.length)return ()=>{};
  // Distances are in percentage points of the projected city width.
  const widthMeters=Number(manifest.extent?.[2])-Number(manifest.extent?.[0]);
  const metersPerUnit=widthMeters>0?widthMeters/100:350;
  const settings=manifest.streaming||{};
  const loadRadius=(settings.loadMeters||350)/metersPerUnit, showRadius=(settings.showMeters||100)/metersPerUnit, unloadRadius=(settings.unloadMeters||600)/metersPerUnit;
  const retryAfter=new Map();
  let visibleWanted=new Set(), closeView=false;
  let keepWanted=new Set();
  let lastReadyId=null;

  const stage=viewport.closest('.gta-map-stage');
  const layer=document.createElement('div'); layer.className='mn-district-layer'; layer.setAttribute('aria-hidden','true');
  // This overview uses the same projected world bounds as the detail tiles.
  // Keep the full terrain backdrop below the separate water mask.
  const overviewUrl=getCityMapAsset(city.id,'district-overview') || getCityMapAsset(city.id,'atlas-overview');
  const overview=overviewUrl?document.createElement('div'):null;
  if(overview){
    overview.className='mn-district-overview';
    overview.setAttribute('aria-hidden','true');
    overview.style.backgroundImage=`url(${JSON.stringify(overviewUrl)})`;
    viewport.prepend(overview);
  }
  viewport.prepend(layer);
  const attribution=document.createElement('span');attribution.className='mn-district-attribution';attribution.textContent='© OpenStreetMap contributors';stage?.append(attribution);
  const water=viewport.querySelector('.gta-map-animated-water');
  let dead=false, failed=false, started=false, running=0, queue=[], wanted=new Set(), activeId=null, last=null;
  let stopWater=()=>{}, fallbackWater=()=>{};
  const records=new Map();
  // Retain recently visited textures without keeping them in the paint tree.
  const sleepLimit=mobile?6:12;
  function sleep(rec){
    rec.el.classList.remove('is-visible');
    rec.el.remove();
    rec.status='sleeping';
    rec.lastUsed=performance.now();
    const sleeping=[...records.values()].filter(r=>r.status==='sleeping').sort((a,b)=>a.lastUsed-b.lastUsed);
    while(sleeping.length>sleepLimit)remove(sleeping.shift());
  }
  const fallback=()=>{
    if(dead||failed)return; failed=true;
    for(const rec of [...records.values()])remove(rec);
    records.clear();queue=[];wanted.clear();
    layer.style.backgroundImage=`url(${JSON.stringify(mapSrc)})`;layer.style.backgroundSize='100% 100%';layer.style.backgroundPosition='center';
    try{stopWater();}catch(e){console.warn(e);}if(water){water.classList.remove('is-ready');water.style.removeProperty('--mn-water-mask');}
    fallbackWater=enableCityWater(viewport,{city,mapSrc});
    viewport.dataset.districtStream='fallback';
  };
  // Never paint a world-sized blue canvas when a WebView drops the mask.
  // The opaque overview already contains the shorelines during load or failure.
  if (water && (waterAsset || waterSvg)) {
    // A multi-megabyte data URL exceeds Chromium's CSS custom property limit.
    const waterMask = waterAsset || URL.createObjectURL(new Blob([waterSvg], {type:'image/svg+xml'}));
    const mask = new Image();
    const hideWater = () => {
      water.classList.remove('is-ready');
      water.style.removeProperty('--mn-water-mask');
    };
    let dispose = () => {};
    stopWater = () => {
      mask.onload = mask.onerror = null;
      if (!waterAsset) URL.revokeObjectURL(waterMask);
      dispose();
      hideWater();
    };
    hideWater();
    mask.onload = () => {
      if (dead || failed) return;
      water.style.setProperty('--mn-water-mask', 'url(' + JSON.stringify(waterMask) + ')');
      const style = getComputedStyle(water);
      const applied = style.maskImage || style.webkitMaskImage;
      if (!applied || applied === 'none') {
        hideWater();
        return;
      }
      try {
        dispose = enableNaturalRiverWater(viewport,{material:city.waterMaterial || 'water'});
        water.classList.add('is-ready');
      } catch (error) {
        hideWater();
        console.warn('[district-stream] water',error);
      }
    };
    mask.onerror = hideWater;
    mask.src = waterMask;
  }
  function remove(rec){if(records.get(rec.id)!==rec)return; if(rec.status==='loading')running--;rec.status='removed';rec.controller.abort();clearTimeout(rec.timer);clearTimeout(rec.timeout);rec.el.onload=rec.el.onerror=null;rec.el.remove();rec.el.removeAttribute('src');rec.release?.();records.delete(rec.id);}
  function pump(){
    if(dead||failed)return;
    while(running<2&&queue.length){
      const d=queue.shift();if(!wanted.has(d.id)||records.has(d.id))continue;
      const el=new Image();el.className=overview?'mn-district-image mn-district-image--aligned':'mn-district-image';el.alt='';el.decoding='async';el.draggable=false;
      const z=overview&&d.kind==='district'?'3':d.kind==='countryside'?'0':d.kind==='settlement'?'1':'2';
      Object.assign(el.style,{left:`${d.x}%`,top:`${d.y}%`,width:`${d.w}%`,height:`${d.h}%`,zIndex:z});
      const rec={id:d.id,el,status:'loading',timer:0,timeout:0,controller:new AbortController(),release:null};records.set(d.id,rec);running++;
      function finish(ok){
        if(dead||failed||rec.status!=='loading')return;clearTimeout(rec.timeout);running--;el.onload=el.onerror=null;
        if(!ok){
          rec.status='error';remove(rec);retryAfter.set(d.id,Date.now()+5000);
          if (!overview || d.id===activeId) console.warn('[district-stream] failed',d.id);
          if(!started&&d.id===activeId){
            if(!overview){fallback();return;}
            started=true;
            viewport.dataset.districtStream='overview';
            if(last)update(last,true);
          }
          pump();return;
        }
        rec.status='ready';if(!wanted.has(d.id)&&!keepWanted.has(d.id)){sleep(rec);pump();return;}
        layer.append(el);requestAnimationFrame(()=>requestAnimationFrame(()=>{if(!dead&&records.get(d.id)===rec&&visibleWanted.has(d.id))el.classList.add('is-visible');}));
        const firstReady=!started;
        if(firstReady||viewport.dataset.districtStream==='overview'){started=true;viewport.dataset.districtStream='ready';}
        if(last && (firstReady||d.id===activeId))update(last,true);
        pump();
      }
      el.onload=()=>finish(true);el.onerror=()=>finish(false);rec.timeout=setTimeout(()=>finish(false),20000);
      Promise.resolve().then(()=>getTexture(d.id,mobile,rec.controller.signal,closeView)).then(asset=>{if(dead||failed||records.get(d.id)!==rec){asset.release?.();return;}rec.release=asset.release;el.src=asset.url;}).catch(()=>finish(false));
    }
  }
  // Camera bounds use the actual applied transform, not the player-centered target.
  // Logical axes remain correct even when Telegram rotates the whole stage.
  function cameraBounds(){
    const w=viewport.offsetWidth,h=viewport.offsetHeight;
    const sw=stage?.clientWidth,sh=stage?.clientHeight;
    const transform=viewport.style.transform||'';
    const m=transform.match(/translate3d\(\s*([-\d.]+)px,\s*([-\d.]+)px,\s*0(?:px)?\s*\)\s*scale\(\s*([\d.]+)\s*\)/);
    if(!m||!w||!h||!sw||!sh||!(Number(m[3])>0))return null;
    const tx=Number(m[1]),ty=Number(m[2]),scale=Number(m[3]);
    const px=100/(w*scale),py=100/(h*scale);
    return {left:50+(-sw/2-tx)*px,right:50+(sw/2-tx)*px,
      top:50+(-sh/2-ty)*py,bottom:50+(sh/2-ty)*py,px,py};
  }
  function intersectsCamera(d,b,pad){
    if(!b)return false;
    return d.x<=b.right+pad*b.px && d.x+d.w>=b.left-pad*b.px &&
      d.y<=b.bottom+pad*b.py && d.y+d.h>=b.top-pad*b.py;
  }
  // Decode before the reveal band; retain a wider hysteresis band behind it.
  const revealPad=mobile?100:140, preloadPad=mobile?260:360, retainPad=mobile?420:560;
  function update(detail,force=false){
    if(dead||failed)return;
    const x=Number(detail.x),y=Number(detail.y);if(!Number.isFinite(x)||!Number.isFinite(y))return;
    const b=cameraBounds();
    // A wide screen alone must not trigger full resolution for the whole city.
    closeView=Boolean(b && 100/b.px>10240 && b.right-b.left<10 && b.bottom-b.top<10);
    const cameraKey=b?[b.left,b.top,b.right,b.bottom].map(v=>Math.round(v*100)).join(':'):'';
    if(!force&&last&&cameraKey===last.cameraKey&&Math.hypot(x-last.x,y-last.y)<0.12&&Math.abs(Number(detail.scale||1)-last.scale)<.02)return;
    last={...last,...detail,x,y,scale:Number(detail.scale||1),cameraKey};
    const rankKind=d=>d.kind==='countryside'?2:d.kind==='settlement'?1:0;
    // On large packed maps rank only nearby polygons and tiles inside the retention band.
    const ranked=[];
    let nearest=Infinity;
    for (const d of districts) {
      const lower=Math.hypot(Math.max(d.x-x,0,x-d.x-d.w),Math.max(d.y-y,0,y-d.y-d.h)*ratio);
      if (lower > unloadRadius && !intersectsCamera(d,b,retainPad)) continue;
      const dist=lower > unloadRadius ? lower : distance(x,y,d,ratio);
      nearest=Math.min(nearest,dist);
      ranked.push({d,dist});
    }
    if (nearest > unloadRadius) {
      // Sparse maps may have no polygon around the player.
      ranked.length=0;
      for (const d of districts) ranked.push({d,dist:distance(x,y,d,ratio)});
    }
    ranked.sort((a,b)=>a.dist-b.dist||rankKind(a.d)-rankKind(b.d));
    const primary=ranked[0].d;
    // The nearest renderable tile can be outside the player's actual district.
    const area = areas?.length
      ? areas.find(a => x >= a.x && x <= a.x+a.w && y >= a.y && y <= a.y+a.h && insideDistrict(x,y,a))?.id || ''
      : ranked.find(v => v.dist === 0 && v.d.kind === 'district')?.d.id || '';
    if (activeId !== primary.id || viewport.dataset.playerDistrict !== area) {
      activeId=primary.id;
      viewport.dataset.activeDistrict=activeId;
      viewport.dataset.playerDistrict=area;
      viewport.dispatchEvent(new CustomEvent('mn:district-change', { detail: { id: activeId } }));
    }
    const primaryRecord=records.get(activeId);
    if(primaryRecord?.status==='sleeping'){primaryRecord.status='ready';layer.append(primaryRecord.el);}
    const primaryReady=primaryRecord?.status==='ready';
    if(primaryReady)lastReadyId=activeId;

    const screenIds=new Set(ranked.filter(v=>intersectsCamera(v.d,b,0)).map(v=>v.d.id));
    visibleWanted=new Set(ranked.filter((v,i)=>i===0||intersectsCamera(v.d,b,revealPad)||(!b&&v.dist<=showRadius)).map(v=>v.d.id));
    wanted=new Set(ranked.filter((v,i)=>i===0||intersectsCamera(v.d,b,preloadPad)||(!b&&v.dist<=loadRadius)).map(v=>v.d.id));
    keepWanted=new Set(ranked.filter((v,i)=>i===0||intersectsCamera(v.d,b,retainPad)||(!b&&v.dist<=unloadRadius)).map(v=>v.d.id));
    // Never hide the previous usable district while the destination is decoding.
    if(!primaryReady&&lastReadyId){wanted.add(lastReadyId);visibleWanted.add(lastReadyId);keepWanted.add(lastReadyId);}
    // First request the player's district, then all visible chunks before offscreen prefetch.
    const priority=v=>v.d.id===activeId?0:screenIds.has(v.d.id)?1:visibleWanted.has(v.d.id)?2:3;
    queue=ranked.filter(v=>wanted.has(v.d.id)&&!records.has(v.d.id)&&(started||v.d.id===primary.id)&&(!retryAfter.has(v.d.id)||retryAfter.get(v.d.id)<=Date.now())).sort((a,b)=>priority(a)-priority(b)||a.dist-b.dist).map(v=>v.d);
    for(const rec of [...records.values()]){
      if(wanted.has(rec.id)||keepWanted.has(rec.id)){
        if(rec.status==='sleeping' && wanted.has(rec.id)){
          rec.status='ready';
          layer.append(rec.el);
        }
        clearTimeout(rec.timer);rec.timer=0;
        if(rec.status==='ready'&&visibleWanted.has(rec.id))rec.el.classList.add('is-visible');
        // Once visible, retain opacity until fully outside the retention band.
        continue;
      }
      if(rec.status==='loading'){remove(rec);continue;}
      if(rec.status==='ready'&&!rec.timer){rec.el.classList.remove('is-visible');rec.timer=setTimeout(()=>{
        rec.timer=0;if(dead||records.get(rec.id)!==rec)return;
        const d=districts.find(v=>v.id===rec.id);
        if(wanted.has(rec.id)||keepWanted.has(rec.id)||intersectsCamera(d,cameraBounds(),retainPad)){
          if(d&&intersectsCamera(d,cameraBounds(),revealPad))rec.el.classList.add('is-visible');return;
        }
        sleep(rec);
      },650);}
    }
    pump();
  }
  function onCamera(e){if(e.detail?.cityId===city.id)update({...e.detail,x:playerPosition?.x??e.detail.x,y:playerPosition?.y??e.detail.y});}
  function onTeleport(e){if(e.detail?.cityId&&e.detail.cityId!==city.id)return;update({...last,...e.detail},true);}
  window.addEventListener('mn:map-camera-focus',onCamera);window.addEventListener('mn:player-teleported',onTeleport);
  viewport.dataset.districtStream='loading';
  update({x:playerPosition?.x??50,y:playerPosition?.y??50},true);
  // Refresh after initial decoding (including if the player stands still), and track camera/resize.
  const interval=setInterval(()=>{
    if(!last)return;
    let retry=false;
    for(const [id,when] of retryAfter){
      if(when<=Date.now()){retryAfter.delete(id);retry=true;}
    }
    update({...last,x:playerPosition?.x??last.x,y:playerPosition?.y??last.y},retry);
  },100);
  return ()=>{dead=true;clearInterval(interval);window.removeEventListener('mn:map-camera-focus',onCamera);window.removeEventListener('mn:player-teleported',onTeleport);for(const rec of [...records.values()])remove(rec);stopWater();fallbackWater();if(water){water.classList.remove('is-ready');water.style.removeProperty('--mn-water-mask');}layer.remove();overview?.remove();attribution.remove();viewport.classList.remove('mn-grid-map');delete viewport.dataset.districtStream;delete viewport.dataset.activeDistrict;delete viewport.dataset.playerDistrict;};
}

