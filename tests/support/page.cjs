// A stand-in for the browser, just enough to run the demo page's own script.
// It has elements, storage and an address, and nothing else: no layout, no
// focus order, no real key events. `search` is the part of the address after
// the question mark and `stored` is what the browser already keeps for the page.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const page = fs.readFileSync(path.join(__dirname, '../../demo/index.html'), 'utf8');
const scripts = [...page.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);

function openPage({search = '', stored = []} = {}) {
  const values = new Map(stored);
  class Element {
    constructor(tag) { this.tag = tag; this.attrs = {}; this.children = []; this.dataset = {}; this.style = {}; }
    classList = {add() {}, remove() {}, toggle() {}, contains: () => false};
    set textContent(value) { this.children = value === '' ? [] : [String(value)]; }
    get textContent() { return this.children.map(node => node.textContent ?? node).join(''); }
    addEventListener(name, handler) { this['on' + name] = handler; }
    append(...nodes) { this.children.push(...nodes); }
    appendChild(node) { this.append(node); }
    replaceChildren(...nodes) { this.children = nodes; }
    setAttribute(key, value) { this.attrs[key] = String(value); }
    getAttribute(key) { return this.attrs[key] ?? null; }
    removeAttribute(key) { delete this.attrs[key]; }
    focus() { document.activeElement = this; }
    closest() { return this.hidden || this.disabled ? this : null; }
    scrollIntoView() {}
    querySelector() {}
    querySelectorAll() { return []; }
  }
  const elements = new Map([...page.matchAll(/\bid="([^"]+)"/g)].map(m => [m[1], new Element()]));
  const $ = id => {
    assert(elements.has(id), 'the page has no element called ' + id);
    return elements.get(id);
  };
  const options = new Map([...page.matchAll(/<select id="([^"]+)">([\s\S]*?)<\/select>/g)]
    .map(m => [m[1], [...m[2].matchAll(/<option value="([^"]+)"/g)].map(o => o[1])]));
  for (const [id, list] of options) $(id).value = list[0];
  const styles = [...page.matchAll(/<button data-style="([^"]+)"/g)].map(([, style]) => {
    const button = new Element();
    button.setAttribute('data-style', style);
    return button;
  });
  const document = {addEventListener() {}, getElementById: $, createElement: tag => new Element(tag),
    querySelector: () => new Element(), querySelectorAll: selector => selector === '.styles button' ? styles : []};
  const window = {addEventListener(name, handler) { this['on' + name] = handler; },
    localStorage: {getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)),
      removeItem: key => values.delete(key)}};
  const context = vm.createContext({document, window, location: {search}, URLSearchParams,
    setTimeout() {}, clearTimeout() {}});
  for (const script of scripts) vm.runInContext(script, context);
  const controls = [...elements.keys()].filter(id =>
    ['onclick', 'onchange', 'oninput', 'ontoggle'].some(h => typeof $(id)[h] === 'function'));
  // Use a control the way a visitor could. A hidden or disabled one cannot be used.
  // Afterwards the page draws itself again, as it does when a tab returns.
  // Pass redraw = false to see what the control itself left on the page.
  function use(id, value, redraw = true) {
    const element = $(id);
    if (element.hidden || element.disabled) return false;
    if (value !== undefined) element.value = value;
    for (const h of ['onclick', 'onchange', 'oninput', 'ontoggle']) {
      if (typeof element[h] !== 'function') continue;
      // A handler may need more of a browser than this stand-in has. What
      // counts is what the page shows afterwards, so an error here is ignored.
      try { element[h].call(element, {target: element, key: 'Enter', preventDefault() {}}); } catch {}
    }
    if (redraw) window.onpageshow?.();
    return true;
  }
  return {$, values, controls, options, use};
}

module.exports = {openPage, page, scripts};
