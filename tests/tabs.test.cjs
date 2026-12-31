// Pin the live update between two open tabs. The settings suite reloads a tab
// through pageshow; this file fires the storage event the page actually listens for.
'use strict';
const {test} = require('node:test');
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
    hidden: false,
    addEventListener(name, handler) { this['on' + name] = handler; },
    getElementById: get,
    createElement: tag => new Element(tag),
    querySelector: () => new Element(),
    querySelectorAll: selector => selector === '.styles button' ? get.styles : []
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
  get.storage = key => window.onstorage({ key });
  get.show = () => { document.hidden = false; document.onvisibilitychange(); };
  return get;
}

test('a storage event shows a saved choice in the other tab', () => {
  const values = new Map();
  const first = load(values);
  first('verify-btn').click();
  first('choose-on').click();
  const second = load(values);
  assert.match(second('sw-state').textContent, /^ON/);
  first('sw').click();
  assert.match(second('sw-state').textContent, /^ON/);
  second.storage('rsi.demo.preference.v1');
  assert.match(second('sw-state').textContent, /^OFF/);
});

test('a storage event shows an alert change in the other tab', () => {
  const values = new Map();
  const first = load(values);
  const second = load(values);
  assert.equal(second('alert-preview').hidden, true);
  first('alerts').click();
  assert.equal(second('alert-preview').hidden, true);
  second.storage('rsi.demo.alerts.v1');
  assert.equal(second('alert-preview').hidden, false);
});

test('returning to a tab shows a withdrawal saved elsewhere', () => {
  const values = new Map();
  const first = load(values);
  first('verify-btn').click();
  first('choose-off').click();
  const second = load(values);
  first('withdraw').click();
  assert.match(second('sw-state').textContent, /^OFF/);
  second.show();
  assert.equal(second('sw-state').textContent, 'No preference');
});
