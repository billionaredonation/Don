import './launcher.css';
import { cities } from '../cities/index.js';
import { supabase } from '../supabaseClient.js';
import { getSessionId } from '../player/playerPosition.js';
import { hasVisibleGameModal } from '../ui/modalHudVisibility.js';

export function mountCityTravel(root, cityId) {
  const button = document.createElement('button');
  button.type = 'button'; button.className = 'mn-travel-launch';
  button.textContent = 'Города'; button.title = 'Перемещение между городами (F8)';
  root.append(button);
  const modal = document.createElement('dialog'); modal.className = 'mn-city-picker';
  modal.innerHTML = '<h2>Куда переместиться?</h2><input type="search" placeholder="Поиск города"><div class="mn-city-list"></div><p role="status"></p><button type="button" class="mn-city-close">Закрыть</button>';
  document.body.append(modal);
  const list = modal.querySelector('.mn-city-list'), search = modal.querySelector('input'), status = modal.querySelector('p');
  let busy = false;
  async function travel(id) {
    if (busy || id === cityId) return;
    if (!window.Telegram?.WebApp?.initData) { status.textContent = 'Для сохранения города откройте игру в Telegram.'; return; }
    busy = true; window.__MN_CITY_TRAVEL_PENDING__ = true;
    render(); status.textContent = 'Перемещение…';
    try {
      const {data,error} = await supabase.functions.invoke('city-travel', {body:{initData:window.Telegram.WebApp.initData, city:id, from:cityId, sessionId:getSessionId()}});
      if(error || !data?.ok) throw error || new Error(data?.error);
      location.reload();
    } catch (error) {
      status.textContent = 'Не удалось подтвердить перемещение. Перезайдите в игру для проверки города.';
      // A lost response may mean the transaction committed. Do not retry blindly.
      const reload = document.createElement('button'); reload.textContent = 'Перезайти'; reload.onclick = ()=>location.reload(); status.append(reload);
    }
  }
  function render(){
    list.replaceChildren();
    const q=search.value.trim().toLowerCase();
    for(const city of Object.values(cities).sort((a,b)=>a.name.localeCompare(b.name,'ru'))){
      if(!`${city.name} ${city.id}`.toLowerCase().includes(q))continue;
      const b=document.createElement('button'); b.type='button'; b.textContent=city.name+(city.id===cityId?' · Вы здесь':''); b.disabled=busy||city.id===cityId; b.onclick=()=>travel(city.id); list.append(b);
    }
  }
  function open(){
    if(modal.open || window.__MN_INTERIOR_ACTIVE__ || window.__MN_PLAYER_CONTROLS_LOCKED__ || window.__MN_INVENTORY_OPEN__ || window.__MN_HOUSE_SPAWN_PICKER_ACTIVE__ || hasVisibleGameModal() || document.body.classList.contains('mn-modal-hud-hidden') || !button.getClientRects().length)return;
    search.value=''; render(); modal.showModal(); window.dispatchEvent(new CustomEvent('mn:city-map-open'));
  }
  function close(){if(!busy)modal.close();}
  function shortcut(e){if(e.code==='F8'&&!e.repeat&&!e.target.closest?.('input,textarea,select,[contenteditable="true"]')){e.preventDefault();modal.open?close():open();}}
  search.oninput=render; button.onclick=open; modal.querySelector('.mn-city-close').onclick=close; modal.oncancel=e=>{e.preventDefault();close();};
  window.addEventListener('keydown',shortcut,true);
  return ()=>{window.removeEventListener('keydown',shortcut,true);button.remove();modal.remove();};
}
