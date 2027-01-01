// Select the opening page once per modal opening, after ownership is known.
// Never force it again during polling, production or other user actions.
export function createPurchaseFirstTabs(modal, tabSelector, selectTab, purchaseTab, defaultTab) {
  let pending = false;
  let version = 0;
  let normalTab = defaultTab;
  let disabledBefore = new Map();

  function begin(preferredTab = defaultTab) {
    // A previous opening may have been closed before its snapshot arrived.
    for (const [button, disabled] of disabledBefore) button.disabled = disabled;
    disabledBefore = new Map();
    for (const button of modal?.querySelectorAll(tabSelector) || []) {
      disabledBefore.set(button, button.disabled);
      button.disabled = true;
    }
    normalTab = preferredTab || defaultTab;
    pending = true;
    selectTab('');
    return ++version;
  }

  function resolve(owned, openingVersion = version) {
    if (!pending || openingVersion !== version || modal?.hidden || typeof owned !== 'boolean') return false;
    pending = false;
    for (const [button, disabled] of disabledBefore) button.disabled = disabled;
    disabledBefore.clear();
    const available = [...(modal?.querySelectorAll(tabSelector) || [])];
    const visibleNormal = available.some(button =>
      !button.hidden && button.getAttribute(tabSelector.slice(1, -1)) === normalTab
    );
    const selected = owned ? (visibleNormal ? normalTab : defaultTab) : purchaseTab;
    selectTab(selected);
    if (!owned) {
      // Reusing a modal must not keep the scroll position of a previous recipe or warehouse.
      const pageAttribute = tabSelector.slice(1, -1).replace(/-tab$/, '-page');
      let element = modal.querySelector?.(`[${pageAttribute}="${purchaseTab}"]`);
      while (element && element !== modal) {
        element.scrollTop = 0;
        element = element.parentElement;
      }
    }
    return true;
  }

  return { begin, resolve, openingVersion: () => version };
}
