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
    constructor(tag) { this.tag = tag; }
    attrs = {};
    children = [];
    classList = { add() {}, remove() {} };
    set textContent(value) { this.children = value === '' ? [] : [String(value)]; }
    get textContent() { return this.children.map(node => node.textContent ?? node).join(''); }
    addEventListener(name, handler) { this['on' + name] = handler; }
    append(...nodes) { this.children.push(...nodes); }
    appendChild(node) { this.append(node); }
    replaceChildren(...nodes) { this.children = nodes; }
    setAttribute(key, value) { this.attrs[key] = value; }
    getAttribute(key) { return this.attrs[key]; }
    focus() { document.activeElement = this; }
    closest(selector) {
      assert.equal(selector, '[hidden], :disabled');
      return this.hidden || this.disabled ? this : this.parentElement?.closest(selector);
    }
    scrollIntoView() {}
    querySelector(tag) {
      for (const child of this.children) {
        const match = child.tag === tag ? child : child.querySelector?.(tag);
        if (match) return match;
      }
    }
    click() {
      assert.ok(!this.closest('[hidden], :disabled'), 'control must be available');
      this.focus();
      this.onclick();
    }
  }
  const elements = new Map([...page.matchAll(/\bid="([^"]+)"/g)].map(m => [m[1], new Element()]));
  const get = id => {
    assert.ok(elements.has(id), id);
    return elements.get(id);
  };
  get('choose-on').parentElement = get('choose-off').parentElement = get('choose');
  get('try-lease').parentElement = get('preview');
  for (const [, id, value] of page.matchAll(/<select id="([^"]+)">\s*<option value="([^"]+)"/g)) {
    get(id).value = value;
  }
  get.styles = [...page.matchAll(/<button data-style="([^"]+)"/g)].map(([, style]) => {
    const button = new Element();
    button.setAttribute('data-style', style);
    return button;
  });
  const document = {
    addEventListener() {}, getElementById: get, createElement: tag => new Element(tag),
    querySelector: () => new Element(), querySelectorAll: selector => selector === '.styles button' ? get.styles : []
  };
  const window = {
    addEventListener(name, handler) { this['on' + name] = handler; },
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
  get.focused = () => document.activeElement;
  get.enter = (repeat = false) => {
    const target = document.activeElement;
    let cancelled = false;
    target.onkeydown?.({key: 'Enter', repeat, preventDefault() { cancelled = true; }});
    if (!cancelled && target.onclick) target.click();
  };
  get.refresh = () => window.onpageshow();
  return get;
}

test('a second Enter cannot make a choice after verification or undo a withdrawal', () => {
  const get = load();
  for (const id of ['verify-btn', 'choose-off', 'withdraw', 'choose-on', 'withdraw']) {
    get(id).click();
    assert.equal(get.focused(), get('sw-state'), id);
    get.enter();
    const expected = {'choose-on': 'ON', 'choose-off': 'OFF'}[id] || 'No preference';
    assert.ok(get('sw-state').textContent.startsWith(expected));
  }
  assert.match(page, /id="sw-state" tabindex="-1"/);
});

test('holding Enter toggles each switch once, and a fresh press toggles it back', () => {
  const get = load();
  get('verify-btn').click();
  get('choose-off').click();
  for (const id of ['sw', 'alerts']) {
    get(id).focus();
    get.enter();
    get.enter(true);
    assert.equal(get(id).getAttribute('aria-checked'), 'true', id);
    get.enter();
    assert.equal(get(id).getAttribute('aria-checked'), 'false', id);
  }
});

test('refreshing from another tab moves focus only when its target disappears', () => {
  const values = new Map();
  const first = load(values);
  first('verify-btn').click();
  const second = load(values);
  second('choose-off').focus();
  first('choose-on').click();
  second.refresh();
  assert.equal(second.focused(), second('sw-state'));
  second('alerts').focus();
  first('withdraw').click();
  second.refresh();
  assert.equal(second.focused(), second('alerts'));
  second('try-lease').focus();
  first('reset-settings').click();
  second.refresh();
  assert.equal(second.focused(), second('sw-state'));
  assert.equal(second('projection').textContent, 'Locked');
});

test('a verification message cannot outlive a reset or lapse in another tab', () => {
  const values = new Map();
  const first = load(values);
  first('test-proof').click();
  const second = load(values);
  second('alerts').click();
  first.refresh();
  assert.match(first('proof-result').textContent, /Sample verified/);
  second('reset-settings').click();
  first.refresh();
  assert.equal(first('projection').textContent, 'Locked');
  assert.equal(first('proof-result').textContent, '');

  first('test-proof').click();
  second.refresh();
  second('expire').click();
  first('choose-off').click();
  assert.match(first('sw-status').textContent, /changed elsewhere/);
  assert.equal(first('proof-result').textContent, '');
});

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
  assert.equal(second.focused(), second('sw-state'));
  assert.equal(load(values)('sw-state').textContent, 'No preference');
});

test('clearing an older tab shows newer settings before allowing a reset', () => {
  for (const action of ['sw', 'withdraw', 'alerts']) {
    const values = new Map();
    const first = load(values);
    first('verify-btn').click();
    first('choose-on').click();
    const second = load(values);
    first(action).click();
    const saved = new Map(values);
    second('reset-settings').click();
    assert.equal(second.focused(), second('sw-state'));
    second.enter();
    assert.match(second('sw-status').textContent, /changed elsewhere/);
    assert.equal(second('sw-state').textContent, first('sw-state').textContent);
    assert.equal(second('alert-preview').hidden, first('alert-preview').hidden);
    assert.deepEqual(values, saved);
    second('reset-settings').click();
    assert.equal(values.size, 0);
  }
});

test('a stale alert switch never reverses the same choice in another tab', () => {
  const values = new Map();
  const first = load(values);
  const second = load(values);
  for (const enabled of [true, false]) {
    first('alerts').click();
    second('alerts').click();
    assert.equal(second('alert-preview').hidden, !enabled);
    assert.equal(load(values)('alert-preview').hidden, !enabled);
  }
});

test('simulating a lapse in a stale tab preserves a newer choice or withdrawal', () => {
  for (const [action, expected] of [['sw', 'OFF · Pause rollout'], ['withdraw', 'No preference']]) {
    const values = new Map();
    const first = load(values);
    first('verify-btn').click();
    first('choose-on').click();
    const second = load(values);
    first(action).click();
    const saved = new Map(values);
    second('expire').click();
    assert.match(second('sw-status').textContent, /changed elsewhere/);
    assert.equal(second('sw-state').textContent, expected);
    assert.deepEqual(values, saved);
  }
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
  assert.equal(get.focused(), get('sw-state'));
  assert.equal(get('projection').textContent, 'Preview · ON');
  get('verify-btn').click();
  assert.equal(get('sw-state').textContent, 'No preference');
});

test('fictional alerts can be read without choosing or subscribing', () => {
  const get = load();
  assert.equal(get('alert-preview').hidden, true);
  assert.equal(get('bt-list').children.length, 3);
  for (const card of get('bt-list').children) {
    card.click();
    assert.match(get('d-sub').textContent, /Fictional example/);
    assert.equal(get('drawer').getAttribute('aria-hidden'), 'false');
    get('d-close').click();
    assert.equal(get.focused(), card);
  }
  assert.equal(get('projection').textContent, 'Locked');
  assert.equal(get('alerts').getAttribute('aria-checked'), 'false');
});

test('the three detail styles show the same example and preserve the rules link', () => {
  const get = load();
  const body = get('d-body');
  get('bt-list').children[0].click();
  assert.match(body.textContent, /translate a document/);
  assert.equal(body.querySelector('a').href, '#official-rules');
  const [bulletin, lanes, countdown] = get.styles;
  lanes.click();
  assert.deepEqual(body.children.map(row => row.className), ['lane drop', 'lane pause']);
  assert.match(body.textContent, /Offline translation/);
  countdown.click();
  assert.match(body.textContent, /All libraries connected/);
  const steps = body.children.find(node => node.className === 'steps').children;
  assert.equal(steps.length, 4);
  assert.equal(steps.filter(step => step.className === 'done').length, 3);
  bulletin.click();
  assert.deepEqual(get.styles.map(b => b.getAttribute('aria-pressed')), ['true', 'false', 'false']);
  assert.match(body.textContent, /Free at participating libraries/);
});

test('the README demo reaches expiry after withdrawal and a fresh OFF choice', () => {
  const values = new Map();
  let get = load(values);
  get('verify-btn').click();
  get('choose-on').click();
  get('alerts').click();
  get = load(values);
  get('withdraw').click();
  assert.equal(get('sw-state').textContent, 'No preference');
  assert.equal(get('alert-preview').hidden, false);
  assert.equal(get('projection').textContent, 'Preview · ON');
  for (const example of ['start','pilot','majority','holdout','tier','access','review']) {
    get('ramp-case').value = example;
    get('ramp-case').onchange();
    assert.match(get('ramp-result').textContent, /· Locked/);
    assert.equal(get('sw-state').textContent, 'No preference');
  }
  get('choose-off').click();
  assert.equal(get('sample-counts').textContent.match(/12 of 20 OFF/g).length, 2);
  get('try-lease').click();
  for (let i = 0; i < 4; i++) get('sim-advance').click();
  assert.equal(get('lease-big').textContent, 'Rollout paused');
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
  assert.equal(get.focused(), get('lease-big'));
  assert.match(page, /id="lease-big" tabindex="-1"/);
});
