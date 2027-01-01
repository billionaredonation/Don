import { createFactoryPurchaseCard } from '../business/factoryPurchaseCard.js';
import { createMetallurgyOwnerGuide, isFirstFactory, rememberFactoryPurchase } from './metallurgyOwnerGuide.js';
import { fetchPlayerOwnedBusinesses } from '../business/businessRepository.js';
import { state } from '../state.js';
import {mountAutoMaterialMarket} from '../vehicles/autoMaterialMarket.js';
import { mountMineFactoryTrade } from '../mine/mineFactoryTrade.js';
import { syncBusinessUtilityGate, clearBusinessUtilityGate } from '../utilities/businessUtilityGate.js';
import './metallurgy.css';
import {
  METALLURGY_CONFIG,
  METALLURGY_DESTINATIONS,
  METALLURGY_RAW_ITEMS,
  METALLURGY_RECIPES,
  formatMetallurgyInputs,
  formatMetallurgyMoney,
} from './metallurgyConfig.js';
import {
  depositMetallurgyCash,
  getMetallurgyError,
  loadMetallurgySnapshot,
  produceMetallurgyBatch,
  purchaseMetallurgyFactory,
  withdrawMetallurgyCash,
} from './metallurgyApi.js';
import { procurementControlsMarkup, renderProcurementControls } from '../procurement/procurementControls.js';
import { getProcurementError, loadProcurementSnapshot, setProcurementBudget, setProcurementItem } from '../procurement/procurementApi.js';
import { getPublicBusinessId } from '../business/publicBusinessId.js';
import { getProductionExchangeError, publishProductionOffer } from '../market/productionExchangeApi.js';
import { askWorkplaceTheft } from '../workplaceTheft/workplaceTheftDialog.js';

const esc = (value) => String(value ?? '')
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&#039;');
const objectType = (object) => String(object?.type || object?.payload?.jobType || object?.payload?.type || '');
const objectId = (object) => String(object?.payload?.metallurgyFactoryId || object?.payload?.factoryId || object?.id || '').trim();
const toast = (message, type = 'info') => window.dispatchEvent(new CustomEvent('mn:toast', { detail: { message, type } }));

function recipeMarkup(recipe) {
  const destinations = recipe.destinations.map((id) => METALLURGY_DESTINATIONS[id] || id).join(' · ');
  return `<article class="mn-metallurgy-recipe" data-destinations="${esc(recipe.destinations.join(' '))}">
    <i>${esc(recipe.icon)}</i><span><strong>${esc(recipe.label)}</strong>
    <small>${esc(formatMetallurgyInputs(recipe.inputs))}</small><em>Выход: ${recipe.outputQty} · ${esc(destinations)}</em></span>
    <div><input type="number" min="1" max="100" value="1" inputmode="numeric" data-metallurgy-batches="${esc(recipe.id)}"><button type="button" data-metallurgy-produce="${esc(recipe.id)}">Произвести</button></div>
  </article>`;
}

function markup() {
  const raw = METALLURGY_RAW_ITEMS.map((item) => `<article><i>${item.icon}</i><span><small>${esc(item.label)}</small><strong data-metallurgy-raw="${item.itemType}">0</strong></span></article>`).join('');
  const products = Object.values(METALLURGY_RECIPES).map((item) => `<article><i>${item.icon}</i><span><small>${esc(item.label)}</small><strong data-metallurgy-product="${item.id}">0</strong></span><div><input type="number" min="1" value="1" inputmode="numeric" aria-label="Количество" data-metallurgy-offer-qty="${item.id}"><input type="number" min="1" value="100" inputmode="numeric" aria-label="Цена" data-metallurgy-offer-price="${item.id}"><button type="button" data-metallurgy-offer="${item.id}">На биржу</button></div></article>`).join('');
  const recipes = Object.values(METALLURGY_RECIPES).map(recipeMarkup).join('');
  return `<div class="mn-metallurgy-backdrop" data-metallurgy-modal hidden><section class="mn-metallurgy-panel">
    <header><div><small>ПРОИЗВОДСТВЕННОЕ ПРЕДПРИЯТИЕ</small><h2>${METALLURGY_CONFIG.icon} ${METALLURGY_CONFIG.label}</h2><p>Сырьё шахты → металлургическая деталь → заводы и магазин стройматериалов</p></div><button type="button" data-metallurgy-close aria-label="Закрыть">×</button></header>
    <nav><button type="button" class="is-active" data-metallurgy-tab="production">Рецептура</button><button type="button" data-metallurgy-tab="warehouse">Склады</button><button type="button" data-metallurgy-tab="management">Управление</button></nav>
    <main>
      <section data-metallurgy-page="production"><div class="mn-metallurgy-status"><span><small>Статус</small><strong data-metallurgy-state>Загрузка…</strong></span><span><small>Ваша роль</small><strong data-metallurgy-role>Посетитель</strong></span><span><small>Бюджет</small><strong data-metallurgy-cash>Скрыто</strong></span></div><div class="mn-metallurgy-recipes">${recipes}</div></section>
      <section data-metallurgy-page="warehouse" hidden><h3>Сырьевой склад</h3><p class="mn-metallurgy-note">Сюда поступают подтверждённые партии со склада шахты через логистику. Сырьё не создаётся кнопкой в интерфейсе.</p><div class="mn-metallurgy-stock">${raw}</div><h3>Склад готовых компонентов</h3><div class="mn-metallurgy-stock">${products}</div></section>
      <section data-metallurgy-page="management" hidden><div class="mn-metallurgy-buy" data-metallurgy-buy><span><small>ГОСУДАРСТВЕННЫЙ ЗАВОД</small><strong>${formatMetallurgyMoney(METALLURGY_CONFIG.purchasePrice)}</strong><p>После покупки владелец управляет производством, бюджетом и складами.</p></span><button type="button" data-metallurgy-purchase>Купить завод</button></div><div data-metallurgy-owned hidden><div class="mn-metallurgy-owner"><span><small>Владелец</small><strong data-metallurgy-owner>—</strong></span><span><small>Форма</small><strong>ТОВ</strong></span><span><small>Публичный ID</small><strong data-metallurgy-public-id>—</strong></span></div>${procurementControlsMarkup('metallurgy', METALLURGY_RAW_ITEMS)}<div data-metallurgy-mine-trade></div><section data-metallurgy-auto-market></section><article class="mn-metallurgy-money"><h3>Баланс предприятия</h3><input type="number" min="1" inputmode="numeric" placeholder="Сумма" data-metallurgy-amount><div><button type="button" data-metallurgy-deposit>Пополнить</button><button type="button" data-metallurgy-withdraw>Снять</button></div></article></div></section>
    </main></section></div>`;
}

export function enableMetallurgyFeature({ root, cityId } = {}) {
  if (!root) return () => {};
  root.insertAdjacentHTML('beforeend', markup());
  const modal = root.querySelector('[data-metallurgy-modal]');
  const initialTabs = createFactoryPurchaseCard(modal, '[data-metallurgy-tab]', name => setTab(name), 'management', 'production', cityId, 'Перерабатывает сырьё шахт в металлические детали и компоненты для других предприятий.');
  const q = (selector) => modal.querySelector(selector);
  const qa = (selector) => [...modal.querySelectorAll(selector)];
  const ownerGuide = createMetallurgyOwnerGuide(modal, setTab);
  const guideButton = document.createElement('button');
  guideButton.type = 'button';
  guideButton.className = 'mn-metallurgy-owner-guide';
  guideButton.dataset.metallurgyOwnerGuide = '';
  guideButton.textContent = 'Гайд по работе завода';
  guideButton.hidden = true;
  q('[data-metallurgy-owned]').prepend(guideButton);
  guideButton.onclick = () => { if (!busy && snapshot?.isOwner) ownerGuide.open(); };
  let currentFactoryId = '';
  let currentPublicId = '—';
  let snapshot = null;
  let procurement = null;
  let busy = false;
  const mineTrade=mountMineFactoryTrade(q('[data-metallurgy-mine-trade]'),{
    incoming:true,getContext:()=>({id:currentFactoryId,cityId,isOwner:Boolean(snapshot?.isOwner)}),onChange:()=>refresh(),
  });

  const autoMarket=mountAutoMaterialMarket(q('[data-metallurgy-auto-market]'),{
    getContext:()=>({id:currentFactoryId,cityId,isOwner:Boolean(snapshot?.isOwner)}),onChange:()=>refresh(),
  });

  function render() {
    syncBusinessUtilityGate(modal, { isOwner:Boolean(snapshot?.isOwner), objectId:currentPublicId, objectIds:[currentFactoryId] });
    const business = snapshot?.business || {};
    const raw = snapshot?.raw || {};
    const products = snapshot?.products || {};
    q('[data-metallurgy-state]').textContent = business.ownerId ? 'Предприятие приобретено' : 'Государственный';
    q('[data-metallurgy-role]').textContent = snapshot?.isOwner ? 'Владелец' : snapshot?.canProduce ? 'Рабочий' : 'Посетитель';
    q('[data-metallurgy-cash]').textContent = snapshot?.isOwner ? formatMetallurgyMoney(business.cash) : 'Скрыто';
    q('[data-metallurgy-buy]').hidden = Boolean(business.ownerId);
    q('[data-metallurgy-tab="management"]').textContent = business.ownerId ? 'Управление' : 'Покупка';
    if (snapshot) initialTabs.resolve(Boolean(business.ownerId), { canWork: snapshot?.canProduce, isOwner: snapshot?.isOwner, busy });
    q('[data-metallurgy-owned]').hidden = !business.ownerId;
    guideButton.hidden = !snapshot?.isOwner;
    guideButton.disabled = busy;
    q('[data-metallurgy-owner]').textContent = business.ownerName || 'Государство';
    q('[data-metallurgy-public-id]').textContent = currentPublicId;
    METALLURGY_RAW_ITEMS.forEach((item) => { q(`[data-metallurgy-raw="${item.itemType}"]`).textContent = `${Number(raw[item.itemType] || 0)} ед.`; });
    Object.keys(METALLURGY_RECIPES).forEach((id) => { q(`[data-metallurgy-product="${id}"]`).textContent = `${Number(products[id] || 0)} ед.`; });
    qa('[data-metallurgy-produce]').forEach((button) => { button.disabled = busy || !(snapshot?.canProduce || snapshot?.isOwner); });
    qa('[data-metallurgy-offer]').forEach((button) => { button.disabled = busy || !snapshot?.isOwner || Number(products[button.dataset.metallurgyOffer] || 0) < 1; });
    qa('[data-metallurgy-deposit],[data-metallurgy-withdraw]').forEach((button) => { button.disabled = busy || !snapshot?.isOwner; });
    renderProcurementControls(modal, 'metallurgy', procurement, METALLURGY_RAW_ITEMS, { canManage:snapshot?.isOwner, busy });
    mineTrade.sync();
    autoMarket.sync();
  }

  async function refresh() {
    const requestedId = currentFactoryId, opening = initialTabs.openingVersion(); const nextSnapshot = await loadMetallurgySnapshot(requestedId, cityId); if (requestedId !== currentFactoryId || opening !== initialTabs.openingVersion()) return; snapshot = nextSnapshot;
    const nextProcurement = snapshot?.isOwner ? await loadProcurementSnapshot({ buyerKind:'factory', buyerId:currentFactoryId, cityId, buyerType:'metallurgy' }) : null;
    if (requestedId !== currentFactoryId || opening !== initialTabs.openingVersion()) return;
    procurement = nextProcurement;
    render();
    await mineTrade.refresh();
    await autoMarket.refresh();
  }

  async function run(task, success = '', errorFormatter = getMetallurgyError) {
    if (busy) return false;
    busy = true; modal.classList.add('is-busy'); render();
    try {
      await task();
      await refresh();
      if (success) toast(success, 'success');
      return true;
    } catch (error) {
      toast(String(error?.message || error || '').includes('PROCUREMENT_') ? getProcurementError(error) : errorFormatter(error), 'error');
      return false;
    } finally {
      busy = false; modal.classList.remove('is-busy'); render();
    }
  }

  function setTab(name) {
    qa('[data-metallurgy-tab]').forEach((button) => button.classList.toggle('is-active', button.dataset.metallurgyTab === name));
    qa('[data-metallurgy-page]').forEach((page) => { page.hidden = page.dataset.metallurgyPage !== name; });
  }

  function onObjectAction(event) {
    const object = event.detail?.object;
    if (busy || objectType(object) !== METALLURGY_CONFIG.type) return;
    ownerGuide.close(false);
    currentFactoryId = objectId(object);
    currentPublicId = getPublicBusinessId(object);
    clearBusinessUtilityGate(modal); snapshot = null; modal.hidden = false;
    initialTabs.begin();
    refresh().catch((error) => toast(getMetallurgyError(error), 'error'));
  }

  q('[data-metallurgy-close]').onclick = () => { ownerGuide.close(false); modal.hidden = true; };
  qa('[data-metallurgy-tab]').forEach((button) => { button.onclick = () => setTab(button.dataset.metallurgyTab); });
  qa('[data-metallurgy-offer]').forEach((button) => { button.onclick = () => {
    const productId = button.dataset.metallurgyOffer;
    const available = Number(snapshot?.products?.[productId] || 0);
    const quantity = Math.max(1, Math.min(available, Math.floor(Number(q(`[data-metallurgy-offer-qty="${productId}"]`).value) || 1)));
    const unitPrice = Math.max(1, Math.floor(Number(q(`[data-metallurgy-offer-price="${productId}"]`).value) || 1));
    run(() => publishProductionOffer({ industryId:'metallurgy', factoryId:currentFactoryId, cityId, productType:productId, quantity, unitPrice }), 'Партия выставлена на биржу.', getProductionExchangeError);
  }; });
  qa('[data-metallurgy-produce]').forEach((button) => { button.onclick = () => {
    const recipeId = button.dataset.metallurgyProduce;
    const batches = Math.max(1, Math.min(100, Math.floor(Number(q(`[data-metallurgy-batches="${recipeId}"]`).value) || 1)));
    const recipe = METALLURGY_RECIPES[recipeId];
    const missing = Object.entries(recipe?.inputs || {}).find(([itemType, perBatch]) => Number(snapshot?.raw?.[itemType] || 0) < Number(perBatch) * batches);
    if (missing) {
      const [itemType, perBatch] = missing;
      const item = METALLURGY_RAW_ITEMS.find((entry) => entry.itemType === itemType);
      const available = Number(snapshot?.raw?.[itemType] || 0);
      toast(`Недостаточно сырья: ${item?.label || itemType}. На складе ${available}, нужно ${Number(perBatch) * batches}.`, 'error');
      return;
    }
    run(async () => {
      const productionResult = await produceMetallurgyBatch(currentFactoryId, cityId, recipeId, batches);
      const recipe = METALLURGY_RECIPES[recipeId];
      await askWorkplaceTheft({
        offer: productionResult?.theftOffer,
        enterpriseKind:'metallurgy',
        enterpriseId:currentFactoryId,
        cityId,
        itemType:recipeId,
        itemLabel:recipe?.label || recipeId,
        producedQuantity:(recipe?.outputQty || 1) * batches,
      });
    }, 'Партия произведена.');
  }; });
  q('[data-metallurgy-purchase]').onclick = async () => {
    if (busy || !snapshot || snapshot.business?.ownerId) return;
    const purchasedId = currentFactoryId;
    const opening = initialTabs.openingVersion();
    const playerId = String(state.telegramId || state.player?.tg_id || window.Telegram?.WebApp?.initDataUnsafe?.user?.id || '').trim();
    let first = false;
    const purchased = await run(async () => {
      // Check before purchase; a failed directory read must not block buying.
      if (playerId) {
        try { first = isFirstFactory(await fetchPlayerOwnedBusinesses({ playerId }), playerId); } catch {}
      }
      await purchaseMetallurgyFactory(purchasedId, cityId);
      rememberFactoryPurchase(playerId);
    }, 'Металлургический завод куплен.');
    if (!purchased || modal.hidden || currentFactoryId !== purchasedId || initialTabs.openingVersion() !== opening || !snapshot?.isOwner) return;
    setTab('management');
    if (first) ownerGuide.open({ first:true });
  };
  q('[data-metallurgy-deposit]').onclick = () => run(() => depositMetallurgyCash(currentFactoryId, cityId, Number(q('[data-metallurgy-amount]').value)), 'Баланс завода пополнен.');
  q('[data-metallurgy-withdraw]').onclick = () => run(() => withdrawMetallurgyCash(currentFactoryId, cityId, Number(q('[data-metallurgy-amount]').value)), 'Средства выведены.');
  q('[data-metallurgy-procurement-budget-save]').onclick = () => {
    const budget = Number(q('[data-metallurgy-procurement-budget]').value);
    run(() => setProcurementBudget({ buyerKind:'factory', buyerId:currentFactoryId, cityId, buyerType:'metallurgy', budget }), 'Бюджет скупа обновлён.');
  };
  const saveProcurementItem = (itemType) => {
    const unitPrice = Math.max(0, Math.floor(Number(q(`[data-metallurgy-procurement-price="${itemType}"]`)?.value) || 0));
    const enabled = unitPrice > 0;
    const toggle = q(`[data-metallurgy-procurement-item="${itemType}"]`);
    if (toggle) toggle.checked = enabled;
    run(() => setProcurementItem({ buyerKind:'factory', buyerId:currentFactoryId, cityId, buyerType:'metallurgy', itemType, enabled, unitPrice }), enabled ? 'Сырьё и цена скупа сохранены.' : 'Закупка сырья отключена.');
  };
  qa('[data-metallurgy-procurement-item-save]').forEach((button) => { button.onclick = () => saveProcurementItem(button.dataset.metallurgyProcurementItemSave); });
  window.addEventListener('mn:metallurgy-object-action', onObjectAction);
  return () => { ownerGuide.close(false); mineTrade.destroy(); autoMarket.destroy();
    window.removeEventListener('mn:metallurgy-object-action', onObjectAction);
    modal.remove();
  };
}
