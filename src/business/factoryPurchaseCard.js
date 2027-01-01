import { getCityConfig } from '../cities/index.js';
import { createPurchaseFirstTabs } from './purchaseFirstTabs.js';
import './factoryPurchaseCard.css';

// Keep the existing purchase action, pricing, permissions and production pages.
// This controller changes only which view is presented for a state factory.
export function createFactoryPurchaseCard(modal, tabSelector, selectTab, purchaseTab, defaultTab, cityId, description) {
  const tabs = createPurchaseFirstTabs(modal, tabSelector, selectTab, purchaseTab, defaultTab);
  const panel = modal.firstElementChild;
  const nav = panel.querySelector(':scope > nav');
  const main = panel.querySelector(':scope > main');
  const header = panel.querySelector(':scope > header > div');
  const normalDescription = header.querySelector('p');
  const city = document.createElement('p');
  city.className = 'mn-factory-purchase-city';
  city.textContent = `Город: ${getCityConfig(cityId).name}`;
  city.hidden = true;
  header.querySelector('h2').after(city);
  const purpose = document.createElement('p');
  purpose.className = 'mn-factory-purchase-purpose';
  purpose.textContent = description;
  purpose.hidden = true;
  city.after(purpose);
  const work = document.createElement('button');
  work.type = 'button';
  work.className = 'mn-factory-purchase-work';
  work.textContent = 'Работать на заводе';
  work.hidden = true;
  main.after(work);
  const tabAttr = tabSelector.slice(1, -1);
  let owned = null, workMode = false, canWork = false, busy = false;

  function sync() {
    const purchase = owned === false && !workMode;
    panel.classList.toggle('mn-factory-purchase-card', purchase);
    panel.classList.toggle('mn-factory-purchase-loading', owned === null);
    nav.hidden = owned === null || purchase;
    city.hidden = !purchase;
    purpose.hidden = !purchase;
    if (normalDescription) normalDescription.hidden = purchase;
    work.hidden = !purchase || !canWork;
    work.disabled = busy;
  }

  work.addEventListener('click', () => {
    if (owned !== false || !canWork || busy) return;
    workMode = true;
    selectTab(defaultTab);
    sync();
  });
  nav.addEventListener('click', event => {
    const button = event.target.closest(tabSelector);
    if (owned === false && button?.getAttribute(tabAttr) === purchaseTab) {
      workMode = false;
      sync();
    }
  });

  function begin(preferredTab = defaultTab) {
    owned = null;
    workMode = false;
    canWork = false;
    sync();
    return tabs.begin(preferredTab);
  }

  function resolve(nextOwned, options = {}) {
    if (modal.hidden || typeof nextOwned !== 'boolean') return false;
    const previous = owned;
    owned = nextOwned;
    canWork = Boolean(options.canWork);
    busy = Boolean(options.busy);
    const first = tabs.resolve(nextOwned);
    if (previous === false && nextOwned) {
      workMode = false;
      selectTab(options.isOwner ? purchaseTab : defaultTab);
    } else if (previous === true && !nextOwned) {
      workMode = false;
      selectTab(purchaseTab);
    } else if (!nextOwned && workMode && !canWork && !busy) {
      workMode = false;
      selectTab(purchaseTab);
    }
    sync();
    return first;
  }
  return { begin, resolve, openingVersion: tabs.openingVersion };
}
