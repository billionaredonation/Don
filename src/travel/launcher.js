import './launcher.css';

// Only a public city ID enters the sandbox. Never pass the online player or Telegram URL.
export function mountCityTravel(root, cityId) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'mn-travel-launch';
  button.title = 'Перемещение по карте без сохранения (F8)';
  button.setAttribute('aria-haspopup','dialog');
  button.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 11 21 3l-8 18-2-8z"/></svg>Города';
  root.append(button);
  const modal = document.createElement('dialog');
  modal.className = 'mn-travel-window';
  modal.setAttribute('aria-label','Перемещение между городами');
  document.body.append(modal);
  let frame;
  function close() {
    frame = null;
    modal.replaceChildren();
    if (modal.open) modal.close();
  }
  function open() {
    if (modal.open || window.__MN_INTERIOR_ACTIVE__ || window.__MN_PLAYER_CONTROLS_LOCKED__ ||
        window.__MN_INVENTORY_OPEN__ || window.__MN_HOUSE_SPAWN_PICKER_ACTIVE__ ||
        document.querySelector('dialog[open]') || !button.getClientRects().length) return;
    const url = new URL(import.meta.env.BASE_URL+'travel.html', location.origin);
    url.searchParams.set('city', cityId);
    frame = document.createElement('iframe');
    frame.title = 'Города MN';
    frame.referrerPolicy = 'no-referrer';
    frame.src = url.href;
    const back = document.createElement('button');
    back.type='button';
    back.textContent='← В игру';
    back.onclick=close;
    modal.append(frame,back);
    modal.showModal();
    window.dispatchEvent(new CustomEvent('mn:city-map-open'));
    frame.focus();
  }
  function onMessage(e) {
    if (!frame || e.origin!==location.origin || e.source!==frame.contentWindow) return;
    if (e.data==='mn:travel:exit') close();
    if (e.data==='mn:travel:ready') modal.querySelector('button')?.remove();
  }
  function shortcut(e) {
    if (e.code!=='F8' || e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.target.closest?.('input,textarea,select,[contenteditable="true"]')) return;
    e.preventDefault();
    if (modal.open) close(); else open();
  }
  modal.oncancel=e=>{e.preventDefault();close();};
  button.onclick=open;
  window.addEventListener('keydown',shortcut,true);
  window.addEventListener('message',onMessage);
  return ()=>{
    window.removeEventListener('keydown',shortcut,true);
    window.removeEventListener('message',onMessage);
    close();
    button.remove();
    modal.remove();
  };
}
