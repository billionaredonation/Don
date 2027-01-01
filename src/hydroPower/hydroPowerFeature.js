import { createPurchaseFirstTabs } from '../business/purchaseFirstTabs.js';
import { propertyNo, enteredNumber } from '../propertyIds/numbers.js';
import './hydroPower.css';
import { renderStatePurchaseBenefit } from '../community/statePurchaseBenefit.js';
import '../community/statePurchaseBenefit.css';
import { renderBusinessStateSaleControl } from '../businessStateSale/businessStateSaleControl.js';
import { formatBusinessMoney, getBusinessLegalPayload } from '../business/businessConfig.js';
import { getPublicBusinessId } from '../business/publicBusinessId.js';
import { loadHydroSnapshot, purchaseHydroPlant, purchaseHydroEquipment, startHydroPlant, stopHydroPlant, repairHydroPlant, addHydroBudget, withdrawHydroMoney, createHydroContract, getHydroError } from './hydroPowerApi.js';

const esc = (v) => String(v ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const notify = (message, type = 'info') => window.dispatchEvent(new CustomEvent('mn:toast', { detail: { message, type } }));
const contractDate = (value) => value ? new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeZone: 'Europe/Kyiv' }).format(new Date(value)) : '—';
const defaultEndDate = () => { const date = new Date(); date.setUTCDate(date.getUTCDate() + 7); return date.toISOString().slice(0, 10); };
const plantIdOf = (o) => String(o?.payload?.hydroPlantId || o?.payload?.hydro_plant_id || o?.id || '').trim();
const equipment = [
  ['storage', '🔋', 'Промышленный накопитель', 10_000_000, 'Ёмкость: до 10 000 кВт·ч'],
  ['transmission', '⚡', 'Линии электропередачи', 1_000_000, 'Передача энергии подстанциям'],
  ['fuses', '🛡️', 'Предохранители', 2_500_000, 'Защита сети при авариях'],
];

function markup() {
  return `<div class="mn-hydro-backdrop" data-hydro-modal hidden><section class="mn-hydro-panel">
    <header><div><small>ЭНЕРГЕТИЧЕСКОЕ ПРЕДПРИЯТИЕ</small><h2>Гидроэлектростанция</h2><p>Турбины у воды → генерация → накопитель → ЛЭП → подстанции</p></div><button data-hydro-close aria-label="Закрыть">×</button></header>
    <nav><button class="is-active" data-hydro-tab="overview">Станция</button><button data-hydro-tab="infrastructure">Инфраструктура</button><button data-hydro-tab="contracts">Контракты</button></nav>
    <main>
      <section data-hydro-page="overview"><div class="mn-hydro-stats"><article><small>Статус</small><strong data-hydro-status>Загрузка…</strong></article><article><small>Энергия</small><strong data-hydro-energy>—</strong></article><article><small>Состояние</small><strong data-hydro-condition>—</strong></article><article><small>Выработка</small><strong>1 кВт·ч / сек.</strong></article></div>
      <div class="mn-hydro-flow"><span class="mn-hydro-water"><i>🌊</i> Вода</span><b>→</b><span class="mn-hydro-turbine"><i>⚙️</i> Турбины</span><b>→</b><span class="mn-hydro-battery"><i>🔋</i> Накопитель</span><b>→</b><span class="mn-hydro-grid"><i>⚡</i> Подстанции</span></div>
      <div class="mn-hydro-actions"><button data-hydro-start>Запустить ГЭС</button><button data-hydro-stop>Остановить</button><button data-hydro-repair>Ремонт · 1 000 ₴</button></div>
      <p class="mn-hydro-note" data-hydro-repair-message role="status" aria-live="polite" hidden></p>
      <div class="mn-hydro-contract" data-hydro-finance hidden><input data-hydro-budget type="number" min="1" value="10000" placeholder="Пополнить счёт"><button data-hydro-add-budget>Пополнить предприятие</button><input data-hydro-withdraw type="number" min="1" value="1000" placeholder="Снять прибыль"><button data-hydro-withdraw-btn>Снять прибыль</button></div>
      <p class="mn-hydro-note" data-hydro-cash>Счёт предприятия: —</p>
      <p class="mn-hydro-note" data-hydro-note>Сервер считает энергию по реальному прошедшему времени только при открытии или действии — постоянного тика и нагрузки на ОЗУ нет.</p></section>
      <section data-hydro-page="infrastructure" hidden><div class="mn-hydro-buy" data-hydro-buy><span><small>ГОСУДАРСТВЕННАЯ ГЭС</small><strong>25 000 000 ₴</strong><p>Юридическая форма задаётся администрацией: <b data-hydro-legal>—</b></p></span><button data-hydro-purchase>Купить предприятие</button></div><div data-hydro-owned hidden><h3>Обязательное оборудование запуска</h3><div class="mn-hydro-equipment">${equipment.map(([id, icon, title, price, description]) => `<article><i>${icon}</i><span><strong>${title}</strong><small>${description}</small><b>${formatBusinessMoney(price)}</b></span><button data-hydro-equipment="${id}">Купить</button></article>`).join('')}</div><p class="mn-hydro-note">Без всех трёх узлов запуск заблокирован. Это не декор: накопитель определяет лимит, ЛЭП — возможность будущих поставок, а предохранители — защиту сети.</p><div class="mn-hydro-owner"><span>Владелец: <b data-hydro-owner>—</b></span><span>Публичный ID: <b data-hydro-public-id>—</b></span></div></div></section>
      <section data-hydro-page="contracts" hidden><h3>Договоры с подстанциями</h3><p class="mn-hydro-note">Укажите ID подстанции, цену, лимит и дату окончания. После принятия поставка действует сразу и завершится в 00:00 выбранной даты.</p><div class="mn-hydro-contract"><input data-hydro-target placeholder="Публичный ID подстанции" maxlength="80"><input data-hydro-price type="number" min="1" value="2" placeholder="Цена за кВт·ч"><input data-hydro-amount type="number" min="20000" max="2000000" value="20000" placeholder="Сумма контракта"><input data-hydro-end type="date"><button data-hydro-contract-create>Предложить контракт</button></div><div data-hydro-contract-list></div></section>
    </main></section></div>`;
}

export function enableHydroPowerFeature({ root, cityId } = {}) {
  if (!root) return () => {};
  root.insertAdjacentHTML('beforeend', markup());
  const modal = root.querySelector('[data-hydro-modal]');
  const initialTabs = createPurchaseFirstTabs(modal, '[data-hydro-tab]', name => tab(name), 'infrastructure', 'overview');
  let currentId = '', snapshot = null, busy = false, snapshotAt = Date.now(), liveTimer = 0, resyncTimer = 0, repairing = false, repairMessage = '';
  const q = (s) => modal.querySelector(s), qa = (s) => [...modal.querySelectorAll(s)];
  const tab = (name) => { qa('[data-hydro-tab]').forEach(b => b.classList.toggle('is-active', b.dataset.hydroTab === name)); qa('[data-hydro-page]').forEach(p => p.hidden = p.dataset.hydroPage !== name); };
  const refresh = async () => { const requestedId = currentId, opening = initialTabs.openingVersion(); const nextSnapshot = await loadHydroSnapshot(requestedId, cityId); if (requestedId !== currentId || opening !== initialTabs.openingVersion()) return; snapshot = nextSnapshot; snapshotAt = Date.now(); render(); };
  const run = async (task) => { if (busy) return; busy=true; modal.classList.add('is-busy'); try { await task(); await refresh(); } catch(e) { notify(getHydroError(e), 'error'); } finally { busy=false; modal.classList.remove('is-busy'); } };
  function render() {
    const s=snapshot||{}, plant=s.plant||{}, installed=s.equipment||{};
    const capacity=Number(s.capacityKwh||10000), maxCondition=Number(s.maxCondition||4000);
    const baseEnergy=Math.max(0,Number(s.energyKwh||0)), baseCondition=Math.max(0,Number(s.condition||0));
    const elapsed=s.running ? Math.max(0,(Date.now()-snapshotAt)/1000) : 0;
    const produced=Math.min(elapsed,Math.max(0,capacity-baseEnergy),Math.max(0,baseCondition/0.2));
    const energy=Math.min(capacity,Math.floor(baseEnergy+produced));
    const condition=Math.max(0,Math.floor(baseCondition-produced*0.2));
    const generating=Boolean(s.running&&energy<capacity&&condition>0);
    modal.classList.toggle('is-generating',generating);
    q('[data-hydro-status]').textContent = !plant.ownerId ? 'Государственная' : generating ? 'Работает' : condition <= 0 ? 'Остановлена · нужен ремонт' : energy >= capacity ? 'Накопитель заполнен' : 'Готова к запуску';
    q('[data-hydro-energy]').textContent = `${energy.toLocaleString('ru-RU')} / ${capacity.toLocaleString('ru-RU')} кВт·ч`;
    q('[data-hydro-condition]').textContent = `${condition.toLocaleString('ru-RU')} / ${maxCondition.toLocaleString('ru-RU')}`;
    q('[data-hydro-buy]').hidden=Boolean(plant.ownerId); q('[data-hydro-owned]').hidden=!plant.ownerId;
    q('[data-hydro-tab="infrastructure"]').textContent = plant.ownerId ? 'Инфраструктура' : 'Покупка';
    if (snapshot) initialTabs.resolve(Boolean(plant.ownerId));
    if(!plant.ownerId)void renderStatePurchaseBenefit(modal,{basePrice:25000000,priceSelector:'[data-hydro-buy] strong'});
    q('[data-hydro-owner]').textContent=plant.ownerName||'Государство'; q('[data-hydro-public-id]').textContent=propertyNo(currentId,'business');
    q('[data-hydro-start]').disabled=!s.isOwner || Boolean(s.running); q('[data-hydro-stop]').disabled=!s.isOwner || !s.running; q('[data-hydro-repair]').disabled=busy || !s.isOwner || condition>=maxCondition || Number(s.cashBalance||0)<Number(s.repairCost||1000);
    q('[data-hydro-repair]').textContent=repairing ? 'Ремонтируем…' : `Ремонт · ${formatBusinessMoney(s.repairCost||1000)}`;
    const repairReason = !s.isOwner ? 'Ремонт доступен только владельцу.' : condition>=maxCondition ? 'Ремонт не требуется: оборудование полностью исправно.' : Number(s.cashBalance||0)<Number(s.repairCost||1000) ? `Для ремонта пополните счёт предприятия: нужно ${formatBusinessMoney(s.repairCost||1000)}.` : '';
    const repairNote=q('[data-hydro-repair-message]');
    repairNote.textContent=repairing ? 'Выполняется ремонт. Ожидаем ответ сервера…' : repairMessage || repairReason;
    repairNote.hidden=!repairNote.textContent;
    q('[data-hydro-finance]').hidden=!s.isOwner; q('[data-hydro-cash]').hidden=!plant.ownerId;
    q('[data-hydro-cash]').textContent=`Счёт предприятия: ${formatBusinessMoney(s.cashBalance||0)} · получено от поставок: ${formatBusinessMoney(s.revenue||0)}. На личный баланс деньги поступят только после снятия.`;
    q('[data-hydro-note]').textContent = generating ? 'ГЭС генерирует 1 кВт·ч/сек. Каждый произведённый кВт·ч списывает 0,2 состояния: 720 в час.' : energy >= capacity ? 'Накопитель заполнен. Выработка продолжится после передачи или утилизации энергии.' : 'Для запуска купите три обязательных узла инфраструктуры. Энергия не пропадает: лимит задаёт накопитель.';
    qa('[data-hydro-equipment]').forEach(b => { const done=Boolean(installed[b.dataset.hydroEquipment]); b.disabled=!s.isOwner||done; b.textContent=done?'Куплено':'Купить'; });
    q('[data-hydro-contract-list]').innerHTML=(s.contracts||[]).length ? (s.contracts||[]).map(c=>`<article class="mn-hydro-contract-row"><b>${esc(propertyNo(c.targetId,'business'))}</b><span>${Number(c.unitPrice||0)} ₴/кВт·ч · лимит ${formatBusinessMoney(c.contractAmount||0)}</span><small>${c.status==='expired'?'Завершён':c.status==='active'?'Действует':'Ожидает решения'} · до ${contractDate(c.endsAt)}</small></article>`).join('') : '<p class="mn-hydro-note">Контрактов пока нет.</p>';
    renderBusinessStateSaleControl(modal, { businessId: currentId, isOwner: Boolean(s?.isOwner) });
  }
  const stopLiveUpdates = () => { window.clearInterval(liveTimer); window.clearInterval(resyncTimer); liveTimer=0; resyncTimer=0; modal.classList.remove('is-generating'); };
  const startLiveUpdates = () => {
    stopLiveUpdates();
    liveTimer=window.setInterval(()=>{if(!modal.hidden&&snapshot)render();},250);
    resyncTimer=window.setInterval(()=>{if(!modal.hidden&&!busy&&currentId)refresh().catch(()=>{});},15000);
  };
  const close = () => { modal.hidden = true; stopLiveUpdates(); };
  q('[data-hydro-close]').onclick = close;
  modal.addEventListener('click', (event) => { if (event.target === modal) close(); });
  const onKeyDown = (event) => { if (event.key === 'Escape' && !modal.hidden) close(); };
  window.addEventListener('keydown', onKeyDown);
  qa('[data-hydro-tab]').forEach(b=>b.onclick=()=>tab(b.dataset.hydroTab));
  q('[data-hydro-purchase]').onclick=()=>run(()=>purchaseHydroPlant(currentId, cityId)); q('[data-hydro-start]').onclick=()=>run(()=>startHydroPlant(currentId, cityId)); q('[data-hydro-stop]').onclick=()=>run(()=>stopHydroPlant(currentId, cityId)); q('[data-hydro-repair]').onclick=async()=>{
    if(busy)return;
    const repairPlantId=currentId;
    busy=true; repairing=true; repairMessage=''; modal.classList.add('is-busy'); render();
    try {
      await repairHydroPlant(repairPlantId, cityId);
      if(currentId!==repairPlantId)return;
      repairMessage='✓ Ремонт завершён. Работающая ГЭС после ремонта снова расходует состояние.';
      notify('Ремонт ГЭС завершён.', 'success');
      try { await refresh(); } catch {
        repairMessage+=' Не удалось обновить показатели — откройте станцию повторно.';
      }
    } catch(error) {
      if(currentId===repairPlantId)repairMessage=`Ремонт не подтверждён: ${getHydroError(error)}`;
      notify(getHydroError(error), 'error');
    } finally {
      busy=false; repairing=false; modal.classList.remove('is-busy'); render();
    }
  };
  q('[data-hydro-add-budget]').onclick=()=>run(()=>addHydroBudget(currentId,cityId,Number(q('[data-hydro-budget]').value)));
  q('[data-hydro-withdraw-btn]').onclick=()=>run(()=>withdrawHydroMoney(currentId,cityId,Number(q('[data-hydro-withdraw]').value)));
  qa('[data-hydro-equipment]').forEach(b=>b.onclick=()=>run(()=>purchaseHydroEquipment(currentId, cityId, b.dataset.hydroEquipment)));
  const hydroEnd=q('[data-hydro-end]'); if(hydroEnd){hydroEnd.min=new Date(Date.now()+86400000).toISOString().slice(0,10);hydroEnd.value=defaultEndDate();}
  q('[data-hydro-contract-create]').onclick=()=>run(()=>createHydroContract(currentId, cityId,{ targetId:enteredNumber('business',q('[data-hydro-target]').value), unitPrice:Number(q('[data-hydro-price]').value), contractAmount:Number(q('[data-hydro-amount]').value), endDate:q('[data-hydro-end]').value }));
  const onAction=(event)=>{
    const object=event.detail?.object;
    // This event is emitted only by dispatchEntityAction after the player presses E/У
    // (or taps the nearby object on mobile). Merely loading/syncing a map object never opens this UI.
    if(String(object?.type||object?.payload?.jobType||'')!=='hydro_power_plant')return;
    repairMessage='';
    currentId=plantIdOf(object);
    if (!currentId) return;
    snapshot = null; modal.hidden = false; initialTabs.begin();
    startLiveUpdates();
    refresh().catch((error) => notify(getHydroError(error), 'error'));
  };
  window.addEventListener('mn:hydro-power-object-action',onAction);
  return ()=>{stopLiveUpdates();window.removeEventListener('keydown',onKeyDown);window.removeEventListener('mn:hydro-power-object-action',onAction);modal.remove();};
}
