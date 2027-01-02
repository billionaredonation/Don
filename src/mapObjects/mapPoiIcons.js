import { MAP_POI_ASSETS as BUILDING_ASSETS } from './mapPoiAssets.js';
import { MAP_POI_SMALL_ASSETS } from './mapPoiSmallAssets.js';
import './mapPoiIcons.css';
const MAP_POI_ASSETS = Object.freeze({...BUILDING_ASSETS, ...MAP_POI_SMALL_ASSETS});

// Only map artwork. Object IDs, map coordinates, ownership, hitboxes and actions
// continue to belong to the existing renderer and entity interaction controller.
const TYPE_TO_ART = Object.freeze({
  house:'house', hospital:'hospital', shop:'grocery', grocery_store:'grocery', food_store:'grocery',
  weapon_store:'weapon', construction_store:'construction', accessory_store:'clothing', clothing_store:'clothing',
  cafe:'cafe', gas_station:'fuel', fuel_station:'fuel', bank:'bank', bank_branch:'bank', mn_bank:'bank', bank_office:'bank',
  warehouse:'warehouse', office:'office', market:'market', station_kiosk:'kiosk',
  farm_station:'farm', mine_station:'mine', lumber_station:'lumber', fruit_factory:'foodfactory',
  metallurgy_factory:'metallurgy', wood_processing_factory:'woodfactory', tool_assembly_factory:'toolfactory',
  textile_factory:'textile', hydro_power_plant:'hydro', nuclear_power_plant:'nuclear', coal_power_plant:'coal',
  energy_substation:'substation', power_transformer:'transformer', water_treatment_plant:'water',
  ukrgaz_plant:'gas', oil_well:'oil', oil_refinery:'refinery', car_factory:'carfactory',
  car_dealer:'car', auto_service:'repair', logistics_hub:'truck', railway_station:'station', train_station:'station',
});
const SMALL_TYPE_TO_ART = Object.freeze({
  tree:'tree', rock:'rock', bench:'bench', lamp:'lamp',
  lumber_deciduous_tree:'lumber_leaf', lumber_pine_tree:'pine',
  mine_stone_node:'stone_node', mine_coal_node:'coal_node', mine_metal_node:'metal_node', mine_copper_node:'copper_node',
  farm_wheat_plant:'wheat', farm_apple_plant:'apple', farm_orange_plant:'orange', farm_corn_plant:'corn',
  farm_flax_plant:'flax', farm_cotton_plant:'cotton',
  farm_water_tower:'water_tower', farm_water_barrel:'water_barrel',
  npc:'npc', quest_npc:'quest_npc', lumber_vitya:'vitya', station_sasha:'sasha', spawn:'spawn', marker:'marker',
});
export function isLocalResourcePoi(key) { return MAP_POI_SMALL_ASSETS[key]?.local === true; }

export function getMapPoiKey(object, meta = null) {
  const p = object?.payload || {};
  const storedCategory = String(object?.category || '').trim().toLowerCase();
  const payloadCategory = String(p.category || p.kind || '').trim().toLowerCase();
  const category = (!storedCategory || storedCategory === 'marker') && payloadCategory
    ? payloadCategory : storedCategory || payloadCategory || String(meta?.category || object?.kind || object?.type || '').trim().toLowerCase();
  if (category === 'house') return 'house';
  const actualType = String(object?.type || '').trim().toLowerCase();
  const payloadType = String(p.type || p.jobType || '').trim().toLowerCase();
  const genericType = !actualType || ['marker','job','business','service'].includes(actualType);
  const resolvedType = genericType ? payloadType || actualType : actualType;
  if (resolvedType === 'farm_field') return null; // actual agricultural area, not a blip
  // Local resource artwork stays on the interactive node so existing cooldown
  // classes apply immediately, without a second city-wide representation.
  const smallKey = SMALL_TYPE_TO_ART[resolvedType];
  const override = String(p.poiArt || '');
  if (smallKey && /^(farm_)/.test(resolvedType) && MAP_POI_SMALL_ASSETS[override]?.image) return meta ? override : null;
  if (smallKey && resolvedType !== 'marker') return isLocalResourcePoi(smallKey) && !meta ? null : smallKey;
  // An old generic marker may store its actual type in payload. Never infer
  // from emoji; a coal plant and a car factory can share the same old emoji.
  for (const candidate of [meta?.type, object?.type, p.jobType, p.type, p.serviceType, p.businessType]) {
    const type = String(candidate || '').trim().toLowerCase();
    if (Object.prototype.hasOwnProperty.call(TYPE_TO_ART, type)) return TYPE_TO_ART[type];
  }
  if (genericType && /^(банк|банк mn)$/i.test(String(object?.name || '').trim())) return 'bank';
  for (const candidate of [p.jobType, p.type, p.serviceType, meta?.type, actualType]) {
    const key = SMALL_TYPE_TO_ART[String(candidate || '').trim().toLowerCase()];
    if (key && key !== 'marker') return isLocalResourcePoi(key) && !meta ? null : key;
  }
  if (resolvedType === 'marker' && category === 'marker') return 'marker';
  return null; // unknown types and physical areas keep their existing visuals.
}

export function getMapPoiState(object, key) {
  if (key !== 'house') return '';
  const p = object?.payload || {};
  if (object?.locked === true || p.locked === true) return 'locked';
  if (object?.owner_id || object?.ownerId || p.owner_id || p.ownerId || p.owned === true) return 'owned';
  return 'free';
}

export function getMapPoiSize(key) {
  if (['tree','lumber_leaf','pine'].includes(key)) return 28;
  return MAP_POI_SMALL_ASSETS[key]?.size ?? (key === 'house' ? 20 : key === 'transformer' ? 24 : 30);
}

const volumeFrames = import.meta.glob("./poiArt/*_turn.webp", {eager:true,query:"?url",import:"default"});
const volumeStills = import.meta.glob("./poiArt/*_volume.webp", {eager:true,query:"?url",import:"default"});
const SVG_NS = 'http://www.w3.org/2000/svg';
const staticSources = new Map();
const visible = new Set();
const active = new Set();
let observer;
let initialized = false;
let workTimer = null;
let dirty = true;
let focusTimer = null;
let motionObserver;
let wasMoving = false;
const playerMoving = () => window.__MN_MOBILE_PLAYER_MOVING__ === true || window.__MN_DESKTOP_PLAYER_MOVING__ === true;
const animationBlocked = () => playerMoving() || document.hidden || reducedMotion() || window.__MN_INTERIOR_ACTIVE__ === true;
function clearFocus() {
  if (focusTimer !== null) clearTimeout(focusTimer);
  focusTimer = null;
  for (const icon of [...active]) setAnimated(icon,false);
}
let focusAttempts = 0;
function queueFocus(delay = 2000) {
  if (animationBlocked() || focusTimer !== null || active.size) return;
  focusTimer = setTimeout(() => {
    focusTimer = null;
    if (animationBlocked()) return;
    const player = document.querySelector('.gta-map-viewport .gta-player-marker-self .gta-player-marker-dot');
    let best = null, bestDistance = Infinity;
    if (player) {
      const viewport = player.closest('.gta-map-viewport');
      const p = player.getBoundingClientRect();
      const x = p.left+p.width/2, y = p.top+p.height/2;
      for (const icon of visible) {
        if (!icon.isConnected || icon.closest('.gta-map-viewport') !== viewport) continue;
        const r = icon.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        const dx = x-(r.left+r.width/2), dy = y-(r.top+r.height/2);
        // Use the actual visible footprint, not a tiny circle inside it.
        if (Math.abs(dx)>Math.min(18,r.width/2+2) || Math.abs(dy)>Math.min(18,r.height/2+2)) continue;
        const d = Math.hypot(dx,dy);
        if (d < bestDistance) { best = icon; bestDistance = d; }
      }
    }
    if (best && terrainReady(best,performance.now())) setAnimated(best,true);
    // Bounded retries cover late terrain readiness and delayed DOM mounting.
    if (!active.size && ++focusAttempts < 5) queueFocus(500);
  },delay);
}
function syncMotion() {
  const moving = animationBlocked();
  if (moving) { clearFocus(); focusAttempts = 0; }
  else if (wasMoving) { focusAttempts = 0; queueFocus(); }
  wasMoving = moving;
}
function resetFocus() { clearFocus(); focusAttempts = 0; syncMotion(); queueFocus(); }

const terrainStates = new WeakMap();
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

// The terrain is the critical path. Keep the lightweight SVG icons visible
// while the district stream downloads and decodes its first texture.
function terrainReady(icon, now) {
  const viewport = icon.closest('.gta-map-viewport') || icon.ownerDocument;
  const status = viewport.dataset?.districtStream || 'legacy';
  let state = terrainStates.get(viewport);
  if (!state || state.status !== status) {
    state = {status, since:now};
    terrainStates.set(viewport,state);
  }
  if (status === 'loading') return false;
  // District images fade in for 450ms. Legacy maps have no stream status.
  return now-state.since >= (status === 'ready' ? 600 : 1200);
}

function staticSource(key) {
  if (!staticSources.has(key)) {
    const asset = MAP_POI_ASSETS[key];
    const still = volumeStills[`./poiArt/${key}_volume.webp`];
    if (still) return still;
    if (asset.image) { staticSources.set(key,asset.image); return asset.image; }
    const ground = asset.staticOnly ? '<ellipse cx="32" cy="57" rx="21" ry="4" fill="#142032" opacity=".25"/>' : '';
    const svg = ground + asset.svg;
    staticSources.set(key, `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="${SVG_NS}" viewBox="0 0 64 64">${svg}</svg>`)}`);
  }
  return staticSources.get(key);
}

function makeStaticVisual(key) {
  const image = document.createElement('img');
  image.className = 'mn-poi-static';
  image.alt = '';
  image.draggable = false;
  image.decoding = 'async';
  image.src = staticSource(key);
  return image;
}

function makeFace(markup, back) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', back ? 'mn-poi-face mn-poi-back' : 'mn-poi-face');
  svg.setAttribute('viewBox', '0 0 64 64');
  svg.setAttribute('aria-hidden', 'true');
  // Markup is from the bundled, original, trusted asset catalogue only.
  svg.innerHTML = back ? `<g transform="translate(64 0) scale(-1 1)">${markup}</g>` : markup;
  return svg;
}

function makeVolume(key) {
  const asset = MAP_POI_ASSETS[key];
  const rotor = document.createElement('span');
  rotor.className = 'mn-poi-rotor';
  const frames = volumeFrames[`./poiArt/${key}_turn.webp`];
  if (frames) {
    rotor.classList.add("mn-poi-volume-frames");
    for (const phase of [0, 1]) {
      const layer = document.createElement('span');
      layer.className = `mn-poi-volume-layer mn-poi-volume-layer-${phase}`;
      layer.style.backgroundImage = `url("${frames}")`;
      rotor.appendChild(layer);
    }
    return rotor;
  }
  if (asset.image || MAP_POI_SMALL_ASSETS[key]) {
    // A single illustrated sprite has no side geometry. Keep it readable
    // throughout the motion instead of rotating a flat plane edge-on.
    rotor.classList.add('mn-poi-illustrated-rotor');
    const face = makeStaticVisual(key);
    face.className = 'mn-poi-illustrated-face';
    rotor.appendChild(face);
    return rotor;
  }
  const rgb = asset.color.slice(1).match(/../g).map(v => parseInt(v, 16));
  for (const [x,y,length,angle,shade] of asset.walls) {
    const side = document.createElement('span');
    side.className = 'mn-poi-wall';
    const color = [35,46,61].map((v,i) => Math.round(v+(rgb[i]-v)*shade)).join(',');
    side.style.cssText = `--sx:${x/64*100}%;--sy:${y/64*100}%;--sw:${length/64*100}%;--sa:${angle}deg;--sc:rgb(${color})`;
    rotor.appendChild(side);
  }
  const markup = asset.svg + `<g class="mn-poi-fx">${asset.fx}</g>`;
  rotor.append(makeFace(markup,false),makeFace(markup,true));
  return rotor;
}

function setAnimated(icon, enabled) {
  if (enabled === active.has(icon)) return;
  if (enabled && (active.size || animationBlocked())) return;
  if (enabled) {
    const rotor = makeVolume(icon.dataset.mnPoiKey);
    icon.appendChild(rotor);
    icon.classList.add('mn-poi-animated');
    active.add(icon);
  } else {
    icon.querySelector(':scope > .mn-poi-rotor')?.remove();
    icon.classList.remove('mn-poi-animated');
    active.delete(icon);
  }
}

function reconcile() {
  for (const icon of visible) if (!icon.isConnected) releaseMapPoiIcon(icon);
  for (const icon of active) if (!icon.isConnected) releaseMapPoiIcon(icon);
  const cells = new Map();
  const cellSize = 96;
  const densityRadius = 96;
  const smooth = (a,b,v) => { const t = Math.max(0,Math.min(1,(v-a)/(b-a))); return t*t*(3-2*t); };
  const entries = [];
  for (const icon of visible) {
    if (!icon.isConnected) continue;
    const r = icon.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const gx = Math.floor(x / cellSize), gy = Math.floor(y / cellSize);
    const key = `${gx}:${gy}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push({x,y});
    const priority = Boolean(icon.closest('.mn-poi-nearby, .map-object-nearby, .map-object-selected'));
    entries.push({icon,x,y,gx,gy,priority});
  }
  for (const e of entries) {
    let density = 0;
    for (let dx=-1;dx<=1;dx++) for (let dy=-1;dy<=1;dy++) {
      for (const other of cells.get(`${e.gx+dx}:${e.gy+dy}`) || []) {
        const d = Math.hypot(e.x-other.x,e.y-other.y);
        if (d < densityRadius) density += 1-smooth(24,densityRadius,d);
        if (density >= 10) break;
      }
    }
    const distance = Math.hypot(e.x-window.innerWidth/2,e.y-window.innerHeight/2);
    const densityScale = 1 - .25*smooth(1,5,density) - .17*smooth(5,10,density);
    const distanceScale = 1 - .15*smooth(100,320,distance);
    const factor = Math.min(densityScale,distanceScale);
    const target = MAP_POI_SMALL_ASSETS[e.icon.dataset.mnPoiKey]?.local ? Math.max(.85,factor) : factor;
    const value = target.toFixed(3);
    const previous = e.icon.style.getPropertyValue('--mn-poi-density-scale');
    if (!previous || Math.abs(Number(previous)-target) >= .025) {
      e.icon.style.setProperty('--mn-poi-density-scale',value);
    }
  }
}

function runWork() {
  workTimer = null;
  if (dirty) { dirty = false; reconcile(); }
  syncMotion();
}

function scheduleWork(delay = 0) {
  if (workTimer !== null) return;
  workTimer = setTimeout(() => {
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(runWork,{timeout:500});
    } else {
      requestAnimationFrame(() => runWork());
    }
  },delay);
}

function scheduleReconcile() {
  dirty = true;
  scheduleWork(100);
}

function ensureObserver() {
  if (initialized) return;
  initialized = true;
  if (typeof IntersectionObserver !== 'function') return; // older WebViews: stable SVG fallback
  observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting && entry.intersectionRatio > 0) visible.add(entry.target);
      else visible.delete(entry.target);
    }
    for (const icon of [...active]) if (!visible.has(icon)) setAnimated(icon,false);
    scheduleReconcile();
    queueFocus();
  }, {threshold:[0,0.01]});
  motionObserver = new MutationObserver(syncMotion);
  for (const node of [document.documentElement,document.body]) {
    if (node) motionObserver.observe(node,{attributes:true,attributeFilter:['class','data-mn-player-moving']});
  }
  window.addEventListener('mn:player-teleported',resetFocus);
  document.addEventListener('visibilitychange',resetFocus);
  window.addEventListener('resize',resetFocus);
  window.matchMedia?.('(prefers-reduced-motion: reduce)')?.addEventListener?.('change',resetFocus);
  syncMotion();
  queueFocus();
  document.addEventListener('visibilitychange',scheduleReconcile);
  window.addEventListener('mn:map-camera-focus', () => { syncMotion(); scheduleReconcile(); }, {passive:true});
  window.addEventListener('resize', scheduleReconcile, {passive:true});
  window.matchMedia?.('(prefers-reduced-motion: reduce)')?.addEventListener?.('change',scheduleReconcile);
}

function stablePhase(id) {
  let hash = 0;
  for (const char of String(id || '')) hash = (Math.imul(hash,31)+char.charCodeAt(0))|0;
  return -((hash>>>0)%280)/10;
}

export function createMapPoiIcon(key, id, state='') {
  const asset = MAP_POI_ASSETS[key];
  if (!asset) return null;
  const icon = document.createElement('span');
  const staticOnly = asset.staticOnly && !volumeFrames[`./poiArt/${key}_turn.webp`];
  icon.className = staticOnly ? 'mn-poi-visual mn-poi-compact' : 'mn-poi-visual';
  icon.dataset.mnPoiKey = key;
  icon.dataset.mnPoiState = state;
  icon.setAttribute('aria-hidden','true');
  icon.style.setProperty('--mn-poi-size',`${getMapPoiSize(key)}px`);
  icon.style.setProperty('--mn-poi-base',`${asset.base/64*100}%`);
  icon.style.setProperty('--mn-poi-color',asset.color);
  icon.style.setProperty('--mn-poi-phase',`${stablePhase(id)}s`);
  if (staticOnly) {
    // One node, shared cached SVG URL, no animation observer or extra shadow node.
    icon.style.setProperty('background-image', 'url("' + staticSource(key) + '")');
  } else {
    const shadow = document.createElement('span');
    shadow.className = 'mn-poi-ground';
    icon.append(shadow,makeStaticVisual(key));
    ensureObserver();
    observer?.observe(icon);
  }
  return icon;
}

export function releaseMapPoiIcon(icon) {
  if (!icon) return;
  observer?.unobserve(icon);
  visible.delete(icon);
  if (active.has(icon)) { setAnimated(icon,false); queueFocus(); }
}

export function releaseMapPoiTree(root) {
  if (root?.matches?.('.mn-poi-visual')) releaseMapPoiIcon(root);
  root?.querySelectorAll?.('.mn-poi-visual').forEach(releaseMapPoiIcon);
}

export function setMapPoiNearby(container, enabled) {
  if (!container) return;
  const changed = container.classList.contains('mn-poi-nearby') !== Boolean(enabled);
  container.classList.toggle('mn-poi-nearby',Boolean(enabled));
  if (changed && enabled && !animationBlocked() && !active.size) { focusAttempts = 0; queueFocus(); }
  if (observer) scheduleReconcile();
}
