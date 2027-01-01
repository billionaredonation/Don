import { createFactoryPurchaseCard } from '../business/factoryPurchaseCard.js';
import { lumberOffersAction } from '../lumber/lumberOffersApi.js';
import { syncBusinessUtilityGate, clearBusinessUtilityGate } from '../utilities/businessUtilityGate.js';
import '../metallurgy/metallurgy.css';
import {
  WOOD_PROCESSING_CONFIG,
  WOOD_PROCESSING_DESTINATIONS,
  WOOD_PROCESSING_RAW_ITEMS,
  WOOD_PROCESSING_RECIPES,
  formatWoodInputs,
  formatWoodMoney,
} from './woodProcessingConfig.js';
import {
  depositWoodProcessingCash,
  getWoodProcessingError,
  loadWoodProcessingSnapshot,
  produceWoodProcessingBatch,
  purchaseWoodProcessingFactory,
  withdrawWoodProcessingCash,
} from './woodProcessingApi.js';
import { procurementControlsMarkup, renderProcurementControls } from '../procurement/procurementControls.js';
import { getProcurementError, loadProcurementSnapshot, setProcurementBudget, setProcurementItem } from '../procurement/procurementApi.js';
import { getPublicBusinessId } from '../business/publicBusinessId.js';
import { getProductionExchangeError, publishProductionOffer } from '../market/productionExchangeApi.js';
import { askWorkplaceTheft } from '../workplaceTheft/workplaceTheftDialog.js';

const esc = (value) => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#039;');
const objectType = (object) => String(object?.type || object?.payload?.jobType || object?.payload?.type || '');
const objectId = (object) => String(object?.payload?.woodProcessingFactoryId || object?.payload?.factoryId || object?.id || '').trim();
const toast = (message, type = 'info') => window.dispatchEvent(new CustomEvent('mn:toast', { detail: { message, type } }));

function recipeMarkup(recipe) {
  const destinations = recipe.destinations.map((id) => WOOD_PROCESSING_DESTINATIONS[id] || id).join(' · ');
  return `<article class="mn-metallurgy-recipe"><i>${esc(recipe.icon)}</i><span><strong>${esc(recipe.label)}</strong><small>${esc(formatWoodInputs(recipe.inputs))}</small><em>Выход: ${recipe.outputQty} · ${esc(destinations)}</em></span><div><input type="number" min="1" max="100" value="1" inputmode="numeric" data-wood-batches="${esc(recipe.id)}"><button type="button" data-wood-produce="${esc(recipe.id)}">Произвести</button></div></article>`;
}

function markup() {
  const raw = WOOD_PROCESSING_RAW_ITEMS.map((item) => `<article><i>${item.icon}</i><span><small>${esc(item.label)}</small><strong data-wood-raw="${item.itemType}">0</strong></span></article>`).join('');
  const products = Object.values(WOOD_PROCESSING_RECIPES).map((item) => `<article><i>${item.icon}</i><span><small>${esc(item.label)}</small><strong data-wood-product="${item.id}">0</strong></span><div><input type="number" min="1" value="1" inputmode="numeric" aria-label="Количество" data-wood-offer-qty="${item.id}"><input type="number" min="1" value="100" inputmode="numeric" aria-label="Цена" data-wood-offer-price="${item.id}"><button type="button" data-wood-offer="${item.id}">На биржу</button></div></article>`).join('');
  const recipes = Object.values(WOOD_PROCESSING_RECIPES).map(recipeMarkup).join('');
  return `<div class="mn-metallurgy-backdrop" data-wood-modal hidden><section class="mn-metallurgy-panel"><header><div><small>ПРОИЗВОДСТВЕННОЕ ПРЕДПРИЯТИЕ</small><h2>${WOOD_PROCESSING_CONFIG.icon} ${WOOD_PROCESSING_CONFIG.label}</h2><p>Древесина лесоруба → деревянные детали → завод инструментов</p></div><button type="button" data-wood-close aria-label="Закрыть">×</button></header><nav><button type="button" class="is-active" data-wood-tab="production">Рецептура</button><button type="button" data-wood-tab="warehouse">Склады</button><button type="button" data-wood-tab="management">Управление</button></nav><main>
    <section data-wood-page="production"><div class="mn-metallurgy-status"><span><small>Статус</small><strong data-wood-state>Загрузка…</strong></span><span><small>Ваша роль</small><strong data-wood-role>Посетитель</strong></span><span><small>Бюджет</small><strong data-wood-cash>Скрыто</strong></span></div><div class="mn-metallurgy-recipes">${recipes}</div></section>
    <section data-wood-page="warehouse" hidden><h3>Сырьевой склад</h3><p class="mn-metallurgy-note">Брёвна и брус поступают от лесорубов через рынок сырья.</p><div class="mn-metallurgy-stock">${raw}</div><h3>Склад готовых деталей</h3><div class="mn-metallurgy-stock">${products}</div></section>
    <section data-wood-page="management" hidden><div class="mn-metallurgy-buy" data-wood-buy><span><small>ГОСУДАРСТВЕННЫЙ ЗАВОД</small><strong>${formatWoodMoney(WOOD_PROCESSING_CONFIG.purchasePrice)}</strong><p>После покупки владелец управляет бюджетом, сырьём и выпуском деталей.</p></span><button type="button" data-wood-purchase>Купить завод</button></div><div data-wood-owned hidden><div class="mn-metallurgy-owner"><span><small>Владелец</small><strong data-wood-owner>—</strong></span><span><small>Форма</small><strong>ТОВ</strong></span><span><small>Публичный ID</small><strong data-wood-public-id>—</strong></span></div>${procurementControlsMarkup('wood', WOOD_PROCESSING_RAW_ITEMS)}<article class="mn-metallurgy-money"><h3>Предложения лесорубов</h3><button type="button" data-wood-incoming-refresh>Обновить предложения</button><div data-wood-incoming></div></article><article class="mn-metallurgy-money"><h3>Баланс предприятия</h3><input type="number" min="1" inputmode="numeric" placeholder="Сумма" data-wood-amount><div><button type="button" data-wood-deposit>Пополнить</button><button type="button" data-wood-withdraw>Снять</button></div></article></div></section>
  </main></section></div>`;
}

export function enableWoodProcessingFeature({ root, cityId } = {}) {
  if (!root) return () => {};
  root.insertAdjacentHTML('beforeend', markup());
  const modal = root.querySelector('[data-wood-modal]');
  const initialTabs = createFactoryPurchaseCard(modal, '[data-wood-tab]', name => setTab(name), 'management', 'production', cityId, 'Перерабатывает древесину в деревянные детали для дальнейшего производства.');
  const q = (selector) => modal.querySelector(selector);
  const qa = (selector) => [...modal.querySelectorAll(selector)];
  let currentFactoryId = '';
  let currentPublicId = '—';
  let snapshot = null;
  let procurement = null;
  let busy = false;

  function render() {
    syncBusinessUtilityGate(modal, { isOwner:Boolean(snapshot?.isOwner), objectId:currentPublicId, objectIds:[currentFactoryId] });
    const business = snapshot?.business || {}, raw = snapshot?.raw || {}, products = snapshot?.products || {};
    q('[data-wood-state]').textContent = business.ownerId ? 'Предприятие приобретено' : 'Государственный';
    q('[data-wood-role]').textContent = snapshot?.isOwner ? 'Владелец' : snapshot?.canProduce ? 'Рабочий' : 'Посетитель';
    q('[data-wood-cash]').textContent = snapshot?.isOwner ? formatWoodMoney(business.cash) : 'Скрыто';
    q('[data-wood-buy]').hidden = Boolean(business.ownerId);
    q('[data-wood-tab="management"]').textContent = business.ownerId ? 'Управление' : 'Покупка';
    if (snapshot) initialTabs.resolve(Boolean(business.ownerId), { canWork: snapshot?.canProduce, isOwner: snapshot?.isOwner, busy });
    q('[data-wood-owned]').hidden = !business.ownerId;
    q('[data-wood-owner]').textContent = business.ownerName || 'Государство';
    q('[data-wood-public-id]').textContent = currentPublicId;
    WOOD_PROCESSING_RAW_ITEMS.forEach((item) => { q(`[data-wood-raw="${item.itemType}"]`).textContent = `${Number(raw[item.itemType] || 0)} ед.`; });
    Object.keys(WOOD_PROCESSING_RECIPES).forEach((id) => { q(`[data-wood-product="${id}"]`).textContent = `${Number(products[id] || 0)} ед.`; });
    qa('[data-wood-produce]').forEach((button) => { button.disabled = busy || !(snapshot?.isOwner || snapshot?.canProduce); });
    qa('[data-wood-offer]').forEach((button) => { button.disabled = busy || !snapshot?.isOwner || Number(products[button.dataset.woodOffer] || 0) < 1; });
    qa('[data-wood-deposit],[data-wood-withdraw]').forEach((button) => { button.disabled = busy || !snapshot?.isOwner; });
    renderProcurementControls(modal, 'wood', procurement, WOOD_PROCESSING_RAW_ITEMS, { canManage:snapshot?.isOwner, busy });
  }

  async function refreshIncoming() {
    if (!snapshot?.isOwner) { q('[data-wood-incoming]').textContent = ''; return; }
    const offers = await lumberOffersAction('snapshot');
    const relevant = (Array.isArray(offers) ? offers : []).filter(o => o.factoryId === currentFactoryId && o.cityId === cityId);
    q('[data-wood-incoming]').innerHTML = relevant.map(o => `<article class="mn-lumber-offer-row"><strong>${esc(({lumber_log:'Брёвна',lumber_beam:'Брус'})[o.itemType]||o.itemType)} · ${Number(o.quantity)} шт. · ${Number(o.totalPrice).toLocaleString('ru-RU')} ₴</strong><small>${esc(({pending:'Ожидает решения',in_transit:'Передано в логистику',delivered:'Доставлено',cancelled:'Отменено',rejected:'Отклонено'})[o.status]||o.status)} · продавец ${esc(o.sellerId)}</small>${o.status === 'pending' ? `<button type="button" data-wood-offer-accept="${esc(o.id)}">Принять</button> <button type="button" data-wood-offer-reject="${esc(o.id)}">Отклонить</button>` : ''}</article>`).join('') || '<p>Новых предложений нет.</p>';
  }
  q('[data-wood-incoming-refresh]').onclick = () => void refreshIncoming().catch(error => toast(getWoodProcessingError(error),'error'));
  q('[data-wood-incoming]').addEventListener('click', (event) => {
    const accept = event.target.closest('[data-wood-offer-accept]')?.dataset.woodOfferAccept;
    const reject = event.target.closest('[data-wood-offer-reject]')?.dataset.woodOfferReject;
    if (!accept && !reject) return;
    run(async () => { await lumberOffersAction(accept ? 'accept' : 'reject', { offerId:accept || reject }); }, accept ? 'Предложение принято. Создана заявка на логистику.' : 'Предложение отклонено.');
  });
  async function refresh() { const requestedId = currentFactoryId, opening = initialTabs.openingVersion(); const nextSnapshot = await loadWoodProcessingSnapshot(requestedId, cityId); if (requestedId !== currentFactoryId || opening !== initialTabs.openingVersion()) return; snapshot = nextSnapshot; const nextProcurement = snapshot?.isOwner ? await loadProcurementSnapshot({ buyerKind:'factory', buyerId:currentFactoryId, cityId, buyerType:'wood_processing' }) : null; if (requestedId !== currentFactoryId || opening !== initialTabs.openingVersion()) return; procurement = nextProcurement; render(); if (snapshot?.isOwner) { try { await refreshIncoming(); } catch (error) { toast(getWoodProcessingError(error), 'error'); } } }
  async function run(task, success = '', errorFormatter = getWoodProcessingError) {
    if (busy) return;
    busy = true; modal.classList.add('is-busy'); render();
    try { await task(); await refresh(); if (success) toast(success, 'success'); }
    catch (error) { toast(String(error?.message || error || '').includes('PROCUREMENT_') ? getProcurementError(error) : errorFormatter(error), 'error'); }
    finally { busy = false; modal.classList.remove('is-busy'); render(); }
  }
  function setTab(name) {
    qa('[data-wood-tab]').forEach((button) => button.classList.toggle('is-active', button.dataset.woodTab === name));
    qa('[data-wood-page]').forEach((page) => { page.hidden = page.dataset.woodPage !== name; });
  }
  function onObjectAction(event) {
    const object = event.detail?.object;
    if (busy || objectType(object) !== WOOD_PROCESSING_CONFIG.type) return;
    currentFactoryId = objectId(object); clearBusinessUtilityGate(modal); snapshot = null; modal.hidden = false; initialTabs.begin();
    currentPublicId = getPublicBusinessId(object);
    refresh().catch((error) => toast(getWoodProcessingError(error), 'error'));
  }

  q('[data-wood-close]').onclick = () => { modal.hidden = true; };
  qa('[data-wood-tab]').forEach((button) => { button.onclick = () => setTab(button.dataset.woodTab); });
  qa('[data-wood-produce]').forEach((button) => { button.onclick = () => {
    const recipeId = button.dataset.woodProduce;
    const batches = Math.max(1, Math.min(100, Math.floor(Number(q(`[data-wood-batches="${recipeId}"]`).value) || 1)));
    const recipe = WOOD_PROCESSING_RECIPES[recipeId];
    const missing = Object.entries(recipe?.inputs || {}).find(([itemType, perBatch]) => Number(snapshot?.raw?.[itemType] || 0) < Number(perBatch) * batches);
    if (missing) {
      const [itemType, perBatch] = missing, item = WOOD_PROCESSING_RAW_ITEMS.find((entry) => entry.itemType === itemType);
      toast(`Недостаточно сырья: ${item?.label || itemType}. На складе ${Number(snapshot?.raw?.[itemType] || 0)}, нужно ${Number(perBatch) * batches}.`, 'error');
      return;
    }
    run(async () => {
      const productionResult = await produceWoodProcessingBatch(currentFactoryId, cityId, recipeId, batches);
      const recipe = WOOD_PROCESSING_RECIPES[recipeId];
      await askWorkplaceTheft({
        offer: productionResult?.theftOffer,
        enterpriseKind:'wood_processing',
        enterpriseId:currentFactoryId,
        cityId,
        itemType:recipeId,
        itemLabel:recipe?.label || recipeId,
        producedQuantity:(recipe?.outputQty || 1) * batches,
      });
    }, 'Деревянные детали произведены.');
  }; });
  qa('[data-wood-offer]').forEach((button) => { button.onclick = () => {
    const productId = button.dataset.woodOffer;
    const available = Number(snapshot?.products?.[productId] || 0);
    const quantity = Math.max(1, Math.min(available, Math.floor(Number(q(`[data-wood-offer-qty="${productId}"]`).value) || 1)));
    const unitPrice = Math.max(1, Math.floor(Number(q(`[data-wood-offer-price="${productId}"]`).value) || 1));
    run(() => publishProductionOffer({ industryId:'wood_processing', factoryId:currentFactoryId, cityId, productType:productId, quantity, unitPrice }), 'Партия выставлена на биржу.', getProductionExchangeError);
  }; });
  q('[data-wood-purchase]').onclick = () => run(() => purchaseWoodProcessingFactory(currentFactoryId, cityId), 'Деревоперерабатывающий завод куплен.');
  q('[data-wood-deposit]').onclick = () => run(() => depositWoodProcessingCash(currentFactoryId, cityId, Number(q('[data-wood-amount]').value)), 'Баланс завода пополнен.');
  q('[data-wood-withdraw]').onclick = () => run(() => withdrawWoodProcessingCash(currentFactoryId, cityId, Number(q('[data-wood-amount]').value)), 'Средства выведены.');
  q('[data-wood-procurement-budget-save]').onclick = () => {
    const budget = Number(q('[data-wood-procurement-budget]').value);
    run(() => setProcurementBudget({ buyerKind:'factory', buyerId:currentFactoryId, cityId, buyerType:'wood_processing', budget }), 'Бюджет скупа обновлён.');
  };
  const saveProcurementItem = (itemType) => {
    const unitPrice = Math.max(0, Math.floor(Number(q(`[data-wood-procurement-price="${itemType}"]`)?.value) || 0));
    const enabled = unitPrice > 0;
    const toggle = q(`[data-wood-procurement-item="${itemType}"]`);
    if (toggle) toggle.checked = enabled;
    run(() => setProcurementItem({ buyerKind:'factory', buyerId:currentFactoryId, cityId, buyerType:'wood_processing', itemType, enabled, unitPrice }), enabled ? 'Сырьё и цена скупа сохранены.' : 'Закупка сырья отключена.');
  };
  qa('[data-wood-procurement-item-save]').forEach((button) => { button.onclick = () => saveProcurementItem(button.dataset.woodProcurementItemSave); });
  window.addEventListener('mn:wood-processing-object-action', onObjectAction);
  return () => { window.removeEventListener('mn:wood-processing-object-action', onObjectAction); modal.remove(); };
}

