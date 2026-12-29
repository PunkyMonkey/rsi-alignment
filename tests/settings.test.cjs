// Run the shipped event handlers with small DOM and storage doubles.
// This checks behavior only. It does not exercise browser layout or native devices.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const page = fs.readFileSync(path.join(__dirname, '../demo/index.html'), 'utf8');
const scripts = [...page.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);

function load(values = new Map()) {
  class Element {
    attrs = {};
    children = [];
    classList = { add() {}, remove() {} };
    addEventListener(name, handler) { this['on' + name] = handler; }
    append(...nodes) { this.children.push(...nodes); }
    appendChild(node) { this.append(node); }
    replaceChildren(...nodes) { this.children = nodes; }
    setAttribute(key, value) { this.attrs[key] = value; }
    getAttribute(key) { return this.attrs[key]; }
    focus() { document.activeElement = this; }
    scrollIntoView() {}
    querySelector() { return new Element(); }
    click() {
      assert.ok(!this.disabled && !this.hidden, 'control must be available');
      this.onclick();
    }
  }
  const elements = new Map([...page.matchAll(/\bid="([^"]+)"/g)].map(m => [m[1], new Element()]));
  const get = id => {
    assert.ok(elements.has(id), id);
    return elements.get(id);
  };
  for (const [, id, value] of page.matchAll(/<select id="([^"]+)">\s*<option value="([^"]+)"/g)) {
    get(id).value = value;
  }
  const document = {
    addEventListener() {}, getElementById: get, createElement: () => new Element(),
    querySelector: () => new Element(), querySelectorAll: () => []
  };
  const window = {
    addEventListener() {},
    localStorage: {
      getItem: key => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
      removeItem: key => values.delete(key)
    }
  };
  const context = vm.createContext({
    document, window, location: { search: '' }, URLSearchParams,
    setTimeout() {}, clearTimeout() {}
  });
  for (const script of scripts) vm.runInContext(script, context);
  return get;
}

test('one setting persists across reload, flips and withdraws independently of alerts', () => {
  const values = new Map();
  let get = load(values);
  assert.equal(get('projection').textContent, 'Locked');
  assert.equal(get('sw').hidden, true);
  get('verify-btn').click();
  assert.equal(get('choose').hidden, false);
  assert.equal(get('sw-state').textContent, 'No preference');
  get('choose-off').click();
  assert.equal(get('projection').textContent, 'Preview · OFF');
  get('alerts').click();
  get = load(values);
  assert.match(get('sw-state').textContent, /^OFF/);
  get('sw').click();
  assert.equal(get('sw').getAttribute('aria-checked'), 'true');
  assert.equal(get('projection').textContent, 'Preview · ON');
  get('withdraw').click();
  get = load(values);
  assert.equal(get('sw').hidden, true);
  assert.equal(get('choose').hidden, false);
  assert.match(get('sample-counts').textContent, /11 of 19 OFF/);
  assert.equal(get('alerts').getAttribute('aria-checked'), 'true');
  get('reset-settings').click();
  assert.equal(values.size, 0);
  assert.equal(get('projection').textContent, 'Locked');
});

test('a stale tab cannot overwrite a withdrawal it has not seen', () => {
  const values = new Map();
  const first = load(values);
  first('verify-btn').click();
  first('choose-on').click();
  const second = load(values);
  first('withdraw').click();
  second('sw').click();
  assert.match(second('sw-status').textContent, /changed elsewhere/);
  assert.equal(load(values)('sw-state').textContent, 'No preference');
});

test('verification lapse removes only the personal choice and never restores it', () => {
  const get = load();
  get('identity-case').value = 'revoked';
  get('test-proof').click();
  assert.equal(get('choose').hidden, true);
  get('verify-btn').click();
  get('choose-off').click();
  get('expire').click();
  assert.match(get('sw-state').textContent, /lapsed/);
  assert.equal(get('projection').textContent, 'Preview · ON');
  get('verify-btn').click();
  assert.equal(get('sw-state').textContent, 'No preference');
});

test('review milestones cannot grant consent or override the simulated lease', () => {
  const get = load();
  get('ramp-case').value = 'review';
  get('ramp-case').onchange();
  assert.match(get('ramp-result').textContent, /Ready for review · Locked/);
  assert.equal(get('projection').textContent, 'Locked');
  assert.equal(get('try-lease').disabled, true);
  get('verify-btn').click();
  get('choose-off').click();
  get('try-lease').click();
  assert.equal(get('view-industry').hidden, false);
  assert.equal(get('sim-signal').disabled, true);
  for (const hours of [18, 12, 6, 0]) {
    get('sim-advance').click();
    assert.equal(get('ring-txt').textContent, hours + 'h');
  }
  assert.equal(get('lease-big').textContent, 'Rollout paused');
  assert.equal(get('sim-advance').disabled, true);
});
