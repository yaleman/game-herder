// ==UserScript==
// @name         Game Herder: Series of Tubes
// @namespace    game-herder
// @version      0.2.3
// @description  Check cash and PoPs, and optionally buy PoPs while keeping a cash reserve.
// @match        https://seriesoftub.es/
// @run-at       document-idle
// @grant        none
// @sandbox      raw
// @noframes
// @downloadURL https://raw.githubusercontent.com/yaleman/game-herder/main/series-of-tubes.user.js
// @updateURL https://raw.githubusercontent.com/yaleman/game-herder/main/series-of-tubes.user.js
// ==/UserScript==

(() => {
  'use strict';

  const rootId = 'game-herder-tubes';
  if (document.getElementById(rootId)) return;

  // These are the game's live page bindings, not its saved state or dev-only TUBES API.
  function currentGame() {
    if (typeof S === 'undefined' || typeof CITIES === 'undefined') {
      return { error: 'Game state unavailable. This script needs page-context access.' };
    }
    if (!S || !S.pops || !Number.isFinite(S.cash)) {
      return { error: 'Start or load a network to see your cash and PoPs.' };
    }
    return { cash: S.cash, pops: S.pops, cities: CITIES, mode: S.mode };
  }

  function normalise(value) {
    return value.trim().normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
  }

  const label = city => `${city.name} (${city.id.toUpperCase()})`;
  const money = new Intl.NumberFormat('en-US', {
    style: 'currency', currency: 'USD', maximumFractionDigits: 2, minimumFractionDigits: 0,
  });

  function findCity(cities, query) {
    const matches = cities.filter(city =>
      [city.id, city.name, label(city)].some(text => normalise(text) === query));
    if (matches.length !== 1) return { matches };
    return { city: matches[0] };
  }

  function lookup(game, query) {
    if (!query) return 'Enter a city name or code.';
    const { city, matches } = findCity(game.cities, query);
    if (!city) {
      return matches.length > 1
        ? `Which city? ${matches.map(label).join(', ')}.`
        : 'No exact city match. Choose a suggestion or enter a city code.';
    }
    const title = label(city);
    if (Object.hasOwn(game.pops, city.id)) return `${title}: PoP owned.`;
    const unowned = `${title}: No PoP.`;
    if (game.mode === 'puzzle') return `${unowned} Puzzle and Architect pricing isn't supported.`;
    if (typeof cityOn !== 'function' || typeof newPopCost !== 'function') {
      return `${unowned} This game version doesn't expose a startup quote.`;
    }
    try {
      if (!cityOn(city.id)) return `${unowned} Not buildable in this network.`;
      if (typeof cnCity === 'function' && cnCity(city.id) &&
          (typeof cnOk !== 'function' || !cnOk())) {
        return `${unowned} A China licence is required first.`;
      }
      // The game's total, including the configured standard routers. No build action.
      const cost = newPopCost(city.id);
      if (Number.isFinite(cost) && cost >= 0) {
        return `${unowned} Startup: ${money.format(cost)} upfront.`;
      }
    } catch (_) {
      // If internals change, do not display a guessed or partial price.
    }
    return `${unowned} Startup quote unavailable.`;
  }

  const reserves = [[50e3, '$50k'], [500e3, '$500k'], [5e6, '$5m'],
    [50e6, '$50m'], [500e6, '$500m'], [1e9, '$1b'], [5e9, '$5b']];
  const continents = [['', 'Any continent'], ['AF', 'Africa'], ['AS', 'Asia'],
    ['EU', 'Europe'], ['NA', 'North America'], ['OC', 'Oceania'], ['SA', 'South America']];
  const settingsKey = 'game-herder-tubes-settings';
  let settings = { reserve: 50e3, continent: '', profitableOnly: false };
  try {
    const saved = JSON.parse(localStorage.getItem(settingsKey));
    if (typeof saved?.profitableOnly === 'boolean') settings.profitableOnly = saved.profitableOnly;
    if (reserves.some(([value]) => value === saved?.reserve)) settings.reserve = saved.reserve;
    if (continents.some(([value]) => value === saved?.continent)) settings.continent = saved.continent;
  } catch (_) { /* Storage may be unavailable; defaults still work. */ }
  // Enabling purchases is deliberately session-only, including after loading another save.
  let automatedGame;
  let automationError;
  const saveSettings = () => {
    try { localStorage.setItem(settingsKey, JSON.stringify(settings)); } catch (_) { /* Optional. */ }
  };

  function nextPurchase(game) {
    if (game.error) return { message: game.error };
    if (game.mode === 'puzzle' || (typeof pzOn === 'function' && pzOn())) {
      return { message: 'Automatic purchases are unavailable in Puzzle and Architect modes.' };
    }
    if (typeof cityOn !== 'function' || typeof eyeP !== 'function' ||
        typeof newPopCost !== 'function' || typeof ACT === 'undefined' ||
        typeof ACT.buildPop !== 'function' || typeof opsQuiet !== 'function' ||
        typeof after !== 'function' || typeof cnCity !== 'function' ||
        typeof cnOk !== 'function') {
      return { message: 'Automatic purchases unavailable in this game version.' };
    }
    // Match Room to grow's default eyeballs-descending, name-ascending ordering.
    // Licensed-only cities are eligible only after the player obtains the licence.
    const candidates = game.cities.filter(city => !Object.hasOwn(game.pops, city.id) &&
      cityOn(city.id) && (!settings.continent || city.reg === settings.continent) &&
      (!cnCity(city.id) || cnOk())).map(city => ({ city, eyes: eyeP(city.id) }));
    if (candidates.some(({ eyes }) => !Number.isFinite(eyes) || eyes < 0)) {
      return { message: 'Room to grow ranking unavailable.' };
    }
    candidates.sort((a, b) => b.eyes - a.eyes || a.city.name.localeCompare(b.city.name));
    if (!candidates.length) return { message: 'No eligible unowned cities in this continent.' };
    const { city } = candidates[0];
    const cost = newPopCost(city.id);
    if (!Number.isFinite(cost) || cost < 0) return { message: 'Startup quote unavailable.' };
    return { city, cost };
  }

  function isProfitable() {
    return typeof R !== 'undefined' && R && Number.isFinite(R.revMo) &&
      Number.isFinite(R.costMo) && R.revMo > R.costMo;
  }

  // All automated spending checks the reserve and profitability immediately before acting.
  function canSpendAutomatically(cost) {
    const game = currentGame();
    return !game.error && Number.isFinite(cost) && cost >= 0 &&
      game.cash - cost >= settings.reserve && (!settings.profitableOnly || isProfitable());
  }

  function performAutomaticAction(action) {
    // The game's operations helper suppresses action-time renders and restores
    // selection, confirmation and tab before the normal refresh/save runs.
    // In particular buildPop otherwise changes UI.tab to "cust".
    try {
      return opsQuiet(action);
    } finally {
      after();
    }
  }

  function installUpgrade(city, name, cost, action, installed) {
    if (installed()) return `${name} already installed.`;
    if (typeof action !== 'function' || !Number.isFinite(cost) || cost < 0) {
      return `${name} unavailable in this game version.`;
    }
    if (!canSpendAutomatically(cost)) {
      return `${name} skipped to preserve the cash reserve or profitability requirement.`;
    }
    performAutomaticAction(() => action({ city }));
    if (!installed() || S.cash < settings.reserve) {
      throw new Error(`${name} did not complete as quoted.`);
    }
    return `${name} installed for ${money.format(cost)}.`;
  }

  function addResilience(city) {
    const generator = installUpgrade(city, 'Generator',
      typeof GEN_COST === 'undefined' ? undefined : GEN_COST,
      ACT.addGen, () => Boolean(S.pops[city]?.gen));
    const metro = installUpgrade(city, 'Second metro site',
      typeof SITE2_COST === 'undefined' ? undefined : SITE2_COST,
      ACT.addSite, () => Boolean(S.pops[city]?.site2));
    return `${generator} ${metro}`;
  }

  function foundExchange(city) {
    if (typeof foundIxWhy !== 'function' || typeof MYIX_COST === 'undefined' ||
        typeof ACT.foundIx !== 'function' || !S.myIx) {
      return 'IX creation unavailable in this game version.';
    }
    // Use the game's eligibility check: no existing exchange, own PoP, outside China.
    if (foundIxWhy(city)) return 'An IX cannot be founded at this site.';
    if (!Number.isFinite(MYIX_COST) || MYIX_COST < 0) return 'IX startup quote unavailable.';
    // The PoP action refreshes financials; check profitability and cash again for the IX.
    if (!canSpendAutomatically(MYIX_COST)) {
      return 'IX skipped to preserve the cash reserve or profitability requirement.';
    }
    performAutomaticAction(() => ACT.foundIx({ city }));
    if (!Object.hasOwn(S.myIx, city) || S.cash < settings.reserve) {
      throw new Error('IX creation did not complete as quoted.');
    }
    return `Founded an IX for ${money.format(MYIX_COST)}.`;
  }

  function checkAutomation() {
    if (autoBuy.checked && (typeof S === 'undefined' || S !== automatedGame)) {
      autoBuy.checked = false;
      automatedGame = undefined;
    }
    try {
      const next = nextPurchase(currentGame());
      if (automationError) {
        automationStatus.textContent = automationError;
        return;
      }
      if (next.message) {
        automationStatus.textContent = next.message;
        return;
      }
      const description = `${label(next.city)} — ${money.format(next.cost)} upfront`;
      automationStatus.textContent = `Next: ${description}. Keep ${money.format(settings.reserve)}.`;
      if (!autoBuy.checked) return;
      if (settings.profitableOnly && !isProfitable()) {
        automationStatus.textContent = `Waiting for positive monthly profit (revenue minus costs): ${description}.`;
        return;
      }
      if (!canSpendAutomatically(next.cost)) {
        automationStatus.textContent = `Waiting for ${money.format(next.cost + settings.reserve)}: ${description}.`;
        return;
      }
      // The normal game action applies standard routers, refreshes the game and saves.
      performAutomaticAction(() => ACT.buildPop({ city: next.city.id }));
      if (!Object.hasOwn(S.pops, next.city.id) || S.cash < settings.reserve) {
        throw new Error('Purchase did not complete as quoted.');
      }
      const resilienceMessage = addResilience(next.city.id);
      const exchangeMessage = foundExchange(next.city.id);
      automationStatus.textContent = `Bought ${description}. ${resilienceMessage} ${exchangeMessage} Cash: ${money.format(S.cash)}.`;
      redraw();
    } catch (_) {
      autoBuy.checked = false;
      automationError = 'Auto-buy stopped: PoP, upgrade or IX purchase/quote failed. Review the game before enabling again.';
      automationStatus.textContent = automationError;
    }
  }

  const add = (parent, tag, text) => {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    parent.append(el);
    return el;
  };

  const panel = add(document.body, 'details');
  panel.id = rootId;
  panel.style.cssText = [
    'position:fixed', 'left:12px', 'bottom:calc(14px + env(safe-area-inset-bottom, 0px))',
    'z-index:999', 'width:max-content', 'max-width:calc(100vw - 24px)', 'box-sizing:border-box',
    'padding:8px 12px', 'border:1px solid #a494c4', 'border-radius:8px',
    'background:#191328', 'color:#fff', 'font:14px/1.45 system-ui',
    'box-shadow:0 2px 12px #0006',
  ].join(';');
  add(panel, 'summary', 'Game Herder').style.cursor = 'pointer';
  const content = add(panel, 'div');
  content.style.width = 'min(300px, calc(100vw - 50px))';
  const balance = add(content, 'p');
  balance.id = rootId + '-cash';
  const row = add(content, 'label', 'City ');
  const input = add(row, 'input');
  input.placeholder = 'e.g. Brisbane or BNE';
  input.autocomplete = 'off';
  const options = add(content, 'datalist');
  options.id = rootId + '-cities';
  input.setAttribute('list', options.id);
  const refresh = add(content, 'button', 'Refresh');
  refresh.type = 'button';
  refresh.style.marginInlineStart = '4px';
  const result = add(content, 'p');
  result.id = rootId + '-result';
  result.setAttribute('aria-live', 'polite');

  const reserveRow = add(content, 'p');
  const reserveLabel = add(reserveRow, 'label', 'Minimum cash to keep ');
  const reserveSelect = add(reserveLabel, 'select');
  reserveSelect.id = rootId + '-reserve';
  for (const [value, text] of reserves) {
    const option = add(reserveSelect, 'option', text);
    option.value = String(value);
  }
  reserveSelect.value = String(settings.reserve);
  const continentRow = add(content, 'p');
  const continentLabel = add(continentRow, 'label', 'Buy PoPs in ');
  const continentSelect = add(continentLabel, 'select');
  continentSelect.id = rootId + '-continent';
  for (const [value, text] of continents) {
    const option = add(continentSelect, 'option', text);
    option.value = value;
  }
  continentSelect.value = settings.continent;
  const profitRow = add(content, 'p');
  const profitLabel = add(profitRow, 'label');
  const profitableOnly = add(profitLabel, 'input');
  profitableOnly.type = 'checkbox';
  profitableOnly.id = rootId + '-profitable-only';
  profitableOnly.checked = settings.profitableOnly;
  profitLabel.append(document.createTextNode(' Only take actions when the company is profitable'));
  profitableOnly.addEventListener('change', () => {
    settings.profitableOnly = profitableOnly.checked;
    saveSettings();
  });
  const autoLabel = add(content, 'label');
  const autoBuy = add(autoLabel, 'input');
  autoBuy.type = 'checkbox';
  autoBuy.id = rootId + '-auto-buy';
  autoLabel.append(document.createTextNode(' Automatically buy and equip the next PoP'));
  const automationStatus = add(content, 'p');
  automationStatus.id = rootId + '-automation';
  automationStatus.setAttribute('aria-live', 'polite');
  reserveSelect.addEventListener('change', () => {
    const value = Number(reserveSelect.value);
    if (reserves.some(([amount]) => amount === value)) settings.reserve = value;
    saveSettings();
  });
  continentSelect.addEventListener('change', () => {
    if (continents.some(([value]) => value === continentSelect.value)) {
      settings.continent = continentSelect.value;
    }
    saveSettings();
  });
  autoBuy.addEventListener('change', () => {
    automatedGame = typeof S === 'undefined' ? undefined : S;
    automationError = undefined;
    checkAutomation();
  });

  let catalogue;
  function redraw() {
    const game = currentGame();
    const cash = game.error ? 'Cash: unavailable' : `Cash: ${money.format(game.cash)}`;
    if (cash !== balance.textContent) balance.textContent = cash;
    input.disabled = Boolean(game.error);
    if (game.cities && catalogue !== game.cities) {
      const entries = document.createDocumentFragment();
      for (const city of game.cities) {
        const option = add(entries, 'option');
        option.value = label(city);
      }
      options.replaceChildren(entries);
      catalogue = game.cities;
    }
    const message = game.error || lookup(game, normalise(input.value));
    if (message !== result.textContent) result.textContent = message;
  }

  // Keep the game's document-level keyboard shortcuts out of this input.
  for (const type of ['keydown', 'keyup', 'keypress']) {
    for (const control of [input, reserveSelect, continentSelect, profitableOnly, autoBuy]) {
      control.addEventListener(type, event => event.stopPropagation());
    }
  }
  input.addEventListener('input', redraw);
  refresh.addEventListener('click', redraw);
  panel.addEventListener('toggle', () => { if (panel.open) redraw(); });
  redraw();
  checkAutomation();
  // Independent of panel visibility; at most one PoP per check.
  setInterval(checkAutomation, 1000);
  const gameCash = document.getElementById('hCash');
  if (gameCash) new MutationObserver(() => { if (panel.open) redraw(); })
    .observe(gameCash, { subtree: true, childList: true, characterData: true });
})();
