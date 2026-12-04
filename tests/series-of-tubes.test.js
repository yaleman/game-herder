const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const script = fs.readFileSync(path.join(__dirname, '../series-of-tubes.user.js'), 'utf8');

function setup({ cash = 150000, saved, cities, mode = 'sandbox', fail = false } = {}) {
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
  let tick;
  const context = vm.createContext({
    document: {
      body: new Element('body'), getElementById: id => elements.get(id),
      createElement: tag => new Element(tag), createDocumentFragment: () => new Element('fragment'),
      createTextNode: text => ({ textContent: text }),
    },
    localStorage: { getItem: key => storage.get(key) || null, setItem: (key, value) => storage.set(key, value) },
    setInterval: callback => { tick = callback; },
    S: { cash, mode, pops: {} },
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
    } },
  });
  vm.runInContext(script, context);
  const control = suffix => elements.get(`game-herder-tubes-${suffix}`);
  const enable = () => { control('auto-buy').checked = true; control('auto-buy').listeners.change(); };
  return { context, purchases, control, enable, tick: () => tick(), storage };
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
