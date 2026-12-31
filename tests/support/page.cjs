// A stand-in for the browser, just enough to run the demo page's own script.
// It has elements, storage, an address and the events the page listens for,
// and nothing else: no layout, no focus order, no real key events. `search` is
// the part of the address after the question mark and `stored` is what the
// browser already keeps for the page.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const page = fs.readFileSync(path.join(__dirname, '../../demo/index.html'), 'utf8');

// The text of every script element in a page. Tag names are found without
// regard to case, and a closing tag may carry spaces, as browsers allow. A
// pattern that expects one exact spelling would skip such a script.
function scriptsOf(html) {
  const lower = html.toLowerCase(), found = [];
  // The tag name has to end where it is found. "<scripting>" is another element.
  const tag = (name, from) => {
    for (let at = lower.indexOf(name, from); at >= 0; at = lower.indexOf(name, at + 1))
      if (/[\s>/]/.test(lower[at + name.length] ?? '')) return at;
    return -1;
  };
  for (let at = 0; ;) {
    const open = tag('<script', at);
    const start = open < 0 ? -1 : lower.indexOf('>', open);
    const end = start < 0 ? -1 : tag('</script', start);
    if (end < 0) break;
    found.push(html.slice(start + 1, end));
    const close = lower.indexOf('>', end);
    at = close < 0 ? lower.length : close + 1;
  }
  return found;
}
const scripts = scriptsOf(page);

// Remove comments from JavaScript, keeping the text of strings as it is.
function withoutComments(source) {
  let out = '';
  for (let i = 0; i < source.length;) {
    const c = source[i], two = source.slice(i, i + 2);
    if (two === '//') while (i < source.length && source[i] !== '\n') i++;
    else if (two === '/*') i = source.indexOf('*/', i + 2) < 0 ? source.length : source.indexOf('*/', i + 2) + 2;
    else if (c === "'" || c === '"' || c === '`') {
      let j = i + 1;
      while (j < source.length && source[j] !== c) j += source[j] === '\\' ? 2 : 1;
      out += source.slice(i, j + 1);
      i = j + 1;
    } else { out += c; i++; }
  }
  return out;
}

// Every short piece of text and every number in the page's own code. Code that
// compares an input with a fixed value has to name that value, so a test can
// try these where a guess would miss.
const code = withoutComments(scripts.join('\n'));
const literals = [...new Set([
  ...[...code.matchAll(/(['"`])((?:(?!\1)[^\\\n])*)\1/g)].map(m => m[2]).filter(text => text.length <= 24),
  ...[...code.matchAll(/\b\d+(?:\.\d+)?\b/g)].map(m => m[0])])];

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
  // Buttons the page finds by their class. They have no id of their own.
  // They are named here by the selector that finds them.
  const extras = new Map(styles.map(button => ['.styles button ' + button.getAttribute('data-style'), button]));
  const find = id => extras.get(id) ?? $(id);
  const one = selector => {
    if (!extras.has(selector)) extras.set(selector, new Element());
    return extras.get(selector);
  };
  // What the page listens for on the whole document and on the window.
  const listeners = [];
  const document = {hidden: false, addEventListener(name, handler) { listeners.push(['document', name, handler]); },
    getElementById: $, createElement: tag => new Element(tag),
    querySelector: one, querySelectorAll: selector => selector === '.styles button' ? styles : []};
  // What the page asks its surroundings for. A test can check this list
  // instead of searching the page's source for names.
  const reads = {address: new Set(), location: new Set(), storage: new Set(), other: new Set()};
  class Params extends URLSearchParams {
    get(name) { reads.address.add(String(name)); return super.get(name); }
    getAll(name) { reads.address.add(String(name)); return super.getAll(name); }
    has(name, ...rest) { reads.address.add(String(name)); return super.has(name, ...rest); }
    // Listing the parameters counts as reading all of them.
    keys() { reads.address.add('*'); return super.keys(); }
    values() { reads.address.add('*'); return super.values(); }
    entries() { reads.address.add('*'); return super.entries(); }
    forEach(...args) { reads.address.add('*'); return super.forEach(...args); }
    toString() { reads.address.add('*'); return super.toString(); }
    [Symbol.iterator]() { reads.address.add('*'); return super[Symbol.iterator](); }
    get size() { reads.address.add('*'); return super.size; }
  }
  const noting = (object, into) => new Proxy(object, {
    get(target, key) { if (typeof key === 'string') into.add(key); return target[key]; },
    has(target, key) { if (typeof key === 'string') into.add(key); return key in target; }});
  const storage = {
    getItem(key) { reads.storage.add(String(key)); return values.get(String(key)) ?? null; },
    setItem(key, value) { reads.storage.add(String(key)); values.set(String(key), String(value)); },
    removeItem(key) { reads.storage.add(String(key)); values.delete(String(key)); },
    key(index) { reads.storage.add('*'); return [...values.keys()][index] ?? null; },
    clear() { reads.storage.add('*'); values.clear(); },
    get length() { reads.storage.add('*'); return values.size; }};
  const window = {addEventListener(name, handler) { listeners.push(['window', name, handler]); this['on' + name] = handler; },
    localStorage: storage};
  // Other places a page could keep or fetch a setting. None is provided. Use is noted.
  const sandbox = {document, window, location: noting({search}, reads.location), URLSearchParams: Params,
    setTimeout() {}, clearTimeout() {}};
  const absent = name => ({get() { reads.other.add(name); return undefined; }, configurable: true});
  for (const name of ['sessionStorage', 'indexedDB', 'fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'navigator']) {
    Object.defineProperty(sandbox, name, absent(name));
    Object.defineProperty(window, name, absent(name));
  }
  Object.defineProperty(document, 'cookie', {get() { reads.other.add('document.cookie'); return ''; },
    set() { reads.other.add('document.cookie'); }});
  const context = vm.createContext(sandbox);
  for (const script of scripts) vm.runInContext(script, context);
  // Every element the page gave a handler to, whatever the event.
  const handlers = id => Object.keys(find(id)).filter(key => /^on[a-z]+$/.test(key) && typeof find(id)[key] === 'function');
  const controls = [...elements.keys(), ...extras.keys()].filter(id => handlers(id).length > 0);
  const happening = (target, more) => ({target, key: 'Enter', preventDefault() {}, stopPropagation() {}, ...more});
  // Use a control the way a visitor could: press it or change it. A hidden or
  // disabled one cannot be used. Afterwards the page draws itself again, as it
  // does when a tab returns. Pass redraw = false to see what the control itself
  // left on the page. To press a key on it instead, pass an event with a type,
  // such as {type: 'keydown', key: 'Escape'}.
  function use(id, value, redraw = true, event = {}) {
    const element = find(id);
    if (element.hidden || element.disabled) return false;
    if (value !== undefined) element.value = value;
    for (const h of handlers(id).filter(h => event.type ? h === 'on' + event.type : !h.startsWith('onkey'))) {
      // A handler may need more of a browser than this stand-in has. What
      // counts is what the page shows afterwards, so an error here is ignored.
      try { element[h].call(element, happening(element, event)); } catch {}
    }
    if (redraw) window.onpageshow?.();
    return true;
  }
  // What the page listens for beyond single controls, such as "document keydown".
  const heard = () => [...new Set(listeners.map(([on, name]) => on + ' ' + name))];
  // Send such an event to the page. Returns false if the page does not listen for it.
  function fire(what, event = {}) {
    const target = document.activeElement ?? find(controls[0]);
    let ran = false;
    for (const [on, name, handler] of listeners) {
      if (on + ' ' + name !== what) continue;
      ran = true;
      try { handler.call(on === 'window' ? window : document, happening(target, {type: name, ...event})); } catch {}
    }
    return ran;
  }
  // The page draws itself again, as it does when a tab returns.
  const redraw = () => window.onpageshow?.();
  return {$, values, controls, options, handlers, use, heard, fire, redraw, reads};
}

module.exports = {openPage, page, scripts, scriptsOf, withoutComments, literals};
