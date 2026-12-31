import { openUtilityRequests } from '../utilities/utilityRequests.js';
import { state } from '../state.js';
import { loadPowerInbox, answerPowerOffer, getSubstationError } from '../energySubstation/energySubstationApi.js';
import { loadWaterUtility, answerWaterOffer, getWaterError } from '../waterTreatment/waterTreatmentApi.js';
import { loadGasUtility, answerGasOffer, getGasError } from '../ukrGaz/ukrGazApi.js';
import { loadCommunity } from '../community/communityApi.js';

function formatMoney(value) {
  const number = Number(value || 0);

  if (!Number.isFinite(number) || number <= 0) {
    return 'Цена не указана';
  }

  return `${number.toLocaleString('ru-RU')} ₴`;
}

function getHouseClass(house) {
  const rawClass = house?.class || house?.payload?.houseClass || house?.variant || 'standard';
  const houseClass = String(rawClass || 'standard').trim().toLowerCase();

  const labels = {
    standard: 'Стандарт',
    std: 'Стандарт',
    comfort: 'Стандарт',
    premium: 'Премиум',
    prem: 'Премиум',
    ultra_lux: 'Ультра люкс',
    ultra: 'Ультра люкс',
    'ultra-lux': 'Ультра люкс',
    lux: 'Ультра люкс',
    luxe: 'Ультра люкс',
    luxury: 'Ультра люкс',
    elite: 'Ультра люкс',
    vip: 'Ультра люкс',
  };

  return labels[houseClass] || String(rawClass || 'Стандарт');
}

function getHousePrice(house) {
  return house?.price || house?.payload?.price || 0;
}

function formatPurchaseSplit(price, result = {}) {
  const paidPrice = Number(result?.price ?? result?.purchasePrice ?? price ?? 0);
  const basePrice = Number(result?.basePrice ?? price ?? paidPrice ?? 0);
  if (!Number.isFinite(paidPrice) || paidPrice <= 0) return '';

  const discount = Math.max(0, Number(
    result?.communityDiscount ?? (Number.isFinite(basePrice) ? basePrice - paidPrice : 0)
  ) || 0);

  return discount > 0
    ? ` Скидка сообщества: −${formatMoney(discount)}. Оплачено ${formatMoney(paidPrice)}.`
    : '';
}

function getStateSaleTerms(house, result = {}, commissionRate = 0.20) {
  const grossPrice = Math.max(0, Math.round(Number(
    result.salePrice ?? result.price ?? getHousePrice(house) ?? 0
  )));
  const tax = Math.max(0, Math.round(Number(
    result.tax ?? result.cityTax ?? grossPrice * commissionRate
  )));
  const payout = Math.max(0, Math.round(Number(
    result.payout ?? result.playerPayout ?? grossPrice - tax
  )));

  return { grossPrice, tax, payout, commissionRate };
}

function getHouseOwnerId(house) {
  return (
    house?.owner_id ||
    house?.ownerId ||
    house?.payload?.ownerId ||
    house?.payload?.owner_id ||
    null
  );
}

function getHouseOwnerName(house) {
  return (
    house?.ownerName ||
    house?.owner_name ||
    house?.payload?.ownerName ||
    house?.payload?.owner_name ||
    null
  );
}

function getCurrentPlayerId() {
  return (
    state.telegramId ||
    state.player?.tg_id ||
    state.player?.telegramId ||
    window.Telegram?.WebApp?.initDataUnsafe?.user?.id ||
    null
  );
}

function isCurrentPlayerHouseOwner(house) {
  const ownerId = getHouseOwnerId(house);
  const playerId = getCurrentPlayerId();

  return Boolean(ownerId && playerId && String(ownerId) === String(playerId));
}

function looksLikeLocalHouseId(value) {
  return /^house[_-]/i.test(String(value || '').trim());
}

function getHouseId(house) {
  const stableId =
    house?.mapObjectId ||
    house?.objectId ||
    house?.dbId ||
    house?.id ||
    null;

  // Для новых домов из map_objects покупать нужно по реальному id строки БД.
  // payload.houseId вида house_1783... оставляем только как запасной legacy-id.
  if (stableId && !looksLikeLocalHouseId(stableId)) {
    return stableId;
  }

  return (
    stableId ||
    house?.payload?.mapObjectId ||
    house?.payload?.objectId ||
    house?.payload?.houseId ||
    house?.payload?.house_id ||
    house?.houseId ||
    house?.house_id ||
    null
  );
}

function getRealMapObjectId(house) {
  return (
    house?.mapObjectId ||
    house?.objectId ||
    house?.dbId ||
    house?.payload?.mapObjectId ||
    house?.payload?.objectId ||
    house?.payload?.id ||
    house?.id ||
    null
  );
}

function getHouseNumber(house) {
  const explicitNumber = (
    house?.payload?.houseNumber ||
    house?.payload?.house_number ||
    house?.payload?.number ||
    house?.number ||
    null
  );

  if (explicitNumber !== null && explicitNumber !== undefined && explicitNumber !== '') {
    return `№ ${String(explicitNumber).slice(0, 12)}`;
  }

  const realId = String(getRealMapObjectId(house) || '').trim();

  if (!realId) {
    return '—';
  }

  // Это только отображаемый короткий номер, не id для покупки.
  return `№ ${realId.replace(/-/g, '').slice(-6).toUpperCase()}`;
}


function getHouseStatus(house) {
  if (getHouseOwnerId(house) || house?.payload?.owned) return 'Куплен';
  if (house?.payload?.locked) return 'Закрыт';

  return 'Свободен';
}

function isHouseOwned(house) {
  return getHouseStatus(house) === 'Куплен';
}

function isHouseLocked(house) {
  return Boolean(house?.payload?.locked);
}

function applyPurchasedState(house, result = {}) {
  const ownerId =
    result?.ownerId ||
    result?.playerId ||
    house?.owner_id ||
    house?.ownerId ||
    house?.payload?.ownerId ||
    'player';

  const ownerName =
    result?.ownerName ||
    house?.ownerName ||
    house?.owner_name ||
    house?.payload?.ownerName ||
    'Игрок';

  house.owner_id = ownerId;
  house.ownerId = ownerId;
  house.ownerName = ownerName;

  house.payload = {
    ...(house.payload || {}),
    ownerId,
    ownerName,
    owned: true,
  };

  return {
    ownerId,
    ownerName,
  };
}

function applyStateSale(house) {
  if (!house) return;

  house.owner_id = null;
  house.ownerId = null;
  house.ownerName = null;
  house.owner_name = null;
  house.payload = {
    ...(house.payload || {}),
    ownerId: null,
    owner_id: null,
    ownerName: null,
    owner_name: null,
    owned: false,
    locked: false,
    buyable: true,
  };
}

function mergeRealtimeRowIntoHouse(house, row = {}) {
  if (!house || !row) return house;

  const payload = row.payload && typeof row.payload === 'object'
    ? row.payload
    : {};

  house.id = row.id || house.id;
  house.name = row.name || house.name;
  house.icon = row.icon || house.icon;
  house.price = row.price || payload.price || house.price;
  house.class = row.class || payload.houseClass || house.class;
  house.variant = row.variant || house.variant;

  const ownerId =
    row.owner_id ||
    row.ownerId ||
    payload.ownerId ||
    payload.owner_id ||
    null;

  const ownerName =
    row.ownerName ||
    row.owner_name ||
    payload.ownerName ||
    payload.owner_name ||
    null;

  house.owner_id = ownerId;
  house.ownerId = ownerId;
  house.ownerName = ownerName;

  house.payload = {
    ...(house.payload || {}),
    ...payload,
    ownerId,
    ownerName,
    owned: Boolean(ownerId || payload.owned),
  };

  return house;
}

function isSameHouse(activeHouse, row = {}) {
  if (!activeHouse || !row) return false;

  const activeObjectId = String(activeHouse.id || '');
  const rowObjectId = String(row.id || '');

  const activeHouseId = String(getHouseId(activeHouse) || '');
  const rowPayload = row.payload && typeof row.payload === 'object'
    ? row.payload
    : {};

  const rowHouseId = String(
    rowPayload.houseId ||
    rowPayload.house_id ||
    row.houseId ||
    row.house_id ||
    ''
  );

  return Boolean(
    (activeObjectId && rowObjectId && activeObjectId === rowObjectId) ||
    (activeHouseId && rowHouseId && activeHouseId === rowHouseId)
  );
}

export function renderHouseDetailsModal() {
  return `
    <div class="house-details-modal" hidden data-house-details-modal>
      <div class="house-details-backdrop" data-house-details-close></div>

      <section class="house-details-panel">
        <header class="house-details-header">
          <div>
            <span class="house-details-kicker">Недвижимость</span>
            <h3 data-house-details-title>Дом</h3>
          </div>

          <button type="button" data-house-details-close>×</button>
        </header>

        <div class="house-details-hero">
          <span class="house-details-icon" data-house-details-icon>🏠</span>

          <div>
            <strong data-house-details-price>0 ₴</strong>
            <small data-house-details-status>Свободен</small>
            <small data-house-community-benefit hidden></small>
          </div>
        </div>

        <div class="house-details-grid">
          <article>
            <span>Номер дома</span>
            <strong data-house-details-number>№ —</strong>
          </article>

          <article>
            <span>Класс</span>
            <strong data-house-details-class>Стандарт</strong>
          </article>

          <article>
            <span>Владелец</span>
            <strong data-house-details-owner>Государство</strong>
          </article>
        </div>

        <p class="house-details-text">
          Этот дом можно купить у государства. После покупки недвижимость будет закреплена за твоим игровым аккаунтом.
        </p>

        <div class="house-details-message" hidden data-house-details-message></div>

        <button type="button" class="mn-ur-launch" data-house-requests hidden>Заявки на подключение ЖКХ</button>
        <section class="house-power-contract" hidden data-house-power-contract>
          <div class="house-power-contract-head">
            <span>⚡ Электроснабжение</span>
            <strong>Подстанция предлагает договор</strong>
          </div>
          <div class="house-power-contract-grid">
            <article><small>Владелец подстанции</small><b data-house-power-owner>—</b></article>
            <article><small>Тариф</small><b data-house-power-tariff>—</b></article>
            <article><small>Подключение</small><b data-house-power-fee>—</b></article>
            <article><small>Потребление дома</small><b data-house-power-consumption>5 кВт·ч/час</b></article>
          </div>
          <small class="house-power-contract-note" data-house-power-note></small>
          <div class="house-power-contract-actions">
            <button type="button" data-house-power-reject>Отказаться</button>
            <button type="button" class="is-accept" data-house-power-accept>Принять договор</button>
          </div>
        </section>

        <section class="house-power-contract house-water-contract" hidden data-house-water-contract>
          <div class="house-power-contract-head">
            <span>💧 Водоснабжение</span>
            <strong>Водоочистное сооружение предлагает договор</strong>
          </div>
          <div class="house-power-contract-grid">
            <article><small>Поставщик воды</small><b data-house-water-owner>—</b></article>
            <article><small>Тариф</small><b data-house-water-tariff>—</b></article>
            <article><small>Подключение</small><b data-house-water-fee>—</b></article>
            <article><small>Расход дома</small><b data-house-water-consumption>75 л/сутки</b></article>
          </div>
          <small class="house-power-contract-note" data-house-water-note></small>
          <div class="house-power-contract-actions">
            <button type="button" data-house-water-reject>Отказаться</button>
            <button type="button" class="is-accept" data-house-water-accept>Принять договор</button>
          </div>
        </section>
        <section class="house-power-contract house-gas-contract" hidden data-house-gas-contract>
          <div class="house-power-contract-head">
            <span>🔥 Газоснабжение</span>
            <strong>УкрГаз предлагает договор</strong>
          </div>
          <div class="house-power-contract-grid">
            <article><small>Поставщик газа</small><b data-house-gas-owner>—</b></article>
            <article><small>Тариф</small><b data-house-gas-tariff>—</b></article>
            <article><small>Подключение</small><b data-house-gas-fee>—</b></article>
            <article><small>Расход дома</small><b data-house-gas-consumption>75 ед./сутки</b></article>
          </div>
          <small class="house-power-contract-note" data-house-gas-note></small>
          <div class="house-power-contract-actions">
            <button type="button" data-house-gas-reject>Отказаться</button>
            <button type="button" class="is-accept" data-house-gas-accept>Принять договор</button>
          </div>
        </section>

        <section class="house-state-sale-confirm" hidden data-house-state-sale-confirm>
          <span>Продажа государству</span>
          <strong>Ты уверен, что хочешь продать этот дом?</strong>

          <div class="house-state-sale-breakdown">
            <p><span>Стоимость дома</span><b data-house-sale-gross>0 ₴</b></p>
            <p><span data-house-sale-tax-label>Комиссия государству (20%)</span><b data-house-sale-tax>0 ₴</b></p>
            <p class="is-payout"><span>Ты получишь</span><b data-house-sale-payout>0 ₴</b></p>
          </div>

          <div class="house-state-sale-actions">
            <button type="button" class="house-secondary-button" data-house-sale-cancel>Отмена</button>
            <button type="button" class="house-sale-confirm-button" data-house-sale-confirm>Подтвердить продажу</button>
          </div>
        </section>

        <section class="house-player-sale-panel" hidden data-house-player-sale-panel>
          <span>Продажа игроку</span>
          <strong>Укажите ник покупателя</strong>
          <div class="house-player-sale-field">
            <input type="text" maxlength="24" autocomplete="off" placeholder="Ник игрока" data-house-trade-nickname>
            <button type="button" data-house-trade-find>Проверить</button>
          </div>
          <div class="house-player-sale-found" hidden data-house-trade-found></div>
          <div class="house-player-sale-price" hidden data-house-trade-price-step>
            <label>Цена сделки
              <input type="number" min="1" step="1" inputmode="numeric" placeholder="Введите цену" data-house-trade-price>
            </label>
            <small>Стандартный налог — 10%. Городская льгота резидента применяется сервером автоматически.</small>
          </div>
          <div class="house-player-sale-actions">
            <button type="button" class="house-secondary-button" data-house-trade-cancel>Отмена</button>
            <button type="button" class="house-sale-confirm-button" hidden data-house-trade-send>Отправить предложение</button>
          </div>
          <div class="house-trade-keyboard" hidden data-house-trade-keyboard></div>
        </section>

        <footer class="house-details-actions" data-house-details-actions>
          <button type="button" class="house-secondary-button" data-house-details-close>
            Назад
          </button>

          <button type="button" class="house-buy-button" data-house-buy-button>
            Купить дом
          </button>

          <button type="button" class="house-enter-button" data-house-enter-button hidden>
            Войти в дом
          </button>

          <button type="button" class="house-sell-player-button" data-house-sell-player-button hidden>
            Продать игроку
          </button>

          <button type="button" class="house-sell-state-button" data-house-sell-state-button hidden>
            Продать в госс
          </button>
        </footer>
      </section>
    </div>
  `;
}

export function createHouseDetailsController(root, {
  onBuy,
  onSellToState,
  onFindTradePlayer,
  onCreatePlayerTrade,
  onEnterHouse,
} = {}) {
  let modal = root.querySelector('[data-house-details-modal]');

  if (modal && modal.parentElement !== document.body) {
    document.body.appendChild(modal);
  }

  const closeButtons = modal?.querySelectorAll('[data-house-details-close]') || [];
  const buyButton = modal?.querySelector('[data-house-buy-button]');
  const enterButton = modal?.querySelector('[data-house-enter-button]');
  const sellPlayerButton = modal?.querySelector('[data-house-sell-player-button]');
  const sellStateButton = modal?.querySelector('[data-house-sell-state-button]');
  const actions = modal?.querySelector('[data-house-details-actions]');
  const saleConfirm = modal?.querySelector('[data-house-state-sale-confirm]');
  const saleCancelButton = modal?.querySelector('[data-house-sale-cancel]');
  const saleConfirmButton = modal?.querySelector('[data-house-sale-confirm]');
  const saleGross = modal?.querySelector('[data-house-sale-gross]');
  const saleTax = modal?.querySelector('[data-house-sale-tax]');
  const saleTaxLabel = modal?.querySelector('[data-house-sale-tax-label]');
  const salePayout = modal?.querySelector('[data-house-sale-payout]');
  const playerSalePanel = modal?.querySelector('[data-house-player-sale-panel]');
  const tradeNicknameInput = modal?.querySelector('[data-house-trade-nickname]');
  const tradeFindButton = modal?.querySelector('[data-house-trade-find]');
  const tradeFound = modal?.querySelector('[data-house-trade-found]');
  const tradePriceStep = modal?.querySelector('[data-house-trade-price-step]');
  const tradePriceInput = modal?.querySelector('[data-house-trade-price]');
  const tradeCancelButton = modal?.querySelector('[data-house-trade-cancel]');
  const tradeSendButton = modal?.querySelector('[data-house-trade-send]');
  const tradeKeyboard = modal?.querySelector('[data-house-trade-keyboard]');
  const message = modal?.querySelector('[data-house-details-message]');
  const powerContract = modal?.querySelector('[data-house-power-contract]');
  const powerOwner = modal?.querySelector('[data-house-power-owner]');
  const powerTariff = modal?.querySelector('[data-house-power-tariff]');
  const powerFee = modal?.querySelector('[data-house-power-fee]');
  const powerConsumption = modal?.querySelector('[data-house-power-consumption]');
  const powerNote = modal?.querySelector('[data-house-power-note]');
  const powerAcceptButton = modal?.querySelector('[data-house-power-accept]');
  const powerRejectButton = modal?.querySelector('[data-house-power-reject]');
  const waterContract = modal?.querySelector('[data-house-water-contract]');
  const gasContract = modal?.querySelector('[data-house-gas-contract]');
  const waterOwner = modal?.querySelector('[data-house-water-owner]');
  const gasOwner = modal?.querySelector('[data-house-gas-owner]');
  const waterTariff = modal?.querySelector('[data-house-water-tariff]');
  const gasTariff = modal?.querySelector('[data-house-gas-tariff]');
  const waterFee = modal?.querySelector('[data-house-water-fee]');
  const gasFee = modal?.querySelector('[data-house-gas-fee]');
  const waterConsumption = modal?.querySelector('[data-house-water-consumption]');
  const gasConsumption = modal?.querySelector('[data-house-gas-consumption]');
  const waterNote = modal?.querySelector('[data-house-water-note]');
  const gasNote = modal?.querySelector('[data-house-gas-note]');
  const waterAcceptButton = modal?.querySelector('[data-house-water-accept]');
  const gasAcceptButton = modal?.querySelector('[data-house-gas-accept]');
  const waterRejectButton = modal?.querySelector('[data-house-water-reject]');
  const gasRejectButton = modal?.querySelector('[data-house-gas-reject]');

  const title = modal?.querySelector('[data-house-details-title]');
  const icon = modal?.querySelector('[data-house-details-icon]');
  const price = modal?.querySelector('[data-house-details-price]');
  const status = modal?.querySelector('[data-house-details-status]');
  const houseNumber = modal?.querySelector('[data-house-details-number]');
  const houseClass = modal?.querySelector('[data-house-details-class]');
  const owner = modal?.querySelector('[data-house-details-owner]');
  const communityBenefit = modal?.querySelector('[data-house-community-benefit]');

  let activeHouse = null;
  let selectedTradePlayer = null;
  let tradeKeyboardTarget = null;
  let tradeKeyboardLanguage = 'EN';
  let activePowerOffer = null;
  let powerRequestId = 0;
  let activeWaterOffer = null;
  let activeGasOffer = null;
  let waterRequestId = 0;
  let gasRequestId = 0;
  let communitySnapshot = null;
  let communityRequestId = 0;

  const hasCommunity = () => Boolean(communitySnapshot?.membership);
  const stateSaleRate = () => hasCommunity() ? 0.18 : 0.20;
  const statePurchaseDiscount = () => hasCommunity() ? 0.03 : 0;

  async function refreshCommunityTerms() {
    const requestId = ++communityRequestId;
    try {
      const result = await loadCommunity();
      if (requestId !== communityRequestId) return;
      communitySnapshot = result || null;
      if (activeHouse) renderActiveHouse();
    } catch {
      if (requestId !== communityRequestId) return;
      communitySnapshot = null;
    }
  }

  const isTouchTradeKeyboard = Boolean(
    navigator.maxTouchPoints > 0 &&
    Math.min(window.screen?.width || window.innerWidth, window.screen?.height || window.innerHeight) <= 920
  );

  if (isTouchTradeKeyboard) {
    [tradeNicknameInput, tradePriceInput].forEach((input) => {
      if (!input) return;
      input.readOnly = true;
      input.setAttribute('inputmode', 'none');
      input.setAttribute('data-custom-game-keyboard', 'true');
    });
  }

  function keyboardRows(target) {
    if (target === tradePriceInput) return [['1','2','3'], ['4','5','6'], ['7','8','9'], ['0']];
    if (tradeKeyboardLanguage === 'RU') {
      return [
        ['Й','Ц','У','К','Е','Н','Г','Ш','Щ','З','Х'],
        ['Ф','Ы','В','А','П','Р','О','Л','Д','Ж','Э'],
        ['Я','Ч','С','М','И','Т','Ь','Б','Ю'],
        ['0','1','2','3','4','5','6','7','8','9'],
      ];
    }
    return [
      ['Q','W','E','R','T','Y','U','I','O','P'],
      ['A','S','D','F','G','H','J','K','L'],
      ['Z','X','C','V','B','N','M'],
      ['0','1','2','3','4','5','6','7','8','9'],
    ];
  }

  function renderTradeKeyboard() {
    if (!tradeKeyboard || !tradeKeyboardTarget) return;
    const numeric = tradeKeyboardTarget === tradePriceInput;
    tradeKeyboard.innerHTML = `
      <div class="house-trade-keyboard-top">
        <b>${numeric ? 'Введите цену' : 'Введите ник'}</b>
        ${numeric ? '' : `<button type="button" data-trade-key-action="language">${tradeKeyboardLanguage}</button>`}
      </div>
      <div class="house-trade-keyboard-rows">
        ${keyboardRows(tradeKeyboardTarget).map((row) => `
          <div>${row.map((key) => `<button type="button" data-trade-key="${key}">${key}</button>`).join('')}</div>
        `).join('')}
      </div>
      <div class="house-trade-keyboard-bottom">
        <button type="button" data-trade-key-action="clear">Очистить</button>
        <button type="button" data-trade-key-action="backspace">⌫</button>
        <button type="button" class="is-done" data-trade-key-action="done">Готово</button>
      </div>`;
  }

  function openTradeKeyboard(input, event) {
    if (!isTouchTradeKeyboard || !tradeKeyboard || !input) return;
    event?.preventDefault?.();
    tradeKeyboardTarget = input;
    tradeKeyboard.hidden = false;
    renderTradeKeyboard();
  }

  function closeTradeKeyboard() {
    if (tradeKeyboard) tradeKeyboard.hidden = true;
    tradeKeyboardTarget = null;
  }

  function handleTradeKeyboardClick(event) {
    const keyButton = event.target?.closest?.('[data-trade-key]');
    const actionButton = event.target?.closest?.('[data-trade-key-action]');
    if (!tradeKeyboardTarget || (!keyButton && !actionButton)) return;
    event.preventDefault(); event.stopPropagation();

    if (keyButton) {
      const maxLength = Number(tradeKeyboardTarget.maxLength || 64);
      const current = String(tradeKeyboardTarget.value || '');
      if (maxLength < 0 || current.length < maxLength) {
        tradeKeyboardTarget.value = current + keyButton.dataset.tradeKey;
      }
    } else {
      const action = actionButton.dataset.tradeKeyAction;
      if (action === 'backspace') tradeKeyboardTarget.value = String(tradeKeyboardTarget.value || '').slice(0, -1);
      if (action === 'clear') tradeKeyboardTarget.value = '';
      if (action === 'language') {
        tradeKeyboardLanguage = tradeKeyboardLanguage === 'EN' ? 'RU' : 'EN';
        renderTradeKeyboard();
      }
      if (action === 'done') closeTradeKeyboard();
    }
    tradeKeyboardTarget?.dispatchEvent?.(new Event('input', { bubbles: true }));
  }

  function hideSaleConfirmation() {
    if (saleConfirm) saleConfirm.hidden = true;
    if (playerSalePanel) playerSalePanel.hidden = true;
    if (actions) actions.hidden = false;
    closeTradeKeyboard();
  }

  function setMessage(text, type = 'info') {
    if (!message) return;

    message.hidden = !text;
    message.textContent = text || '';
    message.dataset.type = type;
  }

  function formatPowerMoney(value) {
    const amount = Math.max(0, Number(value) || 0);
    return `${amount.toLocaleString('ru-RU', { maximumFractionDigits: 2 })} ₴`;
  }

  function normalizedHouseKey(value) {
    return String(value || '').trim().replaceAll('-', '').toUpperCase();
  }

  function offerMatchesHouse(offer, house) {
    const offerKey = normalizedHouseKey(offer?.houseId);
    if (!offerKey) return false;
    const keys = [getHouseId(house), getRealMapObjectId(house), house?.payload?.houseId, house?.payload?.house_id]
      .map(normalizedHouseKey)
      .filter(Boolean);
    return keys.some(key => key === offerKey || (Math.min(key.length, offerKey.length) === 6 && key.slice(-6) === offerKey.slice(-6)));
  }

  function renderPowerOffer() {
    if (!powerContract) return;
    const offer = activePowerOffer;
    powerContract.hidden = !offer;
    if (!offer) return;
    if (powerOwner) powerOwner.textContent = String(offer.substationName || 'Государство');
    if (powerTariff) powerTariff.textContent = `${formatPowerMoney(offer.retailPrice)} / кВт·ч`;
    if (powerFee) powerFee.textContent = formatPowerMoney(offer.connectionFee);
    if (powerConsumption) powerConsumption.textContent = `${Number(offer.consumptionKwhPerHour) || 5} кВт·ч/час`;
    if (powerNote) powerNote.textContent = `Подстанция ${offer.substationId || '—'} начнёт подавать электричество сразу после принятия договора.`;
  }

  async function refreshPowerOffer() {
    const requestId = ++powerRequestId;
    activePowerOffer = null;
    renderPowerOffer();
    if (!activeHouse || !isCurrentPlayerHouseOwner(activeHouse)) return;
    const houseAtRequest = activeHouse;
    try {
      const result = await loadPowerInbox();
      if (requestId !== powerRequestId || activeHouse !== houseAtRequest || modal?.hidden) return;
      activePowerOffer = (result?.offers || []).find(offer => offerMatchesHouse(offer, activeHouse)) || null;
      renderPowerOffer();
    } catch (error) {
      console.warn('[houses] power offer load failed:', error);
    }
  }

  async function answerHousePowerOffer(accept, event) {
    event?.preventDefault?.();
    event?.stopPropagation?.();
    if (!activePowerOffer) return;
    const offer = activePowerOffer;
    try {
      if (powerAcceptButton) powerAcceptButton.disabled = true;
      if (powerRejectButton) powerRejectButton.disabled = true;
      const result = await answerPowerOffer(offer.id, accept);
      const balance = Number(result?.playerBalance);
      if (Number.isFinite(balance)) window.dispatchEvent(new CustomEvent('mn:player-balance-changed', { detail: { balance, source: 'house_power_contract' } }));
      activePowerOffer = null;
      renderPowerOffer();
      setMessage(accept ? 'Договор принят. Электроснабжение дома подключено.' : 'Предложение электроснабжения отклонено.', accept ? 'success' : 'info');
      window.dispatchEvent(new CustomEvent('mn:house-power-contract-changed', { detail: { house: activeHouse, offer, accepted: accept } }));
    } catch (error) {
      setMessage(getSubstationError(error), 'error');
    } finally {
      if (powerAcceptButton) powerAcceptButton.disabled = false;
      if (powerRejectButton) powerRejectButton.disabled = false;
    }
  }

  const handlePowerAccept = event => { void answerHousePowerOffer(true, event); };
  const handlePowerReject = event => { void answerHousePowerOffer(false, event); };

  function renderWaterOffer() {
    if (!waterContract) return;
    const offer = activeWaterOffer;
    waterContract.hidden = !offer;
    if (!offer) return;
    if (waterOwner) waterOwner.textContent = String(offer.plantName || 'Водоочистное сооружение');
    if (waterTariff) waterTariff.textContent = `${formatPowerMoney(offer.unitPrice)} / л`;
    if (waterFee) waterFee.textContent = formatPowerMoney(offer.connectionFee);
    if (waterConsumption) waterConsumption.textContent = '75 л/сутки';
    if (waterNote) waterNote.textContent = `Предприятие ${offer.plantId || '—'} начнёт поставлять питьевую воду сразу после принятия договора.`;
  }

  async function refreshWaterOffer() {
    const requestId = ++waterRequestId;
    activeWaterOffer = null;
    renderWaterOffer();
    if (!activeHouse || !isCurrentPlayerHouseOwner(activeHouse)) return;
    const houseAtRequest = activeHouse;
    try {
      const result = await loadWaterUtility();
      if (requestId !== waterRequestId || activeHouse !== houseAtRequest || modal?.hidden) return;
      activeWaterOffer = (result?.offers || []).find(offer => offerMatchesHouse(offer, activeHouse)) || null;
      renderWaterOffer();
    } catch (error) {
      console.warn('[houses] water offer load failed:', error);
    }
  }

  async function answerHouseWaterOffer(accept, event) {
    event?.preventDefault?.();
    event?.stopPropagation?.();
    if (!activeWaterOffer) return;
    const offer = activeWaterOffer;
    try {
      if (waterAcceptButton) waterAcceptButton.disabled = true;
      if (waterRejectButton) waterRejectButton.disabled = true;
      const result = await answerWaterOffer(offer.id, accept);
      const balance = Number(result?.playerBalance);
      if (Number.isFinite(balance)) window.dispatchEvent(new CustomEvent('mn:player-balance-changed', { detail: { balance, source: 'house_water_contract' } }));
      activeWaterOffer = null;
      renderWaterOffer();
      setMessage(accept ? 'Договор принят. Водоснабжение дома подключено.' : 'Предложение водоснабжения отклонено.', accept ? 'success' : 'info');
      window.dispatchEvent(new CustomEvent('mn:house-water-contract-changed', { detail: { house: activeHouse, offer, accepted: accept } }));
    } catch (error) {
      setMessage(getWaterError(error), 'error');
    } finally {
      if (waterAcceptButton) waterAcceptButton.disabled = false;
      if (waterRejectButton) waterRejectButton.disabled = false;
    }
  }

  const handleWaterAccept = event => { void answerHouseWaterOffer(true, event); };
  const handleWaterReject = event => { void answerHouseWaterOffer(false, event); };

  function renderGasOffer() {
    if (!gasContract) return;
    const offer = activeGasOffer;
    gasContract.hidden = !offer;
    if (!offer) return;
    if (gasOwner) gasOwner.textContent = String(offer.plantName || 'УкрГаз');
    if (gasTariff) gasTariff.textContent = `${formatPowerMoney(offer.unitPrice)} / ед.`;
    if (gasFee) gasFee.textContent = formatPowerMoney(offer.connectionFee);
    if (gasConsumption) gasConsumption.textContent = '75 ед./сутки';
    if (gasNote) gasNote.textContent = `Предприятие ${offer.plantId || '—'} начнёт поставлять газ для отопления сразу после принятия договора.`;
  }

  async function refreshGasOffer() {
    const requestId = ++gasRequestId;
    activeGasOffer = null;
    renderGasOffer();
    if (!activeHouse || !isCurrentPlayerHouseOwner(activeHouse)) return;
    const houseAtRequest = activeHouse;
    try {
      const result = await loadGasUtility();
      if (requestId !== gasRequestId || activeHouse !== houseAtRequest || modal?.hidden) return;
      activeGasOffer = (result?.offers || []).find(offer => offerMatchesHouse(offer, activeHouse)) || null;
      renderGasOffer();
    } catch (error) {
      console.warn('[houses] gas offer load failed:', error);
    }
  }

  async function answerHouseGasOffer(accept, event) {
    event?.preventDefault?.();
    event?.stopPropagation?.();
    if (!activeGasOffer) return;
    const offer = activeGasOffer;
    try {
      if (gasAcceptButton) gasAcceptButton.disabled = true;
      if (gasRejectButton) gasRejectButton.disabled = true;
      const result = await answerGasOffer(offer.id, accept);
      const balance = Number(result?.playerBalance);
      if (Number.isFinite(balance)) window.dispatchEvent(new CustomEvent('mn:player-balance-changed', { detail: { balance, source: 'house_gas_contract' } }));
      activeGasOffer = null;
      renderGasOffer();
      setMessage(accept ? 'Договор принят. Газоснабжение дома подключено.' : 'Предложение газоснабжения отклонено.', accept ? 'success' : 'info');
      window.dispatchEvent(new CustomEvent('mn:house-gas-contract-changed', { detail: { house: activeHouse, offer, accepted: accept } }));
    } catch (error) {
      setMessage(getGasError(error), 'error');
    } finally {
      if (gasAcceptButton) gasAcceptButton.disabled = false;
      if (gasRejectButton) gasRejectButton.disabled = false;
    }
  }

  const handleGasAccept = event => { void answerHouseGasOffer(true, event); };
  const handleGasReject = event => { void answerHouseGasOffer(false, event); };

  function renderActiveHouse() {
    if (!modal || !activeHouse) return;

    const ownerId = getHouseOwnerId(activeHouse);
    const ownerName = getHouseOwnerName(activeHouse);
    const owned = isHouseOwned(activeHouse);
    const locked = isHouseLocked(activeHouse);
    const ownerIsCurrentPlayer = isCurrentPlayerHouseOwner(activeHouse);
    const houseNumberText = getHouseNumber(activeHouse);
    const classText = getHouseClass(activeHouse);
    const priceText = formatMoney(getHousePrice(activeHouse));

    const requestButton = modal.querySelector('[data-house-requests]');
    requestButton.hidden = !ownerIsCurrentPlayer;
    requestButton.onclick = () => {
      const house = activeHouse;
      if (!house || !isCurrentPlayerHouseOwner(house)) return;
      openUtilityRequests({ ids:[getRealMapObjectId(house)], city:house.cityId || house.city_id || house.payload?.cityId }, () => {
        if (house === activeHouse && !modal.hidden) {
          void refreshPowerOffer();
          void refreshWaterOffer();
          void refreshGasOffer();
        }
      });
    };
    modal.dataset.mode = owned ? 'cef' : 'purchase';

    title.textContent = owned
      ? `${houseNumberText} · ${classText}`
      : `Дом · ${classText}`;

    const kicker = modal.querySelector('.house-details-kicker');
    if (kicker) {
      kicker.textContent = owned ? 'CEF · Недвижимость' : 'Недвижимость';
    }

    icon.textContent = activeHouse?.icon || '🏠';
    price.textContent = owned ? 'Дом куплен' : priceText;
    status.textContent = owned
      ? `Владелец: ${String(ownerName || ownerId || 'Игрок')}`
      : getHouseStatus(activeHouse);

    if (communityBenefit) {
      if (!owned && statePurchaseDiscount() > 0) {
        const base = Math.max(0, Number(getHousePrice(activeHouse) || 0));
        const finalPrice = Math.round(base * (1 - statePurchaseDiscount()));
        communityBenefit.hidden = false;
        communityBenefit.textContent = `Сообщество: −3% у государства · к оплате ${formatMoney(finalPrice)}`;
      } else if (owned && ownerIsCurrentPlayer && stateSaleRate() < 0.20) {
        communityBenefit.hidden = false;
        communityBenefit.textContent = 'Сообщество: комиссия при продаже государству 18% вместо 20%';
      } else {
        communityBenefit.hidden = true;
        communityBenefit.textContent = '';
      }
    }

    houseNumber.textContent = houseNumberText;
    houseClass.textContent = classText;
    owner.textContent = owned ? String(ownerName || ownerId || 'Игрок') : 'Государство';

    const textEl = modal.querySelector('.house-details-text');
    if (textEl) {
      if (owned) {
        textEl.textContent = ownerIsCurrentPlayer
          ? 'Это твой дом. Можно войти в интерьер, продать его государству или передать другому игроку.'
          : 'Дом принадлежит другому игроку. Можно зайти в гости: игроки, двери и занятые места внутри синхронизируются в реальном времени.';
      } else if (locked) {
        textEl.textContent = 'Этот дом сейчас закрыт. Покупка недоступна.';
      } else {
        textEl.textContent = 'Этот дом можно купить у государства. После покупки недвижимость будет закреплена за твоим игровым аккаунтом.';
      }
    }

    if (buyButton) {
      buyButton.hidden = owned || locked;
      buyButton.disabled = owned || locked;
    }

    if (enterButton) {
      enterButton.hidden = !owned;
      enterButton.disabled = !owned;
      enterButton.textContent = ownerIsCurrentPlayer ? 'Войти в дом' : 'Зайти в гости';
      enterButton.title = ownerIsCurrentPlayer ? 'Войти в свой интерьер' : 'Зайти в гости к владельцу';
    }

    if (sellPlayerButton) {
      sellPlayerButton.hidden = !owned || !ownerIsCurrentPlayer;
      sellPlayerButton.disabled = !owned || !ownerIsCurrentPlayer;
      sellPlayerButton.title = ownerIsCurrentPlayer ? 'Продать дом другому игроку' : '';
    }

    if (sellStateButton) {
      sellStateButton.hidden = !owned || !ownerIsCurrentPlayer;
      sellStateButton.disabled = !owned || !ownerIsCurrentPlayer;
      sellStateButton.title = ownerIsCurrentPlayer ? 'Продать дом государству' : '';
    }
  }

  function markAsOwned(result = {}) {
    if (!activeHouse) return;

    const purchaseState = applyPurchasedState(activeHouse, result);

    renderActiveHouse();

    setMessage(
      result?.alreadyOwned
        ? 'Этот дом уже куплен.'
        : `Дом успешно куплен.${formatPurchaseSplit(getHousePrice(activeHouse), result)}`,
      result?.alreadyOwned ? 'error' : 'success'
    );

    if (buyButton) {
      buyButton.hidden = true;
      buyButton.disabled = true;
    }

    window.dispatchEvent(new CustomEvent('mn:house-purchased-local', {
      detail: {
        houseId: getHouseId(activeHouse),
        mapObjectId: getRealMapObjectId(activeHouse),
        house: activeHouse,
        ownerId: purchaseState.ownerId,
        ownerName: purchaseState.ownerName,
        result,
      },
    }));
  }

  function open(house) {
    if (!modal || !house) return;

    activeHouse = house;
    setMessage('');
    hideSaleConfirmation();

    renderActiveHouse();

    modal.hidden = false;
    modal.removeAttribute('aria-hidden');

    document.body.classList.add('mn-houses-modal-open');
    document.body.classList.add('mn-house-details-open');

    window.dispatchEvent(new CustomEvent('mn:house-details-opened', {
      detail: {
        house: activeHouse,
      },
    }));
    void refreshPowerOffer();
    void refreshWaterOffer();
    void refreshGasOffer();
    void refreshCommunityTerms();
  }

  function close(event) {
    event?.preventDefault?.();
    event?.stopPropagation?.();

    if (!modal) return;

    modal.hidden = true;
    modal.setAttribute('aria-hidden', 'true');

    activeHouse = null;
    activePowerOffer = null;
    powerRequestId += 1;
    renderPowerOffer();
    activeWaterOffer = null;
    activeGasOffer = null;
    waterRequestId += 1;
    gasRequestId += 1;
    renderWaterOffer();
    renderGasOffer();
    setMessage('');
    hideSaleConfirmation();

    document.body.classList.remove('mn-house-details-open');
    document.body.classList.remove('mn-houses-modal-open');

    window.dispatchEvent(new CustomEvent('mn:house-details-closed'));
  }

  async function handleEnter(event) {
    event.preventDefault();
    event.stopPropagation();

    if (!activeHouse || !onEnterHouse) return;
    if (!isHouseOwned(activeHouse)) {
      setMessage('Сначала у дома должен появиться владелец.', 'error');
      return;
    }

    try {
      enterButton.disabled = true;
      setMessage('Загружаем интерьер...', 'info');
      await onEnterHouse(activeHouse);
      close(event);
    } catch (error) {
      const code = [error?.message, error?.details, error?.hint].filter(Boolean).join(' ');
      setMessage(`Не удалось войти в дом: ${code || 'неизвестная ошибка'}`, 'error');
    } finally {
      enterButton.disabled = false;
    }
  }

  async function handleBuy(event) {
    event.preventDefault();
    event.stopPropagation();

    if (!activeHouse || !onBuy || !buyButton) return;

    try {
      buyButton.disabled = true;
      setMessage('Покупка выполняется...', 'info');

      const result = await onBuy(activeHouse);

      markAsOwned(result);
    } catch (error) {
      console.error('[houses] buy failed:', error);

      const code = error?.message || error?.details || error?.hint || '';

      if (code.includes('NOT_ENOUGH_MONEY')) {
        setMessage('Недостаточно денег для покупки дома.', 'error');
        buyButton.disabled = false;
        return;
      }

      if (code.includes('HOUSE_SLOT_LIMIT_REACHED')) {
        setMessage('Лимит домов достигнут: обычный игрок может иметь максимум 3 дома.', 'error');
        buyButton.disabled = false;
        return;
      }

      if (
        code.includes('HOUSE_ALREADY_OWNED') ||
        code.includes('ASSET_ALREADY_OWNED') ||
        code.includes('already owned') ||
        code.includes('already_owned')
      ) {
        markAsOwned({
          alreadyOwned: true,
        });

        return;
      }

      if (code.includes('HOUSE_NOT_FOUND') || code.includes('ASSET_NOT_FOUND')) {
        setMessage('Дом не найден в базе данных.', 'error');
        buyButton.disabled = false;
        return;
      }

      if (code.includes('HOUSE_ID_INVALID') || code.includes('ASSET_ID_INVALID')) {
        setMessage('Ошибка дома: некорректный houseId.', 'error');
        buyButton.disabled = false;
        return;
      }

      if (code.includes('PLAYER_NOT_FOUND')) {
        setMessage('Игрок не найден в базе данных.', 'error');
        buyButton.disabled = false;
        return;
      }

      setMessage(`Не удалось купить дом: ${code || 'неизвестная ошибка'}`, 'error');
      buyButton.disabled = false;
    }
  }

  function handleSellStateRequest(event) {
    event.preventDefault();
    event.stopPropagation();

    if (!activeHouse || !isCurrentPlayerHouseOwner(activeHouse) || !onSellToState) return;

    const terms = getStateSaleTerms(activeHouse, {}, stateSaleRate());
    if (!terms.grossPrice) {
      setMessage('Для этого дома не указана цена продажи.', 'error');
      return;
    }

    saleGross.textContent = formatMoney(terms.grossPrice);
    if (saleTaxLabel) saleTaxLabel.textContent = `Комиссия государству (${Math.round(stateSaleRate() * 100)}%)`;
    saleTax.textContent = `− ${formatMoney(terms.tax)}`;
    salePayout.textContent = formatMoney(terms.payout);
    setMessage('');

    if (actions) actions.hidden = true;
    if (saleConfirm) saleConfirm.hidden = false;
  }

  function handlePlayerSaleRequest(event) {
    event.preventDefault();
    event.stopPropagation();
    if (!activeHouse || !isCurrentPlayerHouseOwner(activeHouse)) return;
    selectedTradePlayer = null;
    tradeNicknameInput.value = '';
    tradePriceInput.value = '';
    tradeFound.hidden = true;
    tradePriceStep.hidden = true;
    tradeSendButton.hidden = true;
    setMessage('');
    actions.hidden = true;
    playerSalePanel.hidden = false;
    tradeNicknameInput.focus();
  }

  function tradeErrorText(error) {
    const code = [error?.message, error?.details, error?.hint].filter(Boolean).join(' ');
    if (code.includes('TRADE_PLAYER_NOT_FOUND')) return 'Игрок с таким ником не найден.';
    if (code.includes('TRADE_PLAYER_OFFLINE')) return 'Игрок сейчас не в сети.';
    if (code.includes('TRADE_CANNOT_SELL_TO_SELF')) return 'Нельзя продать дом самому себе.';
    if (code.includes('HOUSE_NOT_OWNED_BY_PLAYER')) return 'Этот дом уже не принадлежит тебе.';
    if (code.includes('HOUSE_SLOT_LIMIT_REACHED')) return 'У покупателя уже заняты 3/3 слота домов.';
    if (code.includes('TRADE_PRICE_INVALID')) return 'Введите корректную цену.';
    return code || 'Не удалось выполнить действие.';
  }

  async function handleTradeFind(event) {
    event.preventDefault(); event.stopPropagation();
    const nickname = String(tradeNicknameInput.value || '').trim();
    if (!nickname || !onFindTradePlayer) return setMessage('Введите ник игрока.', 'error');
    try {
      tradeFindButton.disabled = true;
      setMessage('Проверяем игрока и его онлайн...', 'info');
      selectedTradePlayer = await onFindTradePlayer(nickname);
      tradeFound.hidden = false;
      tradeFound.textContent = `${selectedTradePlayer.nickname} найден и находится в сети.`;
      tradePriceStep.hidden = false;
      tradeSendButton.hidden = false;
      setMessage('');
      tradePriceInput.focus();
    } catch (error) {
      selectedTradePlayer = null;
      tradeFound.hidden = true;
      tradePriceStep.hidden = true;
      tradeSendButton.hidden = true;
      setMessage(tradeErrorText(error), 'error');
    } finally {
      tradeFindButton.disabled = false;
    }
  }

  async function handleTradeSend(event) {
    event.preventDefault(); event.stopPropagation();
    const priceValue = Math.round(Number(tradePriceInput.value || 0));
    if (!selectedTradePlayer || !onCreatePlayerTrade) return;
    if (!Number.isFinite(priceValue) || priceValue <= 0) return setMessage('Введите корректную цену.', 'error');
    try {
      tradeSendButton.disabled = true;
      tradeCancelButton.disabled = true;
      setMessage('Отправляем предложение покупателю...', 'info');
      const result = await onCreatePlayerTrade({ house: activeHouse, buyer: selectedTradePlayer, price: priceValue });
      playerSalePanel.hidden = true;
      actions.hidden = false;
      setMessage(`Предложение отправлено игроку ${result.buyerNickname}: ${formatMoney(result.price)}.`, 'success');
    } catch (error) {
      setMessage(tradeErrorText(error), 'error');
    } finally {
      tradeSendButton.disabled = false;
      tradeCancelButton.disabled = false;
    }
  }

  function handleSellStateCancel(event) {
    event?.preventDefault?.();
    event?.stopPropagation?.();
    hideSaleConfirmation();
  }

  async function handleSellStateConfirm(event) {
    event.preventDefault();
    event.stopPropagation();

    if (!activeHouse || !onSellToState || !saleConfirmButton) return;

    try {
      saleConfirmButton.disabled = true;
      if (saleCancelButton) saleCancelButton.disabled = true;
      setMessage('Продажа выполняется...', 'info');

      const soldHouse = activeHouse;
      const result = await onSellToState(soldHouse);
      const terms = getStateSaleTerms(soldHouse, result);

      applyStateSale(soldHouse);
      hideSaleConfirmation();
      renderActiveHouse();
      setMessage(
        `Дом продан государству. На баланс зачислено ${formatMoney(terms.payout)}. Комиссия ${Number(result?.taxRate ?? Math.round(stateSaleRate()*100))}%: ${formatMoney(terms.tax)}.`,
        'success'
      );

      window.dispatchEvent(new CustomEvent('mn:house-sold-to-state-local', {
        detail: {
          houseId: result?.houseId || getHouseId(soldHouse),
          mapObjectId: result?.mapObjectId || getRealMapObjectId(soldHouse),
          house: soldHouse,
          result,
        },
      }));
    } catch (error) {
      console.error('[houses] state sale failed:', error);
      const code = [error?.message, error?.details, error?.hint].filter(Boolean).join(' ');

      if (code.includes('HOUSE_NOT_OWNED_BY_PLAYER')) {
        setMessage('Продажа отменена: этот дом уже не принадлежит тебе.', 'error');
      } else if (code.includes('HOUSE_NOT_FOUND') || code.includes('ASSET_NOT_FOUND')) {
        setMessage('Дом не найден в базе данных.', 'error');
      } else if (code.includes('PLAYER_NOT_FOUND')) {
        setMessage('Игрок не найден в базе данных.', 'error');
      } else if (code.includes('HOUSE_PRICE_INVALID')) {
        setMessage('У дома не указана корректная цена.', 'error');
      } else {
        setMessage(`Не удалось продать дом: ${code || 'неизвестная ошибка'}`, 'error');
      }
    } finally {
      if (saleConfirmButton) saleConfirmButton.disabled = false;
      if (saleCancelButton) saleCancelButton.disabled = false;
    }
  }

  function handleRealtimeHouseChanged(event) {
    if (!activeHouse || !event?.detail?.payload) return;

    const payload = event.detail.payload;
    const row = payload.new || payload.old || null;

    if (!row || !isSameHouse(activeHouse, row)) return;

    if (payload.eventType === 'DELETE') {
      close();
      return;
    }

    mergeRealtimeRowIntoHouse(activeHouse, row);
    renderActiveHouse();
  }

  buyButton?.addEventListener('click', handleBuy);
  enterButton?.addEventListener('click', handleEnter);
  enterButton?.addEventListener('pointerup', handleEnter);
  sellStateButton?.addEventListener('click', handleSellStateRequest);
  sellPlayerButton?.addEventListener('click', handlePlayerSaleRequest);
  tradeFindButton?.addEventListener('click', handleTradeFind);
  tradeSendButton?.addEventListener('click', handleTradeSend);
  tradeCancelButton?.addEventListener('click', handleSellStateCancel);
  tradeNicknameInput?.addEventListener('pointerdown', (event) => openTradeKeyboard(tradeNicknameInput, event));
  tradePriceInput?.addEventListener('pointerdown', (event) => openTradeKeyboard(tradePriceInput, event));
  tradeKeyboard?.addEventListener('click', handleTradeKeyboardClick);
  saleCancelButton?.addEventListener('click', handleSellStateCancel);
  saleConfirmButton?.addEventListener('click', handleSellStateConfirm);
  powerAcceptButton?.addEventListener('click', handlePowerAccept);
  powerRejectButton?.addEventListener('click', handlePowerReject);
  waterAcceptButton?.addEventListener('click', handleWaterAccept);
  gasAcceptButton?.addEventListener('click', handleGasAccept);
  waterRejectButton?.addEventListener('click', handleWaterReject);
  gasRejectButton?.addEventListener('click', handleGasReject);

  window.addEventListener('mn:houses-realtime-changed', handleRealtimeHouseChanged);
  window.addEventListener('mn:map-objects-changed', handleRealtimeHouseChanged);

  closeButtons.forEach((button) => {
    button.addEventListener('click', close);
    button.addEventListener('pointerup', close);
    button.addEventListener('touchend', close, { passive: false });
  });

  return {
    open,
    close,

    cleanup() {
      close();

      buyButton?.removeEventListener('click', handleBuy);
      enterButton?.removeEventListener('click', handleEnter);
      enterButton?.removeEventListener('pointerup', handleEnter);
      sellStateButton?.removeEventListener('click', handleSellStateRequest);
      sellPlayerButton?.removeEventListener('click', handlePlayerSaleRequest);
      tradeFindButton?.removeEventListener('click', handleTradeFind);
      tradeSendButton?.removeEventListener('click', handleTradeSend);
      tradeCancelButton?.removeEventListener('click', handleSellStateCancel);
      tradeKeyboard?.removeEventListener('click', handleTradeKeyboardClick);
      saleCancelButton?.removeEventListener('click', handleSellStateCancel);
      saleConfirmButton?.removeEventListener('click', handleSellStateConfirm);
      powerAcceptButton?.removeEventListener('click', handlePowerAccept);
      powerRejectButton?.removeEventListener('click', handlePowerReject);
      waterAcceptButton?.removeEventListener('click', handleWaterAccept);
      gasAcceptButton?.removeEventListener('click', handleGasAccept);
      waterRejectButton?.removeEventListener('click', handleWaterReject);
      gasRejectButton?.removeEventListener('click', handleGasReject);

      window.removeEventListener('mn:houses-realtime-changed', handleRealtimeHouseChanged);
      window.removeEventListener('mn:map-objects-changed', handleRealtimeHouseChanged);

      closeButtons.forEach((button) => {
        button.removeEventListener('click', close);
        button.removeEventListener('pointerup', close);
        button.removeEventListener('touchend', close);
      });

      modal?.remove();
      modal = null;
    },
  };
}

