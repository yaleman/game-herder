const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const script = fs.readFileSync(path.join(__dirname, '../series-of-tubes.user.js'), 'utf8');

function setup({ cash = 150000, saved, cities, mode = 'sandbox', fail = false, ix = false, resilience = false } = {}) {
  const elements = new Map();
  class Element {
    constructor(tag) {
      this.tag = tag;
      this.children = [];
      this.style = {};
      this.listeners = {};
      this.value = '';
      this.checked = false;
      this.textContent = '';
    }
    set id(value) { this._id = value; elements.set(value, this); }
    get id() { return this._id; }
    append(child) { this.children.push(child); }
    replaceChildren(child) { this.children = [child]; }
    setAttribute() {}
    addEventListener(type, callback) { this.listeners[type] = callback; }
    change(value) { this.value = String(value); this.listeners.change(); }
  }
  const storage = new Map(saved ? [['game-herder-tubes-settings', JSON.stringify(saved)]] : []);
  const purchases = [];
  const exchanges = [];
  const upgrades = [];
  const renderedViews = [];
  let tick;
  const context = vm.createContext({
    document: {
      body: new Element('body'), getElementById: id => elements.get(id),
      createElement: tag => new Element(tag), createDocumentFragment: () => new Element('fragment'),
      createTextNode: text => ({ textContent: text }),
    },
    localStorage: { getItem: key => storage.get(key) || null, setItem: (key, value) => storage.set(key, value) },
    setInterval: callback => { tick = callback; },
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
    S: { cash, mode, pops: {}, myIx: {} },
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
  vm.runInContext(script, context);
  const control = suffix => elements.get(`game-herder-tubes-${suffix}`);
  const enable = () => { control('auto-buy').checked = true; control('auto-buy').listeners.change(); };
  return { context, purchases, exchanges, upgrades, renderedViews, control, enable, tick: () => tick(), storage };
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
  assert.match(app.control('automation').textContent, /Waiting for.*150,000/);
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


test('profitability checkbox blocks losses and break-even, then resumes when profitable', () => {
  const app = setup({ cash: 1e6 });
  assert.equal(app.control('profitable-only').checked, false);
  app.control('profitable-only').checked = true;
  app.control('profitable-only').listeners.change();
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
  app.control('profitable-only').checked = false;
  app.control('profitable-only').listeners.change();
  app.tick();
  assert.deepEqual(app.purchases, ['alpha', 'zulu']);
});

test('profitability requirement persists and blocks unavailable or invalid financial data', () => {
  const app = setup({ saved: { profitableOnly: true } });
  assert.equal(app.control('profitable-only').checked, true);
  delete app.context.R;
  app.enable();
  assert.equal(app.purchases.length, 0);
  for (const R of [null, {}, { revMo: NaN, costMo: 0 }, { revMo: 10, costMo: Infinity },
    { revMo: '20000', costMo: 0 }]) {
    app.context.R = R;
    app.tick();
    assert.equal(app.purchases.length, 0);
  }
  app.control('profitable-only').checked = false;
  app.control('profitable-only').listeners.change();
  assert.equal(JSON.parse(app.storage.get('game-herder-tubes-settings')).profitableOnly, false);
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
  assert.match(app.control('automation').textContent, /IX skipped/);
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
