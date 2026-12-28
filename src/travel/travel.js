// Only static maps and local controls are used here. Do not import player/network/state.
import { cities } from '../cities/index.js';
import { getSpawnPoints } from '../spawn/spawnPoints.js';
import { getCityMapAsset, getCityMapUrl } from '../map/cityMapAssets.js';
import { getDistrictAtlas, enableDistrictStream, isDistrictStreaming } from '../map/districtStream.js';
import { enableCityAtlas } from '../map/kharkivAtlas.js';
import { enableCityWater } from '../map/universalCityWater.js';
import { enableMapControls, isLowPowerDevice } from '../controls/mapControls.js';
import { getStreetCameraStartScale } from '../config/cameraTuning.js';
import { MOVEMENT_CONFIG as speed } from '../config/movement.js';
import '../../pages/home/mn-water.css';
import './travel.css';

const $ = s=>document.querySelector(s);
const root=$('.home'), stage=$('.gta-map-stage'), picker=$('#picker'), input=$('#search');
const list=$('#choices'), filter=$('#filter'), status=$('#status'), stick=$('#stick');
const embedded=window.parent!==window;
const originId=new URLSearchParams(location.search).get('city');
const start=Object.hasOwn(cities,originId) ? originId : 'lviv';
const mobile=matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints>0;
const sorted=Object.values(cities).sort((a,b)=>a.name.localeCompare(b.name,'ru'));
const withAtlas=new Set(sorted.filter(c=>getDistrictAtlas(c.id) && isDistrictStreaming(c.id)).map(c=>c.id));
const names={
  kyiv:'київ киев kiev', zaporizhzhia:'запоріжжя зп', lviv:'львів', kharkiv:'харків харьков',
  dnipro:'дніпро', odesa:'одеса odessa', lutsk:'луцьк', rivne:'рівне', ternopil:'тернопіль',
  khmelnytskyi:'хмельницький', 'ivano-frankivsk':'івано-франківськ', vinnytsia:'вінниця',
  chernivtsi:'чернівці', chernihiv:'чернігів', cherkasy:'черкаси', mykolaiv:'миколаїв',
  kropyvnytskyi:'кропивницький', donetsk:'донецьк', luhansk:'луганськ', crimea:'крим', sumy:'суми'
};
const normalize=s=>s.toLowerCase().replace(/ё/g,'е').replace(/[\s-]/g,'');
let world=null, request=0, selected=start, onlyAtlas=false;
const keys=new Set();
let axisX=0,axisY=0,pointer=null,animation=0,last=0;
function resetStick(){
  axisX=axisY=0; pointer=null;
  stick.firstElementChild.style.transform='';
}
function stop(){
  keys.clear();resetStick();
  cancelAnimationFrame(animation);animation=0;
}
function render(){
  const fragment=document.createDocumentFragment(), query=normalize(input.value);
  let count=0;
  for(const city of sorted){
    if(onlyAtlas&&!withAtlas.has(city.id))continue;
    if(![city.name,city.id,names[city.id]||''].some(s=>normalize(s).includes(query)))continue;
    const b=document.createElement('button');
    b.dataset.id=city.id;
    b.setAttribute('aria-current',String(selected===city.id));
    const text=document.createElement('span');
    text.textContent=city.name;
    b.append(text);
    if(withAtlas.has(city.id)){
      const mark=document.createElement('small');mark.textContent='Атлас';b.append(mark);
    }
    const arrow=document.createElement('b');
    arrow.textContent=selected===city.id?'✓':'›';
    b.append(arrow);
    b.onclick=()=>{picker.close();visit(city.id);};
    fragment.append(b);
    count++;
  }
  if(!count){
    const empty=document.createElement('p');empty.textContent='Нет совпадений. Измени поиск или фильтр.';
    fragment.append(empty);
  }
  list.replaceChildren(fragment);
  list.scrollTop=0;
  $('#count').textContent=count+' из '+sorted.length;
}
function choose(){
  if(document.querySelector('dialog[open]'))return;
  stop(); input.value='';onlyAtlas=false;filter.setAttribute('aria-pressed','false');
  render();picker.showModal();
  if(!mobile)input.focus();
}
input.oninput=render;
input.onkeydown=e=>{
  if(e.key==='Enter' && list.querySelectorAll('button').length===1)list.querySelector('button').click();
};
filter.onclick=()=>{onlyAtlas=!onlyAtlas;filter.setAttribute('aria-pressed',String(onlyAtlas));render();};
$('#cities').onclick=choose;
$('#dismiss').onclick=()=>picker.close();
function exit(){
  if(embedded)window.parent.postMessage('mn:travel:exit',location.origin);
  else visit(start);
}
$('#back').onclick=exit;
if(!embedded)$('#back').textContent='К старту';

function move(x,y,jump=false){
  if(!world)return;
  const {pos,marker,camera,id}=world;
  const dx=x-pos.x, dy=(y-pos.y)*world.ratio;
  pos.x=Math.min(99.9,Math.max(.1,x));
  pos.y=Math.min(99.9,Math.max(.1,y));
  if(dx||dy)marker.style.setProperty('--bearing',Math.atan2(dx,-dy)+'rad');
  marker.style.left=pos.x+'%';marker.style.top=pos.y+'%';
  camera.focusOnPlayer(pos.x,pos.y);
  $('#coords').textContent='X '+pos.x.toFixed(2)+'   Y '+pos.y.toFixed(2);
  if(jump)window.dispatchEvent(new CustomEvent('mn:player-teleported',{detail:{cityId:id,x:pos.x,y:pos.y}}));
}
function spawn(index){
  if(!world)return;
  const points=getSpawnPoints(world.id);
  world.index=index%points.length;
  const p=points[world.index];
  move(p.x,p.y,true);
  $('#spawn').textContent='Точка '+(world.index+1)+'/'+points.length;
}
$('#spawn').onclick=()=>{if(world)spawn(world.index+1);};

async function visit(id){
  const token=++request;
  stop();
  const city=cities[id];
  const atlas=withAtlas.has(id)?getDistrictAtlas(id):null;
  const mapSrc=atlas?.overviewUrl || getCityMapAsset(id) || getCityMapUrl(id);
  status.textContent='Загрузка · '+city.name;
  status.hidden=false;
  const base=new Image();
  base.src=mapSrc;
  try {
    await base.decode();
  } catch {
    if(token!==request)return;
    status.textContent='Карта не загрузилась · Повторить';
    status.onclick=()=>visit(id);
    return;
  }
  if(token!==request)return;
  status.onclick=null;
  world?.dispose();world=null;
  selected=id;
  root.dataset.city=id;
  $('#cities span').textContent=city.name;
  const ratio=atlas?.manifest.ratio ?? base.naturalHeight/base.naturalWidth;
  const vp=document.createElement('div');
  vp.className='gta-map-viewport';
  Object.assign(vp.dataset,{cityId:id,mapSrc,mapRatio:String(ratio)});
  vp.innerHTML='<div class="gta-map-animated-water"><canvas class="gta-water-surface"></canvas></div><div class="gta-map-entities"><div class="tr-pin"></div></div>';
  if(!atlas){
    base.className='gta-map-image';base.alt=city.name;vp.prepend(base);
  }
  stage.replaceChildren(vp);
  const pos={...getSpawnPoints(id)[0]};
  const camera=enableMapControls(stage,vp,{
    cityId:id,mapSrc,districtStreaming:!!atlas,focusX:pos.x,focusY:pos.y,
    startScale:getStreetCameraStartScale({mobile,lowPower:isLowPowerDevice()})
  });
  const cleanMap=atlas?enableDistrictStream(vp,{city,mapSrc,playerPosition:pos,mobile}):enableCityWater(vp,{city,mapSrc});
  const cleanAtlas=atlas?enableCityAtlas(root,vp,pos,city,atlas):null;
  world={id,vp,pos,ratio,camera,marker:vp.querySelector('.tr-pin'),dispose(){
    cleanAtlas?.();cleanMap();camera.cleanup();vp.remove();
  }};
  spawn(0);
  status.hidden=true;
}

const directions=['KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight'];
const held=(a,b)=>Number(keys.has(a)||keys.has(b));
function step(time){
  animation=0;
  if(!world||document.querySelector('dialog[open]')){stop();return;}
  const dx=axisX+held('KeyD','ArrowRight')-held('KeyA','ArrowLeft');
  const dy=axisY+held('KeyS','ArrowDown')-held('KeyW','ArrowUp');
  const distance=Math.hypot(dx,dy);
  if(distance<.08)return;
  const sprint=held('ShiftLeft','ShiftRight')||Math.hypot(axisX,axisY)>.9;
  const v=mobile?(sprint?speed.MOBILE_SPRINT_SPEED:speed.MOBILE_WALK_SPEED):(sprint?speed.SPRINT_SPEED:speed.WALK_SPEED);
  const amount=v*Math.min(48,time-last)*.06/Math.max(1,distance);
  last=time;
  move(world.pos.x+dx*amount,world.pos.y+dy*amount/world.ratio);
  animation=requestAnimationFrame(step);
}
function startMoving(){
  if(!animation){last=performance.now();animation=requestAnimationFrame(step);}
}
window.addEventListener('keydown',e=>{
  if(document.querySelector('dialog[open]')||e.ctrlKey||e.altKey||e.metaKey)return;
  if(e.code==='Escape' && embedded){e.preventDefault();exit();return;}
  if(e.code==='F8'&&!e.repeat){e.preventDefault();choose();return;}
  if(!directions.includes(e.code))return;
  e.preventDefault();keys.add(e.code);startMoving();
});
window.addEventListener('keyup',e=>keys.delete(e.code));
window.addEventListener('blur',stop);
window.addEventListener('mn:city-map-open',stop);
document.addEventListener('visibilitychange',stop);
function aim(e){
  if(pointer!==e.pointerId)return;
  const box=stick.getBoundingClientRect();
  const x=e.clientX-box.left-box.width/2,y=e.clientY-box.top-box.height/2;
  const radius=box.width*.31, scale=Math.max(radius,Math.hypot(x,y));
  axisX=x/scale;axisY=y/scale;
  stick.firstElementChild.style.transform='translate('+axisX*radius+'px,'+axisY*radius+'px)';
  startMoving();
}
stick.onpointerdown=e=>{
  if(pointer!==null)return;
  pointer=e.pointerId;stick.setPointerCapture(pointer);aim(e);
};
stick.onpointermove=aim;
stick.onlostpointercapture=stick.onpointerup=stick.onpointercancel=e=>{if(pointer===e.pointerId)resetStick();};
stage.onclick=e=>{
  if(!world||pointer!==null)return;
  const box=world.vp.getBoundingClientRect();
  move((e.clientX-box.left)*100/box.width,(e.clientY-box.top)*100/box.height,true);
};
window.addEventListener('pagehide',e=>{
  stop();
  if(!e.persisted){request++;world?.dispose();world=null;}
});
visit(start);
choose();
if(embedded)window.parent.postMessage('mn:travel:ready',location.origin);
