const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const script = fs.readFileSync(path.join(__dirname, '../series-of-tubes.user.js'), 'utf8');

function setup({ cash = 150000, saved, cities, mode = 'sandbox', fail = false, ix = false, resilience = false, fibre = false, maintenance = false, owned = [], transit = [], routers = false, broadband = false, peering = false, optics = false } = {}) {
  const elements = new Map();
  class Element {
    constructor(tag) {
      this.tag = tag;
      this.children = [];
      this.style = {};
      this.listeners = {};
      this.attributes = {};
      this.value = '';
      this.checked = false;
      this.textContent = '';
    }
    set id(value) { this._id = value; elements.set(value, this); }
    get id() { return this._id; }
    append(child) {
      if(child.parentNode) {
        const previous=child.parentNode.children;
        previous.splice(previous.indexOf(child),1);
      }
      this.children.push(child);child.parentNode=this;
    }
    replaceChildren(child) { for(const old of this.children)old.parentNode=null;this.children=[];this.append(child); }
    setAttribute(key,value) { this.attributes[key]=value; }
    addEventListener(type, callback) { this.listeners[type] = callback; }
    dispatchEvent(event) { this.listeners[event.type]?.(event); }
    change(value) { this.value = String(value); this.listeners.change(); }
  }
  const storage = new Map(saved ? [['game-herder-tubes-settings', JSON.stringify(saved)]] : []);
  const purchases = [];
  const exchanges = [];
  const upgrades = [];
  const renderedViews = [];
  const fibreOrders = [];
  const ixPorts = [];
  const routerUpgrades = [];
  const broadbandLaunches = [];
  const routeServerCalls = [];
  const peerAllCalls = [];
  const opticalActions = [];
  let tick;
  const context = vm.createContext({
    Event: class { constructor(type) { this.type = type; } },
    document: {
      body: new Element('body'), getElementById: id => elements.get(id),
      createElement: tag => new Element(tag), createDocumentFragment: () => new Element('fragment'),
      createTextNode: text => ({ textContent: text }),
    },
    localStorage: { getItem: key => storage.get(key) || null, setItem: (key, value) => storage.set(key, value) },
    setInterval: callback => { tick = callback; },
    confirm: () => false,
    UI: { sel: { type: 'city', id: 'small' }, tab: 'infra', confirm: 'keep-this' },
    after: () => { renderedViews.push({ ...context.UI }); },
    opsQuiet: action => {
      const originalAfter = context.after;
      const { sel, tab, confirm } = context.UI;
      context.after = () => {};
      try { return action(); }
      finally {
        Object.assign(context.UI, { sel, tab, confirm });
        context.after = originalAfter;
      }
    },
    S: { cash, mode, pops: {}, myIx: {}, ixp: {}, rs: {}, peers: {}, links: [], ixn: {}, day: 100, transit },
    R: { revMo: 20000, costMo: 10000 },
    CITIES: cities || [
      { id: 'small', name: 'Small', reg: 'EU', P: 20, cost: 10000 },
      { id: 'zulu', name: 'Zulu', reg: 'AS', P: 100, cost: 100000 },
      { id: 'alpha', name: 'Alpha', reg: 'EU', P: 100, cost: 100000 },
    ],
    cityOn: id => !context.CITIES.find(c => c.id === id).off,
    eyeP: id => context.CITIES.find(c => c.id === id).P,
    newPopCost: id => context.CITIES.find(c => c.id === id).cost,
    cnCity: id => !!context.CITIES.find(c => c.id === id).cn,
    cnOk: () => false,
    pzOn: () => false,
    ACT: { buildPop: ({ city }) => {
      purchases.push(city);
      if (fail) return;
      context.S.cash -= context.newPopCost(city);
      context.S.pops[city] = {};
      context.UI.tab = 'cust';
      context.after();
    } },
  });
  if (resilience) {
    context.GEN_COST = 12000;
    context.SITE2_COST = 45000;
    context.ACT.addGen = ({ city }) => {
      upgrades.push({ city, generator: true });
      context.S.cash -= context.GEN_COST;
      context.S.pops[city].gen = true;
      context.after();
    };
    context.ACT.addSite = ({ city }) => {
      upgrades.push({ city, metro: true });
      context.S.cash -= context.SITE2_COST;
      context.S.pops[city].site2 = true;
      context.after();
    };
  }
  if (ix) {
    context.MYIX_COST = 25000;
    context.foundIxWhy = id => {
      const city = context.CITIES.find(c => c.id === id);
      return city.cn || city.ix || context.S.myIx[id] || !context.S.pops[id] ? 'Ineligible' : '';
    };
    context.ACT.foundIx = ({ city }) => {
      exchanges.push(city);
      context.S.cash -= context.MYIX_COST;
      context.S.myIx[city] = { members: [] };
      context.after();
    };
  }
  if (fibre) {
    context.DF_SYS = {
      lite: { n: 'Lite', max: 16, lvl: 2, cost: 25000 },
      roadm: { n: 'ROADM', max: 64, lvl: 3, cost: 60000 },
      cl: { n: 'C+L', max: 128, lvl: 6, cost: 140000 },
    };
    context.glassLvl = () => 6;
    context.techOk = (_kind, _id, level) => level <= context.glassLvl();
    context.kmBetween = (_from, to) => context.CITIES.find(c => c.id === to).distance;
    context.isSub = (_from, to) => !!context.CITIES.find(c => c.id === to).sea;
    context.dfAllowed = (_from, to) => !context.CITIES.find(c => c.id === to).blocked;
    context.digCost = km => 10000 + km * 100;
    context.sysCost = id => context.DF_SYS[id].cost;
    context.ampCount = km => Math.floor(km / 100);
    context.AMP_COST = 8000;
    context.ACT.orderDf = () => {
      const { a, b } = context.UI.pending;
      const km = typeof context.landKm === 'function' ? context.landKm(a, b) : context.kmBetween(a, b), sys = context.UI.dfSys;
      fibreOrders.push({ a, b, sys, source: context.UI.dfSrc });
      const remote = !context.S.pops[b];
      context.S.cash -= context.digCost(km) + context.sysCost(sys) +
        context.ampCount(km) * context.AMP_COST + (remote ? context.newPopCost(b) : 0);
      if (remote) context.S.pops[b] = {};
      const id = `fibre-${fibreOrders.length}`;
      context.S.links.push({ id, a, b, kind: 'df', own: true, sub: false, sys });
      context.UI.pending = null;
      context.UI.modalFrom = null;
      context.UI.sel = { type: 'link', id };
      context.after();
    };
  }
  if (maintenance) {
    context.PORT = [
      { g: 10, n: '10G', ix: 400 }, { g: 100, n: '100G', ix: 1500 },
      { g: 400, n: '400G', ix: 4000 }, { g: 800, n: '800G', ix: 7000 },
    ];
    context.portOk = (id, tier) => tier <= (context.CITIES.find(c => c.id === id).maxPort ?? 2);
    context.PORT_SLOT = i => i === 0 ? 0.25 : 1;
    context.portsUsed = () => 0;
    context.portsMax = () => 8;
    context.isDk = id => !!context.CITIES.find(c => c.id === id)?.dk;
    context.dkState = () => context.S.dk || (context.S.dk = { m: {}, lastQ: {}, stall: 0, q: null });
    context.dkQuoteMult = () => 1.5;
    context.ixPortMo = (id, tier) => context.PORT[tier].ix * (context.S.dk?.m[id] || 1);
    context.modeOn = () => false;
    context.ACT.buyIx = ({ city, tier }) => {
      ixPorts.push({ city, tier });
      context.S.cash -= context.ixPortMo(city, tier) * (context.S.ixp[city] === undefined ? 1 : context.S.ixn[city] || 1);
      context.S.ixp[city] = tier;
      context.after();
    };
    context.ACT.dkAccept = () => {
      const dk = context.dkState(), q = dk.q;
      dk.m[q.city] = q.m;
      dk.q = null;
      context.UI.pending = null;
      context.UI.modalFrom = null;
      context.ACT.buyIx(q);
    };
  }
  if (peering) {
    context.NET = {
      open: { pol: 'open' }, selective: { pol: 'selective' }, blocked: { pol: 'selective' },
      tier1: { pol: 'restrictive' }, paid: { pol: 'paid' },
    };
    context.eligibleSelective = true;
    context.ixMembers = () => Object.keys(context.NET);
    context.peerOk = net => ({ ok: net === 'open' || (net === 'selective' && context.eligibleSelective) });
    context.ixSessions = id => new Set(context.ixMembers(id).filter(net =>
      context.S.peers[net + '@' + id] || (context.S.rs[id] && context.NET[net].pol === 'open')));
    context.ACT.rs = ({ city }) => {
      routeServerCalls.push(city);
      context.S.rs[city] = !context.S.rs[city];
      context.after();
    };
    context.ACT.peerAll = ({ city }) => {
      peerAllCalls.push(city);
      const active = context.ixSessions(city);
      for (const net of context.ixMembers(city)) if (!active.has(net) && context.peerOk(net).ok) {
        context.S.peers[net + '@' + city] = true;
      }
      context.after();
    };
  }
  if (routers) {
    context.RG = [
      { n: 'Rusty Router 9000', pn: '100G', cap: 400, cost: 0, cls: 0, lvl: 1, maxP: 1, maxLT: 1 },
      { n: 'Edge Lord 400', pn: '400G', cap: 3200, cost: 30000, cls: 1, lvl: 2, maxP: 2, maxLT: 2 },
      { n: 'Chonk 800', pn: '800G', cap: 12800, cost: 90000, cls: 2, lvl: 3, maxP: 3, maxLT: 3 },
      { n: 'Absolute Unit 1.6T', pn: '1.6T', cap: 51200, cost: 250000, cls: 3, lvl: 4, maxP: 4, maxLT: 5 },
      { n: 'Absolute Unit 3.2T', pn: '3.2T', cap: 204800, cost: 600000, cls: 4, lvl: 7, maxP: 5, maxLT: 6 },
      { n: 'The Router at the End of the Universe', pn: '3.2T', cap: 819200, cost: 3000000, cls: 4, lvl: 13, maxP: 5, maxLT: 6, badge: 'U' },
      { n: 'Mikrowtik CCR 3.2T', pn: '3.2T', cap: 51200, cost: 45000, cls: 4, lvl: 11, maxP: 5, maxLT: 6, badge: 'M' },
    ];
    context.portsUsed = city => context.S.pops[city].usedPorts || 0;
    context.portsMax = city => context.S.pops[city].maxPorts ?? 16;
    context.RMAX = 16;
    context.routerCost = (g,count) => Math.round((30000 + context.RG[g].cost * 0.8) * (count >= 6 ? 1.5 : 1));
    context.ACT.addRouter = ({city}) => {
      const pop = context.S.pops[city];
      context.S.cash -= context.routerCost(pop.rgen || 0,pop.routers || 1);
      pop.routers = (pop.routers || 1)+1;
      context.after();
    };
    context.routerLevel = 13;
    context.techOk = (_kind, _id, level) => level <= context.routerLevel;
    context.modelFits = city => context.S.pops[city].incompatible ? 'Incompatible' : '';
    context.swapCost = (city, g) => {
      const pop = context.S.pops[city], count = pop.routers || 1;
      return Math.max(0, context.RG[g].cost * count - Math.round(context.RG[pop.rgen || 0].cost * count * 0.3));
    };
    context.ACT.upRouter = ({ city, g }) => {
      routerUpgrades.push({ city, g });
      context.S.cash -= context.swapCost(city, g);
      context.S.pops[city].rgen = g;
      context.S.pops[city].rupDay = context.S.day;
      context.after();
    };
  }
  if (broadband) {
    context.hyper = () => false;
    context.LT = [{ g: 1000 }];
    context.VXC = [{ g: 1000 }];
    context.optG = optic => optic === 'lit' ? 400 : 0;
    context.mwG = link => link.reserved || 0;
    context.bbCost = id => 15000 + context.CITIES.find(c => c.id === id).P * 20;
    context.ACT.launchBB = ({ city }) => {
      broadbandLaunches.push(city);
      context.S.cash -= context.bbCost(city);
      context.S.pops[city].bb = { d: 8 };
      context.after();
    };
  }
  if (optics) {
    context.OPT = {
      slow: { n: '400ZR', g: 400, reach: 1500, cost: 12000, lvl: 2, rg: 1, sys: 'lite', modes: [[400,1500],[200,3000]] },
      mid: { n: '800ZR', g: 800, reach: 900, cost: 22000, lvl: 3, rg: 2, sys: 'lite', modes: [[800,900],[400,1800],[200,3600]] },
      fast: { n: '1.6T', g: 1600, reach: 4000, cost: 70000, lvl: 4, rg: 2, sys: 'roadm', modes: [[1600,4000],[800,7000],[400,12000]] },
      ultra: { n: '3.2T', g: 3200, reach: 1500, cost: 130000, lvl: 8, rg: 4, sys: 'roadm', modes: [[3200,1500],[1600,4000],[800,7000],[400,12000]] },
    };
    context.RG = [{ n: 'Test router', pn: '3.2T', cls: 4, cap: 819200, maxP: 5, maxLT: 6 }];
    context.opticLevel = 8;
    context.techOk = (_kind, _id, level) => level <= context.opticLevel;
    context.REGEN_MAX = 8; context.REGEN_COST = 30000; context.REGEN_CH = 0.5;
    context.optMode = (o, l) => {
      const span = Math.ceil(l.km / ((l.regen || 0) + 1));
      const mode = context.OPT[o].modes.find(([, reach]) => span <= reach * (l.sub ? 1.5 : 1));
      return mode ? { g: mode[0] } : null;
    };
    context.optG = (o, l) => context.optMode(o, l)?.g || 0;
    context.optCost = o => context.OPT[o].cost;
    context.chPorts = () => 1;
    context.portsUsed = city => (context.S.pops[city]?.usedPorts || 0) + context.S.links.reduce((sum,l) =>
      sum + (l.a === city || l.b === city ? (l.ch || []).length : 0), 0);
    context.portsMax = city => context.S.pops[city]?.maxPorts ?? 64;
    context.mwG = l => l.reserved || 0;
    context.mwShort = (l, ch) => context.mwG(l) && ch.reduce((sum,o) => sum + context.optG(o,l),0) <= context.mwG(l) ? 'Wholesale commitment' : '';
    context.chWhy = (l,o) => {
      const O = context.OPT[o];
      return !context.techOk('opt',o,O.lvl) || (O.sys === 'roadm' && !['roadm','cl'].includes(l.sys)) ||
        !context.optMode(o,l) || (l.ch || []).length >= (l.maxChannels ?? 64) ||
        [l.a,l.b].some(c => (context.S.pops[c]?.routerClass ?? 4) < O.rg) ? 'Not installable' : '';
    };
    context.chCost = (l,o) => Math.round(context.optCost(o) * ((l.regen || 0) * 0.5 + (context.S.spares?.[o] ? 0 : 1)));
    context.borderShut = l => !!l.borderBlocked;
    context.popUp = city => !!context.S.pops[city] && !(context.S.pops[city].down > context.S.day);
    context.R.load = {};
    context.S.spares = {};
    context.ACT.addCh = ({id,o}) => {
      const l = context.S.links.find(l => l.id === id), cost = context.chCost(l,o);
      if (context.chWhy(l,o) || context.S.cash < cost) return;
      opticalActions.push({ add: o, id }); context.S.cash -= cost;
      if (context.S.spares[o]) context.S.spares[o]--;
      (l.ch || (l.ch = [])).push(o); context.after();
    };
    context.ACT.rmCh = ({id,o}) => {
      const l = context.S.links.find(l => l.id === id), at = l.ch.lastIndexOf(o);
      if (at < 0 || context.mwShort(l,l.ch.filter((_,i) => i !== at))) return;
      opticalActions.push({ remove: o, id }); l.ch.splice(at,1);
      context.S.spares[o] = (context.S.spares[o] || 0) + 1; context.after();
    };
    context.ACT.regen = ({id}) => {
      const l = context.S.links.find(l => l.id === id);
      const cost = 30000 + Math.round((l.ch || []).reduce((sum,o) => sum + context.optCost(o),0) * 0.5);
      if (l.sub || context.S.cash < cost) return;
      opticalActions.push({ regen: true, id }); context.S.cash -= cost;
      l.regen = (l.regen || 0) + 1; context.after();
    };
  }
  context.ACT.cancelTransit = ({ id, ok }) => {
    assert.equal(ok, true);
    context.S.transit = context.S.transit.filter(connection => connection.id !== id);
    context.UI.confirm = null;
    context.after();
  };
  for (const id of owned) context.S.pops[id] = {};
  vm.runInContext(script, context);
  const control = suffix => elements.get(`game-herder-tubes-${suffix}`) || elements.get(`game-herder-tubes-toggle-${suffix}`);
  const enable = () => { for (const id of ['auto-buy','auto-links','resilience-enable','ix-enable']) control(id).checked = true; control('auto-buy').listeners.change(); };
  return { context, purchases, exchanges, upgrades, renderedViews, fibreOrders, ixPorts, routerUpgrades, broadbandLaunches, routeServerCalls, peerAllCalls, opticalActions, control, enable, tick: () => tick(), storage };
}

test('reserve choices and default; purchases require opt-in and checkbox stops them', () => {
  const app = setup({ cash: 1e9 });
  assert.deepEqual(app.control('reserve').children.map(c => c.value),
    ['50000', '500000', '5000000', '50000000', '500000000', '1000000000', '5000000000']);
  assert.equal(app.control('reserve').value, '50000');
  app.tick();
  assert.equal(app.purchases.length, 0);
  app.enable();
  assert.deepEqual(app.purchases, ['alpha']);
  app.control('auto-buy').checked = false;
  app.tick();
  assert.deepEqual(app.purchases, ['alpha']);
});

test('exact reserve boundary permits full quoted cost; next purchase waits', () => {
  const app = setup();
  app.enable();
  assert.deepEqual(app.purchases, ['alpha']);
  assert.equal(app.context.S.cash, 50000);
  app.tick();
  assert.deepEqual(app.purchases, ['alpha']);
});

test('waits for top-ranked city instead of buying a cheaper lower-ranked city', () => {
  const app = setup({ cash: 149999 });
  app.enable();
  assert.equal(app.purchases.length, 0);
  assert.match(app.control('automation').textContent, /Waiting for funds.*100,000.*available to spend.*99,999/);
  app.context.S.cash++;
  app.tick();
  assert.deepEqual(app.purchases, ['alpha']);
});

test('continent filter limits ranking; owned cities are skipped', () => {
  const app = setup({ cash: 1e6 });
  app.control('continent').change('AS');
  app.enable();
  assert.deepEqual(app.purchases, ['zulu']);
  app.tick();
  assert.equal(app.purchases.length, 1);
  app.control('continent').change('');
  app.tick();
  assert.deepEqual(app.purchases, ['zulu', 'alpha']);
});

test('reserve changes are applied before the next purchase', () => {
  const app = setup({ cash: 550000 });
  app.control('reserve').change(500000);
  app.enable();
  assert.equal(app.purchases.length, 0);
  app.context.S.cash = 600000;
  app.tick();
  assert.deepEqual(app.purchases, ['alpha']);
  assert.equal(app.context.S.cash, 500000);
});

test('persists preferences but never resumes purchases from storage', () => {
  const app = setup({ saved: { reserve: 5e6, continent: 'OC', enabled: true } });
  assert.equal(app.control('reserve').value, '5000000');
  assert.equal(app.control('continent').value, 'OC');
  assert.equal(app.control('auto-buy').checked, false);
  app.control('reserve').change(1e9);
  assert.equal(JSON.parse(app.storage.get('game-herder-tubes-settings')).reserve, 1e9);
  const invalid = setup({ saved: { reserve: -1, continent: 'unknown' } });
  assert.equal(invalid.control('reserve').value, '50000');
  assert.equal(invalid.control('continent').value, '');
});

test('skips off-map and unlicensed cities without buying a licence', () => {
  const app = setup({ cities: [
    { id: 'off', name: 'Off', P: 1000, off: true, cost: 1 },
    { id: 'cn', name: 'China', P: 1000, cn: true, cost: 1 },
    { id: 'ok', name: 'Eligible', P: 10, cost: 100000 },
  ] });
  app.enable();
  assert.deepEqual(app.purchases, ['ok']);
});

test('failure disables automation and prevents retries', () => {
  const app = setup({ fail: true });
  app.enable();
  assert.equal(app.control('auto-buy').checked, false);
  assert.match(app.control('automation').textContent, /Auto-buy stopped/);
  app.tick();
  assert.equal(app.purchases.length, 1);
});

test('loading a different network disables automation', () => {
  const app = setup({ cash: 100 });
  app.enable();
  app.context.S = { cash: 1e9, pops: {}, mode: 'sandbox' };
  app.tick();
  assert.equal(app.control('auto-buy').checked, false);
  assert.equal(app.purchases.length, 0);
});

test('unsupported modes, invalid quotes and missing game functions never purchase', () => {
  const puzzle = setup({ mode: 'puzzle' });
  puzzle.enable();
  assert.equal(puzzle.purchases.length, 0);
  const app = setup();
  app.context.newPopCost = () => NaN;
  app.enable();
  assert.equal(app.purchases.length, 0);
  delete app.context.eyeP;
  app.tick();
  assert.equal(app.purchases.length, 0);
  assert.match(app.control('automation').textContent, /unavailable/);
});


test('uses the complete current quote including standard routers before spending', () => {
  const app = setup({ cash: 175000 });
  app.context.newPopCost = () => 125001;
  app.enable();
  assert.equal(app.purchases.length, 0);
  app.context.newPopCost = () => 125000;
  app.tick();
  assert.deepEqual(app.purchases, ['alpha']);
  assert.equal(app.context.S.cash, 50000);
});


test('built-in profitability rule blocks losses and break-even, then resumes when profitable', () => {
  const app = setup({ cash: 1e6 });
  assert.equal(app.control('profitable-only'), undefined);
  app.context.R.revMo = 5000;
  app.enable();
  assert.equal(app.purchases.length, 0);
  assert.match(app.control('automation').textContent, /Waiting for positive monthly profit/);
  app.context.R.revMo = 10000;
  app.tick();
  assert.equal(app.purchases.length, 0);
  app.context.R.revMo = 10001;
  app.tick();
  assert.deepEqual(app.purchases, ['alpha']);
  app.context.R.costMo = 20000;
  app.tick();
  assert.equal(app.purchases.length, 1);
  app.tick();
  assert.deepEqual(app.purchases, ['alpha']);
});

test('legacy opt-out cannot bypass profitability and unavailable financials block purchases', () => {
  const app = setup({ saved: { profitableOnly: false } });
  assert.equal(app.control('profitable-only'), undefined);
  delete app.context.R;
  app.enable();
  assert.equal(app.purchases.length, 0);
  for (const R of [null, {}, { revMo: NaN, costMo: 0 }, { revMo: 10, costMo: Infinity },
    { revMo: '20000', costMo: 0 }]) {
    app.context.R = R;
    app.tick();
    assert.equal(app.purchases.length, 0);
  }
  app.control('reserve').change(500000);
  assert.equal(Object.hasOwn(JSON.parse(app.storage.get('game-herder-tubes-settings')), 'profitableOnly'), false);
});

test('positive profit never overrides the cash reserve', () => {
  const app = setup({ cash: 149999, saved: { profitableOnly: true } });
  app.enable();
  assert.equal(app.purchases.length, 0);
});


test('founds an eligible IX after a new PoP while retaining the reserve', () => {
  const app = setup({ cash: 175000, ix: true });
  app.enable();
  assert.deepEqual(app.purchases, ['alpha']);
  assert.deepEqual(app.exchanges, ['alpha']);
  assert.equal(app.context.S.cash, 50000);
  assert.match(app.control('automation').textContent, /Founded an IX/);
  app.tick();
  assert.equal(app.exchanges.length, 1);
});

test('IX never spends the reserve or delays an affordable PoP', () => {
  const app = setup({ cash: 174999, ix: true });
  app.enable();
  assert.deepEqual(app.purchases, ['alpha']);
  assert.deepEqual(app.exchanges, []);
  assert.equal(app.context.S.cash, 74999);
  assert.match(app.control('automation').textContent, /IX waiting/);
});

test('existing exchanges and China sites are ineligible for founding', () => {
  for (const flags of [{ ix: 'Existing IX' }, { cn: true }]) {
    const app = setup({ cash: 1e6, ix: true, cities: [
      { id: 'site', name: 'Site', reg: 'AS', P: 100, cost: 100000, ...flags },
    ] });
    app.context.cnOk = () => true;
    app.enable();
    assert.deepEqual(app.purchases, ['site']);
    assert.deepEqual(app.exchanges, []);
  }
});

test('IX checks updated profitability after PoP purchase', () => {
  const app = setup({ cash: 1e6, ix: true, saved: { profitableOnly: true } });
  const buy = app.context.ACT.buildPop;
  app.context.ACT.buildPop = args => { buy(args); app.context.R.costMo = 30000; };
  app.enable();
  assert.deepEqual(app.purchases, ['alpha']);
  assert.deepEqual(app.exchanges, []);
});

test('failed IX action stops automation without repeating the PoP purchase', () => {
  const app = setup({ cash: 1e6, ix: true });
  app.context.ACT.foundIx = () => {};
  app.enable();
  assert.equal(app.control('auto-buy').checked, false);
  app.tick();
  assert.deepEqual(app.purchases, ['alpha']);
  assert.match(app.control('automation').textContent, /Auto-buy stopped/);
});


test('equips new PoP with generator and second metro site before founding IX', () => {
  const app = setup({ cash: 232000, resilience: true, ix: true });
  app.enable();
  assert.equal(app.context.S.pops.alpha.gen, true);
  assert.equal(app.context.S.pops.alpha.site2, true);
  assert.deepEqual(app.exchanges, ['alpha']);
  assert.equal(app.context.S.cash, 50000);
  assert.match(app.control('automation').textContent, /Generator installed.*Second metro site installed/);
});

test('each resilience purchase keeps reserve; unavailable funds skip upgrades', () => {
  const app = setup({ cash: 206999, resilience: true });
  app.enable();
  assert.equal(app.context.S.pops.alpha.gen, true);
  assert.equal(app.context.S.pops.alpha.site2, undefined);
  assert.equal(app.context.S.cash, 94999);
  const poor = setup({ cash: 150000, resilience: true });
  poor.enable();
  assert.equal(poor.upgrades.length, 0);
  assert.equal(poor.context.S.cash, 50000);
});

test('profit is recomputed between generator, metro and IX purchases', () => {
  const app = setup({ cash: 1e6, resilience: true, ix: true, saved: { profitableOnly: true } });
  const addGenerator = app.context.ACT.addGen;
  app.context.ACT.addGen = args => { addGenerator(args); app.context.R.costMo = 30000; };
  app.enable();
  assert.equal(app.context.S.pops.alpha.gen, true);
  assert.equal(app.context.S.pops.alpha.site2, undefined);
  assert.equal(app.exchanges.length, 0);
});

test('automation keeps selected site, tab and confirmation during every render', () => {
  const app = setup({ cash: 1e6, resilience: true, ix: true });
  const original = { ...app.context.UI };
  app.enable();
  assert.equal(app.renderedViews.length, 4);
  assert.deepEqual(app.context.UI, original);
  for (const view of app.renderedViews) assert.deepEqual(view, original);
});

test('quiet helper restores view and refreshes even when an action throws', () => {
  const app = setup();
  app.context.ACT.buildPop = () => { app.context.UI.tab = 'cust'; throw new Error('fail'); };
  app.enable();
  assert.equal(app.context.UI.tab, 'infra');
  assert.equal(app.renderedViews.length, 1);
  assert.equal(app.control('auto-buy').checked, false);
});

test('missing quiet-action support prevents purchases that would disrupt the view', () => {
  const app = setup();
  delete app.context.opsQuiet;
  app.enable();
  assert.equal(app.purchases.length, 0);
});

test('failed upgrade stops automation before metro and IX', () => {
  const app = setup({ cash: 1e6, resilience: true, ix: true });
  app.context.ACT.addGen = () => {};
  app.enable();
  assert.equal(app.control('auto-buy').checked, false);
  assert.equal(app.upgrades.length, 0);
  assert.equal(app.exchanges.length, 0);
});


function fibreSetup(options = {}) {
  return setup({ cash: 1e7, fibre: true, cities: [
    { id: 'origin', name: 'Origin', P: 1000, reg: 'EU', cost: 100000, distance: 0 },
    ...Array.from({ length: 7 }, (_, i) => ({ id: `n${i + 1}`, name: `Neighbour ${i + 1}`,
      P: 10, reg: 'EU', cost: 10000, distance: (i + 1) * 100 })),
  ], ...options, saved: { connectionTarget: 2, ...options.saved } });
}

test('5.13 land detours are fully quoted before ordering at the reserve boundary', () => {
  for(const enough of [false,true]) {
    const app=fibreSetup({cash:enough?380000:379999,owned:['origin','n1']});
    app.context.landKm=()=>1000;
    enableLinksOnly(app);
    assert.equal(app.fibreOrders.length,enough?1:0);
    assert.equal(app.context.S.cash,enough?50000:379999);
  }
});

test('5.13 nearest-land-route ranking uses corridor length instead of straight-line distance', () => {
  const app=fibreSetup({owned:['origin','n1','n2'],saved:{connectionTarget:1}});
  app.context.landKm=(_a,b)=>b==='n1'?1000:300;
  enableLinksOnly(app);
  assert.equal(app.fibreOrders[0].b,'n2');
});

test('5.13 missing corridors, closed borders and invalid land distances do not create links', () => {
  for(const invalid of ['corridor','border','distance','span']) {
    const app=fibreSetup({owned:['origin','n1']});
    app.context.landKm=()=>invalid==='distance'?NaN:1000;
    if(invalid==='corridor')app.context.isSub=()=>true;
    if(invalid==='border')app.context.dfAllowed=()=>false;
    if(invalid==='span')app.context.sysSpanOk=(_system,km)=>km<500;
    const before=JSON.stringify(app.context.S);
    enableLinksOnly(app);
    assert.equal(app.fibreOrders.length,0,invalid);
    assert.equal(JSON.stringify(app.context.S),before,invalid);
  }
});

function enableLinksOnly(app) {
  app.control('auto-links').checked=true;
  app.control('auto-links').listeners.change();
}

test('land orders succeed exactly at the reserve boundary and include newly created standard-router PoPs', () => {
  const app=fibreSetup({cash:343000});
  const popCost=app.context.newPopCost;
  app.context.newPopCost=city=>popCost(city)+(city==='origin'?0:15000);
  app.enable();
  assert.equal(app.fibreOrders.length,1);
  assert.equal(app.context.S.cash,50000);
  assert.ok(app.context.S.pops.n1);
  const short=fibreSetup({cash:217999,owned:['origin','n1']});
  enableLinksOnly(short);
  assert.equal(short.fibreOrders.length,0);assert.equal(short.context.S.cash,217999);
});

test('paid fibre templates are rejected without any transaction or template mutation', () => {
  const app=fibreSetup({owned:['origin','n1']});
  const template={sys:'cl',o:'optic',n:8,spares:true};app.context.S.fibTpl=template;
  const before=JSON.stringify(app.context.S),view={...app.context.UI};
  let calls=0;app.context.ACT.orderDf=()=>{calls++;};
  enableLinksOnly(app);
  assert.equal(calls,0);assert.equal(JSON.stringify(app.context.S),before);
  assert.equal(app.context.S.fibTpl,template);assert.deepEqual(app.context.UI,view);
  assert.match(app.control('link-status').textContent,/template.*additional charges/);
});

test('Real optics quotes owned amplifiers and system multipliers before spending', () => {
  for(const enough of [false,true]) {
    // 20k dig + 140k system + 12k owned amplifier * 2 huts = 184k.
    const app=fibreSetup({cash:enough?234000:233999,owned:['origin','n1']});
    Object.assign(app.context,{optRw:()=>true,ampUp:own=>own?12000:8000,sysHx:()=>2});
    const order=app.context.ACT.orderDf;
    app.context.ACT.orderDf=()=>{const old=app.context.AMP_COST;app.context.AMP_COST=24000;try{order();}finally{app.context.AMP_COST=old;}};
    enableLinksOnly(app);
    assert.equal(app.fibreOrders.length,enough?1:0);
    assert.equal(app.context.S.cash,enough?50000:233999);
  }
});

test('automatic links restore manual route controls and never charge straight or hollow-core modifiers', () => {
  const app=fibreSetup({cash:218000,owned:['origin','n1']});
  Object.assign(app.context.UI,{dfStr:true,dfHc:true});
  app.context.dfDigX=(straight,hollow)=>(straight?3:1)*(hollow?2:1);
  const order=app.context.ACT.orderDf;
  app.context.ACT.orderDf=()=>{assert.equal(app.context.UI.dfStr,false);assert.equal(app.context.UI.dfHc,false);order();};
  enableLinksOnly(app);
  assert.equal(app.fibreOrders.length,1);assert.equal(app.context.S.cash,50000);
  assert.equal(app.context.UI.dfStr,true);assert.equal(app.context.UI.dfHc,true);
});

test('last-moment cash, template and network changes abort orders before native mutation', () => {
  for(const change of ['cash','template','network','quote']) {
    const app=fibreSetup({cash:change==='network'?1e7:218000,owned:['origin','n1']});
    const quiet=app.context.opsQuiet;let changed=false;
    app.context.opsQuiet=action=>quiet(()=>{
      if(!changed){changed=true;
        if(change==='cash')app.context.S.cash=217999;
        if(change==='template')app.context.S.fibTpl={o:'optic',n:3};
        if(change==='network')app.context.S={...app.context.S};
        if(change==='quote')app.context.sysCost=()=>999999;
      }
      return action();
    });
    let calls=0;app.context.ACT.orderDf=()=>{calls++;};
    enableLinksOnly(app);
    assert.equal(calls,0,change);assert.equal(app.context.S.links.length,0);
    assert.deepEqual(Object.keys(app.context.S.pops),['origin','n1']);
  }
});

test('unsupported Real optics pricing and nonfinite quotes do not mutate links or cash', () => {
  for(const invalid of ['missing','nonfinite']) {
    const app=fibreSetup({owned:['origin','n1']});
    if(invalid==='missing')app.context.optRw=()=>true;
    else app.context.sysCost=()=>NaN;
    const before=JSON.stringify(app.context.S);enableLinksOnly(app);
    assert.equal(app.fibreOrders.length,0);assert.equal(JSON.stringify(app.context.S),before);
  }
});

test('shortlists five nearby cities and builds only two owned land links with best unlocked system', () => {
  const app = fibreSetup();
  app.enable();
  assert.deepEqual(app.fibreOrders.map(x => x.b), ['n1', 'n2']);
  assert.equal(app.fibreOrders.every(x => x.sys === 'cl' && x.source === 'build'), true);
  assert.deepEqual(Object.keys(app.context.S.pops), ['origin', 'n1', 'n2']);
  assert.equal(app.purchases.length, 1); // No recursive expansion from the new endpoints.
});

test('filters sea, forbidden and already linked routes within the five-city shortlist', () => {
  const app = fibreSetup();
  app.context.CITIES[1].sea = true;
  app.context.CITIES[2].blocked = true;
  app.context.S.links.push({ id: 'existing', a: 'n3', b: 'origin', kind: 'wave' });
  app.enable();
  assert.deepEqual(app.fibreOrders.map(x => x.b), ['n4', 'n5']);
});

test('never reaches beyond the five closest candidates when none is eligible', () => {
  const app = fibreSetup();
  app.context.CITIES.slice(1, 6).forEach(c => { c.sea = true; });
  app.enable();
  assert.equal(app.fibreOrders.length, 0);
});

test('best line system follows technology unlocks instead of the manual selection', () => {
  const app = fibreSetup();
  app.context.glassLvl = () => 3;
  app.context.UI.dfSys = 'lite';
  app.enable();
  assert.equal(app.fibreOrders.every(x => x.sys === 'roadm'), true);
  assert.equal(app.context.UI.dfSys, 'lite');
});

test('link quote includes remote PoP, standard routers, digging, line system and amplifiers', () => {
  const app = fibreSetup({ cash: 338000 }); // Origin 100k, first link 188k, reserve 50k.
  app.context.CITIES[1].cost = 20000;
  app.enable();
  assert.deepEqual(app.fibreOrders.map(x => x.b), ['n1']);
  assert.equal(app.context.S.cash, 50000);
});

test('link actions preserve the open site and manual build preferences during renders', () => {
  const app = fibreSetup();
  Object.assign(app.context.UI, { lmode: 'wave', dfSys: 'lite', dfSrc: 'lease', modalFrom: 'focus-source' });
  const original = { ...app.context.UI };
  app.enable();
  assert.deepEqual(app.context.UI, original);
  for (const rendered of app.renderedViews) assert.deepEqual(rendered, original);
});

test('manual dialog or pending build defers automation', () => {
  const app = fibreSetup();
  app.context.UI.pending = { a: 'manual', b: 'build' };
  app.enable();
  assert.equal(app.purchases.length, 0);
  app.context.UI.pending = null;
  const getElement = app.context.document.getElementById;
  app.context.document.getElementById = id => id === 'modal' ? { hidden: false } : getElement(id);
  app.tick();
  assert.equal(app.purchases.length, 0);
});

test('failed native fibre action disables further automation and restores preferences', () => {
  const app = fibreSetup();
  app.context.ACT.orderDf = () => { app.context.UI.pending = null; };
  app.enable();
  assert.equal(app.control('auto-buy').checked, false);
  assert.equal(app.context.UI.tab, 'infra');
  assert.equal(Object.hasOwn(app.context.UI, 'pending'), false);
});

function ixSetup(options = {}) {
  const app = setup({ cash: 1e6, ix: true, maintenance: true, cities: [
    { id: 'site', name: 'Site', P: 10, reg: 'EU', cost: 100000, ix: 'Local Internet IX' },
  ], ...options });
  for (const c of app.context.CITIES) app.context.S.pops[c.id] = {};
  return app;
}

test('maintenance joins the primary local IX at the fastest router-supported single-port tier', () => {
  const app = ixSetup();
  app.enable();
  app.tick();
  assert.deepEqual(app.ixPorts, [{ city: 'site', tier: 2 }]);
  app.tick();
  assert.equal(app.ixPorts.length, 1);
});

test('a faster extra exchange does not satisfy the main local Internet IX requirement', () => {
  const app = ixSetup();
  app.context.S.ixp['site~random'] = 3;
  app.enable();
  app.tick();
  assert.deepEqual(app.ixPorts, [{ city: 'site', tier: 2 }]);
});

test('maintenance upgrades a slower port, preserving existing LAG count and quoting all members', () => {
  const app = ixSetup({ cash: 58000 });
  app.context.S.ixp.site = 0;
  app.context.S.ixn.site = 2;
  app.enable();
  app.tick();
  assert.equal(app.context.S.cash, 50000);
  assert.equal(app.context.S.ixn.site, 2);
  assert.equal(app.context.S.ixp.site, 2);
});

test('maintenance founds own IX and revisits every owned PoP independently of expansion', () => {
  const app = ixSetup({ cities: [
    { id: 'one', name: 'One', cost: 1, P: 1 },
    { id: 'two', name: 'Two', cost: 1, P: 1 },
  ] });
  app.enable();
  app.tick();
  app.tick();
  assert.deepEqual(app.exchanges, ['one', 'two']);
  app.tick();
  assert.equal(app.exchanges.length, 2);
});

test('maintenance obeys reserve, profitability, free ports, its checkbox and save changes', () => {
  const app = ixSetup({ cash: 53999, saved: { profitableOnly: true } });
  app.enable();
  app.tick();
  assert.equal(app.ixPorts.length, 0);
  app.context.S.cash = 1e6;
  app.context.R.revMo = 0;
  app.tick();
  assert.equal(app.ixPorts.length, 0);
  app.context.R.revMo = 20000;
  app.context.portsUsed = () => 8;
  app.tick();
  assert.equal(app.ixPorts.length, 0);
  app.context.portsUsed = () => 0;
  app.control('ix-enable').checked = false;
  app.tick();
  assert.equal(app.ixPorts.length, 0);
  app.context.portsUsed = () => 8;
  app.enable();
  app.context.S = { ...app.context.S };
  app.context.portsUsed = () => 0;
  app.tick();
  assert.equal(app.ixPorts.length, 0);
  assert.equal(app.control('auto-buy').checked, false);
});

test('negotiated local IX uses and accepts its actual quote quietly', () => {
  const app = ixSetup({ cash: 56000 });
  app.context.CITIES[0].dk = true;
  app.context.UI.modalFrom = 'keep-focus';
  app.enable();
  app.tick();
  assert.equal(app.context.S.cash, 50000);
  assert.equal(app.context.S.dk.m.site, 1.5);
  assert.equal(app.context.S.dk.q, null);
  assert.equal(app.context.UI.modalFrom, 'keep-focus');
});


test('fibre rechecks profitability between orders', () => {
  const app = fibreSetup({ saved: { profitableOnly: true } });
  const order = app.context.ACT.orderDf;
  app.context.ACT.orderDf = () => { order(); app.context.R.costMo = 30000; };
  app.enable();
  assert.deepEqual(app.fibreOrders.map(x => x.b), ['n1']);
});

test('off-map and unlicensed cities never enter the nearby shortlist', () => {
  const app = fibreSetup();
  app.context.CITIES[1].off = true;
  app.context.CITIES[2].cn = true;
  app.enable();
  assert.deepEqual(app.fibreOrders.map(x => x.b), ['n3', 'n4']);
});

test('maintenance retries affordable sites later and never downgrades a faster primary port', () => {
  const app = ixSetup({ cash: 53999 });
  app.enable();
  app.tick();
  assert.equal(app.ixPorts.length, 0);
  app.context.S.cash = 54000;
  app.tick();
  assert.equal(app.ixPorts.length, 1);
  app.context.S.ixp.site = 3;
  app.tick();
  assert.equal(app.context.S.ixp.site, 3);
  assert.equal(app.ixPorts.length, 1);
});

test('unaffordable negotiated IX preserves quote without spending or opening a dialog', () => {
  const app = ixSetup({ cash: 55999 });
  app.context.CITIES[0].dk = true;
  app.enable();
  app.tick();
  assert.equal(app.ixPorts.length, 0);
  assert.equal(app.context.S.dk.q, null);
  assert.equal(app.context.S.dk.m.site, undefined);
  assert.equal(app.context.S.cash, 55999);
  app.context.S.cash++;
  app.tick();
  assert.equal(app.context.S.cash, 50000);
});

test('maintenance never uses an extra IX when there is no main local exchange', () => {
  const app = ixSetup();
  app.context.CITIES[0].ix = null;
  app.context.foundIxWhy = () => 'Cannot found here';
  app.context.S.ixp['site~extra'] = 0;
  app.enable();
  app.tick();
  assert.equal(app.ixPorts.length, 0);
  assert.match(app.control('ix-status').textContent, /no main local Internet IX/);
});

test('North America uses the game region code and migrates the previous preference', () => {
  const app = setup({ saved: { continent: 'NA' }, cash: 1e6, cities: [
    { id: 'america', name: 'America', P: 100, reg: 'AM', cost: 100000 },
    { id: 'europe', name: 'Europe', P: 200, reg: 'EU', cost: 100000 },
  ] });
  assert.equal(app.control('continent').value, 'AM');
  app.enable();
  assert.deepEqual(app.purchases, ['america']);
});


test('IX scan skips many completed sites and processes five outstanding sites per tick', () => {
  const app = ixSetup({ cash: 1e7, cities: Array.from({ length: 112 }, (_, i) => ({
    id: `site${i}`, name: `Site ${i}`, P: 1, cost: 1, ix: 'Local Internet IX',
  })) });
  for (let i = 0; i < 100; i++) app.context.S.myIx[`site${i}`] = {};
  app.enable();
  assert.equal(app.ixPorts.length, 5);
  assert.deepEqual(app.ixPorts.map(x => x.city), ['site100', 'site101', 'site102', 'site103', 'site104']);
  app.tick();
  assert.equal(app.ixPorts.length, 10);
  app.tick();
  assert.equal(app.ixPorts.length, 12);
  app.tick();
  assert.equal(app.ixPorts.length, 12);
});

test('batched IX purchases stop at reserve and recheck profitability after each purchase', () => {
  const cities = Array.from({ length: 8 }, (_, i) => ({
    id: `site${i}`, name: `Site ${i}`, P: 1, cost: 1, ix: 'Local Internet IX',
  }));
  const app = ixSetup({ cash: 58000, cities });
  app.enable();
  app.tick();
  assert.equal(app.ixPorts.length, 2);
  assert.equal(app.context.S.cash, 50000);
  const profitable = ixSetup({ cities, saved: { profitableOnly: true } });
  const buy = profitable.context.ACT.buyIx;
  profitable.context.ACT.buyIx = args => { buy(args); profitable.context.R.costMo = 30000; };
  profitable.enable();
  profitable.tick();
  assert.equal(profitable.ixPorts.length, 1);
});

test('both link orders precede primary and destination IX founding', () => {
  const app = fibreSetup({ ix: true, cash: 551000 });
  // Each native land order plus destination PoP is 178k and 196k.
  // There is 77k left after both, enough for one IX while preserving 50k.
  const sequence = [];
  const build = app.context.ACT.orderDf;
  const found = app.context.ACT.foundIx;
  app.context.ACT.orderDf = () => { sequence.push('link'); build(); };
  app.context.ACT.foundIx = args => { sequence.push('ix'); found(args); };
  app.enable();
  assert.deepEqual(app.fibreOrders.map(x => x.b), ['n1', 'n2']);
  assert.deepEqual(sequence.slice(0, 2), ['link', 'link']);
  assert.equal(app.exchanges.length, 1);
});

test('one link per city pair includes both directions, every link kind and construction states', () => {
  for (const reverse of [false, true]) for (const kind of ['df', 'wave', 'vxc']) {
    const app = fibreSetup();
    app.context.S.links.push({ id: 'already-ordered',
      a: reverse ? 'n1' : 'origin', b: reverse ? 'origin' : 'n1',
      kind, ready: 999999, sub: false, own: true });
    app.enable();
    assert.deepEqual(app.fibreOrders.map(x => x.b), kind === 'df' ? ['n2'] : ['n2', 'n3']);
    assert.equal(app.context.S.links.filter(x =>
      (x.a === 'origin' && x.b === 'n1') || (x.a === 'n1' && x.b === 'origin')).length, 1);
  }
});


test('startup scans existing PoPs before automation is enabled, without spending', () => {
  const app = fibreSetup({ owned: ['origin'] });
  assert.match(app.control('link-status').textContent, /1 of 1 owned PoPs need links/);
  assert.equal(app.fibreOrders.length, 0);
  assert.equal(app.purchases.length, 0);
});

test('enabling automation repairs existing PoPs before expansion and IX purchases', () => {
  const app = fibreSetup({ owned: ['origin'], ix: true });
  const sequence = [];
  const order = app.context.ACT.orderDf, expand = app.context.ACT.buildPop, ix = app.context.ACT.foundIx;
  app.context.ACT.orderDf = () => { sequence.push('link'); order(); };
  app.context.ACT.buildPop = args => { sequence.push('expand'); expand(args); };
  app.context.ACT.foundIx = args => { sequence.push('ix'); ix(args); };
  app.enable();
  assert.deepEqual(sequence.slice(0, 2), ['link', 'link']);
  assert.deepEqual(app.fibreOrders.slice(0, 2).map(x => x.a), ['origin', 'origin']);
});

test('existing-city link scan works with no unowned expansion cities and caps orders per tick', () => {
  const app = fibreSetup({ owned: ['origin', 'n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7'] });
  app.enable();
  assert.equal(app.fibreOrders.length, 5);
  assert.equal(app.purchases.length, 0);
  const first = app.fibreOrders.length;
  app.tick();
  assert.ok(app.fibreOrders.length <= first + 5);
  assert.equal(app.purchases.length, 0);
  const pairs = app.context.S.links.map(l => [l.a, l.b].sort().join('|'));
  assert.equal(new Set(pairs).size, pairs.length);
});

test('existing and under-construction links count toward the two distinct land neighbours', () => {
  const app = fibreSetup({ owned: ['origin', 'n1'] });
  app.context.S.links.push({ id: 'old', a: 'n1', b: 'origin', kind: 'df', sub: false, ready: 999999 });
  app.context.S.links.push({ id: 'parallel-old', a: 'origin', b: 'n1', kind: 'df', sub: false });
  app.enable();
  assert.deepEqual(app.fibreOrders.filter(x => x.a === 'origin').map(x => x.b), ['n2']);
});

test('a site already having two land neighbours receives no extra outgoing link orders', () => {
  const app = fibreSetup({ owned: ['origin', 'n1', 'n2'] });
  app.context.S.links.push({ id: 'one', a: 'origin', b: 'n1', kind: 'df', sub: false });
  app.context.S.links.push({ id: 'two', a: 'n2', b: 'origin', kind: 'df', sub: false });
  app.enable();
  assert.equal(app.fibreOrders.filter(x => x.a === 'origin').length, 0);
});

test('existing-city scan retries missing links when money becomes available', () => {
  const owned = ['origin', 'n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7'];
  const app = fibreSetup({ cash: 50000, owned });
  app.enable();
  assert.equal(app.fibreOrders.length, 0);
  app.context.S.cash = 1e7;
  app.tick();
  assert.equal(app.fibreOrders.length, 5);
});

test('existing-city scan honours profitability, manual work and link disable', () => {
  const app = fibreSetup({ owned: ['origin'], saved: { profitableOnly: true } });
  app.context.R.revMo = 0;
  app.enable();
  assert.equal(app.fibreOrders.length, 0);
  app.context.R.revMo = 20000;
  app.context.UI.pending = { a: 'manual', b: 'work' };
  app.tick();
  assert.equal(app.fibreOrders.length, 0);
  app.context.UI.pending = null;
  app.control('auto-buy').checked = false;
  app.control('auto-links').checked = false;
  app.tick();
  assert.equal(app.fibreOrders.length, 0);
});

test('existing-city scan errors disable automation before IX or expansion spending', () => {
  const app = fibreSetup({ owned: ['origin'], ix: true });
  app.context.ACT.orderDf = () => {};
  app.enable();
  assert.equal(app.control('auto-buy').checked, false);
  assert.equal(app.purchases.length, 0);
  assert.equal(app.exchanges.length, 0);
});


test('bulk transit cancellation requires explicit confirmation and includes the count and consequence', () => {
  const app = setup({ transit: [{ id: 'one' }, { id: 'two' }] });
  let prompts = 0;
  app.context.confirm = message => {
    prompts++;
    assert.match(message, /Cancel all 2 transit connections/);
    assert.match(message, /disconnect your network/);
    return false;
  };
  app.control('cancel-transit').listeners.click();
  assert.equal(prompts, 1);
  assert.equal(app.context.S.transit.length, 2);
  assert.equal(app.renderedViews.length, 0);
  assert.match(app.control('transit-status').textContent, /dismissed/);
});

test('confirmed cancellation removes every transit, preserves other network state and refreshes once', () => {
  const app = setup({ transit: [
    { id: 'one', city: 'a', n: 3 }, { id: 'two', city: 'b' }, { id: 'three', city: 'a' },
  ] });
  app.context.S.links.push({ id: 'fibre', a: 'a', b: 'b' });
  app.context.S.ixp.a = 2;
  const view = { ...app.context.UI };
  app.context.confirm = () => true;
  app.control('cancel-transit').listeners.click();
  assert.equal(app.context.S.transit.length, 0);
  assert.equal(app.context.S.links.length, 1);
  assert.equal(app.context.S.ixp.a, 2);
  assert.equal(app.context.S.cash, 150000);
  assert.deepEqual(app.context.UI, view);
  assert.equal(app.renderedViews.length, 1);
  assert.equal(app.control('cancel-transit').disabled, true);
  assert.match(app.control('transit-status').textContent, /Cancelled all 3 transit connections/);
});

test('empty transit list disables the bulk button and never prompts', () => {
  const app = setup();
  app.context.confirm = () => { throw new Error('Unexpected prompt'); };
  assert.equal(app.control('cancel-transit').disabled, true);
  app.control('cancel-transit').listeners.click();
  assert.match(app.control('transit-status').textContent, /No transit connections/);
});

test('transit control availability tracks newly added connections and missing game support', () => {
  const app = setup();
  app.context.S.transit.push({ id: 'new' });
  app.tick();
  assert.equal(app.control('cancel-transit').disabled, false);
  delete app.context.ACT.cancelTransit;
  app.tick();
  assert.equal(app.control('cancel-transit').disabled, true);
  app.control('cancel-transit').listeners.click();
  assert.match(app.control('transit-status').textContent, /unavailable/);
  assert.equal(app.context.S.transit.length, 1);
});

test('confirmation cannot carry over to a different network or changed transit list', () => {
  for (const change of [
    app => { app.context.S = { ...app.context.S }; },
    app => { app.context.S.transit.push({ id: 'added' }); },
    app => { app.context.S.transit[0] = { id: 'replacement' }; },
  ]) {
    const app = setup({ transit: [{ id: 'one' }] });
    app.context.confirm = () => { change(app); return true; };
    app.control('cancel-transit').listeners.click();
    assert.ok(app.context.S.transit.length > 0);
    assert.equal(app.renderedViews.length, 0);
    assert.match(app.control('transit-status').textContent, /confirm again/);
  }
});

test('partial cancellation stops at a rejected action and reports the completed count', () => {
  const app = setup({ transit: [{ id: 'one' }, { id: 'two' }, { id: 'three' }] });
  const cancel = app.context.ACT.cancelTransit;
  const calls = [];
  app.context.ACT.cancelTransit = args => {
    calls.push(args.id);
    if (args.id !== 'two') cancel(args);
  };
  app.context.confirm = () => true;
  app.control('cancel-transit').listeners.click();
  assert.deepEqual(calls, ['one', 'two']);
  assert.equal(app.context.S.transit.length, 2);
  assert.equal(app.renderedViews.length, 1);
  assert.match(app.control('transit-status').textContent, /Cancelled 1 of 3/);
});

test('manual bulk cancellation works with automation off, losses and no spare cash', () => {
  const app = setup({ cash: 0, transit: [{ id: 'one' }], saved: { profitableOnly: true } });
  app.context.R.revMo = 0;
  app.context.confirm = () => true;
  assert.equal(app.control('auto-buy').checked, false);
  app.control('cancel-transit').listeners.click();
  assert.equal(app.context.S.transit.length, 0);
});


test('connection target dropdown offers 1 through 10 and defaults to 3', () => {
  const app = setup();
  assert.equal(app.control('connection-target').value, '3');
  assert.deepEqual(app.control('connection-target').children.map(c => c.value),
    Array.from({ length: 10 }, (_, i) => String(i + 1)));
});

test('connection target preferences persist with strict validation', () => {
  const app = setup({ saved: { connectionTarget: 7 } });
  assert.equal(app.control('connection-target').value, '7');
  app.control('connection-target').change('10');
  assert.equal(JSON.parse(app.storage.get('game-herder-tubes-settings')).connectionTarget, 10);
  app.control('connection-target').change('2.5');
  assert.equal(app.control('connection-target').value, '10');
  for (const value of [0, 11, -1, 1.5, '5', null]) {
    const invalid = setup({ saved: { connectionTarget: value } });
    assert.equal(invalid.control('connection-target').value, '3');
  }
});

test('new PoPs build three connections with the default target', () => {
  const app = fibreSetup({ saved: { connectionTarget: 3 } });
  app.enable();
  assert.deepEqual(app.fibreOrders.map(x => x.b), ['n1', 'n2', 'n3']);
});

test('target 1 adds only the missing connection and leaves existing links alone when lowered', () => {
  const app = fibreSetup({ saved: { connectionTarget: 1 } });
  app.enable();
  assert.deepEqual(app.fibreOrders.map(x => x.b), ['n1']);
  app.control('auto-buy').checked = false;
  const before = app.context.S.links.slice();
  app.control('connection-target').change('1');
  assert.deepEqual(app.context.S.links, before);
});

test('target 10 expands nearest shortlist and builds ten different land links', () => {
  const app = fibreSetup({ cash: 1e8, saved: { connectionTarget: 10 }, cities: [
    { id: 'origin', name: 'Origin', P: 1000, reg: 'EU', cost: 100000, distance: 0 },
    ...Array.from({ length: 12 }, (_, i) => ({ id: `n${i + 1}`, name: `Neighbour ${i + 1}`,
      P: 10, reg: 'EU', cost: 10000, distance: (i + 1) * 100 })),
  ] });
  app.enable();
  assert.equal(app.fibreOrders.length, 10);
  assert.equal(new Set(app.fibreOrders.map(x => x.b)).size, 10);
  assert.equal(app.fibreOrders.at(-1).b, 'n10');
});

test('existing PoP repair uses the changed target and still respects the five-order batch', () => {
  const app = fibreSetup({ owned: ['origin'], saved: { connectionTarget: 2 } });
  app.context.S.links.push({ id: 'one', a: 'origin', b: 'n1', kind: 'df', sub: false });
  app.context.S.links.push({ id: 'two', a: 'origin', b: 'n2', kind: 'df', sub: false });
  app.control('connection-target').change('3');
  assert.match(app.control('link-status').textContent, /need links to 3 distinct cities/);
  app.enable();
  assert.deepEqual(app.fibreOrders.filter(x => x.a === 'origin').map(x => x.b), ['n3']);
});


test('large existing-site target keeps maintenance at five orders per tick', () => {
  const app = fibreSetup({ cash: 1e8, owned: ['origin', 'n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7'],
    saved: { connectionTarget: 10 } });
  app.enable();
  assert.equal(app.fibreOrders.length, 5);
  const before = app.fibreOrders.length;
  app.tick();
  assert.ok(app.fibreOrders.length <= before + 5);
});


function enableRouters(app) {
  app.control('router-enable').checked = true;
  app.control('router-enable').listeners.change();
}

test('router dropdown includes every model including Chonk and Universe and starts disabled for purchases', () => {
  const app = setup({ routers: true, owned: ['small'] });
  assert.equal(app.control('router-enable').checked, false);
  assert.equal(app.control('router-target').children[0].children.length, app.context.RG.length);
  assert.equal(app.control('router-target').value, '2');
  const labels = app.control('router-target').children[0].children.map(x => x.textContent).join(' ');
  assert.match(labels, /Chonk 800/);
  assert.match(labels, /Router at the End of the Universe/);
  app.tick();
  assert.equal(app.routerUpgrades.length, 0);
});

test('router checkbox independently upgrades one PoP per tick with the main automation off', () => {
  const app = setup({ routers: true, cash: 1e7, owned: ['small', 'zulu', 'alpha'] });
  enableRouters(app);
  assert.equal(app.routerUpgrades.length, 0);
  app.tick();
  assert.equal(app.routerUpgrades.length, 1);
  app.tick();
  assert.equal(app.routerUpgrades.length, 2);
  app.tick();
  assert.equal(app.routerUpgrades.length, 3);
  app.tick();
  assert.equal(app.routerUpgrades.length, 3);
  assert.equal(app.control('auto-buy').checked, false);
});

test('router upgrades preserve view and quote the entire multi-router PoP with trade-in', () => {
  const app = setup({ routers: true, cash: 293000, owned: ['small'] });
  Object.assign(app.context.S.pops.small, { rgen: 1, routers: 3 }); // 3 * 90k - 3 * 30k * 0.3 = 243k.
  const original = { ...app.context.UI };
  enableRouters(app);
  app.tick();
  assert.equal(app.context.S.cash, 50000);
  assert.equal(app.context.S.pops.small.routers, 3);
  assert.equal(app.context.S.pops.small.rgen, 2);
  assert.deepEqual(app.context.UI, original);
  assert.equal(app.renderedViews.length, 1);
});

test('router upgrade waits for reserve and positive profit and retries later', () => {
  const app = setup({ routers: true, cash: 139999, owned: ['small'], saved: { profitableOnly: true } });
  enableRouters(app);
  app.tick();
  assert.equal(app.routerUpgrades.length, 0);
  app.context.S.cash++;
  app.context.R.revMo = 0;
  app.tick();
  assert.equal(app.routerUpgrades.length, 0);
  app.context.R.revMo = 20000;
  app.tick();
  assert.equal(app.routerUpgrades.length, 1);
  assert.equal(app.context.S.cash, 50000);
});

test('router selection supports same-port-class Universe upgrade and skips stronger current routers', () => {
  const app = setup({ routers: true, cash: 1e8, owned: ['small', 'zulu', 'alpha'] });
  app.context.S.pops.small.rgen = 4;
  app.context.S.pops.zulu.rgen = 5;
  app.context.S.pops.alpha.rgen = 6;
  app.control('router-target').change('5');
  enableRouters(app);
  app.tick();
  app.tick();
  assert.deepEqual(app.routerUpgrades, [{ city: 'alpha', g: 5 }, { city: 'small', g: 5 }]);
  app.control('router-target').change('2');
  app.tick();
  assert.equal(app.routerUpgrades.length, 2);
});

test('later-unlocked lower capacity variants never replace a more capable current router', () => {
  const app = setup({ routers: true, cash: 1e8, owned: ['small'] });
  app.context.S.pops.small.rgen = 4;
  app.control('router-target').change('6');
  enableRouters(app);
  app.tick();
  assert.equal(app.routerUpgrades.length, 0);
});

test('locked targets wait without buying intermediate models', () => {
  const app = setup({ routers: true, cash: 1e8, owned: ['small'] });
  app.control('router-target').change('5');
  app.context.routerLevel = 3;
  enableRouters(app);
  app.tick();
  assert.equal(app.routerUpgrades.length, 0);
  assert.match(app.control('router-status').textContent, /unlock/);
  app.context.routerLevel = 13;
  app.tick();
  assert.deepEqual(app.routerUpgrades, [{ city: 'small', g: 5 }]);
});

test('incompatible and cooldown sites are skipped and revisited', () => {
  const app = setup({ routers: true, cash: 1e8, owned: ['small', 'zulu', 'alpha'] });
  app.context.S.pops.small.incompatible = true;
  app.context.S.pops.zulu.rupDay = app.context.S.day;
  enableRouters(app);
  app.tick();
  assert.deepEqual(app.routerUpgrades, [{ city: 'alpha', g: 2 }]);
  app.context.S.day++;
  app.tick();
  assert.equal(app.context.S.pops.zulu.rgen, 2);
  app.context.S.pops.small.incompatible = false;
  app.tick();
  assert.equal(app.context.S.pops.small.rgen, 2);
});

test('target preference persists but enabling purchases never persists', () => {
  const app = setup({ routers: true, saved: { routerTarget: 5, routerEnabled: true } });
  assert.equal(app.control('router-target').value, '5');
  assert.equal(app.control('router-enable').checked, false);
  app.control('router-target').change('2');
  assert.equal(JSON.parse(app.storage.get('game-herder-tubes-settings')).routerTarget, 2);
  app.control('router-target').change('999');
  assert.equal(app.control('router-target').value, '2');
  const invalid = setup({ routers: true, saved: { routerTarget: 999 } });
  assert.equal(invalid.control('router-target').value, '2');
});

test('router purchases pause during manual work and disable on a changed network', () => {
  const app = setup({ routers: true, cash: 1e8, owned: ['small'] });
  enableRouters(app);
  app.context.UI.pending = { a: 'manual', b: 'build' };
  app.tick();
  assert.equal(app.routerUpgrades.length, 0);
  app.context.UI.pending = null;
  app.context.S = { ...app.context.S };
  app.tick();
  assert.equal(app.routerUpgrades.length, 0);
  assert.equal(app.control('router-enable').checked, false);
});

test('router purchase failure stops that checkbox without further attempts', () => {
  const app = setup({ routers: true, cash: 1e8, owned: ['small', 'zulu'] });
  app.context.ACT.upRouter = () => {};
  enableRouters(app);
  app.tick();
  assert.equal(app.control('router-enable').checked, false);
  assert.match(app.control('router-status').textContent, /stopped/);
  app.tick();
  assert.equal(app.context.S.pops.zulu.rgen, undefined);
});


test('built-in profit rule also applies to routers even when a saved opt-out exists', () => {
  const app = setup({ routers: true, cash: 1e8, owned: ['small'], saved: { profitableOnly: false } });
  app.context.R.revMo = 0;
  enableRouters(app);
  app.tick();
  assert.equal(app.routerUpgrades.length, 0);
  app.context.R.revMo = 20000;
  app.tick();
  assert.equal(app.routerUpgrades.length, 1);
});

test('built-in profit rule blocks IX maintenance despite a saved opt-out', () => {
  const app = ixSetup({ saved: { profitableOnly: false } });
  app.context.R.revMo = 0;
  app.enable();
  app.tick();
  assert.equal(app.ixPorts.length, 0);
  app.context.R.revMo = 20000;
  app.tick();
  assert.equal(app.ixPorts.length, 1);
});


test('link status explicitly says when automation is off and when the target is met', () => {
  const app = fibreSetup({ cash: 50000, owned: ['origin', 'n1'], saved: { connectionTarget: 1 } });
  assert.match(app.control('link-status').textContent, /Link buying is off/);
  app.context.S.links.push({ id: 'one', a: 'origin', b: 'n1', kind: 'df', sub: false });
  app.enable();
  assert.match(app.control('link-status').textContent, /Target met; no link orders needed/);
  assert.equal(app.fibreOrders.length, 0);
});

test('link scan reports distinct existing, sea, forbidden and cash blockers with a required balance', () => {
  const app = fibreSetup({ cash: 50000, saved: { linkBeforeExpansion: false }, owned: ['origin', 'n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7'] });
  app.context.CITIES[1].sea = true;
  app.context.CITIES[2].blocked = true;
  app.context.S.links.push({ id: 'wave', a: 'origin', b: 'n3', kind: 'wave' });
  app.enable();
  const message = app.control('link-status').textContent;
  assert.match(message, /checked \d+\/8/);
  assert.match(message, /already-linked pairs/);
  assert.match(message, /sea routes/);
  // Forbidden peers may fall outside the shortlist once useful owned routes rank first.
  assert.equal(app.fibreOrders.some(link => link.b === 'n2'), false);
  assert.match(message, /waiting for cash/);
  assert.match(message, /Cheapest waiting route:.*price \$[\d,]+; available to spend \$0/);
  assert.equal(app.fibreOrders.length, 0);
});

test('last successful link order remains visible after a later idle scan', () => {
  const app = fibreSetup({ cash: 328000 });
  app.enable();
  const last = app.control('last-link').textContent;
  assert.match(last, /Last link order: ORIGIN.*Neighbour 1/);
  assert.match(last, /\$178,000/);
  assert.match(last, /Optical channels still need to be installed/);
  app.tick();
  assert.equal(app.control('last-link').textContent, last);
});

test('profit readout explains loss and unavailable financial data without changing the rule', () => {
  const app = setup();
  app.context.R.revMo = 5000;
  app.tick();
  assert.match(app.control('profit-status').textContent, /-\$5,000/);
  assert.match(app.control('profit-status').textContent, /paused until positive/);
  delete app.context.R;
  app.tick();
  assert.match(app.control('profit-status').textContent, /unavailable.*paused/);
});

test('successful link pass does not claim that all candidates were blocked', () => {
  const app = fibreSetup();
  app.enable();
  assert.match(app.control('last-link').textContent, /Last link order/);
  assert.doesNotMatch(app.control('link-status').textContent, /No eligible new routes/);
});


function enableBroadband(app, mode = 'direct') {
  app.control('broadband-access').change(mode);
  app.control('broadband-enable').checked = true;
  app.control('broadband-enable').listeners.change();
}

test('broadband dropdown offers direct/indirect/yolo and starts off with direct selected', () => {
  const app = setup({ broadband: true, owned: ['small'], transit: [{ city: 'small' }] });
  assert.equal(app.control('broadband-enable').checked, false);
  assert.equal(app.control('broadband-access').value, 'direct');
  assert.deepEqual(app.control('broadband-access').children.map(c => c.value), ['direct', 'indirect', 'yolo']);
  app.tick();
  assert.equal(app.broadbandLaunches.length, 0);
});

test('direct broadband only launches owned sites with local transit and no existing broadband', () => {
  const app = setup({ broadband: true, cash: 1e6, owned: ['small', 'zulu'],
    transit: [{ city: 'small' }, { city: 'alpha' }] });
  enableBroadband(app);
  assert.equal(app.broadbandLaunches.length, 0);
  app.tick();
  assert.deepEqual(app.broadbandLaunches, ['small']);
  app.tick();
  assert.deepEqual(app.broadbandLaunches, ['small']);
  assert.equal(Object.hasOwn(app.context.S.pops, 'alpha'), false);
});

test('indirect broadband discovers multi-hop transit paths ignoring temporary site and link outages', () => {
  const app = setup({ broadband: true, cash: 1e6, owned: ['small', 'zulu', 'alpha'],
    transit: [{ city: 'alpha', down: 9999 }] });
  for (const pop of Object.values(app.context.S.pops)) pop.down = 9999;
  app.context.S.links.push({ id: 'one', a: 'small', b: 'zulu', kind: 'wave', tier: 0, cut: 9999 });
  app.context.S.links.push({ id: 'two', a: 'alpha', b: 'zulu', kind: 'df', ch: ['lit'], ready: 10,
    cut: 9999, eqDown: 9999, chFail: { until: 9999 } });
  enableBroadband(app, 'indirect');
  app.tick();
  assert.deepEqual(app.broadbandLaunches, ['alpha','small','zulu']);
  app.tick(); app.tick();
  assert.deepEqual(new Set(app.broadbandLaunches), new Set(['small', 'zulu', 'alpha']));
});

test('direct mode does not accept indirect access but indirect includes local transit', () => {
  const app = setup({ broadband: true, cash: 1e6, owned: ['small', 'alpha'], transit: [{ city: 'alpha' }] });
  app.context.S.links.push({ id: 'one', a: 'small', b: 'alpha', kind: 'vxc', vt: 0 });
  enableBroadband(app, 'direct');
  app.tick();
  assert.deepEqual(app.broadbandLaunches, ['alpha']);
  app.control('broadband-access').change('indirect');
  app.tick();
  assert.deepEqual(app.broadbandLaunches, ['alpha', 'small']);
});

test('unfinished, unlit, out-of-reach or fully reserved fibre does not provide indirect transit', () => {
  for (const spec of [
    { ch: ['lit'], ready: 101 }, { ch: [], ready: 10 }, { ch: ['too-short'], ready: 10 },
    { ch: ['lit'], ready: 10, reserved: 400 },
  ]) {
    const app = setup({ broadband: true, cash: 1e6, owned: ['small', 'alpha'], transit: [{ city: 'alpha' }] });
    app.context.S.pops.alpha.bb = { d: 8 };
    app.context.S.links.push({ id: 'df', a: 'small', b: 'alpha', kind: 'df', ...spec });
    enableBroadband(app, 'indirect');
    app.tick();
    assert.equal(app.broadbandLaunches.length, 0);
  }
});

test('yolo broadband launches without transit or links while IX/PNI alone do not satisfy transit modes', () => {
  const app = setup({ broadband: true, cash: 1e6, owned: ['small'] });
  app.context.S.pni = [{ city: 'small' }];
  app.context.S.ixp.small = 2;
  enableBroadband(app, 'indirect');
  app.tick();
  assert.equal(app.broadbandLaunches.length, 0);
  app.control('broadband-access').change('yolo');
  app.tick();
  assert.deepEqual(app.broadbandLaunches, ['small']);
});

test('broadband requires positive profit and the full launch cost even in YOLO mode', () => {
  const app = setup({ broadband: true, cash: 15399, owned: ['small'] }); // Full native launch price is 15,400.
  enableBroadband(app, 'yolo');
  app.tick();
  assert.equal(app.broadbandLaunches.length, 0);
  app.context.S.cash++;
  app.context.R.revMo = 0;
  app.tick();
  assert.equal(app.broadbandLaunches.length, 0);
  app.context.R.revMo = 20000;
  app.tick();
  assert.deepEqual(app.broadbandLaunches, ['small']);
  assert.equal(app.context.S.cash, 0);
});

test('broadband preference persists while auto-enable never resumes from storage', () => {
  const app = setup({ broadband: true, saved: { broadbandAccess: 'indirect', broadbandEnabled: true } });
  assert.equal(app.control('broadband-access').value, 'indirect');
  assert.equal(app.control('broadband-enable').checked, false);
  app.control('broadband-access').change('yolo');
  assert.equal(JSON.parse(app.storage.get('game-herder-tubes-settings')).broadbandAccess, 'yolo');
  app.control('broadband-access').change('invalid');
  assert.equal(app.control('broadband-access').value, 'yolo');
  const invalid = setup({ broadband: true, saved: { broadbandAccess: 'invalid' } });
  assert.equal(invalid.control('broadband-access').value, 'direct');
});

test('broadband preserves selection and scans only sites without broadband', () => {
  const app = setup({ broadband: true, cash: 1e6, owned: ['small', 'alpha'], transit: [{ city: 'small' }, { city: 'alpha' }] });
  app.context.S.pops.small.bb = { d: 123 };
  const view = { ...app.context.UI };
  enableBroadband(app);
  app.tick();
  assert.deepEqual(app.broadbandLaunches, ['alpha']);
  assert.equal(app.context.S.pops.small.bb.d, 123);
  assert.deepEqual(app.context.UI, view);
  app.tick();
  assert.equal(app.broadbandLaunches.length, 1);
  assert.match(app.control('broadband-status').textContent, /All owned PoPs/);
});

test('broadband pauses for manual work, unsupported modes, and disarms on changed saves', () => {
  const app = setup({ broadband: true, cash: 1e6, owned: ['small'] });
  enableBroadband(app, 'yolo');
  app.context.UI.pending = { a: 'manual', b: 'build' };
  app.tick();
  assert.equal(app.broadbandLaunches.length, 0);
  app.context.UI.pending = null;
  app.context.hyper = () => true;
  app.tick();
  assert.equal(app.broadbandLaunches.length, 0);
  app.context.hyper = () => false;
  app.context.S = { ...app.context.S };
  app.tick();
  assert.equal(app.broadbandLaunches.length, 0);
  assert.equal(app.control('broadband-enable').checked, false);
});

test('broadband failure disables its checkbox and does not retry', () => {
  const app = setup({ broadband: true, cash: 1e6, owned: ['small'] });
  app.context.ACT.launchBB = () => {};
  enableBroadband(app, 'yolo');
  app.tick();
  assert.equal(app.control('broadband-enable').checked, false);
  assert.match(app.control('broadband-status').textContent, /stopped/);
  app.tick();
  assert.equal(app.broadbandLaunches.length, 0);
});


test('broadband ignores reserve when positive cash and profit cover the launch', () => {
  const app = setup({ broadband: true, cash: 2950000, owned: ['small'],
    saved: { reserve: 5000000 }, transit: [{ city: 'small' }] });
  enableBroadband(app);
  app.tick();
  assert.deepEqual(app.broadbandLaunches, ['small']);
  assert.equal(app.context.S.cash, 2934600);
  assert.equal(app.control('broadband-enable').checked, true);
});

test('broadband cash wait reports only launch cost rather than adding the reserve', () => {
  const app = setup({ broadband: true, cash: 10000, owned: ['small'],
    saved: { reserve: 5000000 }, transit: [{ city: 'small' }] });
  enableBroadband(app);
  app.tick();
  const message = app.control('broadband-status').textContent;
  assert.match(message, /costs \$15,400/);
  assert.match(message, /cash reserve does not apply/);
  assert.match(message, /Need \$15,400 total cash; have \$10,000 \(\$5,400 short\)/);
  assert.equal(app.broadbandLaunches.length, 0);
});

test('broadband wait distinguishes losses from missing quotes', () => {
  const app = setup({ broadband: true, cash: 1e8, owned: ['small'] });
  enableBroadband(app, 'yolo');
  app.context.R.revMo = 0;
  app.tick();
  assert.match(app.control('broadband-status').textContent, /Monthly profit must be positive/);
  assert.doesNotMatch(app.control('broadband-status').textContent, /short\)/);
  app.context.R.revMo = 20000;
  app.context.bbCost = () => NaN;
  app.tick();
  assert.match(app.control('broadband-status').textContent, /1 launch quotes unavailable/);
  assert.doesNotMatch(app.control('broadband-status').textContent, /Monthly profit must be positive/);
});


test('broadband requires cash strictly above zero even for a zero-cost quote', () => {
  for (const cash of [0, -1]) {
    const app = setup({ broadband: true, cash, owned: ['small'] });
    app.context.bbCost = () => 0;
    enableBroadband(app, 'yolo');
    app.tick();
    assert.equal(app.broadbandLaunches.length, 0);
    assert.match(app.control('broadband-status').textContent, /above \$0/);
  }
});

test('other automated purchases continue preserving the reserve', () => {
  const app = setup({ cash: 1e6, saved: { reserve: 5000000 } });
  app.enable();
  assert.equal(app.purchases.length, 0);
});


test('new local IX port enables route server and eligible peers without buying PNIs', () => {
  const app = ixSetup({ peering: true });
  app.enable();
  assert.equal(app.context.S.rs.site, true);
  assert.equal(app.context.S.peers['selective@site'], true);
  assert.equal(app.context.S.peers['blocked@site'], undefined);
  assert.equal(app.context.S.peers['tier1@site'], undefined);
  assert.equal(app.context.S.peers['paid@site'], undefined);
  assert.deepEqual([...app.context.ixSessions('site')], ['open', 'selective']);
  assert.equal(app.context.S.cash, 996000); // Only the 400G port costs money.
  assert.match(app.control('ix-peering').textContent, /route server enabled; 2 sessions/);
});

test('existing highest-speed local IX gets peering configured without another port purchase', () => {
  const app = ixSetup({ peering: true });
  app.context.S.ixp.site = 3;
  app.enable();
  assert.equal(app.ixPorts.length, 0);
  assert.deepEqual(app.routeServerCalls, ['site']);
  assert.deepEqual(app.peerAllCalls, ['site']);
  assert.equal(app.context.S.cash, 1000000);
});

test('repeated scans never toggle an enabled route server off or re-request established peers', () => {
  const app = ixSetup({ peering: true });
  app.context.S.ixp.site = 2;
  app.enable();
  app.tick(); app.tick();
  assert.deepEqual(app.routeServerCalls, ['site']);
  assert.deepEqual(app.peerAllCalls, ['site']);
  assert.equal(app.context.S.rs.site, true);
});

test('free peering works on existing low-speed port even when the reserve prevents upgrading it', () => {
  const app = ixSetup({ peering: true, cash: 1000, saved: { reserve: 5000000 } });
  app.context.S.ixp.site = 0;
  app.enable();
  assert.equal(app.context.S.ixp.site, 0);
  assert.equal(app.context.S.rs.site, true);
  assert.equal(app.context.S.peers['selective@site'], true);
  assert.equal(app.context.S.cash, 1000);
});

test('peering honours master checkbox, profit guard, main local IX scope and owned-IX exemption', () => {
  const app = ixSetup({ peering: true });
  app.context.S.ixp.site = 2;
  app.tick();
  assert.equal(app.routeServerCalls.length, 0);
  app.context.R.revMo = 0;
  app.enable(); app.tick();
  assert.equal(app.routeServerCalls.length, 0);
  app.context.R.revMo = 20000;
  app.context.S.myIx.site = {};
  app.tick();
  assert.equal(app.routeServerCalls.length, 0);
  delete app.context.S.myIx.site;
  delete app.context.S.ixp.site;
  app.context.S.ixp['site~extra'] = 3;
  app.context.S.cash = 0;
  app.tick();
  assert.equal(app.routeServerCalls.length, 0);
});

test('selective peers are retried when their eligibility changes', () => {
  const app = ixSetup({ peering: true });
  app.context.S.ixp.site = 2;
  app.context.eligibleSelective = false;
  app.enable();
  assert.equal(app.context.S.peers['selective@site'], undefined);
  assert.equal(app.peerAllCalls.length, 0);
  app.context.eligibleSelective = true;
  app.tick();
  assert.deepEqual(app.peerAllCalls, ['site']);
  assert.equal(app.context.S.peers['selective@site'], true);
});

test('route-server and peer batch preserve the selected view and refresh once', () => {
  const app = ixSetup({ peering: true });
  app.context.S.ixp.site = 2;
  const original = { ...app.context.UI };
  app.enable();
  assert.deepEqual(app.context.UI, original);
  assert.equal(app.renderedViews.length, 1);
});

test('failed route-server activation stops IX automation instead of silently leaving an empty port', () => {
  const app = ixSetup({ peering: true });
  app.context.S.ixp.site = 2;
  app.context.ACT.rs = () => {};
  app.enable();
  assert.equal(app.control('auto-buy').checked, false);
  assert.match(app.control('ix-status').textContent, /peering setup failed/);
});


test('peering rechecks profit after a new IX port is purchased', () => {
  const app = ixSetup({ peering: true });
  const buy = app.context.ACT.buyIx;
  app.context.ACT.buyIx = args => { buy(args); app.context.R.revMo = 0; };
  app.enable();
  assert.equal(app.ixPorts.length, 1);
  assert.equal(app.routeServerCalls.length, 0);
  app.context.R.revMo = 20000;
  app.tick();
  assert.deepEqual(app.routeServerCalls, ['site']);
});


function opticalSetup({ link = {}, load = 0, ...options } = {}) {
  const app = setup({ optics: true, cash: 1e8, owned: ['small','alpha'], ...options });
  const fibre = { id: 'df', a: 'small', b: 'alpha', kind: 'df', sys: 'roadm', km: 100,
    ready: 0, regen: 0, ch: [], ...link };
  app.context.S.links.push(fibre);
  if (load !== null) app.context.R.load.df = load;
  return { ...app, fibre };
}
function enableOptics(app) {
  app.control('optics-enable').checked = true;
  app.control('optics-enable').listeners.change();
}

test('optics monitor starts off and excludes leased waves and fabric circuits', () => {
  const app = opticalSetup();
  app.tick();
  assert.equal(app.opticalActions.length, 0);
  app.context.S.links = [{ ...app.fibre, kind: 'wave' }, { ...app.fibre, id:'vxc', kind:'vxc' }];
  enableOptics(app); app.tick();
  assert.equal(app.opticalActions.length, 0);
  assert.match(app.control('optics-status').textContent, /No dark-fibre links/);
});

test('unlit completed owned or leased dark fibre gets the fastest compatible optic', () => {
  for (const own of [true,false]) {
    const app = opticalSetup({ link: { own } });
    enableOptics(app); app.tick();
    assert.deepEqual(app.fibre.ch, ['ultra']);
    assert.match(app.control('optics-activity').textContent, /3.2T/);
  }
});

test('terrestrial regeneration grows only to the count required for full fastest speed', () => {
  const app = opticalSetup({ link: { km: 12000 } });
  enableOptics(app);
  app.tick();
  assert.deepEqual(app.fibre.ch, ['ultra']);
  assert.equal(app.fibre.regen, 0);
  assert.equal(app.context.optG('ultra', app.fibre), 400);
  for (let i = 0; i < 7; i++) app.tick();
  assert.equal(app.fibre.regen, 7);
  app.tick();
  assert.equal(app.fibre.regen, 7);
  assert.equal(app.context.optG('ultra', app.fibre), 3200);
});

test('subsea fibre uses attainable optics without attempting unsupported regeneration', () => {
  const app = opticalSetup({ link: { sub: true, km: 6000 } });
  enableOptics(app); app.tick();
  assert.equal(app.fibre.regen, 0);
  assert.deepEqual(app.fibre.ch, ['ultra']);
  assert.equal(app.opticalActions.some(x => x.regen), false);
});

test('slow optics are removed first when a fast optic can safely carry the traffic', () => {
  const app = opticalSetup({ link: { ch: ['slow','ultra','ultra'] }, load: 1000 });
  enableOptics(app); app.tick();
  assert.deepEqual(app.opticalActions[0], { remove:'slow', id:'df' });
  assert.equal(app.context.S.spares.slow, 1);
});

test('migration returns removable slow optics before spending, then consolidates onto a single fast optic', () => {
  const app = opticalSetup({ link: { ch: ['slow','slow'] }, load: 200 });
  enableOptics(app); app.tick(); app.tick(); app.tick();
  assert.deepEqual(app.opticalActions, [{remove:'slow',id:'df'}, {add:'ultra',id:'df'}, {remove:'slow',id:'df'}]);
  assert.deepEqual(app.fibre.ch, ['ultra']);
});

test('loaded slow optics stay until a faster replacement is installed', () => {
  const app = opticalSetup({ link: { ch: ['slow','slow'] }, load: 500 });
  enableOptics(app); app.tick();
  assert.deepEqual(app.opticalActions[0], { add:'ultra', id:'df' });
  app.tick(); app.tick();
  assert.deepEqual(app.fibre.ch, ['ultra']);
});

test('capacity grows only above 65% and does not oscillate back below 50%', () => {
  const boundary = opticalSetup({ link: { ch: ['ultra'] }, load: 2080 });
  enableOptics(boundary); boundary.tick();
  assert.equal(boundary.opticalActions.length, 0);
  const app = opticalSetup({ link: { ch: ['ultra'] }, load: 2081 });
  enableOptics(app); app.tick(); app.tick(); app.tick();
  assert.deepEqual(app.fibre.ch, ['ultra','ultra']);
  assert.deepEqual(app.opticalActions, [{add:'ultra',id:'df'}]);
});

test('under-50% pruning stops before the remaining optics would exceed 65% utilisation', () => {
  const app = opticalSetup({ link: { ch: ['ultra','ultra','ultra','ultra'] }, load: 4000 });
  enableOptics(app); app.tick(); app.tick(); app.tick();
  assert.equal(app.fibre.ch.length, 2);
  assert.equal(app.opticalActions.length, 2);
  const idle = opticalSetup({ link: { ch: ['ultra'] }, load: 0 });
  enableOptics(idle); idle.tick();
  assert.equal(idle.fibre.ch.length, 1);
});

test('native wholesale commitments and missing load measurements prevent unsafe pruning', () => {
  const wholesale = opticalSetup({ link: { ch: ['ultra','ultra'], reserved: 4800 }, load: 500 });
  enableOptics(wholesale); wholesale.tick();
  assert.equal(wholesale.opticalActions.length, 0);
  const unmeasured = opticalSetup({ link: { ch: ['ultra','ultra'] }, load: null });
  enableOptics(unmeasured); unmeasured.tick();
  assert.equal(unmeasured.opticalActions.length, 0);
});

test('outages and construction never trigger optical resize decisions', () => {
  for (const condition of [{ cut: 200 }, { eqDown: 200 }, { deg: 200 }, { loss: { until:200 } },
    { chFail: { until:200 } }, { borderBlocked: true }, { ready: 200 }]) {
    const app = opticalSetup({ link: { ch: ['slow','ultra'], ...condition } });
    enableOptics(app); app.tick();
    assert.equal(app.opticalActions.length, 0);
  }
});

test('router and line-system limits constrain fastest optics and full channel slots do not interrupt service', () => {
  const router = opticalSetup();
  router.context.S.pops.small.routerClass = 2;
  enableOptics(router); router.tick();
  assert.deepEqual(router.fibre.ch, ['fast']);
  assert.match(router.control('optics-status').textContent,/lit previously dark fibre/);
  const lite = opticalSetup({ link: { sys: 'lite' } });
  enableOptics(lite); lite.tick();
  assert.deepEqual(lite.fibre.ch, ['mid']);
  assert.match(lite.control('optics-status').textContent,/lit previously dark fibre/);
  const full = opticalSetup({ link: { ch: ['slow','slow'], maxChannels: 2 }, load: 500 });
  enableOptics(full); full.tick();
  assert.equal(full.opticalActions.length, 0);
  assert.deepEqual(full.fibre.ch, ['slow','slow']);
});

test('regen quote includes all installed channel hardware and preserves the reserve', () => {
  const app = opticalSetup({ cash: 209999, link: { ch: ['ultra','ultra'], km:6000 }, load:1000 });
  enableOptics(app); app.tick();
  assert.equal(app.opticalActions.length, 0);
  app.context.S.cash++;
  app.tick();
  assert.equal(app.fibre.regen, 1);
  assert.equal(app.context.S.cash, 50000);
});

test('optical additions reuse spares and cannot exceed endpoint router port capacity', () => {
  const spare = opticalSetup({ cash: 50000 });
  spare.context.S.spares.ultra = 1;
  enableOptics(spare); spare.tick();
  assert.deepEqual(spare.fibre.ch, ['ultra']);
  assert.equal(spare.context.S.cash, 50000);
  assert.equal(spare.context.S.spares.ultra, 0);
  const ports = opticalSetup();
  ports.context.S.pops.small.usedPorts = 64;
  enableOptics(ports); ports.tick();
  assert.equal(ports.opticalActions.length, 0);
});

test('optics monitor respects profit, manual work, game changes and failed native actions', () => {
  const app = opticalSetup();
  enableOptics(app);
  app.context.R.revMo = 0; app.tick();
  assert.equal(app.opticalActions.length, 0);
  app.context.R.revMo = 20000;
  app.context.UI.pending = { a:'manual', b:'build' }; app.tick();
  assert.equal(app.opticalActions.length, 0);
  app.context.UI.pending = null;
  app.context.S = { ...app.context.S }; app.tick();
  assert.equal(app.control('optics-enable').checked, false);
  const failure = opticalSetup();
  failure.context.ACT.addCh = () => {};
  enableOptics(failure); failure.tick();
  assert.equal(failure.control('optics-enable').checked, true);
  assert.match(failure.control('optics-status').textContent, /Retrying this link/);
  assert.match(failure.control('optics-issue').textContent, /SMALL ↔ ALPHA.*expected 1.*observed/);
});


test('optics monitor waits for current routing results and site-level outages', () => {
  const app = opticalSetup({ link: { ch: ['slow','ultra'] }, load:0 });
  enableOptics(app);
  app.context.RW = { job:{ off:false } };
  app.tick();
  assert.equal(app.opticalActions.length, 0);
  assert.match(app.control('optics-status').textContent, /routing calculation/);
  app.context.RW.job = null;
  app.context.siteDown = () => true;
  app.tick();
  assert.equal(app.opticalActions.length, 0);
});

test('busy routing queues one scan and lights dark fibre immediately at native completion', () => {
  const app=opticalSetup();
  const callbacks=[];
  app.context.RW={job:{}};
  app.context.rwRouteOff=callback=>{callbacks.push(callback);return true;};
  enableOptics(app);
  for(let i=0;i<5;i++)app.tick();
  assert.equal(callbacks.length,1);
  assert.equal(app.opticalActions.length,0);
  assert.match(app.control('optics-status').textContent,/scan queued/);
  app.context.RW.job=null;
  callbacks.shift()();
  assert.deepEqual(app.fibre.ch,['ultra']);
  assert.equal(app.control('optics-enable').checked,true);
});

test('queued routing scans respect disabling optics or loading another save', () => {
  for(const change of ['disable','load']) {
    const app=opticalSetup();let complete;
    app.context.RW={job:{}};
    app.context.rwRouteOff=callback=>{complete=callback;return true;};
    enableOptics(app);app.tick();
    if(change==='disable')app.control('optics-enable').checked=false;
    else app.context.S={...app.context.S};
    app.context.RW.job=null;complete();
    assert.equal(app.opticalActions.length,0);
  }
});

test('exactly 50% does not prune and unreachable full-speed optics use the best attainable rate', () => {
  const boundary = opticalSetup({ link:{ ch:['ultra','ultra'] },load:3200 });
  enableOptics(boundary); boundary.tick();
  assert.equal(boundary.opticalActions.length, 0);
  const long = opticalSetup({link:{km:30000}});
  enableOptics(long);
  for (let i=0;i<9;i++) long.tick();
  assert.equal(long.fibre.regen, 8);
  assert.deepEqual(long.fibre.ch, ['ultra']);
  assert.equal(long.context.optG('ultra',long.fibre), 1600);
});

function opticalExpansion(app) {
  const c = app.context;
  c.DF_SYS = { lite: { max:16,lvl:2 },roadm: { max:64,lvl:3 },cl: { max:128,lvl:6 } };
  c.isRdm = sys => sys === 'roadm' || sys === 'cl';
  c.sysNext = link => link.sys === 'lite' ? 'roadm' : link.sys === 'roadm' ? 'cl' : null;
  c.sysUpCost = link => link.sys === 'lite' ? 60000 : 140000 * (link.own ? Math.max(1,link.pairs|0) : 1);
  c.chMax = link => c.DF_SYS[link.sys].max * (link.own && c.isRdm(link.sys) ? Math.max(1,link.pairs|0) : 1);
  c.soldSlots = link => link.sold || 0;
  c.pairsMax = () => 4;
  c.pairCost = () => 156000;
  const why = c.chWhy;
  c.chWhy = (link,optic) => why(link,optic) || (link.ch.length + c.soldSlots(link) >= c.chMax(link) ? 'full' : null);
  c.ACT.upSys = ({id}) => {
    const link = c.S.links.find(link => link.id === id);
    c.S.cash -= c.sysUpCost(link);
    link.sys = c.sysNext(link);
    link.eqDown = c.S.day + 1;
    app.opticalActions.push({system:link.sys});
  };
  c.ACT.addPair = ({id}) => {
    const link = c.S.links.find(link => link.id === id);
    assert.equal(link.own,true);
    assert.ok(link.ch.length+c.soldSlots(link) >= c.chMax(link));
    c.S.cash -= c.pairCost(link);
    link.pairs = Math.max(1,link.pairs|0)+1;
    app.opticalActions.push({pairs:link.pairs});
  };
}

test('booked line-system maintenance is successful and is not purchased again while pending', () => {
  const app=opticalSetup({link:{sys:'lite',ch:['slow']}});opticalExpansion(app);
  let bookings=0;
  app.context.ACT.upSys=()=>{
    bookings++;
    app.context.S.cash-=app.context.sysUpCost(app.fibre);
    app.fibre.mnt={p:0,y:app.context.sysNext(app.fibre),day:app.context.S.day+7};
  };
  enableOptics(app);app.tick();
  assert.equal(app.control('optics-enable').checked,true);
  assert.equal(app.control('optics-issue').textContent,'');
  app.tick();app.tick();
  assert.equal(bookings,1);
  assert.match(app.control('optics-status').textContent,/maintenance booked/);
  app.fibre.sys=app.fibre.mnt.y;delete app.fibre.mnt;
  app.tick();assert.deepEqual(app.fibre.ch,['slow','ultra']);
});

test('failed links back off, other dark fibres continue, and the failure remains visible after recovery', () => {
  const app=opticalSetup();let now=0,attempts=0;
  app.context.Date=class extends Date {static now(){return now;}};
  const second={...app.fibre,id:'second',ch:[]};app.context.S.links.push(second);
  const add=app.context.ACT.addCh;
  app.context.ACT.addCh=args=>{if(args.id===app.fibre.id){attempts++;if(attempts===1)return;}add(args);};
  enableOptics(app);app.tick();
  assert.deepEqual(second.ch,['ultra']);
  assert.deepEqual(app.fibre.ch,[]);
  app.tick();assert.equal(attempts,1);
  now=30001;app.tick();assert.equal(attempts,2);
  assert.deepEqual(app.fibre.ch,['ultra']);
  assert.match(app.control('optics-issue').textContent,/SMALL ↔ ALPHA.*expected.*observed/);
  assert.equal(app.control('optics-enable').checked,true);
});

test('minimum link priority defaults on, persists off, and repairs isolated owned PoPs first', () => {
  const app = fibreSetup({ owned:['origin','n1','n2'],saved:{connectionTarget:3} });
  assert.equal(app.control('link-before-expansion').value,'on');
  app.enable();
  assert.equal(app.purchases.length,0);
  assert.equal(app.fibreOrders.length,2);
  assert.ok(app.fibreOrders.every(link => ['origin','n1','n2'].includes(link.a) && ['origin','n1','n2'].includes(link.b)));
  app.control('link-before-expansion').change('off');
  assert.equal(JSON.parse(app.storage.get('game-herder-tubes-settings')).linkBeforeExpansion,false);
  const restored = fibreSetup({ saved:{linkBeforeExpansion:false} });
  assert.equal(restored.control('link-before-expansion').value,'off');
});

test('minimum connectivity holds expansion while cash is insufficient and can be bypassed', () => {
  const app = fibreSetup({cash:50000,owned:['origin','n1']});
  app.enable();
  assert.match(app.control('link-status').textContent,/Link existing PoPs before expansion/);
  assert.equal(app.purchases.length,0);
  app.control('link-before-expansion').change('off');
  app.tick();
  assert.doesNotMatch(app.control('link-status').textContent,/Link existing PoPs before expansion/);
});

test('line system upgrades enable faster optics and wait through native equipment downtime', () => {
  const app = opticalSetup({link:{sys:'lite',own:true,ch:['slow']}});
  opticalExpansion(app); enableOptics(app); app.tick();
  assert.equal(app.fibre.sys,'roadm');
  assert.equal(app.fibre.ch.length,1);
  app.tick(); assert.equal(app.opticalActions.length,1);
  app.context.S.day++;
  app.tick(); assert.deepEqual(app.fibre.ch,['slow','ultra']);
});

test('full leased fibre upgrades its system, while full owned C+L lights another pair', () => {
  const leased = opticalSetup({link:{sys:'roadm',own:false,sold:63,ch:['ultra']},load:2500});
  opticalExpansion(leased); enableOptics(leased); leased.tick();
  assert.equal(leased.fibre.sys,'cl');
  const owned = opticalSetup({link:{sys:'cl',own:true,pairs:1,sold:127,ch:['ultra']},load:2500});
  opticalExpansion(owned); enableOptics(owned); owned.tick();
  assert.equal(owned.fibre.pairs,2);
  owned.tick(); assert.equal(owned.fibre.ch.length,2);
  const full = opticalSetup({link:{sys:'cl',own:false,sold:127,ch:['ultra']},load:2500});
  opticalExpansion(full); enableOptics(full); full.tick();
  assert.equal(full.opticalActions.length,0);
});

test('system and pair expansion honour full quotes, reserve and safe optic removal priority', () => {
  const system = opticalSetup({cash:109999,link:{sys:'lite'}});
  opticalExpansion(system); enableOptics(system); system.tick();
  assert.equal(system.fibre.sys,'lite');
  const pair = opticalSetup({cash:205999,link:{sys:'cl',own:true,sold:127,ch:['ultra']},load:2500});
  opticalExpansion(pair); enableOptics(pair); pair.tick();
  assert.equal(pair.fibre.pairs,undefined);
  const prune = opticalSetup({link:{sys:'cl',own:true,sold:126,ch:['slow','ultra']},load:1000});
  opticalExpansion(prune); enableOptics(prune); prune.tick();
  assert.deepEqual(prune.fibre.ch,['ultra']);
  assert.equal(prune.fibre.pairs,undefined);
});

test('minimum-link gate ignores sites with no eligible owned land peer', () => {
  const app = fibreSetup({owned:['origin','n1']});
  app.context.CITIES[1].sea = true;
  app.context.isSub = (a,b) => a === 'n1' || b === 'n1';
  app.enable();
  assert.doesNotMatch(app.control('link-status').textContent,/Link existing PoPs before expansion/);
  assert.ok(app.fibreOrders.some(link => !['origin','n1'].includes(link.b)));
});


test('router upgrades prioritise the fewest free ports and recalculate before each swap', () => {
  const app = setup({ routers:true,cash:1e8,owned:['small','zulu','alpha'] });
  Object.assign(app.context.S.pops.small,{maxPorts:100,usedPorts:90});
  Object.assign(app.context.S.pops.alpha,{maxPorts:10,usedPorts:10});
  Object.assign(app.context.S.pops.zulu,{maxPorts:20,usedPorts:19});
  enableRouters(app);app.tick();
  assert.equal(app.routerUpgrades[0].city,'alpha');
  assert.match(app.control('router-status').textContent,/fewest free ports \(0 before upgrade\)/);
  app.context.S.pops.alpha.maxPorts=100; // Native model replacement expands port capacity.
  app.context.S.pops.small.usedPorts=101;
  app.tick();assert.equal(app.routerUpgrades[1].city,'small');
  app.context.S.pops.small.maxPorts=200;
  app.tick();assert.equal(app.routerUpgrades[2].city,'zulu');
});

test('blocked low-port sites do not prevent eligible router upgrades elsewhere', () => {
  const app = setup({routers:true,cash:1e8,owned:['small','alpha','zulu']});
  Object.assign(app.context.S.pops.small,{usedPorts:16,incompatible:true,routers:16});
  Object.assign(app.context.S.pops.alpha,{usedPorts:15,rupDay:app.context.S.day,routers:16});
  Object.assign(app.context.S.pops.zulu,{usedPorts:14});
  enableRouters(app);app.tick();
  assert.equal(app.routerUpgrades[0].city,'zulu');
  app.context.S.pops.small.incompatible=false;
  app.tick();assert.equal(app.routerUpgrades[1].city,'small');
});

test('unknown router port counts sort after measured sites and ties are deterministic', () => {
  const app = setup({routers:true,cash:1e8,owned:['small','alpha','zulu']});
  app.context.portsMax = city => city === 'alpha' ? NaN : 16;
  enableRouters(app);app.tick();
  assert.equal(app.routerUpgrades[0].city,'small');
  app.tick();assert.equal(app.routerUpgrades[1].city,'zulu');
  app.tick();assert.equal(app.routerUpgrades[2].city,'alpha');
});


test('full sites at or above selected router target gain one router without changing model or view', () => {
  for (const generation of [2,5]) {
    const app = setup({routers:true,cash:1e8,owned:['small']});
    Object.assign(app.context.S.pops.small,{rgen:generation,routers:6,usedPorts:16});
    const view = {...app.context.UI}, cash = app.context.S.cash;
    const cost = app.context.routerCost(generation,6);
    enableRouters(app);app.tick();
    assert.equal(app.context.S.pops.small.routers,7);
    assert.equal(app.context.S.pops.small.rgen,generation);
    assert.equal(app.context.S.cash,cash-cost);
    assert.deepEqual(app.context.UI,view);
    assert.match(app.control('router-status').textContent,/Added router 7/);
    assert.equal(app.routerUpgrades.length,0);
  }
});

test('port-limited sites add current-model routers even when the selected target is locked or incomparable', () => {
  for(const locked of [true,false]) {
    const app=setup({routers:true,cash:1e8,owned:['small']});
    Object.assign(app.context.S.pops.small,{rgen:locked?2:6,usedPorts:16});
    app.control('router-target').change('3');
    if(locked)app.context.routerLevel=3;
    enableRouters(app);app.tick();
    assert.equal(app.context.S.pops.small.routers,2);
    assert.equal(app.context.S.pops.small.rgen,locked?2:6);
    assert.equal(app.routerUpgrades.length,0);
    assert.match(app.control('router-status').textContent,/Added router/);
  }
});

test('blocked replacement, cooldown and unaffordable target upgrades still permit affordable port additions', () => {
  for(const block of ['fit','cooldown','price']) {
    const app=setup({routers:true,cash:block==='price'?110000:1e8,owned:['small']});
    Object.assign(app.context.S.pops.small,{rgen:1,usedPorts:16});
    app.control('router-target').change('4');
    if(block==='fit')app.context.S.pops.small.incompatible=true;
    if(block==='cooldown')app.context.S.pops.small.rupDay=app.context.S.day;
    enableRouters(app);app.tick();
    assert.equal(app.context.S.pops.small.routers,2,block);
    assert.equal(app.context.S.pops.small.rgen,1);
    assert.equal(app.routerUpgrades.length,0);
  }
});

test('router headroom accommodates multi-port optics and stops once enough ports are available', () => {
  const app=setup({routers:true,cash:1e8,owned:['small','alpha']});
  Object.assign(app.context.S.pops.small,{rgen:2,usedPorts:13});
  Object.assign(app.context,{OPT:{optic:{rg:2,lvl:3}},chPorts:()=>4,optMode:()=>({g:3200})});
  app.context.S.links.push({id:'dark',kind:'df',a:'small',b:'alpha',ready:0,ch:[]});
  app.context.portsMax=city=>(app.context.S.pops[city].routers||1)*16;
  app.control('optics-enable').checked=true;
  enableRouters(app);app.tick();
  assert.equal(app.context.S.pops.small.routers,2);
  assert.match(app.control('router-status').textContent,/4 needed for headroom/);
  app.tick();assert.equal(app.context.S.pops.small.routers,2);
});

test('router additions only happen when ports are exhausted and stop once capacity is available', () => {
  const app = setup({routers:true,cash:1e8,owned:['small']});
  Object.assign(app.context.S.pops.small,{rgen:2,usedPorts:16});
  app.context.portsMax = city => (app.context.S.pops[city].routers || 1)*16;
  enableRouters(app);app.tick();app.tick();
  assert.equal(app.context.S.pops.small.routers,2);
  app.context.S.pops.small.usedPorts=33;
  app.tick();assert.equal(app.context.S.pops.small.routers,3);
});

test('router additions honour reserve, profit, manual work, router limits and unknown port counts', () => {
  for (const block of ['cash','profit','dialog','limit','unknown']) {
    const app = setup({routers:true,cash:1e8,owned:['small']});
    Object.assign(app.context.S.pops.small,{rgen:2,routers:6,usedPorts:16});
    const cost = app.context.routerCost(2,6);
    if(block==='cash') app.context.S.cash=cost+49999;
    if(block==='profit') app.context.R.revMo=0;
    if(block==='dialog') app.context.UI.pending={a:'manual'};
    if(block==='limit') app.context.S.pops.small.routers=16;
    if(block==='unknown') app.context.portsUsed=()=>NaN;
    const before = app.context.S.pops.small.routers;
    enableRouters(app);app.tick();
    assert.equal(app.context.S.pops.small.routers,before,block);
  }
});

test('exhausted sites below target upgrade first and failed router additions stop automation', () => {
  const app = setup({routers:true,cash:1e8,owned:['small']});
  app.context.S.pops.small.usedPorts=16;
  enableRouters(app);app.tick();
  assert.equal(app.routerUpgrades.length,1);
  assert.equal(app.context.S.pops.small.routers,undefined);
  app.context.ACT.addRouter=()=>{};
  app.tick();
  assert.equal(app.control('router-enable').checked,false);
  assert.match(app.control('router-status').textContent,/stopped/);
});


test('resilience sweep repairs all existing sites one action per tick before expansion', () => {
  const app = setup({resilience:true,cash:1e7,owned:['small','alpha']});
  app.tick();assert.equal(app.upgrades.length,0);
  app.enable();
  assert.deepEqual(app.upgrades,[{city:'small',generator:true}]);
  assert.equal(app.purchases.length,0);
  app.tick();assert.deepEqual(app.upgrades[1],{city:'alpha',generator:true});
  app.tick();assert.deepEqual(app.upgrades[2],{city:'small',metro:true});
  app.tick();assert.deepEqual(app.upgrades[3],{city:'alpha',metro:true});
  assert.equal(app.purchases.length,0);
  app.tick();assert.deepEqual(app.purchases,['zulu']);
  assert.ok(app.context.S.pops.zulu.gen && app.context.S.pops.zulu.site2);
});

test('resilience waits with an exact quote and honours profit, manual work and network changes', () => {
  const app = setup({resilience:true,cash:61999,owned:['small']});
  app.enable();
  assert.equal(app.upgrades.length,0);
  assert.match(app.control('resilience-status').textContent,/Generator.*price \$12,000.*available to spend \$11,999/);
  assert.equal(app.purchases.length,0);
  app.context.S.cash=1e7;
  app.context.R.revMo=0;app.tick();assert.equal(app.upgrades.length,0);
  assert.match(app.control('resilience-status').textContent,/positive monthly profit/);
  app.context.R.revMo=20000;app.context.UI.pending={a:'manual'};
  app.tick();assert.equal(app.upgrades.length,0);
  assert.match(app.control('resilience-status').textContent,/manual build/);
  app.context.UI.pending=null;app.context.S={...app.context.S};
  app.tick();assert.equal(app.upgrades.length,0);
  assert.equal(app.control('auto-buy').checked,false);
});

test('resilience skips complete sites and disables automation on a failed action', () => {
  const app = setup({resilience:true,cash:1e7,owned:['small','alpha']});
  Object.assign(app.context.S.pops.small,{gen:true,site2:true});
  app.context.ACT.addGen=()=>{};
  app.enable();assert.equal(app.control('auto-buy').checked,false);
  assert.match(app.control('resilience-status').textContent,/stopped/);
  assert.equal(app.purchases.length,0);
});

test('router headroom grows below two free ports, but not at two or with unknown telemetry', () => {
  for (const free of [2,1,0.25,NaN]) {
    const app = setup({routers:true,cash:1e7,owned:['small']});
    Object.assign(app.context.S.pops.small,{rgen:2});
    app.context.portsUsed=()=>16-free;
    enableRouters(app);app.tick();
    assert.equal(app.context.S.pops.small.routers,free<2?2:undefined);
  }
});

test('80-percent forwarding congestion takes upgrade priority while stale or missing metrics do not', () => {
  for (const stale of [false,true]) {
    const app = setup({routers:true,cash:1e7,owned:['small','alpha']});
    app.context.S.pops.small.usedPorts=1;
    app.context.S.pops.alpha.usedPorts=16;
    app.context.R.nodeLoad={small:800,alpha:100};
    app.context.R.nodeCap={small:1000,alpha:1000};
    if(stale) app.context.RW={job:{},off:false};
    enableRouters(app);app.tick();
    assert.equal(app.routerUpgrades[0].city,stale?'alpha':'small');
    if(!stale) assert.match(app.control('router-status').textContent,/Congestion priority: 80.0%/);
  }
});

test('router blockers show the next action, price and spendable cash', () => {
  const app = setup({routers:true,cash:139999,owned:['small']});
  enableRouters(app);app.tick();
  assert.match(app.control('router-status').textContent,/Next: upgrade Small.*price \$90,000.*available to spend \$89,999/);
});

test('link ranking joins an owned network beyond the five nearest cities before creating a new destination', () => {
  const app = fibreSetup({owned:['origin','n1','n7'],saved:{linkBeforeExpansion:false}});
  app.context.S.links.push({id:'existing',a:'origin',b:'n1',kind:'df',sub:false});
  app.enable();
  assert.equal(app.fibreOrders[0].a,'origin');
  assert.equal(app.fibreOrders[0].b,'n7');
});

test('link ranking closes an owned-network bridge before linking a nearer unowned city', () => {
  const app = fibreSetup({owned:['origin','n1','n7'],saved:{linkBeforeExpansion:false}});
  app.context.S.links.push({id:'one',a:'origin',b:'n1',kind:'df',sub:false},
    {id:'two',a:'n1',b:'n7',kind:'df',sub:false,ready:999});
  app.enable();
  assert.equal(app.fibreOrders[0].a,'origin');
  assert.equal(app.fibreOrders[0].b,'n7');
});

test('wide status dashboard groups emoji-labelled live statuses without changing automation switches', () => {
  const app = setup();
  const board = app.control('status-board');
  assert.equal(board.children.length,8);
  assert.match(board.children.map(section=>section.children[0].textContent).join(' '),/💰 Budget.*🔗 Links.*🛡️ Resilience.*🌐 Broadband/);
  assert.ok(board.children[2].children[1].children.includes(app.control('link-status')));
  assert.equal(app.control('router-enable').checked,false);
  assert.equal(app.control('auto-buy').checked,false);
});


test('resilient cycles keep distance order instead of inventing a bridge repair', () => {
  const app = fibreSetup({owned:['origin','n1','n6','n7'],saved:{linkBeforeExpansion:false,connectionTarget:3}});
  for (const [a,b] of [['origin','n1'],['n1','n6'],['n6','n7'],['n7','origin']]) {
    app.context.S.links.push({id:a+b,a,b,kind:'df',sub:false});
  }
  app.enable();assert.equal(app.fibreOrders[0].a,'origin');assert.equal(app.fibreOrders[0].b,'n2');
});

test('disconnected owned peers take priority over an available bridge-closing route', () => {
  const app = fibreSetup({owned:['origin','n1','n2','n7'],saved:{linkBeforeExpansion:false}});
  app.context.S.links.push({id:'a',a:'origin',b:'n1',kind:'df',sub:false},
    {id:'b',a:'n1',b:'n2',kind:'df',sub:false});
  app.enable();assert.equal(app.fibreOrders[0].b,'n7');
});

test('same-capacity routers with stronger port classes also receive port headroom', () => {
  const app = setup({routers:true,cash:1e8,owned:['small'],saved:{routerTarget:3}});
  Object.assign(app.context.S.pops.small,{rgen:6,usedPorts:15});
  enableRouters(app);app.tick();
  assert.equal(app.context.S.pops.small.routers,2);
  assert.equal(app.context.S.pops.small.rgen,6);
});


test('link batches recompute topology so separate disconnected groups are joined first', () => {
  const app = fibreSetup({owned:['origin','n1','n2','n6','n7'],saved:{linkBeforeExpansion:false,connectionTarget:2}});
  app.context.S.links.push({id:'one',a:'n1',b:'n2',kind:'df',sub:false},
    {id:'two',a:'n6',b:'n7',kind:'df',sub:false});
  app.enable();
  assert.deepEqual(app.fibreOrders.slice(0,2).map(link=>link.b),['n1','n6']);
});


test('funding messages omit reserve calculations while the spending guard remains active', () => {
  const app = setup({routers:true,cash:139999,owned:['small']});
  enableRouters(app);app.tick();
  assert.equal(app.routerUpgrades.length,0);
  assert.doesNotMatch(app.control('router-status').textContent,/reserve|\$50,000|\$140,000/);
  app.context.S.cash++;app.tick();
  assert.equal(app.routerUpgrades.length,1);
  assert.equal(app.context.S.cash,50000);
});

test('spare smaller optics never displace a reachable faster 3.2T optic', () => {
  const app = opticalSetup();
  app.context.S.spares.slow=10;app.context.S.spares.mid=10;
  enableOptics(app);app.tick();
  assert.deepEqual(app.fibre.ch,['ultra']);
  assert.equal(app.context.S.spares.slow,10);
  assert.equal(app.context.S.spares.mid,10);
});

test('a smaller module may be purchased at maximum regeneration when full-rate 3.2T cannot reach', () => {
  const app = opticalSetup({link:{km:30000,regen:8,ch:['ultra']},load:2000});
  assert.equal(app.context.optMode('ultra',app.fibre).g,1600);
  assert.equal(app.context.optMode('fast',app.fibre).g,1600);
  enableOptics(app);app.tick();
  assert.deepEqual(app.fibre.ch,['ultra','fast']);
});


test('same-speed ties still buy 3.2T when full rate is reachable with more regeneration', () => {
  const app = opticalSetup({link:{km:4000}});
  enableOptics(app);
  app.tick();assert.deepEqual(app.fibre.ch,['ultra']);
  assert.equal(app.context.optG('ultra',app.fibre),1600);
  app.tick();assert.equal(app.fibre.regen,1);
  app.tick();assert.equal(app.fibre.regen,2);
});

test('smaller purchases wait for maximum regeneration on links that cannot reach full-rate 3.2T', () => {
  const app = opticalSetup({link:{km:30000,regen:7,ch:['ultra']},load:2000});
  enableOptics(app);app.tick();
  assert.equal(app.fibre.regen,8);assert.equal(app.fibre.ch.length,1);
  app.tick();assert.deepEqual(app.fibre.ch,['ultra','fast']);
  assert.match(app.control('optics-activity').textContent,/regeneration at maximum/);
});

test('dark links buy compatible optics before router upgrades, then upgrade when routers catch up', () => {
  const app = opticalSetup();
  app.context.S.pops.small.routerClass=2;
  enableOptics(app);app.tick();
  assert.deepEqual(app.fibre.ch,['fast']);
  assert.match(app.control('optics-activity').textContent,/restored service using current hardware/);
  app.context.R.load.df=1500;app.tick();
  assert.equal(app.fibre.ch.length,1); // Working links still avoid buying extra smaller optics.
  app.context.S.pops.small.routerClass=4;app.tick();
  assert.deepEqual(app.fibre.ch,['fast','ultra']);
  app.tick();assert.deepEqual(app.fibre.ch,['ultra']);
});

test('dark links choose an optic fitting current free ports without waiting for a router addition', () => {
  const app=opticalSetup();
  app.context.chPorts=optic=>optic==='ultra'?2:1;
  app.context.S.pops.small.maxPorts=1;
  enableOptics(app);app.tick();
  assert.deepEqual(app.fibre.ch,['fast']);
  assert.equal(app.fibre.regen,0);
  assert.equal(app.control('optics-enable').checked,true);
});

test('small spare reuse before maximum regeneration does not prevent later reach upgrades', () => {
  const app = opticalSetup({link:{km:14000,regen:1}});
  app.context.S.pops.small.routerClass=2;
  app.context.S.spares.fast=2;
  enableOptics(app);app.tick();
  assert.deepEqual(app.fibre.ch,['fast']);assert.equal(app.fibre.regen,1);
  app.tick();assert.equal(app.fibre.regen,2);
  assert.equal(app.context.S.spares.fast,1);
});

test('dark links buy affordable smaller optics while preserving the cash reserve', () => {
  const app = opticalSetup({cash:100000});
  enableOptics(app);app.tick();
  assert.deepEqual(app.fibre.ch,['mid']);
  assert.equal(app.context.S.cash,78000);
  app.tick();assert.deepEqual(app.fibre.ch,['mid']);
  const poor=opticalSetup({cash:61000});enableOptics(poor);poor.tick();
  assert.deepEqual(poor.fibre.ch,[]);
  const loss=opticalSetup();loss.context.R.revMo=0;enableOptics(loss);loss.tick();
  assert.deepEqual(loss.fibre.ch,[]);
});

function capacityPrioritySetup({link={},cash=1e7,load=0,...options}={}) {
  const app = fibreSetup({optics:true,cash,owned:['origin','n1'],saved:{connectionTarget:1},...options});
  const fibre = {id:'repair',a:'origin',b:'n1',kind:'df',own:true,sub:false,sys:'cl',km:100,
    ready:0,regen:0,ch:[],...link};
  app.context.S.links.push(fibre);
  app.context.R.load.repair=load;
  enableOptics(app);
  return {...app,fibre};
}

test('existing link lighting happens before any new links or PoPs, then expansion resumes', () => {
  const app=capacityPrioritySetup();
  app.enable();
  assert.deepEqual(app.fibre.ch,['ultra']);
  assert.equal(app.purchases.length,0);assert.equal(app.fibreOrders.length,0);
  assert.match(app.control('automation').textContent,/capacity repairs/);
  app.tick();
  assert.equal(app.purchases.length,1);
  assert.ok(app.fibreOrders.length>0);
});

test('congested links hold expansion while waiting for funds or endpoint ports', () => {
  for(const ports of [false,true]) {
    const app=capacityPrioritySetup({link:{ch:['ultra']},cash:ports?1e7:100000,load:2500});
    if(ports) app.context.S.pops.origin.maxPorts=1;
    app.enable();app.tick();
    assert.equal(app.purchases.length,0);assert.equal(app.fibreOrders.length,0);
    assert.equal(app.fibre.ch.length,1);
    assert.match(app.control('optics-status').textContent,ports?/endpoint router ports/:/waiting for funds/);
    if(ports) app.context.S.pops.origin.maxPorts=64;else app.context.S.cash=1e7;
    app.tick();assert.equal(app.fibre.ch.length,2);
    assert.equal(app.purchases.length,0);
    app.tick();assert.equal(app.purchases.length,1);
  }
});

test('unfinished fibres do not block expansion and are prioritised for lighting when ready', () => {
  const app=capacityPrioritySetup({link:{ready:105}});
  enableOnly(app,'auto-buy');app.tick();
  assert.equal(app.purchases.length,2);assert.equal(app.fibreOrders.length,0);
  assert.match(app.control('optics-status').textContent,/under construction.*ready in 5 game days/);
  assert.doesNotMatch(app.control('optics-status').textContent,/dark\/unlit/);
  app.context.S.day=105;app.tick();assert.deepEqual(app.fibre.ch,['ultra']);
  assert.equal(app.purchases.length,2);
  app.tick();assert.equal(app.purchases.length,3);
});

test('congested repair takes priority over safe surplus-optic removal on a healthy link', () => {
  const app=opticalSetup({link:{ch:['ultra','ultra']},load:0});
  app.context.S.links.push({id:'urgent',a:'small',b:'alpha',kind:'df',own:true,sys:'roadm',km:100,regen:0,ready:0,ch:['ultra']});
  app.context.R.load.urgent=2500;
  enableOptics(app);app.tick();
  assert.deepEqual(app.opticalActions,[{add:'ultra',id:'urgent'}]);
  assert.equal(app.fibre.ch.length,2);
});

test('manual optics disable bypasses the expansion gate and waves do not block it', () => {
  for(const waves of [false,true]) {
    const app=capacityPrioritySetup();
    if(waves) app.fibre.kind='wave';
    else {app.control('optics-enable').checked=false;app.control('optics-enable').listeners.change();}
    app.enable();assert.ok(app.purchases.length>0 || app.fibreOrders.length>0);
  }
});

test('healthy lower-speed optics waiting for router compatibility do not block expansion', () => {
  const app=capacityPrioritySetup({link:{ch:['fast']}});
  app.context.S.pops.origin.routerClass=2;
  app.enable();
  assert.equal(app.purchases.length,1);
});

test('failed optical repair keeps switches enabled while expansion waits for repairs', () => {
  const app=capacityPrioritySetup();
  app.context.ACT.addCh=()=>{};
  app.enable();app.tick();
  assert.equal(app.control('optics-enable').checked,true);
  assert.equal(app.control('auto-buy').checked,true);
  assert.equal(app.purchases.length,0);assert.equal(app.fibreOrders.length,0);
  assert.match(app.control('automation').textContent,/capacity repairs/);
  assert.match(app.control('optics-issue').textContent,/expected.*observed/);
});

test('with optics enabled link batches stop after one order to let that route be lit first', () => {
  const app=fibreSetup({optics:true,owned:['origin','n1','n2'],saved:{connectionTarget:3}});
  enableOptics(app);app.enable();
  assert.equal(app.fibreOrders.length,1);assert.equal(app.purchases.length,0);
  Object.assign(app.context.S.links[0],{km:100,ready:0,ch:[]});
  app.tick();
  assert.equal(app.fibreOrders.length,1);
  assert.equal(app.context.S.links[0].ch.length,1);
  app.tick();assert.equal(app.fibreOrders.length,2);
});

test('IX spending after a new PoP waits for its first new link to be lit', () => {
  const app=fibreSetup({optics:true,ix:true,cash:1e7});
  enableOptics(app);app.enable();
  assert.equal(app.purchases.length,1);assert.equal(app.fibreOrders.length,1);
  assert.equal(app.exchanges.length,0);
  assert.match(app.control('ix-status').textContent,/newly ordered link/);
});


test('customer-level unlocks set the preferred optic instead of waiting for locked 3.2T', () => {
  for(const [level,model] of [[2,'slow'],[3,'mid'],[4,'fast'],[8,'ultra']]) {
    const app=opticalSetup();app.context.opticLevel=level;
    enableOptics(app);app.tick();assert.deepEqual(app.fibre.ch,[model]);
  }
});

test('customer-level increases retarget existing links to newly available faster optics', () => {
  const app=opticalSetup();app.context.opticLevel=4;
  enableOptics(app);app.tick();assert.deepEqual(app.fibre.ch,['fast']);
  app.context.opticLevel=8;app.tick();assert.deepEqual(app.fibre.ch,['fast','ultra']);
  app.tick();assert.deepEqual(app.fibre.ch,['ultra']);
});

test('all locked optics cause no spending, including locked modules held in spares', () => {
  const app=opticalSetup();app.context.opticLevel=1;
  app.context.S.spares.slow=1;app.context.S.spares.ultra=1;
  enableOptics(app);app.tick();
  assert.equal(app.opticalActions.length,0);
  assert.match(app.control('optics-status').textContent,/no optics currently available.*customer/);
});

test('lower-tier targets still require sufficient regeneration before buying below that unlocked target', () => {
  const app=opticalSetup({link:{km:12000,regen:7,ch:['mid']},load:300});app.context.opticLevel=3;
  enableOptics(app);app.tick();assert.equal(app.fibre.regen,8);assert.equal(app.fibre.ch.length,1);
  app.tick();assert.deepEqual(app.fibre.ch,['mid','slow']);
});


test('completed dark fibres with missing channel arrays light up without load measurements', () => {
  for(const own of [true,false]) {
    const app=opticalSetup({link:{own,km:4000},load:null});
    delete app.fibre.ch;
    enableOptics(app);app.tick();
    assert.deepEqual(app.fibre.ch,['ultra']);
    assert.equal(app.fibre.regen,0);
    assert.match(app.control('optics-status').textContent,/lit previously dark fibre/);
  }
});

test('dark fibre lighting takes priority over congestion repair on an already lit link', () => {
  const app=opticalSetup({link:{ch:['ultra']},load:2500});
  app.context.S.links.push({id:'dark',a:'small',b:'alpha',kind:'df',own:true,sys:'roadm',km:4000,ready:0,regen:0,ch:[]});
  enableOptics(app);app.tick();
  assert.deepEqual(app.opticalActions,[{add:'ultra',id:'dark'}]);
});

test('dark links prepare only the reach needed to install an initial preferred optic, then optimise', () => {
  const app=opticalSetup({link:{km:30000}});
  enableOptics(app);app.tick();app.tick();
  assert.equal(app.fibre.regen,2);assert.equal(app.fibre.ch.length,0);
  app.tick();assert.deepEqual(app.fibre.ch,['ultra']);
  assert.equal(app.context.optG('ultra',app.fibre),400);
  app.tick();assert.equal(app.fibre.regen,3);
});


test('a completed dark route blocked on ports holds spending on already-lit routes', () => {
  const app=opticalSetup({link:{ch:['ultra']},load:2500});
  app.context.S.pops.zulu={maxPorts:0};
  app.context.S.links.push({id:'dark',a:'small',b:'zulu',kind:'df',own:true,sys:'roadm',km:100,ready:0,regen:0,ch:[]});
  enableOptics(app);app.tick();
  assert.equal(app.opticalActions.length,0);
  assert.match(app.control('optics-status').textContent,/1 dark\/unlit links/);
  app.context.S.pops.zulu.maxPorts=64;app.tick();
  assert.deepEqual(app.opticalActions,[{add:'ultra',id:'dark'}]);
});


function enableOnly(app,...ids) {
  for(const id of ids) app.control(id).checked=true;
  app.control(ids[0]).listeners.change();
}

test('link buying independently connects only owned PoPs when expansion is disabled', () => {
  const app=fibreSetup({owned:['origin','n7'],resilience:true,ix:true});
  enableOnly(app,'auto-links');
  assert.equal(app.control('auto-buy').checked,false);
  assert.deepEqual(app.fibreOrders.map(link=>[link.a,link.b]),[['origin','n7']]);
  for(let i=0;i<3;i++)app.tick();
  assert.equal(app.purchases.length,0);
  assert.deepEqual(Object.keys(app.context.S.pops).sort(),['n7','origin']);
  assert.equal(app.upgrades.length,0);assert.equal(app.exchanges.length,0);
  assert.match(app.control('link-status').textContent,/Existing PoPs only/);
});

test('PoP-only buying does not order links or install resilience or IX hardware', () => {
  const app=fibreSetup({resilience:true,ix:true});
  enableOnly(app,'auto-buy');
  assert.equal(app.purchases.length,1);assert.equal(app.fibreOrders.length,0);
  assert.equal(app.upgrades.length,0);assert.equal(app.exchanges.length,0);
  assert.equal(app.control('auto-links').checked,false);
});

test('resilience can maintain existing sites with PoP and link buying disabled', () => {
  const app=setup({resilience:true,cash:1e7,owned:['small']});
  enableOnly(app,'resilience-enable');app.tick();
  assert.equal(app.context.S.pops.small.gen,true);assert.equal(app.context.S.pops.small.site2,true);
  assert.equal(app.purchases.length,0);assert.equal(app.fibreOrders.length,0);
  app.control('resilience-enable').checked=false;app.control('resilience-enable').listeners.change();
  app.context.S.pops.alpha={};app.tick();
  assert.equal(app.context.S.pops.alpha.gen,undefined);
});

test('IX maintenance can operate independently of PoP, link and resilience purchases', () => {
  const app=ixSetup({cash:1e7});
  enableOnly(app,'ix-enable');
  assert.equal(app.ixPorts.length,1);
  assert.equal(app.control('auto-buy').checked,false);
  assert.equal(app.control('auto-links').checked,false);
  assert.equal(app.control('resilience-enable').checked,false);
});

test('all independent site controls start off and disarm after changing saves', () => {
  const app=setup({cash:0,resilience:true,ix:true});
  const ids=['auto-buy','auto-links','resilience-enable','ix-enable'];
  for(const id of ids)assert.equal(app.control(id).checked,false);
  enableOnly(app,...ids);
  app.context.S={...app.context.S};app.tick();
  for(const id of ids)assert.equal(app.control(id).checked,false);
});

test('emoji buttons toggle the matching control with red/off and green/on states', () => {
  const app=setup({cash:0,routers:true});
  for(const id of ['auto-buy','auto-links','resilience-enable','ix-enable','router-enable','broadband-enable','optics-enable']) {
    const button=app.control('toggle-'+id),checkbox=app.control(id);
    assert.match(button.className,/herder-off/);
    assert.equal(button.attributes['aria-pressed'],'false');
    button.listeners.click();
    assert.equal(checkbox.checked,true,id);
    assert.match(button.className,/herder-on/);
    assert.equal(button.attributes['aria-pressed'],'true');
    button.listeners.click();
    assert.equal(checkbox.checked,false,id);
    assert.match(button.className,/herder-off/);
    assert.equal(button.attributes['aria-pressed'],'false');
  }
});

test('checkbox changes and error-driven disables stay synchronised with emoji buttons', () => {
  const app=fibreSetup({owned:['origin','n1']});
  app.context.ACT.orderDf=()=>{};
  enableOnly(app,'auto-links');
  assert.equal(app.control('auto-links').checked,false);
  assert.match(app.control('toggle-auto-links').className,/herder-off/);
  const routers=setup({routers:true,cash:0});
  enableRouters(routers);routers.tick();
  assert.match(routers.control('toggle-router-enable').className,/herder-on/);
});


test('enabling one feature on a new save does not rearm other previously enabled features', () => {
  const app=fibreSetup({cash:0,owned:['origin','n1']});
  enableOnly(app,'auto-links');
  app.context.S={...app.context.S};
  app.control('toggle-auto-buy').listeners.click();
  assert.equal(app.control('auto-buy').checked,true);
  assert.equal(app.control('auto-links').checked,false);
  assert.match(app.control('toggle-auto-links').className,/herder-off/);
});


test('disabling link buying cancels an in-progress link sweep without enabling expansion', () => {
  const app=fibreSetup({owned:['origin','n1','n2','n3','n4','n5','n6','n7'],saved:{connectionTarget:3}});
  enableOnly(app,'auto-links');
  const count=app.fibreOrders.length;
  assert.ok(count>0);
  app.control('toggle-auto-links').listeners.click();app.tick();app.tick();
  assert.equal(app.fibreOrders.length,count);assert.equal(app.purchases.length,0);
  assert.equal(app.control('auto-buy').checked,false);
});


function descendants(element) { return [element,...(element.children || []).flatMap(descendants)]; }

test('the panel has no checkboxes or city lookup and each dropdown is in its feature row', () => {
  const app=setup({routers:true});
  const tree=descendants(app.context.document.body);
  assert.equal(tree.filter(element=>element.tag==='input').length,0);
  assert.equal(tree.filter(element=>element.tag==='datalist').length,0);
  assert.equal(tree.some(element=>/Enter a city name or code/.test(element.textContent)),false);
  assert.equal(tree.filter(element=>element.tag==='button' && /herder-toggle/.test(element.className)).length,7);
  const board=app.control('status-board');
  for(const [index,id] of [[0,'reserve'],[1,'continent'],[2,'connection-target'],[2,'link-before-expansion'],[4,'router-target'],[5,'broadband-access']]) {
    assert.ok(descendants(board.children[index]).includes(app.control(id)),id);
  }
});

test('unfinished routes do not freeze independent resilience or IX maintenance', () => {
  const app=ixSetup({optics:true,resilience:true,cash:1e7});
  app.context.S.pops.peer={};
  app.context.S.links.push({id:'building',a:'site',b:'peer',kind:'df',own:true,sys:'roadm',km:100,regen:0,ch:[],ready:123});
  enableOptics(app);enableOnly(app,'resilience-enable','ix-enable');
  assert.equal(app.context.S.pops.site.gen,true);
  app.tick();assert.equal(app.context.S.pops.site.site2,true);
  app.tick();assert.equal(app.ixPorts.length,1);
  assert.match(app.control('optics-status').textContent,/ready in 23 game days.*other automation continues/);
  assert.equal(app.opticalActions.length,0);
});


test('Atlanta with direct transit launches even while an unrelated dark fibre blocks expansion', () => {
  const cities=[{id:'atl',name:'Atlanta',reg:'AM',P:100,cost:10000},
    {id:'a',name:'A',reg:'EU',P:1,cost:10000},{id:'b',name:'B',reg:'EU',P:1,cost:10000}];
  const app=setup({broadband:true,optics:true,routers:true,cash:1e7,cities,owned:['atl','a','b'],transit:[{city:'atl'}]});
  app.context.S.links.push({id:'dark',kind:'df',a:'a',b:'b',own:true,sys:'roadm',km:100,ready:0,regen:0,ch:[]});
  app.context.S.pops.a.maxPorts=0;
  enableOptics(app);enableBroadband(app);app.tick();
  assert.deepEqual(app.broadbandLaunches,['atl']);
  assert.equal(app.context.S.links[0].ch.length,0);
  assert.match(app.control('optics-status').textContent,/endpoint router ports/);
  assert.match(app.control('broadband-status').textContent,/Atlanta.*direct transit/);
});

test('every eligible broadband site is processed each cycle even while optics changes hardware', () => {
  const cities=Array.from({length:12},(_,i)=>({id:'c'+i,name:'City '+i,reg:'EU',P:1,cost:10000}));
  const app=setup({broadband:true,optics:true,cash:1e8,cities,owned:cities.map(c=>c.id),transit:cities.map(c=>({city:c.id}))});
  app.context.S.links.push({id:'df',kind:'df',a:'c0',b:'c1',own:true,sys:'roadm',km:30000,ready:0,regen:0,ch:[]});
  enableOptics(app);enableBroadband(app);app.tick();
  assert.equal(app.broadbandLaunches.length,12);
  assert.equal(app.opticalActions.length,1);
  app.tick();assert.equal(app.broadbandLaunches.length,12);
});

test('direct transit is processed before indirect cities regardless of their catalogue order', () => {
  const cities=[...Array.from({length:20},(_,i)=>({id:'remote'+i,name:'Remote '+i,reg:'EU',P:1,cost:10000})),
    {id:'atl',name:'Atlanta',reg:'AM',P:100,cost:10000}];
  const app=setup({broadband:true,cash:1e8,cities,owned:cities.map(c=>c.id),transit:[{city:'atl'}]});
  for(const city of cities.slice(0,-1))app.context.S.links.push({id:city.id,a:city.id,b:'atl',kind:'wave',tier:0});
  enableBroadband(app,'indirect');app.tick();
  assert.equal(app.broadbandLaunches[0],'atl');
  assert.equal(app.broadbandLaunches.length,21);
});

test('full broadband scans recheck profit and funds after each launch', () => {
  for(const loss of [false,true]) {
    const app=setup({broadband:true,cash:loss?1e7:20000,owned:['small','alpha','zulu'],
      transit:[{city:'small'},{city:'alpha'},{city:'zulu'}]});
    if(loss) {
      const launch=app.context.ACT.launchBB;
      app.context.ACT.launchBB=args=>{launch(args);app.context.R.revMo=0;};
    }
    enableBroadband(app);app.tick();
    assert.equal(app.broadbandLaunches.length,1);
    if(loss) assert.equal(app.context.R.revMo,0);
    else assert.ok(app.context.S.cash>=0);
  }
});


test('Tier 1 enables broadband at every connected owned PoP without transit in Direct or Indirect mode', () => {
  for(const mode of ['direct','indirect']) {
    const app=setup({broadband:true,cash:1e7,owned:['small','alpha','zulu']});
    app.context.isTier1=()=>true;
    app.context.S.links.push({id:'link',a:'small',b:'alpha',kind:'wave',tier:0,cut:999});
    enableBroadband(app,mode);app.tick();
    assert.deepEqual(app.broadbandLaunches,['alpha','small']);
    assert.equal(app.context.S.pops.zulu.bb,undefined);
    assert.match(app.control('broadband-status').textContent,/Tier 1 connected peer/);
  }
});

test('Tier 1 waits for links to be completed and lit, then enables broadband on the next scan', () => {
  const app=setup({broadband:true,cash:1e7,owned:['small','alpha']});app.context.isTier1=()=>true;
  const link={id:'link',a:'small',b:'alpha',kind:'df',ch:[],ready:101};app.context.S.links.push(link);
  enableBroadband(app);app.tick();assert.equal(app.broadbandLaunches.length,0);
  assert.match(app.control('broadband-status').textContent,/transit is not required at Tier 1/);
  app.context.S.day=101;app.tick();assert.equal(app.broadbandLaunches.length,0);
  link.ch=['lit'];app.tick();assert.equal(app.broadbandLaunches.length,2);
});

test('Tier 1 ignores self links, non-owned peers, unreachable optics and wholesale-reserved capacity', () => {
  for(const link of [
    {a:'small',b:'small',kind:'wave',tier:0},
    {a:'small',b:'alpha',kind:'wave',tier:0},
    {a:'small',b:'zulu',kind:'df',ch:['too-short']},
    {a:'small',b:'zulu',kind:'df',ch:['lit'],reserved:400},
  ]) {
    const app=setup({broadband:true,cash:1e7,owned:['small','zulu']});app.context.isTier1=()=>true;
    app.context.S.links.push({id:'link',...link});enableBroadband(app);app.tick();
    assert.equal(app.broadbandLaunches.length,0);
  }
});

test('native Tier 1 status is reevaluated each cycle and a past win alone does not bypass transit rules', () => {
  const app=setup({broadband:true,cash:1e7,owned:['small','alpha']});
  app.context.S.won=true;let tierOne=false;app.context.isTier1=()=>tierOne;
  app.context.S.links.push({id:'link',a:'small',b:'alpha',kind:'vxc',vt:0});
  enableBroadband(app);app.tick();assert.equal(app.broadbandLaunches.length,0);
  tierOne=true;app.tick();assert.equal(app.broadbandLaunches.length,2);
});

test('Tier 1 retains full funding, profit and manual-work requirements while YOLO stays explicit', () => {
  const app=setup({broadband:true,cash:1,owned:['small','alpha','zulu']});app.context.isTier1=()=>true;
  app.context.S.links.push({id:'link',a:'small',b:'alpha',kind:'wave',tier:0});
  enableBroadband(app);app.tick();assert.equal(app.broadbandLaunches.length,0);
  app.context.S.cash=1e7;app.context.R.revMo=0;app.tick();assert.equal(app.broadbandLaunches.length,0);
  app.context.R.revMo=20000;app.context.UI.pending={a:'manual'};app.tick();assert.equal(app.broadbandLaunches.length,0);
  app.context.UI.pending=null;app.tick();assert.equal(app.broadbandLaunches.length,2);
  app.control('broadband-access').change('yolo');app.tick();assert.equal(app.broadbandLaunches.length,3);
});


test('router and optics buttons arm directly even when synthetic change events are unavailable', () => {
  const app=setup({routers:true,optics:true,cash:0,owned:['small','alpha']});
  app.context.Event=class {constructor(){throw new Error('Synthetic events rejected across userscript realms');}};
  for(const id of ['router-enable','optics-enable']) {
    const button=app.control('toggle-'+id);
    button.dispatchEvent=()=>{throw new Error('DOM change dispatch blocked');};
    button.listeners.click();
    assert.equal(button.checked,true,id);assert.match(button.className,/herder-on/);
  }
  app.tick();
  assert.equal(app.control('router-enable').checked,true);
  assert.equal(app.control('optics-enable').checked,true);
  for(const id of ['router-enable','optics-enable']) {
    app.control('toggle-'+id).listeners.click();
    assert.equal(app.control(id).checked,false);
  }
});

test('new optics API receives the actual link when calculating endpoint port requirements', () => {
  const app=opticalSetup();
  const seen=[];
  app.context.chPorts=(optic,city,generation,link)=>{seen.push({city,link});return link?2:1;};
  app.context.S.pops.small.maxPorts=1;
  enableOptics(app);app.tick();
  assert.equal(app.opticalActions.length,0);
  assert.ok(seen.some(entry=>entry.city==='small'&&entry.link===app.fibre));
  assert.equal(app.control('optics-enable').checked,true);
});

test('new native fullness predicate prevents lighting extra fibre merely because the old channel count is full', () => {
  const app=opticalSetup({link:{ch:['ultra'],maxChannels:128,own:true,sys:'cl',sold:127},load:2500});
  opticalExpansion(app);app.context.dfFull=()=>false;
  app.context.chWhy=()=>''; // New spectrum model permits the channel despite the legacy slot count.
  enableOptics(app);app.tick();
  assert.equal(app.fibre.pairs,undefined);
  assert.deepEqual(app.fibre.ch,['ultra','ultra']);
});
