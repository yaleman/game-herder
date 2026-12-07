// ==UserScript==
// @name         Game Herder: Series of Tubes
// @namespace    game-herder
// @version      0.2.27
// @description  Manage PoPs, links and network hardware with optional automation and a cash reserve.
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

  const label = city => `${city.name} (${city.id.toUpperCase()})`;
  const money = new Intl.NumberFormat('en-US', {
    style: 'currency', currency: 'USD', maximumFractionDigits: 2, minimumFractionDigits: 0,
  });

  const reserves = [[50e3, '$50k'], [500e3, '$500k'], [5e6, '$5m'],
    [50e6, '$50m'], [500e6, '$500m'], [1e9, '$1b'], [5e9, '$5b']];
  const continents = [['', 'Any continent'], ['AF', 'Africa'], ['AS', 'Asia'],
    ['EU', 'Europe'], ['AM', 'North America'], ['OC', 'Oceania'], ['SA', 'South America']];
  const validConnectionTarget = value => Number.isInteger(value) && value >= 1 && value <= 10;
  const BroadbandAccess = Object.freeze({ Direct: Symbol('Direct'), Indirect: Symbol('Indirect'), Yolo: Symbol('Yolo') });
  const broadbandModes = [
    { value: BroadbandAccess.Direct, key: 'direct', label: 'Direct' },
    { value: BroadbandAccess.Indirect, key: 'indirect', label: 'Indirect' },
    { value: BroadbandAccess.Yolo, key: 'yolo', label: 'YOLO' },
  ];
  const settingsKey = 'game-herder-tubes-settings';
  let settings = { reserve: 50e3, continent: '', connectionTarget: 3, linkBeforeExpansion: true, routerTarget: null, broadbandAccess: BroadbandAccess.Direct };
  try {
    const saved = JSON.parse(localStorage.getItem(settingsKey));
    const access = broadbandModes.find(mode => mode.key === saved?.broadbandAccess);
    if (access) settings.broadbandAccess = access.value;
    if (Number.isInteger(saved?.routerTarget) && saved.routerTarget >= 0) settings.routerTarget = saved.routerTarget;
    if (typeof saved?.linkBeforeExpansion === 'boolean') settings.linkBeforeExpansion = saved.linkBeforeExpansion;
    if (validConnectionTarget(saved?.connectionTarget)) settings.connectionTarget = saved.connectionTarget;
    if (saved?.continent === 'NA') saved.continent = 'AM';
    if (reserves.some(([value]) => value === saved?.reserve)) settings.reserve = saved.reserve;
    if (continents.some(([value]) => value === saved?.continent)) settings.continent = saved.continent;
  } catch (_) { /* Storage may be unavailable; defaults still work. */ }
  // Enabling purchases is deliberately session-only, including after loading another save.
  let automatedGame, linksGame, resilienceGame, exchangeGame;
  let automationError;
  const saveSettings = () => {
    try { localStorage.setItem(settingsKey, JSON.stringify({ ...settings,
      broadbandAccess: broadbandModes.find(mode => mode.value === settings.broadbandAccess).key })); } catch (_) { /* Optional. */ }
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
      game.cash - cost >= settings.reserve && isProfitable();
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

  function spendingExplanation(cost) {
    if (!Number.isFinite(cost) || cost < 0) return 'quote unavailable';
    if (!isProfitable()) return `positive monthly profit required; price ${money.format(cost)}`;
    const available = Math.max(0, S.cash - settings.reserve);
    if (!canSpendAutomatically(cost)) return `waiting for funds; price ${money.format(cost)}; available to spend ${money.format(available)}`;
    return `price ${money.format(cost)}`;
  }

  function installUpgrade(city, name, cost, action, installed) {
    if (gameDialogOpen()) return `${name} deferred while a game dialog is open.`;
    if (installed()) return `${name} already installed.`;
    if (typeof action !== 'function' || !Number.isFinite(cost) || cost < 0) {
      return `${name} unavailable in this game version.`;
    }
    if (!canSpendAutomatically(cost)) {
      return `${name} waiting: ${spendingExplanation(cost)}.`;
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

  function checkResilienceMaintenance() {
    if (!resilienceEnable.checked || typeof S === 'undefined' || S !== resilienceGame) { setStatus(resilienceStatus, 'Resilience maintenance off.'); return true; }
    const game = currentGame();
    if (game.error || game.mode === 'puzzle' || (typeof pzOn === 'function' && pzOn())) return true;
    if (gameDialogOpen()) { setStatus(resilienceStatus, 'Waiting for the game dialog or manual build to close.', true); return false; }
    const upgrades = [
      { key: 'gen', name: 'Generator', cost: typeof GEN_COST === 'undefined' ? undefined : GEN_COST, action: ACT.addGen },
      { key: 'site2', name: 'Second metro site', cost: typeof SITE2_COST === 'undefined' ? undefined : SITE2_COST, action: ACT.addSite },
    ];
    if (upgrades.some(upgrade => typeof upgrade.action !== 'function' || !Number.isFinite(upgrade.cost) || upgrade.cost < 0)) {
      setStatus(resilienceStatus, 'Resilience maintenance unavailable in this game version.', true);
      return true;
    }
    let waiting;
    try {
      // Generators first across the whole network, then second metro sites.
      for (const upgrade of upgrades) for (const city of game.cities) {
        if (!Object.hasOwn(game.pops, city.id) || game.pops[city.id][upgrade.key]) continue;
        const description = `${upgrade.name} at ${label(city)}`;
        if (!canSpendAutomatically(upgrade.cost)) {
          waiting ||= `Next: ${description} — ${spendingExplanation(upgrade.cost)}.`;
          continue;
        }
        setStatus(resilienceStatus, `${label(city)}: ` + installUpgrade(city.id, upgrade.name, upgrade.cost,
          upgrade.action, () => Boolean(S.pops[city.id]?.[upgrade.key])));
        return false;
      }
      setStatus(resilienceStatus, waiting || 'All owned PoPs have a generator and second metro site.', Boolean(waiting));
      return !waiting;
    } catch (_) {
      autoBuy.checked = autoLinks.checked = resilienceEnable.checked = exchangeEnable.checked = false;
      automationError = 'Automation stopped: resilience purchase or quote failed.';
      setStatus(resilienceStatus, automationError, true);
      return false;
    }
  }

  function foundExchange(city) {
    if (gameDialogOpen()) return 'IX deferred while a game dialog is open.';
    if (typeof foundIxWhy !== 'function' || typeof MYIX_COST === 'undefined' ||
        typeof ACT.foundIx !== 'function' || !S.myIx) {
      return 'IX creation unavailable in this game version.';
    }
    // Use the game's eligibility check: no existing exchange, own PoP, outside China.
    if (foundIxWhy(city)) return 'An IX cannot be founded at this site.';
    if (!Number.isFinite(MYIX_COST) || MYIX_COST < 0) return 'IX startup quote unavailable.';
    // The PoP action refreshes financials; check profitability and cash again for the IX.
    if (!canSpendAutomatically(MYIX_COST)) {
      return `IX waiting: ${spendingExplanation(MYIX_COST)}.`;
    }
    performAutomaticAction(() => ACT.foundIx({ city }));
    if (!Object.hasOwn(S.myIx, city) || S.cash < settings.reserve) {
      throw new Error('IX creation did not complete as quoted.');
    }
    return `Founded an IX for ${money.format(MYIX_COST)}.`;
  }

  function gameDialogOpen() {
    const modal = document.getElementById('modal');
    return Boolean((modal && !modal.hidden) || (typeof UI !== 'undefined' && UI.pending));
  }

  function withBuildSettings(action) {
    const previous = {};
    for (const key of ['pending', 'lmode', 'dfSrc', 'dfSys', 'dfStr', 'dfHc', 'modalFrom']) {
      previous[key] = { present: Object.hasOwn(UI, key), value: UI[key] };
    }
    try { return action(); }
    finally {
      for (const [key, saved] of Object.entries(previous)) {
        if (saved.present) UI[key] = saved.value;
        else delete UI[key];
      }
    }
  }

  function landNeighbours(city) {
    const neighbours = new Set();
    for (const link of S.links || []) {
      if (link.kind !== 'df' || link.sub) continue;
      if (link.a === city && link.b !== city) neighbours.add(link.b);
      else if (link.b === city && link.a !== city) neighbours.add(link.a);
    }
    return neighbours;
  }

  function landBuildingAvailable() {
    return typeof UI !== 'undefined' && typeof ACT !== 'undefined' &&
      typeof S !== 'undefined' && Array.isArray(S.links) &&
      typeof ACT.orderDf === 'function' && typeof opsQuiet === 'function' &&
      typeof after === 'function' && typeof cityOn === 'function' &&
      typeof cnCity === 'function' && typeof cnOk === 'function' &&
      typeof newPopCost === 'function' && typeof kmBetween === 'function' &&
      typeof isSub === 'function' && typeof dfAllowed === 'function' &&
      typeof glassLvl === 'function' && typeof DF_SYS !== 'undefined' &&
      typeof techOk === 'function' && typeof digCost === 'function' &&
      typeof sysCost === 'function' && typeof ampCount === 'function' &&
      typeof AMP_COST !== 'undefined';
  }

  function automaticLandQuote(a, b, system) {
    // orderDf applies paid template optics after paying its base quote. Until
    // those batch costs can be quoted atomically, refuse before any spending.
    if (S.fibTpl?.o && S.fibTpl.n) return undefined;
    if (!S.pops[a] || isSub(a, b) || !dfAllowed(a, b) ||
        S.links.some(link => (link.a === a && link.b === b) || (link.a === b && link.b === a)) ||
        !DF_SYS[system] || !techOk('sys', system, DF_SYS[system].lvl)) return undefined;
    const remote = !Object.hasOwn(S.pops, b);
    if (remote && typeof osOn === 'function' && osOn(b)) return undefined;
    const realOptics = typeof optRw === 'function' && optRw();
    if (realOptics && (typeof ampUp !== 'function' || typeof sysHx !== 'function')) return undefined;
    const km = kmBetween(a, b);
    if (!Number.isFinite(km) || km < 0 || (typeof sysSpanOk === 'function' && !sysSpanOk(system, km))) return undefined;
    // Native owned-fibre price. Automated builds deliberately use ordinary
    // routes, independent of the manual straight-route/hollow-core controls.
    const digFactor = typeof dfDigX === 'function' ? dfDigX(false, false) : 1;
    const components = [Math.round(digCost(km) * digFactor), sysCost(system),
      ampCount(km) * (typeof ampUp === 'function' ? ampUp(true) : AMP_COST) *
        (typeof sysHx === 'function' ? sysHx(system) : 1),
      remote ? newPopCost(b) : 0];
    if (components.some(cost => !Number.isFinite(cost) || cost < 0)) return undefined;
    return components.reduce((total, value) => total + value, 0);
  }

  class LinkScanResults {
    constructor() {
      this.considered = 0; this.existing = 0; this.sea = 0; this.forbidden = 0; this.invalidQuote = 0;
      this.cash = 0; this.profit = 0; this.manual = 0;
      this.nextRoute = null;
    }
    merge(other) {
      for (const key of ['considered', 'existing', 'sea', 'forbidden', 'invalidQuote', 'cash', 'profit', 'manual']) this[key] += other[key];
      if (other.nextRoute && (!this.nextRoute || other.nextRoute.required < this.nextRoute.required)) this.nextRoute = other.nextRoute;
    }
    describe() {
      const reasons = [];
      if (this.existing) reasons.push(`${this.existing} already-linked pairs`);
      if (this.sea) reasons.push(`${this.sea} sea routes`);
      if (this.forbidden) reasons.push(`${this.forbidden} routes forbidden by the game`);
      if (this.invalidQuote) reasons.push(`${this.invalidQuote} unavailable quotes`);
      if (this.cash) reasons.push(`${this.cash} routes waiting for cash`);
      if (this.profit) reasons.push('buying paused until monthly profit is positive');
      if (this.manual) reasons.push('waiting for the game dialog or manual build to close');
      let message = reasons.length ? reasons.join('; ') + '.' : this.considered ?
        'All considered candidate routes were ordered.' : 'No candidate routes in the nearest-city shortlist.';
      if (this.nextRoute) message += ` Cheapest waiting route: ${this.nextRoute.name}; ${spendingExplanation(this.nextRoute.cost)}.`;
      return message;
    }
  }

  const LinkBenefit = Object.freeze({ None: 0, AlternatePath: 1, JoinNetworks: 2 });

  function networkTopology() {
    const graph = new Map(Object.keys(S.pops).map(city => [city, []]));
    for (const [index, link] of S.links.entries()) {
      if (link.sub || !graph.has(link.a) || !graph.has(link.b) || link.a === link.b) continue;
      graph.get(link.a).push({ to: link.b, edge: index });
      graph.get(link.b).push({ to: link.a, edge: index });
    }
    const discovered = new Map(), low = new Map(), bridges = new Set();
    let time = 0;
    function visit(city, parentEdge) {
      discovered.set(city, ++time); low.set(city, time);
      for (const { to, edge } of graph.get(city)) {
        if (edge === parentEdge) continue;
        if (!discovered.has(to)) {
          visit(to, edge);
          low.set(city, Math.min(low.get(city), low.get(to)));
          if (low.get(to) > discovered.get(city)) bridges.add(edge);
        } else low.set(city, Math.min(low.get(city), discovered.get(to)));
      }
    }
    for (const city of graph.keys()) if (!discovered.has(city)) visit(city, undefined);
    function components(ignoreBridges) {
      const groups = new Map();
      for (const city of graph.keys()) {
        if (groups.has(city)) continue;
        const pending = [city]; groups.set(city, city);
        while (pending.length) for (const { to, edge } of graph.get(pending.pop())) {
          if (groups.has(to) || (ignoreBridges && bridges.has(edge))) continue;
          groups.set(to, city); pending.push(to);
        }
      }
      return groups;
    }
    const connected = components(false), resilient = components(true);
    return (a, b) => !connected.has(b) ? LinkBenefit.None : connected.get(a) !== connected.get(b) ? LinkBenefit.JoinNetworks :
      resilient.get(a) !== resilient.get(b) ? LinkBenefit.AlternatePath : LinkBenefit.None;
  }

  function connectNearby(city, { ownedOnly = !autoBuy.checked, limit = settings.connectionTarget, onBuilt = () => {}, onReport = () => {}, deferExchanges = false, existingLandOnly = false } = {}) {
    const game = S;
    const needed = Math.min(limit, settings.connectionTarget - landNeighbours(city).size, opticsEnable.checked ? 1 : Infinity);
    if (needed <= 0) return `Already linked to at least ${settings.connectionTarget} distinct cities over land fibre.`;
    if (!landBuildingAvailable()) return 'Land fibre building unavailable in this game version.';
    if (S.fibTpl?.o && S.fibTpl.n) return 'Automatic links paused: the saved fibre template installs optics with additional charges. Its total quote is unsupported; template left unchanged.';
    if (glassLvl() < 2) return 'Land fibre building is not unlocked yet.';
    const systems = Object.entries(DF_SYS).filter(([id, system]) =>
      Number.isFinite(system.max) && techOk('sys', id, system.lvl))
      .sort((a, b) => b[1].max - a[1].max || b[1].lvl - a[1].lvl);
    if (!systems.length) return 'No line system is unlocked.';
    const [system, specification] = systems[0];
    // Keep at least five candidates, expanding for larger configured targets.
    const shortlistSize = Math.max(5, settings.connectionTarget);
    const nearby = CITIES.filter(c => c.id !== city && cityOn(c.id) && (!ownedOnly || Object.hasOwn(S.pops, c.id)) &&
      (!cnCity(c.id) || cnOk()) && (!existingLandOnly ||
        (Object.hasOwn(S.pops, c.id) && !isSub(city, c.id) && dfAllowed(city, c.id) &&
          !S.links.some(link => (link.a === city && link.b === c.id) || (link.b === city && link.a === c.id))))).map(c => ({ city: c, km: kmBetween(city, c.id) }));
    if (nearby.some(c => !Number.isFinite(c.km) || c.km < 0)) {
      return 'Nearby city distances unavailable.';
    }
    // Rank buildable owned peers by network benefit before distance. New cities
    // remain in the shortlist when there is no useful owned-network repair.
    let benefit = networkTopology();
    const score = candidate => !isSub(city, candidate.city.id) && dfAllowed(city, candidate.city.id) &&
      !S.links.some(link => (link.a === city && link.b === candidate.city.id) ||
        (link.b === city && link.a === candidate.city.id)) ? benefit(city, candidate.city.id) : 0;
    for (const candidate of nearby) candidate.benefit = score(candidate);
    nearby.sort((a, b) => b.benefit - a.benefit || a.km - b.km || a.city.name.localeCompare(b.city.name));
    const built = [];
    const report = new LinkScanResults();
    const newEndpoints = [];
    const shortlist = nearby.slice(0, shortlistSize);
    while (shortlist.length && built.length < needed) {
      const candidate = shortlist.shift();
      if (gameDialogOpen()) { report.manual++; break; }
      const destination = candidate.city.id;
      report.considered++;
      if (S.links.some(link => (link.a === city && link.b === destination) ||
          (link.b === city && link.a === destination))) { report.existing++; continue; }
      if (isSub(city, destination)) { report.sea++; continue; }
      if (!dfAllowed(city, destination)) { report.forbidden++; continue; }
      // The native action also creates the destination PoP and applies standard routers.
      const remote = !Object.hasOwn(S.pops, destination);
      if (remote && (!autoBuy.checked || S !== automatedGame)) { report.forbidden++; continue; }
      let cost = automaticLandQuote(city, destination, system);
      if (!Number.isFinite(cost)) { report.invalidQuote++; continue; }
      if (!canSpendAutomatically(cost)) {
        if (!isProfitable()) report.profit++;
        else {
          report.cash++;
          const route = { name: `${city.toUpperCase()} → ${label(candidate.city)}`, cost, required: cost + settings.reserve };
          if (!report.nextRoute || route.required < report.nextRoute.required) report.nextRoute = route;
        }
        continue;
      }
      const existing = new Set(S.links.map(link => link.id));
      let ordered = false;
      performAutomaticAction(() => withBuildSettings(() => {
        // Refresh the entire transaction quote and all spend guards at the last
        // possible moment, before the native action can create a PoP or link.
        if (S !== game || !autoLinks.checked || S !== linksGame || gameDialogOpen() ||
            (!Object.hasOwn(S.pops, destination) && (!autoBuy.checked || S !== automatedGame))) return;
        const fresh = automaticLandQuote(city, destination, system);
        if (!Number.isFinite(fresh) || !canSpendAutomatically(fresh)) return;
        cost = fresh;
        UI.pending = { a: city, b: destination };
        UI.lmode = 'df';
        UI.dfSrc = 'build';
        UI.dfSys = system;
        UI.dfStr = UI.dfHc = false;
        ACT.orderDf();
        ordered = true;
      }));
      if (!ordered) {
        report.invalidQuote++;
        if (S !== game || !autoLinks.checked) break;
        continue;
      }
      const link = S.links.find(l => !existing.has(l.id) && l.a === city && l.b === destination);
      if (!link || link.kind !== 'df' || !link.own || link.sub || link.sys !== system ||
          !Object.hasOwn(S.pops, destination) || S.cash < settings.reserve) {
        throw new Error('Land fibre build did not complete as quoted.');
      }
      const ready = Number.isFinite(link.ready) && link.ready > S.day ? ` Ready in ${link.ready - S.day} game days.` : '';
      linkActivity.textContent = `Last link order: ${city.toUpperCase()} → ${label(candidate.city)} for ${money.format(cost)} using ${specification.n}.${ready} Optical channels still need to be installed.${candidate.benefit === LinkBenefit.JoinNetworks ? ' Joins disconnected owned networks.' : candidate.benefit === LinkBenefit.AlternatePath ? ' Adds an alternative path around a single-link dependency.' : ''}`;
      built.push(candidate.city.name);
      onBuilt();
      // Equip newly created endpoints, without recursively building more links.
      if (remote) {
        if (resilienceEnable.checked && S === resilienceGame) addResilience(destination);
        newEndpoints.push(destination);
      }
      // Each successful order changes components and bridge dependencies.
      benefit = networkTopology();
      for (const remaining of shortlist) remaining.benefit = score(remaining);
      shortlist.sort((a, b) => b.benefit - a.benefit || a.km - b.km || a.city.name.localeCompare(b.city.name));
    }
    onReport(report);
    if (!deferExchanges && !opticsEnable.checked && exchangeEnable.checked && S === exchangeGame) for (const destination of newEndpoints) foundExchange(destination);
    return built.length ? `Ordered land fibre to ${built.join(', ')} using ${specification.n}.` :
      `No link ordered among the ${shortlistSize} prioritised candidate cities: ${report.describe()}`;
  }

  function minimumLinkCandidates() {
    const owned = CITIES.filter(city => Object.hasOwn(S.pops, city.id));
    return owned.filter(city => !S.links.some(link => !link.sub &&
      ((link.a === city.id && Object.hasOwn(S.pops, link.b)) ||
       (link.b === city.id && Object.hasOwn(S.pops, link.a)))) && owned.some(peer =>
      peer.id !== city.id && cityOn(peer.id) && (!cnCity(peer.id) || cnOk()) &&
      !isSub(city.id, peer.id) && dfAllowed(city.id, peer.id) &&
      !S.links.some(link => (link.a === city.id && link.b === peer.id) ||
        (link.b === city.id && link.a === peer.id))));
  }

  function checkMinimumConnectivity() {
    if (!settings.linkBeforeExpansion || !autoLinks.checked || !landBuildingAvailable() ||
        glassLvl() < 2 || S.mode === 'puzzle' || (typeof pzOn === 'function' && pzOn())) return true;
    try {
      let orders = 0;
      while (orders < (opticsEnable.checked ? 1 : 5)) {
        const city = minimumLinkCandidates()[0];
        if (!city) return orders === 0;
        setStatus(linkStatus, `Link existing PoPs before expansion: ${city.name}: ` +
          connectNearby(city.id, { limit: 1, existingLandOnly: true, deferExchanges: true,
            onBuilt: () => { orders++; } }), orders === 0);
        if (minimumLinkCandidates().some(candidate => candidate.id === city.id)) return false;
      }
      return false;
    } catch (_) {
      autoBuy.checked = autoLinks.checked = resilienceEnable.checked = exchangeEnable.checked = false;
      automationError = 'Automation stopped: minimum PoP connectivity purchase or quote failed.';
      setStatus(linkStatus, automationError, true);
      return false;
    }
  }

  let linkSweep;
  function checkLinkMaintenance() {
    const game = currentGame();
    if (game.error) { setStatus(linkStatus, game.error, true); return true; }
    const cities = game.cities.filter(city => Object.hasOwn(game.pops, city.id));
    const missing = cities.filter(city => landNeighbours(city.id).size < settings.connectionTarget).length;
    setStatus(linkStatus, `Land-link scan: ${missing} of ${cities.length} owned PoPs need links to ${settings.connectionTarget} distinct cities.`);
    // Startup performs this read-only check even before link buying is enabled.
    if (!autoLinks.checked) { setStatus(linkStatus, linkStatus.textContent + (' Link buying is off; enable land-link maintenance to buy links.'), linkStatus.herderWarning); return true; }
    if (!missing) { linkSweep = undefined; setStatus(linkStatus, linkStatus.textContent + (' Target met; no link orders needed.'), linkStatus.herderWarning); return true; }
    if (!landBuildingAvailable()) {
      setStatus(linkStatus, 'Land-link scan unavailable in this game version.', true);
      return true;
    }
    if (S.mode === 'puzzle' || (typeof pzOn === 'function' && pzOn())) return true;
    if (glassLvl() < 2) { setStatus(linkStatus, 'Land fibre building is not unlocked yet.', true); return true; }
    if (gameDialogOpen()) { setStatus(linkStatus, linkStatus.textContent + (' Waiting for manual work to close.'), linkStatus.herderWarning || (true)); return false; }
    if (!isProfitable()) {
      setStatus(linkStatus, linkStatus.textContent + (' Waiting for positive monthly profit.'), linkStatus.herderWarning || (true));
      return false;
    }
    try {
      if (!linkSweep || linkSweep.game !== S) {
        linkSweep = { game: S, cities: cities.map(city => city.id), index: 0, report: new LinkScanResults(), orders: 0 };
      }
      let orders = 0, attempted = 0;
      while (linkSweep.index < linkSweep.cities.length && orders < (opticsEnable.checked ? 1 : 5) && attempted < 20) {
        if (gameDialogOpen()) { linkSweep.report.manual++; break; }
        if (!isProfitable()) { linkSweep.report.profit++; break; }
        const city = linkSweep.cities[linkSweep.index++];
        if (!Object.hasOwn(S.pops, city) || landNeighbours(city).size >= settings.connectionTarget) continue;
        attempted++;
        const message = connectNearby(city, { limit: 5 - orders,
          onBuilt: () => { orders++; linkSweep.orders++; }, onReport: report => linkSweep.report.merge(report), deferExchanges: true });
        setStatus(linkStatus, `${city.toUpperCase()}: ${message}`, true);
      }
      setStatus(linkStatus, `Land-link scan: ${autoBuy.checked ? '' : 'Existing PoPs only. '}checked ${linkSweep.index}/${linkSweep.cities.length} owned PoPs; target ${settings.connectionTarget} neighbours per site; ${linkSweep.orders} links ordered this pass. ${linkSweep.report.describe()}`, Boolean(linkSweep.report.invalidQuote || linkSweep.report.cash || linkSweep.report.profit || linkSweep.report.manual || (S.fibTpl?.o && S.fibTpl.n)));
      if (opticsEnable.checked && orders > 0) return false;
      if (linkSweep.index < linkSweep.cities.length) return false;
      setStatus(linkStatus, linkStatus.textContent + (' Pass complete; checking again next cycle.'), linkStatus.herderWarning);
      linkSweep = undefined;
      return true;
    } catch (_) {
      autoBuy.checked = autoLinks.checked = resilienceEnable.checked = exchangeEnable.checked = false;
      automationError = 'Automation stopped: existing PoP link purchase or quote failed. Review the game before enabling again.';
      setStatus(linkStatus, automationError, true);
      return false;
    }
  }

  let routerCatalogue;
  let routerGame;
  function syncRouterModels() {
    const available = typeof RG !== 'undefined' && Array.isArray(RG) && RG.length > 0;
    routerEnable.disabled = routerSelect.disabled = !available;
    if (!available || routerCatalogue === RG) return;
    const entries = document.createDocumentFragment();
    for (const [index, model] of RG.entries()) {
      const option = add(entries, 'option', `${model.n} (${model.pn})`);
      option.value = String(index);
    }
    routerSelect.replaceChildren(entries);
    if (!Number.isInteger(settings.routerTarget) || !RG[settings.routerTarget]) {
      // Chonk is a useful initial target; purchases still require the checkbox.
      const chonk = RG.findIndex(model => model.cls === 2 && !model.badge);
      settings.routerTarget = chonk >= 0 ? chonk : 0;
    }
    routerSelect.value = String(settings.routerTarget);
    routerCatalogue = RG;
  }

  function routerBelowTarget(current, target) {
    // Router IDs and unlock levels are not performance rankings: expensive and
    // specialist models can share a port class, or unlock later with less capacity.
    return current && target && ['cls', 'cap', 'maxP', 'maxLT'].every(key =>
      Number.isFinite(current[key]) && Number.isFinite(target[key])) &&
      current.cls <= target.cls && current.cap < target.cap &&
      current.maxP <= target.maxP && current.maxLT <= target.maxLT;
  }

  function checkRouterUpgrades() {
    if (!routerEnable.checked) return;
    if (typeof S === 'undefined' || S !== routerGame) {
      routerEnable.checked = false;
      routerGame = undefined;
      setStatus(routerStatus, 'Router upgrades disabled: network changed.', true);
      return;
    }
    const game = currentGame();
    if (game.error || game.mode === 'puzzle' || (typeof pzOn === 'function' && pzOn())) return;
    if (gameDialogOpen()) { setStatus(routerStatus, 'Router upgrades waiting for manual work to close.', true); return; }
    if (typeof RG === 'undefined' || typeof techOk !== 'function' ||
        typeof modelFits !== 'function' || typeof swapCost !== 'function' ||
        typeof portsUsed !== 'function' || typeof portsMax !== 'function' ||
        typeof ACT === 'undefined' || typeof ACT.upRouter !== 'function' ||
        typeof opsQuiet !== 'function' || typeof after !== 'function') {
      setStatus(routerStatus, 'Router upgrades unavailable in this game version.', true);
      return;
    }
    try {
      const target = settings.routerTarget, model = RG[target];
      if (!model) return;
      const targetUnlocked = techOk('rg', target, model.lvl);
      const cities = game.cities.filter(city => Object.hasOwn(game.pops, city.id)).map(city => {
        const maximum = portsMax(city.id), used = portsUsed(city.id);
        const free = Number.isFinite(maximum) && Number.isFinite(used) ? maximum - used : Infinity;
        const load = typeof R === 'undefined' ? undefined : R?.nodeLoad?.[city.id];
        const capacity = typeof R === 'undefined' ? undefined : R?.nodeCap?.[city.id];
        const routing = typeof RW !== 'undefined' && RW?.job && !RW.off;
        const utilisation = !routing && Number.isFinite(load) && load >= 0 && Number.isFinite(capacity) && capacity > 0 ? load / capacity : 0;
        return { city, free, utilisation };
      }).sort((a, b) => Number(b.utilisation >= 0.8) - Number(a.utilisation >= 0.8) ||
        a.free - b.free || b.utilisation - a.utilisation || a.city.id.localeCompare(b.city.id));
      let below = 0, full = 0;
      const blockers = [];
      for (const { city, free, utilisation } of cities) {
        const pop = game.pops[city.id];
        const current = RG[pop.rgen || 0];
        if (!current) continue;
        // Leave enough room for one usable optic, which can consume several
        // router ports. Two ports remain the minimum for other connections.
        let required = 2;
        if (opticsEnable.checked && typeof OPT !== 'undefined' && typeof chPorts === 'function' && typeof optMode === 'function') {
          for (const link of S.links || []) {
            if (link.kind !== 'df' || (link.a !== city.id && link.b !== city.id) || link.ready > S.day) continue;
            for (const [optic, specification] of Object.entries(OPT)) {
              if (specification.rg > current.cls || !techOk('opt', optic, specification.lvl) || !(optMode(optic, link)?.g > 0)) continue;
              const ports = chPorts(optic, city.id, undefined, link);
              if (Number.isFinite(ports) && ports > required) required = ports;
            }
          }
        }
        const limited = Number.isFinite(free) && free < required;
        if (limited) full++;
        const upgrade = routerBelowTarget(current, model);
        if (upgrade) {
          below++;
          const fit = !targetUnlocked ? `waiting for ${model.n} to unlock` :
            pop.rupDay === S.day ? 'same-day router replacement cooldown' : modelFits(city.id, target);
          const cost = !fit ? swapCost(city.id, target) : undefined;
          if (!fit && canSpendAutomatically(cost)) {
            performAutomaticAction(() => ACT.upRouter({ city: city.id, g: target }));
            if (S !== routerGame || S.pops[city.id]?.rgen !== target || S.cash < settings.reserve) {
              throw new Error('Router replacement did not complete as quoted.');
            }
            setStatus(routerStatus, `Upgraded ${label(city)} to ${model.n} for ${money.format(cost)}. ${utilisation >= 0.8 ? `Congestion priority: ${(utilisation * 100).toFixed(1)}% forwarding utilisation. ` : ''}Prioritised by fewest free ports${Number.isFinite(free) ? ` (${free} before upgrade)` : ' (port count unavailable)'}.`, true);
            return;
          }
          blockers.push(fit ? `${label(city)}: ${fit}` : `Next: upgrade ${label(city)} to ${model.n} — ${spendingExplanation(cost)}`);
        }
        if (!limited) continue;
        // Port additions use the installed model, regardless of target ranking,
        // unlock status, replacement fit or cooldown. Never downgrade the site.
        if (typeof ACT.addRouter !== 'function' || typeof routerCost !== 'function' ||
            typeof RMAX === 'undefined' || !Number.isInteger(RMAX) || RMAX < 1) { blockers.push(`${label(city)}: router-addition support unavailable`); continue; }
        const generation = pop.rgen || 0, count = pop.routers || 1;
        if (!Number.isInteger(count) || count < 1 || count >= RMAX) { blockers.push(`${label(city)}: router limit reached (${count}/${RMAX}); ${free} free ports, ${required} needed`); continue; }
        const cost = routerCost(generation, count);
        if (!canSpendAutomatically(cost)) { blockers.push(`Next: add router at ${label(city)} (${free} free ports, ${required} needed) — ${spendingExplanation(cost)}`); continue; }
        performAutomaticAction(() => ACT.addRouter({ city: city.id }));
        if (S !== routerGame || S.pops[city.id]?.routers !== count + 1 ||
            (S.pops[city.id]?.rgen || 0) !== generation || S.cash < settings.reserve) {
          throw new Error('Router addition did not complete as quoted.');
        }
        setStatus(routerStatus, `Added router ${count + 1} at ${label(city)} (${current.n}) for ${money.format(cost)}; ${free} free ports before addition, ${required} needed for headroom.`);
        return;
      }
      setStatus(routerStatus, below || full ? `${below} sites below ${model.n}; ${full} sites need port headroom. ${blockers.slice(0, 3).join('; ')}.` :
        !targetUnlocked ? `Waiting for ${model.n} to unlock; no sites need port headroom.` :
        'No routers below the selected target or sites needing port headroom.', Boolean(below || full || !targetUnlocked));
    } catch (error) {
      routerEnable.checked = false;
      setStatus(routerStatus, `Router upgrades stopped: ${error?.message || 'purchase or quote failed'}. Review the game before enabling again.`, true);
    }
  }

  function configuredLinkCapacity(link) {
    // Deliberately ignore temporary cuts, equipment failures and site outages.
    // Construction and missing/unsuitable optics are not outages: they are not usable paths.
    if (link.ready > S.day) return 0;
    if (link.kind === 'wave') return typeof LT !== 'undefined' ? LT[link.tier]?.g || 0 : 0;
    if (link.kind === 'vxc') return typeof VXC !== 'undefined' ? VXC[link.vt]?.g || 0 : 0;
    if (link.kind !== 'df' || typeof optG !== 'function' || typeof mwG !== 'function') return 0;
    try {
      const capacity = (link.ch || []).reduce((sum, optic) => sum + optG(optic, link), 0) - mwG(link);
      return Number.isFinite(capacity) ? Math.max(0, capacity) : 0;
    } catch (_) { return 0; }
  }

  function transitReachIgnoringOutages() {
    const direct = new Set((S.transit || []).filter(connection =>
      Object.hasOwn(S.pops, connection.city)).map(connection => connection.city));
    const reachable = new Set(direct);
    if (settings.broadbandAccess !== BroadbandAccess.Indirect) return reachable;
    const adjacency = new Map();
    for (const link of S.links || []) {
      if (!(configuredLinkCapacity(link) > 0)) continue;
      if (!adjacency.has(link.a)) adjacency.set(link.a, []);
      if (!adjacency.has(link.b)) adjacency.set(link.b, []);
      adjacency.get(link.a).push(link.b);
      adjacency.get(link.b).push(link.a);
    }
    const queue = [...reachable];
    for (let i = 0; i < queue.length; i++) for (const city of adjacency.get(queue[i]) || []) {
      if (!reachable.has(city)) { reachable.add(city); queue.push(city); }
    }
    return reachable;
  }

  function connectedOwnedPeers() {
    const connected = new Set();
    for (const link of S.links || []) {
      if (link.a === link.b || !Object.hasOwn(S.pops, link.a) || !Object.hasOwn(S.pops, link.b) ||
          !(configuredLinkCapacity(link) > 0)) continue;
      connected.add(link.a);
      connected.add(link.b);
    }
    return connected;
  }

  let broadbandGame;
  function canLaunchBroadband(cost) {
    const game = currentGame();
    // Broadband is the deliberate exception to the reserve: only require positive
    // profit/cash and enough funds for the game's full launch price.
    return !game.error && game.cash > 0 && isProfitable() &&
      Number.isFinite(cost) && cost >= 0 && game.cash >= cost;
  }

  function checkBroadband() {
    if (!broadbandEnable.checked) return;
    if (typeof S === 'undefined' || S !== broadbandGame) {
      broadbandEnable.checked = false;
      broadbandGame = undefined;
      setStatus(broadbandStatus, 'Broadband automation disabled: network changed.', true);
      return;
    }
    const game = currentGame();
    if (game.error) { setStatus(broadbandStatus, game.error, true); return; }
    if (game.mode === 'puzzle' || (typeof pzOn === 'function' && pzOn()) ||
        (typeof hyper === 'function' && hyper())) {
      setStatus(broadbandStatus, 'Broadband automation unavailable in this game mode.', true);
      return;
    }
    if (gameDialogOpen()) { setStatus(broadbandStatus, 'Broadband waiting for manual work to close.', true); return; }
    if (typeof ACT === 'undefined' || typeof ACT.launchBB !== 'function' ||
        typeof bbCost !== 'function' || typeof opsQuiet !== 'function' || typeof after !== 'function' ||
        (settings.broadbandAccess !== BroadbandAccess.Yolo && !Array.isArray(S.transit))) {
      setStatus(broadbandStatus, 'Broadband automation unavailable in this game version.', true);
      return;
    }
    try {
      // Use current native Tier 1 status, never the historical victory flag.
      const tierOne = typeof isTier1 === 'function' && isTier1();
      const cities = game.cities.filter(city => Object.hasOwn(game.pops, city.id) && !game.pops[city.id].bb);
      if (!cities.length) { setStatus(broadbandStatus, `${tierOne ? 'Tier 1: ' : ''}All owned PoPs already have broadband.`); return; }
      const reachable = tierOne ? connectedOwnedPeers() : transitReachIgnoringOutages();
      const direct = new Set((S.transit || []).map(connection => connection.city));
      // Direct transit needs no network-path inference; process these PoPs first.
      cities.sort((a, b) => Number(direct.has(b.id)) - Number(direct.has(a.id)) || a.id.localeCompare(b.id));
      let eligible = 0, unavailableQuotes = 0;
      const launched = [];
      let cheapest;
      for (const city of cities) {
        if (settings.broadbandAccess !== BroadbandAccess.Yolo && !reachable.has(city.id)) continue;
        eligible++;
        const cost = bbCost(city.id);
        if (!Number.isFinite(cost) || cost < 0) { unavailableQuotes++; continue; }
        if (!cheapest || cost < cheapest.cost) cheapest = { city, cost };
        if (!canLaunchBroadband(cost)) continue;
        performAutomaticAction(() => ACT.launchBB({ city: city.id }));
        if (S !== broadbandGame || !S.pops[city.id]?.bb || (!Number.isFinite(S.cash) || S.cash < 0)) {
          throw new Error('Broadband launch did not complete as quoted.');
        }
        launched.push({ city, cost });
      }
      if (launched.length) {
        setStatus(broadbandStatus, `Enabled broadband at ${launched.length} PoPs: ${launched.slice(0, 5).map(({ city, cost }) => `${label(city)} for ${money.format(cost)}${tierOne ? ' (Tier 1 connected peer)' : direct.has(city.id) ? ' (direct transit)' : ''}`).join('; ')}${launched.length > 5 ? `; and ${launched.length - 5} more` : ''}. ${cities.length - launched.length} owned PoPs still without broadband; all owned PoPs without broadband scanned this cycle.`);
        return;
      }
      const mode = tierOne && settings.broadbandAccess !== BroadbandAccess.Yolo ? 'Tier 1 connected-peer' : broadbandModes.find(entry => entry.value === settings.broadbandAccess).label;
      const summary = `${cities.length} owned PoPs without broadband; ${eligible} eligible in ${mode} mode. `;
      if (!eligible) {
        setStatus(broadbandStatus, summary + (tierOne ? 'Waiting for a completed, lit link to another owned PoP; transit is not required at Tier 1.' : 'Waiting for qualifying transit access.'), true);
        return;
      }
      const reasons = [];
      if (!isProfitable()) reasons.push('Monthly profit must be positive before automated buying');
      if (cheapest) {
        const required = cheapest.cost;
        reasons.push(`Cheapest launch: ${label(cheapest.city)} costs ${money.format(cheapest.cost)}; the cash reserve does not apply to broadband`);
        if (S.cash < required) reasons.push(`Need ${money.format(required)} total cash; have ${money.format(S.cash)} (${money.format(required - S.cash)} short)`);
      }
      if (S.cash <= 0) reasons.push('Cash balance must be above $0 to enable broadband');
      if (unavailableQuotes) reasons.push(`${unavailableQuotes} launch quotes unavailable`);
      setStatus(broadbandStatus, summary + reasons.join('. ') + '.', true);

    } catch (_) {
      broadbandEnable.checked = false;
      setStatus(broadbandStatus, 'Broadband automation stopped: launch or quote failed. Review the game before enabling again.', true);
    }
  }

  const OpticalAction = Object.freeze({ Remove: Symbol('Remove'), Regen: Symbol('Regen'), Add: Symbol('Add'), System: Symbol('System'), Pair: Symbol('Pair') });

  function opticalCapacity(link, channels = link.ch || []) {
    const lit = channels.reduce((total, optic) => total + optG(optic, link), 0);
    const reserved = mwG(link);
    return Number.isFinite(lit) && Number.isFinite(reserved) && reserved >= 0 ? Math.max(0, lit - reserved) : NaN;
  }

  function bestOpticalPlan(link, includeUpgrades = false, accept = () => true) {
    const systems = [link.sys];
    if (includeUpgrades && typeof sysNext === 'function' && typeof DF_SYS !== 'undefined') {
      let next = sysNext(link);
      while (next && !systems.includes(next) && techOk('sys', next, DF_SYS[next].lvl)) {
        systems.push(next);
        next = sysNext({ ...link, sys: next });
      }
    }
    let best;
    const current = link.regen || 0, maximum = link.sub ? current : REGEN_MAX;
    for (const system of systems) for (const [optic, specification] of Object.entries(OPT)) {
      if (!techOk('opt', optic, specification.lvl)) continue;
      for (let regen = current; regen <= maximum; regen++) {
        const proposed = { ...link, sys: system, regen, ch: [] };
        if (includeUpgrades && link.own && typeof isRdm === 'function' && isRdm(system) && typeof pairsMax === 'function') {
          proposed.pairs = pairsMax(proposed);
        }
        if (chWhy(proposed, optic)) continue; // Includes line-system and endpoint-router requirements.
        const mode = optMode(optic, proposed), price = optCost(optic);
        if (!mode || !Number.isFinite(mode.g) || mode.g <= 0 || !Number.isFinite(price) || price < 0 || !accept(optic, specification, mode, proposed)) continue;
        if (!best || mode.g > best.speed || (mode.g === best.speed &&
            (systems.indexOf(system) < systems.indexOf(best.system) || (system === best.system &&
            (regen < best.regen || (regen === best.regen && price < best.price)))))) {
          best = { optic, speed: mode.g, regen, price, system };
        }
      }
    }
    return best;
  }

  function spareOpticAvailable(optic) {
    // Native spareN is authoritative; older versions expose only S.spares.
    const count = typeof spareN === 'function' ? spareN(optic) : S.spares?.[optic];
    return Number.isFinite(count) && count > 0;
  }

  function availablePreferredOptics() {
    // Native techOk includes customer/technology level, charter exemptions and
    // approved demos. Re-evaluate on every scan rather than caching an unlock.
    const available = Object.entries(OPT).filter(([optic, specification]) =>
      Number.isFinite(specification.g) && specification.g > 0 && techOk('opt', optic, specification.lvl));
    const maximum = Math.max(0, ...available.map(([, specification]) => specification.g));
    return available.filter(([, specification]) => specification.g === maximum);
  }

  function fullRateOpticsReachable(link) {
    const proposed = { ...link, regen: link.sub ? (link.regen || 0) : REGEN_MAX };
    const flagship = availablePreferredOptics();
    // No available target must not silently permit an otherwise locked purchase.
    if (!flagship.length) return true;
    return flagship.some(([optic, specification]) => optMode(optic, proposed)?.g >= specification.g);
  }

  function smallerOpticPurchaseAllowed(link) {
    return (link.sub || (link.regen || 0) >= REGEN_MAX) && !fullRateOpticsReachable(link);
  }

  function initialOpticalPlan(link) {
    const current = link.regen || 0;
    const preferred = new Set(availablePreferredOptics().map(([optic]) => optic));
    // Restore service using the best affordable optic installable right now.
    // A dark route must not wait for flagship-compatible routers or reach work.
    const installable = (optic, _specification, _mode, proposed) =>
      proposed.regen === current && !chWhy(link, optic) && opticalPortsFit(link, optic) &&
      canSpendAutomatically(chCost(link, optic));
    const restoration = bestOpticalPlan(link, false, (optic, ...args) => preferred.has(optic) && installable(optic, ...args)) ||
      bestOpticalPlan(link, false, installable);
    if (restoration) return restoration;
    const readyNow = (optic, _specification, _mode, proposed) => proposed.regen === current && preferred.has(optic);
    // Light a completed dark route at an attainable rate before optimising it.
    // The preferred module can run below its nominal rate without buying a
    // smaller substitute. Reuse other compatible spares if it cannot run yet.
    return bestOpticalPlan(link, false, readyNow) ||
      bestOpticalPlan(link, false, (optic, _specification, _mode, proposed) =>
        proposed.regen === current && (spareOpticAvailable(optic) || smallerOpticPurchaseAllowed(link)));
  }

  function preferredOpticalPlan(link) {
    const preferred = new Set(availablePreferredOptics().map(([optic]) => optic));
    if (!preferred.size) return undefined;
    const full = bestOpticalPlan(link, true, (optic, specification, mode) =>
      preferred.has(optic) && mode.g >= specification.g);
    if (full) return full;
    // Reuse compatible smaller spares without having to finish reach upgrades.
    const spare = bestOpticalPlan(link, false, (optic, _specification, _mode, proposed) =>
      spareOpticAvailable(optic) && proposed.regen === (link.regen || 0));
    const channels = link.ch || [], capacity = opticalCapacity(link);
    const load = typeof R === 'undefined' ? undefined : R?.load?.[link.id];
    const useful = spare && (!channels.length || channels.some(optic => optG(optic, link) < spare.speed) ||
      (Number.isFinite(load) && load >= 0 && (capacity <= 0 || load / capacity > 0.65)));
    if (useful) return spare;
    if (fullRateOpticsReachable(link)) return undefined;
    // Reach, rather than router class or price, must rule out the unlocked target.
    // Exhaust supported terrestrial regeneration before buying a smaller module.
    const maximum = link.sub ? (link.regen || 0) : REGEN_MAX;
    return bestOpticalPlan({ ...link, regen: maximum }, true);
  }

  function opticalPortsFit(link, optic) {
    return [link.a, link.b].every(city => {
      if (!S.pops[city]) return false;
      const required = chPorts(optic, city, undefined, link), used = portsUsed(city), maximum = portsMax(city);
      return [required, used, maximum].every(Number.isFinite) && required >= 0 && used + required <= maximum + 1e-9;
    });
  }

  function executeOpticalAction(kind, link, optic, cost, description) {
    if (kind === OpticalAction.Add) {
      const target = availablePreferredOptics()[0]?.[1].g;
      if (!target || !techOk('opt', optic, OPT[optic]?.lvl)) return false;
      const restoring = !(link.ch || []).some(value => optG(value, link) > 0);
      if (!restoring && OPT[optic].g < target && !spareOpticAvailable(optic) && !smallerOpticPurchaseAllowed(link)) return false;
    }
    if (kind !== OpticalAction.Remove && !canSpendAutomatically(cost)) return false;
    const previousCount = (link.ch || []).filter(value => value === optic).length;
    const previousRegen = link.regen || 0;
    const previousPairs = Math.max(1, link.pairs | 0);
    const previousMaintenance = link.mnt;
    const nextSystem = kind === OpticalAction.System ? sysNext(link) : undefined;
    try { performAutomaticAction(() => {
      if (kind === OpticalAction.Remove) ACT.rmCh({ id: link.id, o: optic });
      else if (kind === OpticalAction.Regen) ACT.regen({ id: link.id, d: 1 });
      else if (kind === OpticalAction.System) ACT.upSys({ id: link.id });
      else if (kind === OpticalAction.Pair) ACT.addPair({ id: link.id });
      else ACT.addCh({ id: link.id, o: optic });
    }); } catch (error) {
      throw new Error(`${link.a.toUpperCase()} ↔ ${link.b.toUpperCase()} — ${description}: ${error?.message || 'game action failed'}`);
    }
    const count = (link.ch || []).filter(value => value === optic).length;
    const correct = kind === OpticalAction.Remove ? count === previousCount - 1 :
      kind === OpticalAction.Regen ? (link.regen || 0) === previousRegen + 1 :
      kind === OpticalAction.System ? link.sys === nextSystem ||
        (link.mnt !== previousMaintenance && link.mnt?.p === 0 && link.mnt.y === nextSystem && link.mnt.day > S.day) :
      kind === OpticalAction.Pair ? link.pairs === previousPairs + 1 : count === previousCount + 1;
    if (S !== opticsGame || !correct || (kind !== OpticalAction.Remove && S.cash < settings.reserve)) {
      const expected = kind === OpticalAction.System ? `line system ${nextSystem} installed or maintenance booked` :
        kind === OpticalAction.Regen ? `${previousRegen + 1} regeneration sites` :
        kind === OpticalAction.Pair ? `${previousPairs + 1} lit fibre pairs` :
        `${previousCount + (kind === OpticalAction.Remove ? -1 : 1)} ${OPT[optic]?.n || optic} optics`;
      throw new Error(`${link.a.toUpperCase()} ↔ ${link.b.toUpperCase()} — ${description}: expected ${expected}; observed system ${link.sys}, ${link.regen || 0} regeneration sites, ${Math.max(1, link.pairs | 0)} pairs, ${count} matching optics. ${S !== opticsGame ? 'Network changed.' : S.cash < settings.reserve ? 'Cash fell below reserve.' : 'Game action was not applied.'}`);
    }
    opticsActivity.textContent = `Last optics action: ${link.a.toUpperCase()} ↔ ${link.b.toUpperCase()} — ${description}.`;
    return true;
  }

  function maintainOpticalLink(link) {
    const name = `${link.a.toUpperCase()} ↔ ${link.b.toUpperCase()}`;
    if (link.ready > S.day) return { changed: false, message: `${name}: waiting for construction.` };
    if (link.mnt) return { changed: false, message: `${name}: line-system maintenance booked for game day ${link.mnt.day}; waiting for completion.` };
    if (link.cut > S.day || link.eqDown > S.day || link.deg > S.day || link.loss?.until > S.day ||
        link.chFail?.until > S.day || borderShut(link) || !popUp(link.a) || !popUp(link.b) ||
        (typeof siteDown === 'function' && [link.a, link.b].some(city => siteDown(city, 'a') || siteDown(city, 'b')))) {
      return { changed: false, message: `${name}: temporary outage/degradation; leaving optics unchanged.` };
    }
    const channels = link.ch || [], capacity = opticalCapacity(link);
    if (!Number.isFinite(capacity)) return { changed: false, message: `${name}: optical capacity unavailable.` };
    const measured = typeof R !== 'undefined' && R && Number.isFinite(R.load?.[link.id]) && R.load[link.id] >= 0;
    const load = measured ? R.load[link.id] : 0;
    const utilisation = capacity > 0 ? load / capacity : Infinity;
    const dark = !channels.some(optic => optG(optic, link) > 0);
    const best = (dark && initialOpticalPlan(link)) || preferredOpticalPlan(link);
    const preferred = availablePreferredOptics()[0];
    const blocked = preferred ? `${name}: target ${preferred[1].n}, the fastest currently unlocked optic; ${chWhy(link, preferred[0]) || 'waiting for compatible endpoint routers or an unlocked line system'}. Smaller optics are spare-only until regeneration reaches ${link.sub ? (link.regen || 0) : REGEN_MAX} and reach rules out the target's full rate.` :
      `${name}: no optics currently available at this customer/technology level.`;

    // First return safe-to-remove slow optics to spares. Keep at least one channel,
    // protect wholesale commitments, and never trim into the >65% growth band.
    if (measured && channels.length > 1) {
      const ranked = channels.map((optic, index) => ({ optic, index, speed: optG(optic, link) }))
        .sort((a, b) => a.speed - b.speed || OPT[a.optic].g - OPT[b.optic].g);
      for (const entry of ranked) {
        const hasFaster = ranked.some(other => other.speed > entry.speed);
        if (!(utilisation < 0.5 || hasFaster)) continue;
        const remaining = channels.filter((_, index) => index !== entry.index);
        const after = opticalCapacity(link, remaining);
        if (!Number.isFinite(after) || after <= 0 || load / after > 0.65 || mwShort(link, remaining)) continue;
        return { changed: executeOpticalAction(OpticalAction.Remove, link, entry.optic, 0,
          `removed ${OPT[entry.optic].n}; returned to spares; ${(load / after * 100).toFixed(1)}% after removal`),
          message: `${name}: removed surplus/slow optic.` };
      }
    }

    if (!best) return { changed: false, message: blocked };

    const expand = (kind, cost, description) => {
      if (!Number.isFinite(cost) || cost < 0) return { changed: false, message: `${name}: hardware quote unavailable.` };
      if (!canSpendAutomatically(cost)) return { changed: false, message: `${name}: next: ${description} — ${spendingExplanation(cost)}.` };
      return { changed: executeOpticalAction(kind, link, undefined, cost, description), message: `${name}: ${description}.` };
    };
    if (best.system !== link.sys && typeof ACT.upSys === 'function' && typeof sysUpCost === 'function') {
      return expand(OpticalAction.System, sysUpCost(link), 'upgrade line system (one game day equipment downtime)');
    }
    const needsCapacity = !channels.length || capacity <= 0 || channels.some(optic => optG(optic, link) < best.speed) ||
      (measured && utilisation > 0.65);
    const full = typeof dfFull === 'function' ? dfFull(link) :
      typeof chMax === 'function' && typeof soldSlots === 'function' && channels.length + soldSlots(link) >= chMax(link);
    if (needsCapacity && full) {
      const next = typeof sysNext === 'function' ? sysNext(link) : null;
      if (next && typeof DF_SYS !== 'undefined' && techOk('sys', next, DF_SYS[next].lvl) &&
          typeof ACT.upSys === 'function' && typeof sysUpCost === 'function') {
        return expand(OpticalAction.System, sysUpCost(link), 'upgrade line system for channel slots (one game day equipment downtime)');
      }
      if (link.own && typeof isRdm === 'function' && isRdm(link.sys) &&
          typeof pairsMax === 'function' && Math.max(1, link.pairs | 0) < pairsMax(link) &&
          typeof ACT.addPair === 'function' && typeof pairCost === 'function') {
        return expand(OpticalAction.Pair, pairCost(link), 'light an additional fibre pair');
      }
      return { changed: false, message: `${name}: channel slots full; no unlocked line-system or owned fibre-pair expansion available.` };
    }

    // Prepare the full-rate unlocked target, or exhaust regeneration before a smaller purchase.
    // Native regen pricing includes the extra hardware for every installed channel.
    if (best.regen > (link.regen || 0)) {
      const cost = REGEN_COST + Math.round(channels.reduce((sum, optic) => sum + optCost(optic), 0) * REGEN_CH);
      if (!Number.isFinite(cost) || cost < 0) return { changed: false, message: `${name}: regeneration quote unavailable.` };
      if (!canSpendAutomatically(cost)) return { changed: false, message: `${name}: next: regeneration to reach ${best.speed}G per optic — ${spendingExplanation(cost)}.` };
      return { changed: executeOpticalAction(OpticalAction.Regen, link, undefined, cost,
        `added regeneration site toward ${best.speed}G per optic (${best.regen} total needed)`), message: `${name}: improved optical reach.` };
    }

    const speed = optG(best.optic, link);
    const hasSlower = channels.some(optic => optG(optic, link) < speed);
    const needsOptic = !channels.length || capacity <= 0 || hasSlower || (measured && utilisation > 0.65);
    if (needsOptic) {
      const why = chWhy(link, best.optic);
      if (why || !opticalPortsFit(link, best.optic)) {
        return { changed: false, message: `${name}: fastest optic blocked by reach, line-system/channel slots or endpoint router ports.` };
      }
      const cost = chCost(link, best.optic);
      if (!Number.isFinite(cost) || cost < 0) return { changed: false, message: `${name}: optic quote unavailable.` };
      if (!canSpendAutomatically(cost)) return { changed: false, message: `${name}: next: add ${OPT[best.optic].n} — ${spendingExplanation(cost)}.` };
      const fromSpare = spareOpticAvailable(best.optic);
      return { changed: executeOpticalAction(OpticalAction.Add, link, best.optic, cost,
        `${dark ? 'lit previously dark fibre: ' : ''}added ${OPT[best.optic].n} at ${speed}G${fromSpare ? ' from spares' : OPT[best.optic].g < (availablePreferredOptics()[0]?.[1].g || 0) ? dark ? '; restored service using current hardware' : '; regeneration at maximum, full-rate target out of reach' : ''}; slow optics will be removed when safe`), message: dark ? `${name}: lit previously dark fibre with ${OPT[best.optic].n} at ${speed}G; further upgrades follow.` : `${name}: added fastest compatible optic.` };
    }
    return { changed: false, message: measured ? `${name}: ${(utilisation * 100).toFixed(1)}% used; fastest optics installed; no safe reduction needed.` :
      `${name}: waiting for a traffic measurement before resizing optics.` };
  }

  const CapacityScan = Object.freeze({ Ready: Symbol('Ready'), Pending: Symbol('Pending'), Disabled: Symbol('Disabled'), Failed: Symbol('Failed') });
  let opticsGame;
  let opticsCursor = 0;
  let opticsRoutingGame;
  const opticalRetries = new WeakMap();
  function checkOpticalLinks() {
    if (!opticsEnable.checked) return CapacityScan.Disabled;
    if (typeof S === 'undefined' || S !== opticsGame) {
      opticsEnable.checked = false;
      setStatus(opticsStatus, 'Optics monitor disabled: network changed.', true);
      return CapacityScan.Disabled;
    }
    if (currentGame().error || S.mode === 'puzzle' || (typeof pzOn === 'function' && pzOn())) return CapacityScan.Disabled;
    if (gameDialogOpen()) { setStatus(opticsStatus, 'Optics monitor waiting for manual work to close.', true); return CapacityScan.Pending; }
    if (!isProfitable()) { setStatus(opticsStatus, 'Optics monitor waiting for positive monthly profit.', true); return CapacityScan.Pending; }
    if (typeof RW !== 'undefined' && RW.job && !RW.job.off) {
      // Polling can always land inside a routing job on a large, fast-running
      // network. Use the native completion queue to get a safe turn between jobs.
      if (typeof rwRouteOff === 'function' && opticsRoutingGame !== S) {
        const game = S;
        opticsRoutingGame = game;
        const queued = rwRouteOff(() => {
          if (opticsRoutingGame === game) opticsRoutingGame = undefined;
          if (S === game && opticsEnable.checked) runAutomationCycle();
        });
        if (!queued && opticsRoutingGame === game) opticsRoutingGame = undefined;
      }
      setStatus(opticsStatus, opticsRoutingGame === S ?
        'Optics monitor waiting for the current routing calculation; scan queued when routing finishes.' :
        'Optics monitor waiting for the current routing calculation.', true);
      return CapacityScan.Pending;
    }
    if (typeof OPT === 'undefined' || typeof REGEN_MAX === 'undefined' || typeof REGEN_COST === 'undefined' ||
        typeof REGEN_CH === 'undefined' || typeof ACT === 'undefined' ||
        ['regen', 'addCh', 'rmCh'].some(action => typeof ACT[action] !== 'function') ||
        typeof optMode !== 'function' || typeof optG !== 'function' || typeof optCost !== 'function' ||
        typeof chWhy !== 'function' || typeof chCost !== 'function' || typeof mwG !== 'function' ||
        typeof mwShort !== 'function' || typeof chPorts !== 'function' || typeof portsUsed !== 'function' ||
        typeof portsMax !== 'function' || typeof techOk !== 'function' || typeof borderShut !== 'function' ||
        typeof popUp !== 'function' || typeof opsQuiet !== 'function' || typeof after !== 'function') {
      setStatus(opticsStatus, 'Optics monitor unavailable in this game version.', true);
      return CapacityScan.Pending;
    }
    try {
      const links = (S.links || []).filter(link => link.kind === 'df');
      if (!links.length) { setStatus(opticsStatus, 'No dark-fibre links to monitor; waves and fabric circuits are excluded.'); return CapacityScan.Ready; }
      const needsCapacity = link => {
        const capacity = opticalCapacity(link);
        const load = typeof R === 'undefined' ? undefined : R?.load?.[link.id];
        return !(link.ch || []).length || !Number.isFinite(capacity) || capacity <= 0 ||
          (Number.isFinite(load) && load >= 0 && load / capacity > 0.65);
      };
      opticsCursor %= links.length;
      const rotated = links.slice(opticsCursor).concat(links.slice(0, opticsCursor));
      const construction = rotated.filter(link => link.ready > S.day);
      const completed = rotated.filter(link => !(link.ready > S.day));
      const nextReady = construction.slice().sort((a, b) => a.ready - b.ready)[0];
      const constructionNote = nextReady ? `🚧 ${construction.length} links under construction; ${nextReady.a.toUpperCase()} ↔ ${nextReady.b.toUpperCase()} ready in ${nextReady.ready - S.day} game days. Lighting is scheduled on completion; other automation continues.` : '';
      const dark = completed.filter(link => !(link.ch || []).some(optic => optG(optic, link) > 0));
      const darkSet = new Set(dark);
      const urgent = completed.filter(link => !darkSet.has(link) && needsCapacity(link));
      const routine = completed.filter(link => !darkSet.has(link) && !needsCapacity(link));
      const pending = new Set([...dark, ...urgent]);
      const readyDark = dark;
      let last, blocker;
      // Keep the budget for completed dark routes even if lighting is blocked.
      // Dark routes still under construction do not prevent repairs elsewhere.
      const work = readyDark.length ? readyDark : [...urgent, ...routine];
      for (const link of work) {
        let result;
        const retry = opticalRetries.get(link);
        if (retry && Date.now() < retry.at) {
          pending.add(link);
          result = { changed: false, message: retry.message };
        } else {
          try {
            result = maintainOpticalLink(link);
            opticalRetries.delete(link);
          } catch (error) {
            const message = `${link.a.toUpperCase()} ↔ ${link.b.toUpperCase()}: ${error?.message || 'optical action or quote failed'}. Retrying this link in 30 seconds; other links continue.`;
            opticalRetries.set(link, { at: Date.now() + 30000, message });
            setStatus(opticsIssue, `Last optics issue: ${message}`, true);
            pending.add(link);
            result = { changed: false, message };
          }
        }
        last = result.message;
        if (pending.has(link) && !blocker) blocker = result.message;
        if (result.changed) {
          opticsCursor = (links.indexOf(link) + 1) % links.length;
          setStatus(opticsStatus, result.message);
          // Recheck traffic on the next tick before spending on expansion.
          return CapacityScan.Pending;
        }
      }
      opticsCursor = (opticsCursor + 1) % links.length;
      setStatus(opticsStatus, pending.size ? `${dark.length} dark/unlit links; ${urgent.length} other links need capacity work. ${blocker}` :
        `${completed.length ? `Checked ${completed.length} completed dark-fibre links. ${last}` : 'No completed links need capacity repairs.'} ${constructionNote}`, pending.size > 0);
      return pending.size ? CapacityScan.Pending : CapacityScan.Ready;
    } catch (error) {
      setStatus(opticsStatus, `Optics scan failed: ${error?.message || 'optical change or quote failed'}. Automation remains enabled; retrying next cycle. Expansion waits for capacity checks to pass.`, true);
      setStatus(opticsIssue, `Last optics issue: ${opticsStatus.textContent}`, true);
      return CapacityScan.Failed;
    }
  }

  function runAutomationCycle() {
    try {
      updateTransitControls();
      updateProfitStatus();
      syncRouterModels();
      if (autoBuy.checked && (typeof S === 'undefined' || S !== automatedGame)) {
        autoBuy.checked = false;
        automatedGame = undefined;
        linkSweep = undefined;
      }
      if (autoLinks.checked && (typeof S === 'undefined' || S !== linksGame)) { autoLinks.checked = false; linkSweep = undefined; }
      if (resilienceEnable.checked && (typeof S === 'undefined' || S !== resilienceGame)) resilienceEnable.checked = false;
      if (exchangeEnable.checked && (typeof S === 'undefined' || S !== exchangeGame)) exchangeEnable.checked = false;
      // Broadband has its own cash/profit/access rules and must not starve behind
      // optics work, construction, router purchases or PoP/link scan batches.
      checkBroadband();
      // Router work can unblock optical repairs; expansion waits for capacity.
      checkRouterUpgrades();
      const capacity = checkOpticalLinks();
      if (capacity === CapacityScan.Pending || capacity === CapacityScan.Failed) {
        const queued = '⏳ Queued behind existing-link capacity repairs. See Optics for the current action or blocker.';
        if (autoLinks.checked) setStatus(linkStatus, queued, true);
        if (autoBuy.checked) setStatus(automationStatus, queued, true);
        if (resilienceEnable.checked) setStatus(resilienceStatus, queued, true);
        if (exchangeEnable.checked) setStatus(exchangeStatus, queued, true);
        return;
      }
      // Finish a complete existing-PoP link pass before expansion or IX spending.
      const linksComplete = checkMinimumConnectivity() && checkLinkMaintenance();
      if (!linksComplete) {
        setStatus(automationStatus, autoBuy.checked ? '⏳ PoP expansion queued behind the existing-PoP link pass. See Links for the next route and blocker.' : automationError || 'PoP automation off.', autoBuy.checked || Boolean(automationError));
        if (exchangeEnable.checked) setStatus(exchangeStatus, '⏳ IX work queued behind the existing-PoP link pass.', true);
        if (resilienceEnable.checked) setStatus(resilienceStatus, '⏳ Resilience sweep queued behind the existing-PoP link pass.', true);
        return;
      }
      if (!checkResilienceMaintenance()) {
        if (autoBuy.checked || automationError) setStatus(automationStatus, automationError || '⏳ PoP expansion queued behind resilience maintenance. See Resilience for the next action and quote.', true);
        if (exchangeEnable.checked) setStatus(exchangeStatus, '⏳ IX work queued behind resilience maintenance.', true);
        return;
      }
      const existingLinks = typeof S === 'undefined' ? 0 : (S?.links?.length || 0);
      checkAutomation();
      if (opticsEnable.checked && typeof S !== 'undefined' && S?.links?.length > existingLinks) {
        if (exchangeEnable.checked) setStatus(exchangeStatus, '⏳ IX work queued until the newly ordered link is ready and lit.', true);
        return;
      }
      checkExchangeMaintenance();
    } finally { updateDashboardLabels(); }
  }

  function maintainExchange(city) {
    if (S.myIx?.[city.id]) {
      setStatus(exchangeStatus, `${label(city)}: own IX already started.`);
      return;
    }
    if (typeof foundIxWhy !== 'function') return;
    if (!foundIxWhy(city.id)) {
      setStatus(exchangeStatus, `${label(city)}: ${foundExchange(city.id)}`);
      return Boolean(S.myIx?.[city.id]);
    }
    if (typeof PORT === 'undefined' ||
        typeof portOk !== 'function' || typeof ixPortMo !== 'function' ||
        typeof portsUsed !== 'function' || typeof portsMax !== 'function' ||
        typeof PORT_SLOT !== 'function' || typeof isDk !== 'function' ||
        typeof ACT.buyIx !== 'function' || !S.ixp ||
        (typeof modeOn === 'function' && modeOn('outcast'))) return;
    const tier = PORT.map((port, index) => ({ port, index }))
      .filter(({ port, index }) => Number.isFinite(port.g) && port.g > 0 && portOk(city.id, index))
      .sort((a, b) => b.port.g - a.port.g)[0]?.index;
    if (tier === undefined) return;
    // Only the city's main local Internet exchange, never the extra exchanges.
    if (!city.ix) {
      setStatus(exchangeStatus, `${label(city)}: no main local Internet IX is available.`, true);
      return;
    }
    const exchanges = [city.id];
    if (exchanges.some(id => PORT[S.ixp[id]]?.g >= PORT[tier].g)) {
      setStatus(exchangeStatus, `${label(city)}: IX port already at least ${PORT[tier].n}.`);
      return;
    }
    const candidates = [];
    for (const id of exchanges) {
      const had = S.ixp[id] !== undefined;
      const count = had ? ((S.ixn || {})[id] || 1) : 1;
      const slots = (PORT_SLOT(tier) - (had ? PORT_SLOT(S.ixp[id]) : 0)) * count;
      if (!Number.isFinite(slots) || portsUsed(city.id) + slots > portsMax(city.id) + 1e-9) continue;
      // Negotiated exchanges require their actual quote, never a guessed list price.
      let quote;
      let cost;
      if (!had && isDk(id)) {
        if (typeof dkState !== 'function' || typeof dkQuoteMult !== 'function' ||
            typeof ACT.dkAccept !== 'function') continue;
        const dk = dkState();
        if (dk.q || dk.stall > S.day) continue;
        const old = dk.lastQ?.[id];
        quote = { city: id, tier, m: old && old.until > S.day ? old.m : dkQuoteMult(),
          h: old && old.until > S.day ? old.h : 0 };
        dk.lastQ = dk.lastQ || {};
        dk.lastQ[id] = { m: quote.m, h: quote.h, until: S.day + 90 };
        const present = Object.hasOwn(dk.m, id), previous = dk.m[id];
        try { dk.m[id] = quote.m; cost = ixPortMo(id, tier); }
        finally { if (present) dk.m[id] = previous; else delete dk.m[id]; }
      } else cost = ixPortMo(id, tier) * count;
      if (Number.isFinite(cost) && cost >= 0) candidates.push({ id, cost, quote });
    }
    candidates.sort((a, b) => a.cost - b.cost || a.id.localeCompare(b.id));
    const next = candidates[0];
    if (!next || !canSpendAutomatically(next.cost)) {
      setStatus(exchangeStatus, `${label(city)}: next ${PORT[tier].n} IX port — ${next ? spendingExplanation(next.cost) : 'waiting for router ports or an available negotiated quote'}.`, true);
      return;
    }
    performAutomaticAction(() => withBuildSettings(() => {
      if (next.quote) { dkState().q = next.quote; ACT.dkAccept(); }
      else ACT.buyIx({ city: next.id, tier });
    }));
    if (S.ixp[next.id] !== tier || S.cash < settings.reserve) {
      throw new Error('IX port purchase did not complete as quoted.');
    }
    setStatus(exchangeStatus, `${label(city)}: installed a ${PORT[tier].n} IX port.`);
    return true;
  }

  function maintainLocalPeering(city) {
    if (!exchangeEnable.checked || S !== exchangeGame || !isProfitable() || gameDialogOpen()) return false;
    const id = city.id;
    // Scope matches IX purchasing: only the main local exchange at an owned PoP.
    // Owned exchanges already establish their member sessions automatically.
    if (!city.ix || !Object.hasOwn(S.pops, id) || S.ixp?.[id] === undefined || S.myIx?.[id]) return false;
    if (typeof ACT === 'undefined' || typeof ACT.rs !== 'function' || typeof ACT.peerAll !== 'function' ||
        typeof ixMembers !== 'function' || typeof ixSessions !== 'function' ||
        typeof peerOk !== 'function' || !S.rs || !S.peers) {
      setStatus(exchangePeeringStatus, 'IX peering setup unavailable in this game version.', true);
      return false;
    }
    const sessions = ixSessions(id);
    const eligible = ixMembers(id).filter(net => !sessions.has(net) && peerOk(net, 'ix', id).ok);
    const enableServer = !S.rs[id];
    if (!enableServer && !eligible.length) return false;
    // Peering setup is free: it never spends the reserve. The surrounding IX
    // scan still requires positive profit and the IX maintenance checkbox.
    performAutomaticAction(() => {
      if (!S.rs[id]) ACT.rs({ city: id }); // rs is a toggle, so never call it when on.
      const now = ixSessions(id);
      if (ixMembers(id).some(net => !now.has(net) && peerOk(net, 'ix', id).ok)) {
        ACT.peerAll({ city: id });
      }
    });
    const active = ixSessions(id);
    if (!S.rs[id] || eligible.some(net => !active.has(net))) {
      throw new Error('IX peering setup did not complete.');
    }
    setStatus(exchangePeeringStatus, `IX peering: ${label(city)} — route server enabled; ${active.size} sessions established.`);
    return true;
  }

  let exchangeCursor = 0;
  function checkExchangeMaintenance() {
    if (!exchangeEnable.checked || typeof S === 'undefined' || S !== exchangeGame ||
        gameDialogOpen() || currentGame().error || S.mode === 'puzzle' ||
        (typeof pzOn === 'function' && pzOn())) return;
    try {
      const cities = CITIES.filter(c => Object.hasOwn(S.pops, c.id));
      if (!cities.length) return;
      // Skip completed/blocked sites immediately; update at most five IX sites per tick.
      // Keep a rotating cursor so the next tick continues beyond this batch.
      let purchases = 0;
      for (let checked = 0; checked < cities.length && purchases < 5; checked++) {
        if (gameDialogOpen() || (!isProfitable())) break;
        exchangeCursor %= cities.length;
        const city = cities[exchangeCursor++];
        const portChanged = maintainExchange(city);
        const peeringChanged = maintainLocalPeering(city);
        if (portChanged || peeringChanged) purchases++;
      }
      if (purchases) setStatus(exchangeStatus, `IX scan: updated ${purchases} sites this cycle.`);
    } catch (_) {
      autoBuy.checked = autoLinks.checked = resilienceEnable.checked = exchangeEnable.checked = false;
      automationError = 'Automation stopped: IX maintenance purchase, quote or peering setup failed. Review the game before enabling again.';
      setStatus(exchangeStatus, automationError, true);
    }
  }

  function checkAutomation() {
    if (autoBuy.checked && (typeof S === 'undefined' || S !== automatedGame)) {
      autoBuy.checked = false;
      automatedGame = undefined;
    }
    try {
      const next = nextPurchase(currentGame());
      if (automationError) {
        setStatus(automationStatus, automationError, true);
        return;
      }
      if (next.message) {
        setStatus(automationStatus, next.message, Boolean(currentGame().error));
        return;
      }
      const description = `${label(next.city)} — ${money.format(next.cost)} upfront`;
      setStatus(automationStatus, `Next: ${description}.`);
      if (!autoBuy.checked) return;
      if (gameDialogOpen()) {
        setStatus(automationStatus, 'Waiting until the game dialog or manual build is closed.', true);
        return;
      }
      if (!isProfitable()) {
        setStatus(automationStatus, `Waiting for positive monthly profit (revenue minus costs): ${description}.`, true);
        return;
      }
      if (!canSpendAutomatically(next.cost)) {
        setStatus(automationStatus, `Waiting for funds: ${description}; available to spend ${money.format(Math.max(0, S.cash - settings.reserve))}.`, true);
        return;
      }
      // The normal game action applies standard routers, refreshes the game and saves.
      performAutomaticAction(() => ACT.buildPop({ city: next.city.id }));
      if (!Object.hasOwn(S.pops, next.city.id) || S.cash < settings.reserve) {
        throw new Error('Purchase did not complete as quoted.');
      }
      const resilienceMessage = resilienceEnable.checked && S === resilienceGame ? addResilience(next.city.id) : 'Resilience maintenance disabled.';
      const existingLinks = (S.links || []).length;
      const linkMessage = autoLinks.checked && S === linksGame ? connectNearby(next.city.id) : 'Link buying disabled.';
      const exchangeMessage = !exchangeEnable.checked || S !== exchangeGame ? 'IX maintenance disabled.' :
        opticsEnable.checked && S.links.length > existingLinks ? 'IX queued until the new link is ready and lit.' : foundExchange(next.city.id);
      setStatus(automationStatus, `Bought ${description}. ${resilienceMessage} ${exchangeMessage} ${linkMessage} Cash: ${money.format(S.cash)}.`);
      redraw();
    } catch (_) {
      autoBuy.checked = autoLinks.checked = resilienceEnable.checked = exchangeEnable.checked = false;
      automationError = 'Auto-buy stopped: PoP, upgrade, fibre or IX purchase/quote failed. Review the game before enabling again.';
      setStatus(automationStatus, automationError, true);
    }
  }

  function canCancelTransit() {
    return typeof S !== 'undefined' && S && Array.isArray(S.transit) &&
      typeof ACT !== 'undefined' && typeof ACT.cancelTransit === 'function' &&
      typeof opsQuiet === 'function' && typeof after === 'function' && typeof confirm === 'function';
  }

  function updateProfitStatus() {
    setStatus(profitStatus, typeof R !== 'undefined' && R && Number.isFinite(R.revMo) && Number.isFinite(R.costMo) ?
      `Monthly profit: ${money.format(R.revMo - R.costMo)}. Automated buying ${isProfitable() ? 'allowed' : 'paused until positive'}.` :
      'Monthly profit unavailable. Automated buying paused.', !isProfitable());
  }

  function updateTransitControls() {
    const available = canCancelTransit();
    cancelTransit.disabled = !available || S.transit.length === 0;
    setStatus(transitAvailability, !available ? 'Transit cancellation unavailable in this game version.' :
      S.transit.length === 0 ? 'No transit connections to cancel.' :
      `${S.transit.length} transit connections. Confirmation required.`, !available);
  }

  function cancelAllTransit() {
    if (!canCancelTransit()) {
      setStatus(transitStatus, 'Transit cancellation is unavailable in this game version.', true);
      return;
    }
    const game = S;
    const connections = S.transit.slice();
    if (!connections.length) { setStatus(transitStatus, 'No transit connections to cancel.'); return; }
    const count = connections.length;
    const noun = count === 1 ? 'connection' : 'connections';
    if (!confirm(`Cancel all ${count} transit ${noun}? This may disconnect your network or reduce Internet reach. Continue?`)) {
      setStatus(transitStatus, 'Transit cancellation dismissed. No connections cancelled.');
      return;
    }
    // Confirmation applies to the reviewed network and connection list only.
    if (S !== game || !Array.isArray(S.transit) || S.transit.length !== count ||
        !S.transit.every((connection, i) => connection === connections[i])) {
      setStatus(transitStatus, 'The network or transit list changed. Review it and confirm again.', true);
      updateTransitControls();
      return;
    }
    let cancelled = 0;
    try {
      performAutomaticAction(() => {
        for (const connection of connections) {
          // Herder has already asked for explicit confirmation; preserve native cancellation behavior.
          ACT.cancelTransit({ id: connection.id, ok: true });
          if (S !== game || S.transit.some(item => item.id === connection.id)) {
            throw new Error('The game did not cancel this transit connection.');
          }
          cancelled++;
        }
      });
      setStatus(transitStatus, `Cancelled all ${count} transit ${noun}.`);
    } catch (_) {
      setStatus(transitStatus, `Cancelled ${cancelled} of ${count} transit ${noun}. Cancellation stopped or the game refresh failed; review the game before trying again.`, true);
    } finally {
      updateTransitControls();
      redraw();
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
  const controlsStyle = add(panel, 'style');
  controlsStyle.textContent = `
    #${rootId} button {
      color: #fff !important; background: #493864 !important;
      border: 1px solid #a494c4 !important; border-radius: 4px;
      padding: 4px 8px; cursor: pointer; opacity: 1 !important;
    }
    #${rootId} button.herder-toggle.herder-on { background: #166534 !important; border-color: #4ade80 !important; }
    #${rootId} button.herder-toggle.herder-off { background: #991b1b !important; border-color: #f87171 !important; }
    #${rootId} button:disabled {
      color: #c9c1d5 !important; background: #30283e !important;
      border-color: #655773 !important; cursor: not-allowed;
    }
    #${rootId} select {
      color: #191328 !important; background: #fff !important;
      border: 1px solid #a494c4 !important; border-radius: 4px; padding: 3px;
    }
    #${rootId} .herder-warning { color: #ff6b6b !important; font-weight: 700 !important; }
    @media (max-width: 600px) {
      #${rootId} .herder-status-row { grid-template-columns: minmax(0, 1fr) !important; gap: 2px !important; }
    }
    #${rootId} button:focus-visible, #${rootId} select:focus-visible { outline: 2px solid #c4a8ff; outline-offset: 2px; }
  `;
  add(panel, 'summary', 'Game Herder').style.cursor = 'pointer';
  const content = add(panel, 'div');
  content.style.width = 'min(900px, calc(100vw - 50px))';
  content.style.maxHeight = '70vh';
  content.style.overflowY = 'auto';
  const balance = add(content, 'p');
  balance.id = rootId + '-cash';
  const statusBoard = add(content, 'section');
  statusBoard.id = rootId + '-status-board';
  statusBoard.setAttribute('aria-label', 'Automation status');
  statusBoard.style.display = 'grid';
  statusBoard.style.gap = '8px';
  statusBoard.style.marginBlock = '12px';
  const transitRow = add(content, 'p');
  const cancelTransit = add(transitRow, 'button', 'Cancel all transit connections…');
  cancelTransit.id = rootId + '-cancel-transit';
  cancelTransit.type = 'button';
  cancelTransit.addEventListener('click', cancelAllTransit);
  const transitAvailability = add(content, 'small');
  transitAvailability.id = rootId + '-transit-availability';
  const transitStatus = add(content, 'p');
  transitStatus.id = rootId + '-transit-status';
  transitStatus.setAttribute('aria-live', 'polite');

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
  const connectionRow = add(content, 'p');
  const connectionLabel = add(connectionRow, 'label', 'Land connections per PoP ');
  const connectionSelect = add(connectionLabel, 'select');
  connectionSelect.id = rootId + '-connection-target';
  for (let count = 1; count <= 10; count++) {
    const option = add(connectionSelect, 'option', String(count));
    option.value = String(count);
  }
  connectionSelect.value = String(settings.connectionTarget);
  connectionSelect.addEventListener('change', () => {
    const count = Number(connectionSelect.value);
    if (!validConnectionTarget(count)) { connectionSelect.value = String(settings.connectionTarget); return; }
    settings.connectionTarget = count;
    linkSweep = undefined;
    saveSettings();
    if (!autoLinks.checked) checkLinkMaintenance();
  });
  const priorityRow = add(content, 'p');
  const priorityLabel = add(priorityRow, 'label', 'Require one land neighbour before expansion ');
  const linkPriority = add(priorityLabel, 'select');
  linkPriority.id = rootId + '-link-before-expansion';
  for (const [value, text] of [['on', 'On'], ['off', 'Off']]) {
    const option = add(linkPriority, 'option', text);
    option.value = value;
  }
  linkPriority.value = settings.linkBeforeExpansion ? 'on' : 'off';
  linkPriority.addEventListener('change', () => {
    if (linkPriority.value !== 'on' && linkPriority.value !== 'off') return;
    settings.linkBeforeExpansion = linkPriority.value === 'on';
    linkSweep = undefined;
    saveSettings();
  });
  const automationHandlers = new Map();
  function bindAutomationToggle(control, handler) {
    automationHandlers.set(control, handler);
    // Keep change notifications usable by existing integrations, but clicks call
    // the handler directly: synthetic DOM events can cross userscript realms.
    control.addEventListener('change', handler);
  }
  function automationButton(name) {
    const button = document.createElement('button');
    button.id = rootId + '-toggle-' + name;
    button.type = 'button';
    button.checked = false;
    return button;
  }
  const resilienceStatus = add(content, 'p', 'Resilience maintenance off.');
  resilienceStatus.id = rootId + '-resilience-status';
  const profitStatus = add(content, 'p');
  profitStatus.id = rootId + '-profit-status';
  const autoBuy = automationButton('auto-buy');
  const autoLinks = automationButton('auto-links');
  const resilienceEnable = automationButton('resilience-enable');
  const exchangeEnable = automationButton('ix-enable');
  const routerRow = add(content, 'p');
  const routerLabel = add(routerRow, 'label');
  const routerEnable = automationButton('router-enable');
  routerLabel.append(document.createTextNode('Upgrade to '));
  const routerSelect = add(routerLabel, 'select');
  routerSelect.id = rootId + '-router-target';
  routerSelect.style.maxWidth = '100%';
  const routerStatus = add(content, 'p');
  routerStatus.id = rootId + '-router-status';
  routerStatus.setAttribute('aria-live', 'polite');
  add(routerRow, 'small', ' Router replacements can briefly interrupt single-router sites.').className = 'herder-warning';
  bindAutomationToggle(routerEnable, () => {
    routerGame = typeof S === 'undefined' ? undefined : S;
    setStatus(routerStatus, routerEnable.checked ? 'Router upgrades enabled; checking on the next tick.' : 'Router upgrades disabled.');
  });
  routerSelect.addEventListener('change', () => {
    const value = Number(routerSelect.value);
    if (typeof RG === 'undefined' || !Number.isInteger(value) || !RG[value]) {
      routerSelect.value = String(settings.routerTarget);
      return;
    }
    settings.routerTarget = value;
    saveSettings();
  });
  const broadbandRow = add(content, 'p');
  const broadbandLabel = add(broadbandRow, 'label');
  const broadbandEnable = automationButton('broadband-enable');
  broadbandLabel.append(document.createTextNode('Transit access '));
  const broadbandSelect = add(broadbandLabel, 'select');
  broadbandSelect.id = rootId + '-broadband-access';
  for (const mode of broadbandModes) {
    const option = add(broadbandSelect, 'option', mode.label);
    option.value = mode.key;
  }
  broadbandSelect.value = broadbandModes.find(mode => mode.value === settings.broadbandAccess).key;
  const broadbandStatus = add(content, 'p', 'Broadband automation disabled. Temporary outages are ignored for transit access.');
  broadbandStatus.id = rootId + '-broadband-status';
  broadbandStatus.setAttribute('aria-live', 'polite');
  bindAutomationToggle(broadbandEnable, () => {
    broadbandGame = typeof S === 'undefined' ? undefined : S;
    setStatus(broadbandStatus, broadbandEnable.checked ? 'Broadband enabled; scanning on the next tick.' : 'Broadband automation disabled.');
  });
  broadbandSelect.addEventListener('change', () => {
    const mode = broadbandModes.find(entry => entry.key === broadbandSelect.value);
    if (!mode) { broadbandSelect.value = broadbandModes.find(entry => entry.value === settings.broadbandAccess).key; return; }
    settings.broadbandAccess = mode.value;
    saveSettings();
  });
  const opticsEnable = automationButton('optics-enable');
  const opticsStatus = add(content, 'p', 'Optics monitor disabled. Grow above 65%; shrink below 50% only when remaining capacity stays at or below 65%.');
  opticsStatus.id = rootId + '-optics-status';
  opticsStatus.setAttribute('aria-live', 'polite');
  const opticsActivity = add(content, 'p', 'No optical changes this session.');
  opticsActivity.id = rootId + '-optics-activity';
  const opticsIssue = add(content, 'p', '');
  opticsIssue.id = rootId + '-optics-issue';
  bindAutomationToggle(opticsEnable, () => {
    opticsGame = typeof S === 'undefined' ? undefined : S;
    opticsCursor = 0;
    setStatus(opticsStatus, opticsEnable.checked ? 'Optics monitor enabled; scanning on the next tick.' : 'Optics monitor disabled.');
  });
  const automationStatus = add(content, 'p');
  automationStatus.id = rootId + '-automation';
  automationStatus.setAttribute('aria-live', 'polite');
  const linkActivity = add(content, 'p');
  linkActivity.id = rootId + '-last-link';
  linkActivity.textContent = 'No link orders made by Herder this session.';
  const linkStatus = add(content, 'p');
  linkStatus.id = rootId + '-link-status';
  linkStatus.setAttribute('aria-live', 'polite');
  const exchangeStatus = add(content, 'p');
  exchangeStatus.id = rootId + '-ix-status';
  exchangeStatus.setAttribute('aria-live', 'polite');
  const exchangePeeringStatus = add(content, 'p');
  exchangePeeringStatus.id = rootId + '-ix-peering';
  exchangePeeringStatus.setAttribute('aria-live', 'polite');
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
  function siteAutomationChanged(changedControl) {
    const game = typeof S === 'undefined' ? undefined : S;
    // Toggling one feature must not silently re-arm other features on a new save.
    for (const [control, boundGame] of [[autoBuy, automatedGame], [autoLinks, linksGame],
      [resilienceEnable, resilienceGame], [exchangeEnable, exchangeGame]]) {
      if (control !== changedControl && control.checked && boundGame && boundGame !== game) control.checked = false;
    }
    automatedGame = autoBuy.checked ? game : undefined;
    linksGame = autoLinks.checked ? game : undefined;
    resilienceGame = resilienceEnable.checked ? game : undefined;
    exchangeGame = exchangeEnable.checked ? game : undefined;
    automationError = undefined;
    linkSweep = undefined;
    exchangeCursor = 0;
    if (!resilienceEnable.checked) setStatus(resilienceStatus, 'Resilience maintenance off.');
    if (!exchangeEnable.checked) setStatus(exchangeStatus, 'Internet IX maintenance off.');
    runAutomationCycle();
  }
  for (const control of [autoBuy, autoLinks, resilienceEnable, exchangeEnable]) bindAutomationToggle(control, () => siteAutomationChanged(control));

  const dashboardLabels = [];
  for (const [heading, nodes, control, configuration] of [
    ['💰 Budget', [profitStatus], undefined, [reserveRow]],
    ['🏙️ PoPs', [automationStatus], autoBuy, [continentRow]],
    ['🔗 Links', [linkStatus, linkActivity], autoLinks, [connectionRow, priorityRow]],
    ['🛡️ Resilience', [resilienceStatus], resilienceEnable],
    ['🖧 Routers', [routerStatus], routerEnable, [routerRow]],
    ['🌐 Broadband', [broadbandStatus], broadbandEnable, [broadbandRow]],
    ['💡 Optics', [opticsStatus, opticsActivity, opticsIssue], opticsEnable],
    ['🤝 Internet IX', [exchangeStatus, exchangePeeringStatus], exchangeEnable],
  ]) {
    const section = add(statusBoard, 'div');
    section.className = 'herder-status-row';
    section.style.display = 'grid';
    section.style.gridTemplateColumns = 'minmax(100px, 170px) minmax(0, 1fr)';
    section.style.gap = '8px';
    section.style.borderBottom = '1px solid #493864';
    const title = control || document.createElement('strong');
    title.textContent = heading;
    section.append(title);
    if (control) {
      title.type = 'button';
      title.style.alignSelf = 'start';
      title.addEventListener('click', () => {
        if (control.disabled) return;
        control.checked = !control.checked;
        automationHandlers.get(control)();
        updateDashboardLabels();
      });
      for (const type of ['keydown', 'keyup', 'keypress']) title.addEventListener(type, event => event.stopPropagation());
      dashboardLabels.push({ title, heading, control });
    }
    const messages = add(section, 'div');
    messages.style.overflowWrap = 'anywhere';
    if (configuration?.length) {
      const settingsRow = add(messages, 'div');
      settingsRow.className = 'herder-row-settings';
      settingsRow.style.display = 'flex';
      settingsRow.style.flexWrap = 'wrap';
      settingsRow.style.alignItems = 'center';
      settingsRow.style.gap = '6px 16px';
      settingsRow.style.marginBottom = '6px';
      for (const row of configuration) { row.style.margin = '0'; settingsRow.append(row); }
    }
    for (const node of nodes) { node.style.margin = '0 0 6px'; messages.append(node); }
  }
  function setStatus(node, message, warning = false) {
    node.textContent = message;
    node.herderWarning = Boolean(warning);
    node.className = warning ? 'herder-warning' : '';
  }

  function updateDashboardLabels() {
    for (const { title, heading, control } of dashboardLabels) {
      title.textContent = `${heading} · ${control.checked ? 'On' : 'Off'}`;
      title.className = `herder-toggle ${control.checked ? 'herder-on' : 'herder-off'}`;
      title.disabled = Boolean(control.disabled);
      title.setAttribute('aria-pressed', String(control.checked));
      title.setAttribute('aria-label', `${control.checked ? 'Disable' : 'Enable'} ${heading}`);
    }
  }
  updateDashboardLabels();
  setStatus(routerStatus, 'Off — enable router maintenance for upgrades and port headroom.');
  setStatus(exchangeStatus, 'Internet IX maintenance off.');

  function redraw() {
    updateTransitControls();
    updateProfitStatus();
    syncRouterModels();
    updateDashboardLabels();
    const game = currentGame();
    const cash = game.error ? 'Cash: unavailable' : `Cash: ${money.format(game.cash)}`;
    if (cash !== balance.textContent) balance.textContent = cash;
  }

  // Keep the game's document-level keyboard shortcuts out of panel controls.
  for (const type of ['keydown', 'keyup', 'keypress']) {
    for (const control of [reserveSelect, continentSelect, connectionSelect, linkPriority, autoBuy, autoLinks, resilienceEnable, exchangeEnable, cancelTransit, routerEnable, routerSelect, broadbandEnable, broadbandSelect, opticsEnable]) {
      control.addEventListener(type, event => event.stopPropagation());
    }
  }
  panel.addEventListener('toggle', () => { if (panel.open) redraw(); });
  redraw();
  checkLinkMaintenance();
  checkAutomation();
  // Independent of panel visibility; at most one PoP per check.
  setInterval(runAutomationCycle, 1000);
  const gameCash = document.getElementById('hCash');
  if (gameCash) new MutationObserver(() => { if (panel.open) redraw(); })
    .observe(gameCash, { subtree: true, childList: true, characterData: true });
})();
