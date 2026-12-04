// ==UserScript==
// @name         Game Herder: Series of Tubes
// @namespace    game-herder
// @version      0.1.1
// @description  Read your cash, check PoP ownership, and quote new PoPs.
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
    input.addEventListener(type, event => event.stopPropagation());
  }
  input.addEventListener('input', redraw);
  refresh.addEventListener('click', redraw);
  panel.addEventListener('toggle', () => { if (panel.open) redraw(); });
  const gameCash = document.getElementById('hCash');
  if (gameCash) new MutationObserver(() => { if (panel.open) redraw(); })
    .observe(gameCash, { subtree: true, childList: true, characterData: true });
})();
