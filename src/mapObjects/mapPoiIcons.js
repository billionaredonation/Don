import { MAP_POI_ASSETS } from './mapPoiAssets.js';
import './mapPoiIcons.css';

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
const NON_POI_TYPE = /^(?:farm_(?:field|water_tower|water_barrel|\w+_plant)|mine_\w+_node|lumber_\w+_tree|tree|rock|bench|lamp|npc|quest_npc|lumber_vitya|station_sasha|spawn)$/;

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
  if (NON_POI_TYPE.test(genericType ? payloadType || actualType : actualType)) return null;
  // An old generic marker may store its actual type in payload. Never infer
  // from emoji; a coal plant and a car factory can share the same old emoji.
  for (const candidate of [meta?.type, object?.type, p.jobType, p.type, p.serviceType, p.businessType]) {
    const type = String(candidate || '').trim().toLowerCase();
    if (Object.prototype.hasOwnProperty.call(TYPE_TO_ART, type)) return TYPE_TO_ART[type];
  }
  if (genericType && /^(банк|банк mn)$/i.test(String(object?.name || '').trim())) return 'bank';
  return null; // work nodes, crops, NPCs and decor keep their original gameplay visuals.
}

export function getMapPoiState(object, key) {
  if (key !== 'house') return '';
  const p = object?.payload || {};
  if (object?.locked === true || p.locked === true) return 'locked';
  if (object?.owner_id || object?.ownerId || p.owner_id || p.ownerId || p.owned === true) return 'owned';
  return 'free';
}

export function getMapPoiSize(key) {
  return key === 'house' ? 26 : key === 'transformer' ? 32 : 42;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const staticSources = new Map();
const visible = new Set();
const active = new Set();
let observer;
let scheduled = 0;
let initialized = false;

function staticSource(key) {
  if (!staticSources.has(key)) {
    const svg = MAP_POI_ASSETS[key].svg;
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
  scheduled = 0;
  for (const icon of visible) if (!icon.isConnected) releaseMapPoiIcon(icon);
  for (const icon of active) if (!icon.isConnected) releaseMapPoiIcon(icon);
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  const mobile = window.matchMedia?.('(hover: none) and (pointer: coarse)')?.matches || navigator.maxTouchPoints > 0;
  const limit = mobile ? 18 : 40;
  // Only actual viewport intersections are eligible. Dense areas retain the
  // same sharp front SVG for the remainder, rather than hundreds of 3D meshes.
  const ranked = reduced || document.hidden ? [] : [...visible].filter(icon => icon.isConnected).map(icon => {
    const r = icon.getBoundingClientRect();
    const priority = icon.closest('.mn-poi-nearby, .map-object-nearby, .map-object-selected') ? -1e6 : icon.dataset.mnPoiKey === 'house' ? 1e5 : 0;
    return {icon, distance:priority+Math.hypot(r.left+r.width/2-window.innerWidth/2,r.top+r.height/2-window.innerHeight/2)};
  }).sort((a,b)=>a.distance-b.distance).slice(0,limit).map(x=>x.icon);
  const desired = new Set(ranked);
  for (const icon of [...active]) if (!desired.has(icon)) setAnimated(icon,false);
  for (const icon of desired) setAnimated(icon,true);
}

function scheduleReconcile() {
  if (!scheduled) scheduled = requestAnimationFrame(reconcile);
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
    scheduleReconcile();
  }, {threshold:[0,0.01]});
  document.addEventListener('visibilitychange',scheduleReconcile);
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
  icon.className = 'mn-poi-visual';
  icon.dataset.mnPoiKey = key;
  icon.dataset.mnPoiState = state;
  icon.setAttribute('aria-hidden','true');
  icon.style.setProperty('--mn-poi-size',`${getMapPoiSize(key)}px`);
  icon.style.setProperty('--mn-poi-base',`${asset.base/64*100}%`);
  icon.style.setProperty('--mn-poi-color',asset.color);
  icon.style.setProperty('--mn-poi-phase',`${stablePhase(id)}s`);
  const shadow = document.createElement('span');
  shadow.className = 'mn-poi-ground';
  icon.append(shadow,makeStaticVisual(key));
  ensureObserver();
  observer?.observe(icon);
  return icon;
}

export function releaseMapPoiIcon(icon) {
  if (!icon) return;
  observer?.unobserve(icon);
  visible.delete(icon);
  if (active.has(icon)) setAnimated(icon,false);
}

export function releaseMapPoiTree(root) {
  if (root?.matches?.('.mn-poi-visual')) releaseMapPoiIcon(root);
  root?.querySelectorAll?.('.mn-poi-visual').forEach(releaseMapPoiIcon);
}

export function setMapPoiNearby(container, enabled) {
  if (!container) return;
  container.classList.toggle('mn-poi-nearby',Boolean(enabled));
  if (observer) scheduleReconcile();
}
