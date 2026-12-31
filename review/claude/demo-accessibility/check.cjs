// Accessibility checks for demo/index.html, using real key events in headless Chrome.
// Usage: node check.cjs [ChromeDriver port, default 9541]
// CHROMEDRIVER can name another driver; "chromedriver" on PATH is the default.
// Each line states the accessible behaviour that is wanted. FAIL means the page does not have it.
// Reads the page only. All data is the demo's own fictional data in a temporary Chrome profile.
'use strict';
const {spawn} = require('node:child_process');
const {join} = require('node:path');
const {pathToFileURL} = require('node:url');
const port = Number(process.argv[2] || 9541);
const demo = pathToFileURL(join(__dirname, '../../../demo/index.html')).href;
const K = {tab: '\uE004', enter: '\uE006', shift: '\uE008', esc: '\uE00C', space: '\uE00D', left: '\uE012', right: '\uE014', down: '\uE015'};
const KEYS = [['Enter', K.enter], ['Space', K.space]];
const base = 'http://127.0.0.1:' + port;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = 0, passed = 0;
function check(id, name, ok, seen) {
  ok ? passed++ : failed++;
  console.log((ok ? 'PASS ' : 'FAIL ') + id + ' ' + name + (seen === undefined ? '' : ' | saw: ' + (typeof seen === 'string' ? seen : JSON.stringify(seen))));
}
const info = (name, seen) => console.log('INFO ' + name + ' | ' + (typeof seen === 'string' ? seen : JSON.stringify(seen)));
async function call(path, data, method) {
  const r = await fetch(base + path, {method: method ?? (data ? 'POST' : 'GET'), headers: {'Content-Type': 'application/json'},
    body: data ? JSON.stringify(data) : undefined, signal: AbortSignal.timeout(20000)});
  const {value} = await r.json();
  if (!r.ok) throw new Error(path.split('/').slice(3).join('/') + ': ' + value.message);
  return value;
}
const HELPERS = `
  const $ = id => document.getElementById(id);
  const shown = e => !!(e && e.checkVisibility({visibilityProperty: true}));
  const text = e => (e?.textContent ?? '').replace(/\\s+/g, ' ').trim();
  const nameOf = e => !e || e === document.body ? 'BODY' : e.id || (e.dataset.style ? 'style-' + e.dataset.style : '') ||
    (e.tagName === 'SUMMARY' ? 'summary:' + text(e.firstElementChild || e).slice(0, 24) : '') ||
    e.tagName.toLowerCase() + ':' + text(e).slice(0, 24);
  const rgba = c => { const m = c.match(/[\\d.]+/g).map(Number); return [m[0], m[1], m[2], m[3] ?? 1]; };
  const over = (a, b) => [0, 1, 2].map(i => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
  const lum = c => { const f = c.slice(0, 3).map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
    return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return Math.round((x + .05) / (y + .05) * 100) / 100; };
  const backdrop = e => { const s = []; for (let n = e; n; n = n.parentElement) { const c = rgba(getComputedStyle(n).backgroundColor); s.push(c); if (c[3] === 1) break; }
    return s.reverse().reduce((b, c) => over(c, b), [255, 255, 255, 1]); };
`;

async function main() {
  const driver = spawn(process.env.CHROMEDRIVER || 'chromedriver', ['--port=' + port], {stdio: 'ignore'});
  let spawnError; driver.on('error', e => { spawnError = e; });
  let s;
  try {
    for (let i = 0; ; i++) {
      if (spawnError) throw spawnError;
      try { await call('/status'); break; } catch (e) { if (i > 80) throw e; await sleep(100); }
    }
    const made = await call('/session', {capabilities: {alwaysMatch: {browserName: 'chrome', 'goog:chromeOptions': {args:
      ['--headless', '--no-sandbox', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND', '--window-size=1000,900']}}}});
    s = '/session/' + made.sessionId;
    info('Chrome', made.capabilities.browserVersion);
    await audit(s);
    console.log(`TOTAL ${passed} passed, ${failed} failed`);
    if (failed) process.exitCode = 1;
  } finally {
    if (s) await call(s, undefined, 'DELETE').catch(() => {});
    driver.kill();
  }
}

async function audit(s) {
  const run = script => call(s + '/execute/sync', {script: HELPERS + script, args: []});
  const cdp = (cmd, params = {}) => call(s + '/goog/cdp/execute', {cmd, params});
  const load = (query = '') => call(s + '/url', {url: demo + query});
  const reload = () => call(s + '/refresh', {});
  const fresh = async (query = '') => { await load(); await run('localStorage.clear()'); await load(query); if (!query) await reload(); };
  async function send(...keys) {
    const a = keys.map(value => ({type: 'keyDown', value})).concat([...keys].reverse().map(value => ({type: 'keyUp', value})));
    await call(s + '/actions', {actions: [{type: 'key', id: 'kb', actions: a}]});
  }
  // One held key: a first press, then automatic repeats, then release.
  async function hold(repeats = 4) {
    const key = {key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r', unmodifiedText: '\r'};
    for (let i = 0; i <= repeats; i++) await cdp('Input.dispatchKeyEvent', {type: 'keyDown', ...key, autoRepeat: i > 0});
    await cdp('Input.dispatchKeyEvent', {type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13});
  }
  const focus = sel => run(`const e = document.querySelector(${JSON.stringify(sel)}); e.focus(); return document.activeElement === e;`);
  const active = () => run('return nameOf(document.activeElement);');
  const press = async (sel, key = K.enter) => { if (!await focus(sel)) throw new Error('cannot focus ' + sel); await send(key); };
  const state = () => run(`return [text($('sw-state')), $('alerts').getAttribute('aria-checked'), shown($('alert-preview'))];`);
  const aria = async sel => { const e = Object.values(await call(s + '/element', {using: 'css selector', value: sel}))[0];
    return [await call(`${s}/element/${e}/computedrole`), await call(`${s}/element/${e}/computedlabel`)]; };
  const ax = async () => (await cdp('Accessibility.getFullAXTree')).nodes.filter(n => !n.ignored)
    .map(n => ({role: n.role?.value, name: n.name?.value ?? '', description: n.description?.value ?? '',
      checked: n.properties?.find(p => p.name === 'checked')?.value.value}));
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const openAll = () => run(`document.querySelectorAll('details').forEach(d => d.open = true);`);

  // ---- Part A: README "Try the demo" ----
  await fresh();
  check('A1', 'tab "Public settings" exists', await run(`return text($('tab-public'))`) === 'Public settings');
  const exact = (t, sel) => run(`return [...document.querySelectorAll(${JSON.stringify(sel)})].filter(shown).some(e => text(e) === ${JSON.stringify(t)})`);
  check('A2', 'button "Try sandbox"', await exact('Try sandbox', 'button'));
  await press('#verify-btn');
  // The README walkthrough names these two buttons. It was corrected in pull request 20.
  check('A3', 'button is labelled exactly "ON · Continue", as the README says', await exact('ON · Continue', 'button'), await run(`return text($('choose-on'))`));
  check('A4', 'button is labelled exactly "OFF · Pause", as the README says', await exact('OFF · Pause', 'button'), await run(`return text($('choose-off'))`));
  check('A5', 'label "Breakthrough alerts"', await exact('Breakthrough alerts', 'strong'));
  await press('#choose-on'); await press('#alerts');
  check('A6', 'ON chosen, alerts on, no storage warning', eq(await state(), ['ON · Continue rollout', 'true', true]) && await run(`return $('storage-note').hidden`), await state());
  await reload();
  check('A7', 'both survive a reload', eq(await state(), ['ON · Continue rollout', 'true', true]), await state());
  check('A8', 'button "Withdraw preference"', await exact('Withdraw preference', 'button'));
  await press('#withdraw');
  check('A9', 'withdrawal clears the preference and keeps the alert preview', eq(await state(), ['No preference', 'true', true]), await state());
  check('A10', 'label "Global activation"', await exact('Global activation', 'summary span'));
  await press('#ramp > summary');
  const examples = [];
  await focus('#ramp-case');
  for (let i = 0; i < 7; i++) { if (i) await send(K.down); examples.push(await run(`return $('ramp-case').selectedOptions[0].text + ' => ' + $('ramp-result').textContent.split('\\n')[0]`)); }
  check('A11', 'seven examples, each locked', new Set(examples).size === 7 && examples.every(e => /Locked$/.test(e)), examples);
  check('A12', 'label "Your preference"', await exact('Your preference', 'strong'));
  await press('#choose-off');
  check('A13', 'label "Collective result"', await exact('Collective result', 'summary span'));
  await press('#collective > summary');
  const counts = await run(`return $('sample-counts').innerText`);
  check('A14', '12 of 20 OFF on both days', (counts.match(/12 of 20 OFF/g) || []).length === 2, counts);
  check('A15', 'button "Preview the 24-hour lease"', await exact('Preview the 24-hour lease', 'button'));
  await press('#try-lease');
  check('A16', 'preview starts with 24h on the lease', await run(`return $('ring-txt').textContent`) === '24h');
  check('A17', 'button "Advance 6 hours"', await exact('Advance 6 hours', 'button'));
  const steps = [];
  for (let i = 0; i < 4; i++) { await press('#sim-advance'); steps.push(await run(`return $('ring-txt').textContent + ' ' + $('lease-big').textContent`)); }
  check('A18', 'four advances end with "Rollout paused"', steps[3] === '0h Rollout paused', steps);
  await press('#tab-public'); await openAll();
  check('A19', '"Human verification" and "Clear demo settings" exist', await exact('Human verification', 'summary span') && await exact('Clear demo settings', 'button'));
  const days = await run(`const r = JSON.parse(localStorage.getItem('rsi.demo.preference.v1')); return (r.until - r.verifiedAt) / 86400000`);
  check('A20', 'sample verification lasts 90 days', days === 90, days);
  await press('#reset-settings');
  check('A21', 'Clear demo settings resets everything', eq(await state(), ['Locked · Demo only', 'false', false]), await state());

  // ---- Two tabs sharing saved settings (this paragraph is in REVIEW.md) ----
  await fresh(); await press('#verify-btn'); await press('#choose-on');
  const one = await call(s + '/window');
  const two = (await call(s + '/window/new', {type: 'tab'})).handle;
  const go = handle => call(s + '/window', {handle});
  await go(two); await load(); await focus('#alerts');
  await go(one); await press('#sw'); await press('#alerts'); await sleep(300);
  await go(two);
  check('T1', 'a second tab shows the new choice and alerts', eq(await state(), ['OFF · Pause rollout', 'true', true]), await state());
  check('T2', 'the update does not move focus in the second tab', await active() === 'alerts', await active());
  // Withhold the storage event so that the second tab is still out of date when it clears.
  await reload();
  await run(`addEventListener('storage', e => e.stopImmediatePropagation(), true); document.querySelectorAll('details').forEach(d => d.open = true);
    const r = JSON.parse(localStorage.getItem('rsi.demo.preference.v1')); r.revision++; r.choice = 'ON'; localStorage.setItem('rsi.demo.preference.v1', JSON.stringify(r));`);
  await press('#reset-settings');
  const kept = [...await state(), await run(`return text($('sw-status'))`), await active()];
  check('T3', 'clearing a stale tab shows the newer settings and asks for review', kept[0] === 'ON · Continue rollout' && /Review it/.test(kept[3]), kept);
  await call(s + '/window', undefined, 'DELETE'); await go(one);

  // ---- Reachability, order, focus indicator ----
  async function walk(label) {
    await reload(); await openAll(); // Reloading puts the Tab starting point at the top.
    const wanted = await run(`return [...document.querySelectorAll('button, a[href], input, select, summary')].filter(e => shown(e) && !e.disabled && e.tabIndex >= 0 && !e.closest('[inert]')).map(nameOf)`);
    const stops = [];
    for (let i = 0; i < wanted.length + 6; i++) {
      await send(K.tab);
      const at = await run(`const e = document.activeElement, c = getComputedStyle(e), b = e.getBoundingClientRect();
        return {n: nameOf(e), y: Math.round(b.top + scrollY), x: Math.round(b.left), tag: e.tagName,
          ring: c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) >= 2, contrast: ratio(rgba(c.outlineColor), backdrop(e.parentElement || e)),
          inView: b.bottom > 0 && b.top < innerHeight}`);
      if (at.n === 'BODY' || (stops.length && at.n === stops[0].n)) break;
      stops.push(at);
    }
    const names = stops.map(x => x.n);
    check('K1', label + ': Tab reaches every control', wanted.every(n => names.includes(n)), {controls: wanted.length, stops: stops.length, missed: wanted.filter(n => !names.includes(n))});
    check('K2', label + ': every stop has an outline of at least 2px and 3:1', stops.every(x => x.ring && x.contrast >= 3), {lowest: Math.min(...stops.map(x => x.contrast)), without: stops.filter(x => !x.ring).map(x => x.n)});
    const back = stops.filter((x, i) => i && (x.y < stops[i - 1].y - 12) && x.x <= stops[i - 1].x).map(x => x.n);
    check('K3', label + ': focus order follows the visual order and stays in view', !back.length && stops.every(x => x.inView), {backwards: back});
    info(label + ' tab stops', names.join(' > '));
    const extra = stops.filter(x => !wanted.includes(x.n)).map(x => x.n);
    if (extra.length) info(label + ' stops that are not controls', extra);
  }
  await fresh(); await openAll(); await walk('public, locked');
  await press('#verify-btn'); await openAll(); await walk('public, no preference');
  await press('#choose-on'); await openAll(); await walk('public, ON');
  await fresh('?view=industry'); await openAll(); await walk('industry');

  // ---- Enter and Space ----
  const sig = `return JSON.stringify([text(document.body), [...document.querySelectorAll('[aria-checked],[aria-pressed],[aria-selected]')].map(e => [e.ariaChecked, e.ariaPressed, e.ariaSelected]),
    [...document.querySelectorAll('details')].map(d => d.open), [...document.querySelectorAll('button')].map(shown), $('drawer').inert])`;
  const setups = {
    locked: async () => { await fresh(); await openAll(); },
    neutral: async () => { await fresh(); await press('#verify-btn'); await openAll(); },
    chosen: async () => { await fresh(); await press('#verify-btn'); await press('#choose-on'); await openAll(); },
    industry: async () => { await fresh('?view=industry'); await openAll(); await press('#sim-signal'); },
    drawer: async () => { await fresh('?details=1&style=B'); },
    drawerA: async () => { await fresh('?details=1&style=A'); }
  };
  const targets = [['locked', '#verify-btn'], ['neutral', '#choose-on'], ['neutral', '#choose-off'], ['chosen', '#sw'], ['chosen', '#withdraw'],
    ['locked', '#alerts'], ['chosen', '#try-lease'], ['locked', '#test-proof'], ['chosen', '#expire'], ['chosen', '#reset-settings'],
    ['locked', '#collective > summary'], ['locked', '#ramp > summary'], ['locked', '#verification > summary'], ['locked', '#official-rules > summary'],
    ['locked', '#overview > summary'], ['locked', '.clause > summary'], ['locked', '#after'], ['locked', '#bt-list > .bt'],
    ['industry', '#sim-advance'], ['industry', '#sim-signal'], ['industry', '#sim-reset'], ['drawer', '[data-style="A"]'],
    ['drawer', '[data-style="D"]'], ['drawerA', '[data-style="B"]'], ['drawer', '#d-close']];
  for (const [keyName, key] of KEYS) {
    const dead = [], lost = [], landed = [];
    for (const [setup, sel] of targets) {
      await setups[setup](); const before = await run(sig);
      await press(sel, key);
      if (await run(sig) === before) dead.push(sel);
      const at = await active(); landed.push(sel + ' -> ' + at);
      if (at === 'BODY') lost.push(sel);
    }
    check('K4', keyName + ' works on ' + targets.length + ' buttons, switches and summaries', !dead.length, {noEffect: dead});
    check('K5', keyName + ' never loses focus to the page body', !lost.length, {lost});
    if (key === K.enter) info('where focus lands', landed.join('; '));
  }
  await fresh(); await openAll();
  await press('#ratified', K.space); await press('#validated', K.space); await press('#after');
  check('K6', 'Space ticks both sunset checkboxes and the result follows', /renewed.*Software publishes/.test(await run(`return text(document.querySelector('.example[aria-live]'))`)), await run(`return text(document.querySelector('.example[aria-live]'))`));
  await focus('#tab-public'); await send(K.right); const r1 = await active(); await send(K.left);
  check('K7', 'arrow keys move between the two views', r1 === 'tab-industry' && await active() === 'tab-public');

  // ---- Holding a key (slow release, common with switch or tremor) ----
  await fresh(); await focus('#alerts'); await hold();
  check('H1', 'holding Enter on Breakthrough alerts changes it once', (await state())[1] === 'true', await state());
  await press('#verify-btn'); await press('#choose-on'); await focus('#sw'); await hold();
  check('H2', 'holding Enter on the preference switch changes it once', (await state())[0] === 'OFF · Pause rollout', await state());
  await fresh('?view=industry'); await focus('#sim-advance'); await hold(1);
  let held = await run(`return $('sim-events').children.length - 1`);
  check('H3', 'holding Enter on Advance 6 hours advances once', held === 1, held + ' steps from one press with one repeat');
  await focus('#sim-reset'); await send(K.enter); await press('#sim-signal'); await focus('#sim-advance'); await hold(4);
  check('H3b', 'one long press does not run a whole lease to expiry', await run(`return $('lease-big').textContent`) !== 'Rollout paused', await run(`return $('ring-txt').textContent + ' ' + $('lease-big').textContent`));
  await fresh('?details=1'); await focus('#d-close'); await hold(1);
  check('H4', 'holding Enter on Close leaves the dialog closed', await run(`return $('drawer').inert`), 'focus on ' + await active());
  await fresh('?details=1&style=A'); await focus('#d-body a'); await hold(1);
  check('H5', 'holding Enter on Proposed rules leaves the rules open', await run(`return $('official-rules').open`), {open: await run(`return $('official-rules').open`), focus: await active()});

  // ---- Dialog ----
  await fresh(); await press('#bt-list > .bt');
  const dlg = await aria('#drawer');
  check('D1', 'details open as a named modal dialog and focus its title', eq(dlg, ['dialog', 'Offline translation']) && await active() === 'd-title' && await run(`return document.querySelector('.app').inert`), dlg);
  await send(K.shift, K.tab); const wrap = await active(); await send(K.tab);
  check('D2', 'Tab wraps inside the dialog', wrap === 'd-close' && await active() === 'style-A');
  await send(K.esc);
  check('D3', 'Escape closes it and returns to the same card', await run(`return document.activeElement === document.querySelector('.bt') && $('drawer').inert`));

  // ---- What a screen reader is given ----
  await fresh();
  const heard = {};
  const sw = async () => (await ax()).filter(n => n.role === 'switch' && /rollout/i.test(n.name));
  await press('#verify-btn'); heard.none = await sw();
  const noneRing = await run(`const c = getComputedStyle($('sw-state')); return [nameOf(document.activeElement), c.outlineStyle, c.outlineWidth]`);
  check('K8', 'the focused result text also shows an outline', eq(noneRing, ['sw-state', 'solid', '3px']), noneRing);
  await press('#choose-on'); heard.ON = await sw();
  await press('#sw'); heard.OFF = await sw();
  check('S1', 'with no preference the preference switch is absent from the accessibility tree', heard.none.length === 0, heard.none);
  check('S2', 'ON and OFF are distinguishable on the switch', heard.ON[0]?.checked === 'true' && heard.OFF[0]?.checked === 'false' && heard.ON[0].description !== heard.OFF[0].description, {ON: heard.ON[0], OFF: heard.OFF[0]});
  check('S3', 'the switch\'s accessible name contains its visible label "Your preference"', /Your preference/i.test(heard.ON[0].name), heard.ON[0].name);
  await press('#withdraw');
  info('role and name of the focused text after a choice', await aria('#sw-state'));
  await fresh(); await openAll();
  const controls = [];
  for (const sel of ['#tab-public', '#tab-industry', '#verify-btn', '#alerts', '#ramp-case', '#identity-case', '#test-proof', '#ratified', '#before', '#bt-list > .bt']) controls.push([sel, ...await aria(sel)]);
  check('S4', 'sampled controls all have a role and a name', controls.every(c => c[1] && c[1] !== 'generic' && c[2]), controls);

  const watch = `window.__log = []; window.__obs?.disconnect(); window.__was = new Map();
    const live = [...document.querySelectorAll('[role=status],[role=alert],[aria-live]')];
    const spoken = e => { if (!shown(e)) return ''; const c = e.cloneNode(true); c.querySelectorAll('[aria-hidden=true]').forEach(n => n.remove()); return text(c); };
    live.forEach(e => __was.set(e, spoken(e)));
    window.__read = () => live.filter(e => spoken(e) !== __was.get(e)).map(e => (e.id || e.className) + ': ' + spoken(e));`;
  const changed = async action => { await run(watch); await action(); await sleep(60); return run('return __read()'); };
  await fresh();
  info('live regions', await run(`return [...document.querySelectorAll('[role=status],[role=alert],[aria-live]')].map(e => (e.id || e.className) + '=' + (e.getAttribute('role') || 'aria-live ' + e.ariaLive))`));
  const v = await changed(() => press('#verify-btn'));
  const c1 = await changed(() => press('#choose-on')); const f1 = await active();
  const c2 = await changed(() => press('#sw')); const w = await changed(() => press('#withdraw')); const fw = await active();
  check('S5', 'verification, first choice and withdrawal change a live region or move focus to the result', v.length && c1.length && f1 === 'sw-state' && w.length && fw === 'sw-state', {v, c1, w});
  info('live text changed when the switch flips ON to OFF', c2);
  const al = await changed(() => press('#alerts'));
  info('live text changed when alerts are turned on', al);

  await fresh('?view=industry');
  let tree = await ax();
  const hoursSpoken = t => t.some(n => /\b24 ?h/.test(n.name) && n.role === 'StaticText' && !/Example starts|lease simulator|24-hour|existing lease|enforced/.test(n.name));
  check('S6', 'the hours left in the lease drawing are available as text outside the drawing and the log', hoursSpoken(tree), tree.filter(n => /24 ?h/.test(n.name)).map(n => n.role + ': ' + n.name.slice(0, 70)));
  const healthy = await changed(() => press('#sim-advance'));
  check('S7', 'Advance 6 hours with a healthy lease announces a result', healthy.length > 0, healthy);
  await press('#sim-reset'); await press('#sim-signal');
  const off = [];
  for (let i = 0; i < 4; i++) off.push(await changed(() => press('#sim-advance')));
  check('S8', 'every one of the four OFF advances announces a result', off.every(x => x.length), off);

  await fresh(); await openAll();
  const heads = await run(`return [...document.querySelectorAll('h1,h2,h3')].filter(e => shown(e) && !e.closest('[inert]')).map(e => e.tagName + ' ' + text(e))`);
  check('S9', 'page has a language, a title and one h1', await run(`return document.documentElement.lang === 'en' && !!document.title && document.querySelectorAll('h1').length === 1`), [await run('return document.title'), heads]);
  const roles = new Set((await ax()).map(n => n.role));
  check('S10', 'the page exposes a main landmark', roles.has('main'), {main: roles.has('main'), tabpanel: roles.has('tabpanel'), banner: roles.has('banner'), contentinfo: roles.has('contentinfo')});
  await fresh('?view=industry');
  const ih = await run(`return [...$('view-industry').querySelectorAll('h1,h2,h3,h4')].map(text)`);
  check('S11', 'the industry view has headings', ih.length > 0, {headings: ih, headingLookingLabels: await run(`return [...$('view-industry').querySelectorAll('.label')].map(text)`)});

  // ---- Contrast ----
  const low = new Map(); let lowest = 99;
  const measure = async () => { for (const [k, r] of await run(`return [...document.querySelectorAll('body *')].filter(e => shown(e) && !e.closest('svg, script, style, :disabled') && (!e.closest('#drawer') || $('drawer').classList.contains('open')) && [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()))
    .map(e => { const c = getComputedStyle(e), size = parseFloat(c.fontSize), large = size >= 24 || (size >= 18.66 && +c.fontWeight >= 700);
      const r = e.closest('.mark') ? 99 : ratio(over(rgba(c.color), backdrop(e)), backdrop(e)); return [nameOf(e) + ' ' + c.color, r, large ? 3 : 4.5]; }).map(([k, r, need]) => [k, r, need])`).then(a => a.map(([k, r, need]) => { lowest = Math.min(lowest, r); return [r < need ? k : null, r]; }))) if (k) low.set(k, r); };
  await fresh(); await press('#verify-btn'); await openAll(); await measure(); await press('#choose-off'); await measure();
  await fresh('?view=industry'); await openAll(); await measure();
  for (const style of ['A', 'B', 'D']) { await fresh('?details=1&style=' + style); await sleep(400); await measure(); }
  check('C1', 'visible text has at least 4.5:1 contrast (3:1 if large)', !low.size, {lowest, below: [...low]});
  await fresh(); await openAll(); await press('#verify-btn'); await press('#choose-on');
  const edges = await run(`const col = v => rgba(v); const t = $('sw'), a = $('alerts'), sel = $('ramp-case');
    return {switchOn: ratio(col(getComputedStyle(t, '::before').backgroundColor), backdrop(t)), switchOff: ratio(col(getComputedStyle(a, '::before').backgroundColor), backdrop(a)),
      selectBorder: ratio(col(getComputedStyle(sel).borderTopColor), backdrop(sel.parentElement)),
      selectedTabText: ratio(col(getComputedStyle($('tab-public')).color), col(getComputedStyle($('tab-industry')).color)), tabWeights: [getComputedStyle($('tab-public')).fontWeight, getComputedStyle($('tab-industry')).fontWeight],
      selectedTab: ratio(backdrop($('tab-public')), backdrop($('tab-public').parentElement)), pressedSegment: ratio(backdrop($('before')), backdrop($('before').parentElement))}`);
  check('C2', 'switch tracks have at least 3:1 against the card', edges.switchOn >= 3 && edges.switchOff >= 3, edges);
  check('C3', 'the border of the drop-down lists has at least 3:1', edges.selectBorder >= 3, edges.selectBorder);
  const palette = () => run(`return ['body', '.group', '#sw-state', '#withdraw'].map(q => { const c = getComputedStyle(document.querySelector(q)); return c.color + '/' + c.backgroundColor })`);
  const light = await palette(); await cdp('Emulation.setEmulatedMedia', {features: [{name: 'prefers-color-scheme', value: 'dark'}]}); const dark = await palette();
  await run(`scrollTo(0, 0)`);
  info('dark colour scheme', eq(light, dark) ? 'the page keeps its light colours' : dark);
  await cdp('Emulation.setEmulatedMedia', {features: [{name: 'forced-colors', value: 'active'}]});
  await sleep(600); // The page animates its switches for 0.18 s. Measure the settled colours, as a person with a contrast theme sees them.
  const forced = await run(`const f = q => { const b = getComputedStyle($(q), '::before').backgroundColor, a = getComputedStyle($(q), '::after').backgroundColor; return {track: b, thumb: a, page: getComputedStyle($(q).parentElement.parentElement).backgroundColor, visible: ratio(rgba(b), rgba(a)) >= 3 || ratio(rgba(b), backdrop($(q))) >= 3 }; };
    return {active: matchMedia('(forced-colors: active)').matches, sw: f('sw'), alerts: f('alerts'), tabs: ['tab-public', 'tab-industry'].map(i => { const c = getComputedStyle($(i)); return [c.color, 'on', backdrop($(i)).join(), 'shadow', c.boxShadow, 'border', c.borderTopWidth, 'weight', c.fontWeight].join(' '); })}`);
  check('C5', 'the selected tab is still marked in forced colours', forced.tabs[0] !== forced.tabs[1], forced.tabs);
  check('C4', 'the switches stay visible in forced colours (Windows contrast themes)', forced.active && forced.sw.visible, forced);
  if (process.env.SHOTS) require('node:fs').writeFileSync(process.env.SHOTS + '/forced.png', Buffer.from(await call(s + '/screenshot'), 'base64'));
  await cdp('Emulation.setEmulatedMedia', {features: [{name: 'prefers-reduced-motion', value: 'reduce'}]});
  const motion = await run(`return [getComputedStyle($('drawer')).transitionDuration + ' ' + getComputedStyle($('drawer')).transitionProperty, getComputedStyle($('sw'), '::before').transitionDuration + ' ' + getComputedStyle($('sw'), '::before').transitionProperty]`);
  check('M1', 'reduced motion removes the dialog transition', /^0s|none/.test(motion[0]), motion[0]);
  check('M2', 'reduced motion removes the switch transition', /^0s|none/.test(motion[1]), motion[1]);
  await cdp('Emulation.setEmulatedMedia', {features: []});

  // ---- Control size ----
  // WCAG 2.5.8 spares a small target if a 24px circle on its centre meets no other target or its circle.
  const crowded = () => run(`const c = [...document.querySelectorAll('button, a[href], select, summary, input')].filter(e => shown(e) && !e.closest('[inert]')).map(e => { const b = e.getBoundingClientRect(); return {n: nameOf(e), b, x: b.x + b.width / 2, y: b.y + b.height / 2, small: b.width < 24 || b.height < 24}; });
    return c.filter(a => a.small && a.n !== 'ratified' && a.n !== 'validated' && c.some(o => { if (o === a) return false; const dx = Math.max(o.b.left - a.x, 0, a.x - o.b.right), dy = Math.max(o.b.top - a.y, 0, a.y - o.b.bottom);
      return Math.hypot(dx, dy) < 12 || (o.small && Math.hypot(o.x - a.x, o.y - a.y) < 24); })).map(a => a.n)`);
  const sizes = () => run(`return [...document.querySelectorAll('button, a[href], select, summary, input')].filter(e => shown(e) && (!e.closest('#drawer') || $('drawer').classList.contains('open')) && !e.closest('[inert]')).map(e => { const t = e.closest('label') && e.type === 'checkbox' ? e.closest('label') : e, b = t.getBoundingClientRect(); return [nameOf(e), Math.round(b.width), Math.round(b.height)] })`);
  let all = await sizes(), tight = await crowded(); await fresh('?view=industry'); await openAll(); all = all.concat(await sizes()); tight = tight.concat(await crowded());
  for (const style of ['A', 'B']) { await fresh('?details=1&style=' + style); await sleep(400); all = all.concat(await sizes()); tight = tight.concat(await crowded()); }
  const small = all.filter(x => x[1] < 24 || x[2] < 24), under44 = all.filter(x => x[2] < 44 && x[2] >= 24);
  info('controls smaller than 24 by 24', small);
  check('Z1', 'every control is at least 24 by 24 CSS pixels or has the spacing WCAG 2.5.8 accepts', !tight.length, {tooClose: tight});
  info('controls between 24 and 44 pixels high', under44);

  // ---- Narrow screens and larger text ----
  const overflow = () => run(`const w = document.documentElement.clientWidth; const wide = [...document.querySelectorAll('body *')].filter(e => shown(e) && (!e.closest('#drawer') || $('drawer').classList.contains('open')) && !e.closest('pre, svg') );
    return {page: document.documentElement.scrollWidth - w, past: wide.filter(e => e.getBoundingClientRect().right > w + 1).map(nameOf).slice(0, 6),
      clipped: wide.filter(e => e.scrollWidth > e.clientWidth + 1 && e.clientWidth && getComputedStyle(e).display !== 'inline').map(nameOf).slice(0, 6)}`);
  const bigText = `const all = [...document.querySelectorAll('body *')].filter(e => !e.closest('svg')); const was = all.map(e => parseFloat(getComputedStyle(e).fontSize)); all.forEach((e, i) => e.style.fontSize = was[i] * 2 + 'px');`;
  for (const [width, scaled] of [[320, false], [640, true], [320, true]]) {
    await cdp('Emulation.setDeviceMetricsOverride', {width, height: 800, deviceScaleFactor: 1, mobile: false});
    const seen = {};
    for (const [name, query] of [['public', ''], ['industry', '?view=industry'], ['dialog', '?details=1&style=A'], ['countdown', '?details=1&style=D']]) {
      await fresh(query); if (name === 'public') { await press('#verify-btn'); await press('#choose-off'); }
      if (!query.includes('details')) await openAll(); await sleep(350);
      if (scaled) await run(bigText);
      seen[name] = await overflow();
      if (process.env.SHOTS) require('node:fs').writeFileSync(`${process.env.SHOTS}/${width}-${scaled}-${name}.png`, Buffer.from(await call(s + '/screenshot'), 'base64'));
    }
    const ok = Object.values(seen).every(x => x.page <= 0 && !x.past.length);
    if (width === 320 && scaled) info('320px and doubled text together (stricter than WCAG asks)', seen);
    else check(scaled ? 'R2' : 'R1', scaled ? 'doubled text fits a 640px page' : 'no sideways scrolling at 320px', ok, seen);
  }
  await cdp('Emulation.clearDeviceMetricsOverride');
  const px = await run(`return [...document.styleSheets[0].cssRules].filter(r => r.style?.fontSize && /px$/.test(r.style.fontSize)).length`);
  info('font sizes', px + ' CSS rules fix the font size in px, so a larger default font size in the browser changes nothing');

  // ---- Changes that arrive by themselves ----
  async function expiring(sel) {
    await fresh();
    await run(`const now = Date.now(), until = now + 2500; localStorage.setItem('rsi.demo.preference.v1', JSON.stringify({revision: 2, verifiedAt: until - 90 * 86400000, until, choice: 'ON'}));`);
    await reload(); const before = (await state())[0]; await focus(sel); await run(watch); await sleep(2900);
    return {before, after: (await state())[0], focus: await active(), live: await run('return __read()')};
  }
  // ---- Storage failure ----
  await fresh();
  await run(`Storage.prototype.setItem = () => { throw new Error('full'); };`);
  const warned = await changed(() => press('#verify-btn'));
  check('S12', 'a storage failure is announced as an alert', warned.some(x => /^storage-note: Changes apply only/.test(x)), warned);

  const e1 = await expiring('#alerts'), e2 = await expiring('#sw');
  check('U1', 'a timed expiry leaves focus alone when the control remains', e1.before.startsWith('ON') && e1.after === 'Verification lapsed' && e1.focus === 'alerts', e1);
  check('U2', 'a timed expiry moves focus to the result when the control disappears', e2.after === 'Verification lapsed' && e2.focus === 'sw-state', e2);
  await fresh(); await press('#verify-btn'); await press('#choose-on'); await press('#withdraw');
  await run(`document.dispatchEvent(new Event('visibilitychange'))`);
  info('status after a withdrawal and then a return to the tab', await run(`return text($('sw-status'))`));
}
main().catch(e => { console.error(e); process.exitCode = 2; });
