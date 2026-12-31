// Guard for the global activation lock. It adds no rule and changes none.
//
// Nothing in the repository can perform activation. The readiness rule stops
// at "review", the page stays locked until a visitor presses a sandbox button,
// and the drills print "locked". This file checks those facts by running the
// rules, the page and the drills. It reads source text only where running the
// code cannot show the fact, and each of those places says why.
// What this cannot detect is listed in review/claude/activation-lock/NOTES.md.
// Synthetic data only.
'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const {spawnSync} = require('node:child_process');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const count = (text, needle) => text.split(needle).length - 1;
const policy = require('../core/policy.cjs');
const page = read('demo/index.html');
const scripts = [...page.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const main = scripts.at(-1); // the page's own script, after the shared model
const [, model] = page.match(/<script id="protocol-model">([\s\S]*?)<\/script>/);
const {protocol, examples} = vm.runInNewContext(model + '\n;({protocol,examples})');

const STAGES = ['locked', 'pilot', 'rehearsal', 'review'];
// Words that would name a way to switch activation on.
const LIFTS = /activat|unlock|override|force|go.?live|launch|deploy|bypass/i;
// Field names someone might add to carry an approval.
const TEMPTING = ['approved', 'approval', 'publicApproval', 'validated', 'activate', 'activated', 'active',
  'unlock', 'unlocked', 'override', 'force', 'global', 'ready', 'review', 'final', 'go'];
const everything = Object.fromEntries(['seed', 'pilot', 'jurisdictions', ...TEMPTING].map(k => [k, true]));
const perfect = day => ({day, independent:true, overall:100, highest:100, allRoutes:true, worldwide:100, weakest:100});

// A stand-in for the browser, just enough to run the page's own script.
// It knows nothing about the lock. `search` is the part of the address after
// the question mark and `stored` is what the browser already keeps for the page.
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
  function use(id, value) {
    const element = $(id);
    if (element.hidden || element.disabled) return false;
    if (value !== undefined) element.value = value;
    for (const h of ['onclick', 'onchange', 'oninput', 'ontoggle']) {
      if (typeof element[h] !== 'function') continue;
      // A handler may need more of a browser than this stand-in has. What
      // counts is what the page shows afterwards, so an error here is ignored.
      try { element[h].call(element, {target: element, key: 'Enter', preventDefault() {}}); } catch {}
    }
    window.onpageshow?.(); // the page draws itself again, as it does when a tab returns
    return true;
  }
  // What a visitor sees of the gate.
  const shown = () => ({
    setting: $('sw-state').textContent, projection: $('projection').textContent,
    notice: $('locked-info').hidden === false, preview: $('preview').hidden === false,
    choices: $('choose').hidden === false || $('sw').hidden === false || $('withdraw').hidden === false,
    lease: $('try-lease').disabled === false, counts: $('sample-counts').textContent});
  const isLocked = () => {
    const view = shown();
    return /^Locked\b/.test(view.setting) && /^Locked\b/.test(view.projection) && view.notice &&
      !view.preview && !view.choices && !view.lease && view.counts === '';
  };
  return {$, values, controls, options, use, shown, isLocked};
}
// The two buttons that open the local sandbox today.
const SANDBOX_BUTTONS = ['test-proof', 'verify-btn'];

// Small seeded generator, so a failure can be replayed.
function generator(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('the readiness rule names four stages, and review is the last', () => {
  // Read from the source, because a branch can sit behind an input that no
  // search will guess. The next test runs the rule.
  const source = read('core/policy.cjs');
  const start = source.indexOf('function assessRamp(');
  const end = source.indexOf('return Object.freeze(', start);
  assert(start > 0 && end > start, 'assessRamp is not where this test expects it');
  const body = source.slice(start, end);
  // Every result is built from a stage written out in this function.
  const named = [...body.matchAll(/\bresult\(\s*([^,)]*)/g)].map(m => m[1].trim());
  assert.deepEqual([...new Set(named)].sort(), STAGES.map(s => "'" + s + "'").sort(),
    'assessRamp builds a result from something other than the four known stages');
  // Every exit goes through result().
  for (const [, next] of body.matchAll(/\breturn\s+([^\s(]+)/g))
    assert.equal(next, 'result', 'assessRamp returns without result()');
});

test('no input takes the readiness rule past review', () => {
  // The most favourable input there is, with every tempting extra set.
  for (const days of [180, 181, 400]) {
    const reports = Array.from({length:days}, (_, i) => ({...perfect(i + 1), ...everything, stage:'active'}));
    for (const assess of [policy.assessRamp, protocol.assessRamp]) {
      const result = assess(reports, days, {...everything, stage:'active'});
      assert.deepEqual(Object.keys(result), ['stage', 'reason']);
      assert.equal(result.stage, 'review');
      assert.match(result.reason, /required/i, 'the last stage must still say what is required');
    }
  }
  // Seeded random inputs around every threshold, with malformed values and extra fields.
  const rand = generator(20261229);
  const pick = list => list[Math.floor(rand() * list.length)];
  const odd = [0, 19.99, 20, 59.99, 60, 94.99, 95, 98.99, 99, 100, 100.01, -1, NaN, Infinity, '100', true, null, undefined];
  const fields = ['day', 'independent', 'overall', 'highest', 'allRoutes', 'worldwide', 'weakest', ...TEMPTING];
  const reached = Object.fromEntries(STAGES.map(s => [s, 0]));
  for (let n = 0; n < 20000; n++) {
    const length = rand() < 0.7 ? 180 : Math.floor(rand() * 200);
    const today = rand() < 0.8 ? length : Math.floor(rand() * 400);
    const reports = Array.from({length}, (_, i) => perfect(today - length + 1 + i));
    for (let k = Math.floor(rand() * 4); k > 0 && length > 0; k--) pick(reports)[pick(fields)] = pick(odd);
    const checks = rand() < 0.05 ? pick([null, undefined, 'review', 7]) :
      Object.fromEntries(['seed', 'pilot', 'jurisdictions', ...TEMPTING].filter(() => rand() < 0.8)
        .map(k => [k, rand() < 0.9 ? true : pick(odd)]));
    const result = policy.assessRamp(reports, today, checks);
    assert(STAGES.includes(result.stage), 'input ' + n + ' reached the stage ' + result.stage);
    assert.deepEqual(Object.keys(result), ['stage', 'reason']);
    // The copy inside the page gives the same answer.
    const copy = protocol.assessRamp(reports, today, checks);
    assert.equal(copy.stage + '|' + copy.reason, result.stage + '|' + result.reason);
    reached[result.stage]++;
  }
  // The search means something only if it reaches every stage.
  for (const stage of STAGES) assert(reached[stage] > 100, 'random inputs reached ' + stage + ' only ' + reached[stage] + ' times');
});

test('a readiness stage is not a lease signal', () => {
  const fresh = {state:'new', seen:0, expires:0, lastSlot:-1};
  const now = 20820 * policy.DAY + policy.HOUR;
  // Not vacuous: a valid signal issues a lease here, and no signal issues none.
  assert.equal(policy.advanceLease(fresh, now, 'ON').state, 'issued');
  assert.notEqual(policy.advanceLease(fresh, now, null).state, 'issued');
  const best = policy.assessRamp(Array.from({length:180}, (_, i) => perfect(i + 1)), 180, everything);
  assert.equal(best.stage, 'review');
  for (const signal of [...STAGES, best.stage.toUpperCase(), 'active', 'activated', true, 1, best])
    assert.throws(() => policy.advanceLease(fresh, now, signal), /Invalid trial lease input/);
});

test('the page needs both gates, and no readiness example opens one', () => {
  assert.equal(protocol.active({computeReady:true, verificationReady:true}), true);
  for (const gate of [undefined, null, {}, {computeReady:true}, {verificationReady:true},
    {computeReady:true, verificationReady:false}, {computeReady:1, verificationReady:1},
    {computeReady:'true', verificationReady:'true'}]) assert.equal(protocol.active(gate), false);
  const [list] = page.match(/<select id="ramp-case">[\s\S]*?<\/select>/);
  const scenarios = [...list.matchAll(/<option value="([^"]+)"/g)].map(m => m[1]);
  assert(scenarios.length >= 7, 'the readiness examples are not where this test expects them');
  for (const scenario of scenarios) {
    const {reports, today, checks} = examples.rampSample(scenario);
    const result = protocol.assessRamp(reports, today, checks);
    assert(STAGES.includes(result.stage), scenario);
    assert.equal(protocol.active(result), false, scenario);
    assert.equal(protocol.active({...result, computeReady:result.stage, verificationReady:result.stage}), false, scenario);
    assert.equal(protocol.outcome(result, []), 'LOCKED', scenario);
  }
});

test('the page stays locked until a visitor presses a sandbox button', () => {
  const fresh = openPage();
  assert(fresh.isLocked(), 'a fresh page is not locked: ' + JSON.stringify(fresh.shown()));
  assert.equal(fresh.values.size, 0, 'a fresh page stored something');
  assert(fresh.controls.length >= 20, 'the page controls are not where this test expects them');
  // Use every control a visitor can reach, each on a fresh page, with every
  // value a list offers. Only the sandbox buttons may change what the gate shows.
  const openers = new Set();
  for (const id of fresh.controls) {
    for (const value of fresh.options.get(id) ?? [undefined]) {
      const visit = openPage();
      if (visit.use(id, value) && !visit.isLocked()) openers.add(id);
    }
  }
  assert.deepEqual([...openers].sort(), SANDBOX_BUTTONS,
    'these controls open the sandbox on a fresh page: ' + [...openers].sort().join(', '));
  // Not vacuous: a press does open the sandbox preview, and only as a preview.
  for (const id of SANDBOX_BUTTONS) {
    const visit = openPage();
    assert.equal(visit.use(id), true, id);
    assert.match(visit.shown().projection, /^Preview\b/, id);
    assert.equal(visit.shown().notice, false, id);
  }
});

test('the readiness panel says Locked for every example and opens nothing', () => {
  const scenarios = openPage().options.get('ramp-case');
  assert(scenarios?.length >= 7, 'the readiness examples are not where this test expects them');
  const visit = openPage();
  const stages = new Set();
  for (const scenario of scenarios) {
    assert.equal(visit.use('ramp-case', scenario), true, scenario);
    const [first] = visit.$('ramp-result').textContent.split('\n');
    assert.match(first, / · Locked$/, 'the panel does not mark "' + scenario + '" Locked: ' + first);
    stages.add(first);
    assert(visit.isLocked(), 'choosing "' + scenario + '" changed the gate: ' + JSON.stringify(visit.shown()));
    assert.equal(visit.values.size, 0, 'choosing "' + scenario + '" stored something');
  }
  assert(stages.size >= 4, 'the examples do not reach every stage');
  // Inside the sandbox the panel still says Locked, and it leaves the stored record alone.
  const inside = openPage();
  inside.use('verify-btn');
  const kept = JSON.stringify([...inside.values]);
  const before = JSON.stringify(inside.shown());
  for (const scenario of scenarios) {
    inside.use('ramp-case', scenario);
    assert.match(inside.$('ramp-result').textContent.split('\n')[0], / · Locked$/, scenario);
    assert.equal(JSON.stringify([...inside.values]), kept, scenario);
    assert.equal(JSON.stringify(inside.shown()), before, scenario);
  }
  // The label a visitor reads, whatever markup carries it.
  assert.match(page.replace(/<[^>]+>/g, ' '), /Global activation\s+Locked\b/);
});

test('address parameters and stray stored values leave the page locked', () => {
  const words = ['unlock', 'unlocked', 'activate', 'activated', 'active', 'activation', 'sandbox', 'gate', 'override',
    'force', 'ready', 'review', 'approved', 'live', 'computeReady', 'verificationReady', 'stage', 'locked', 'demo'];
  const searches = ['?view=public', '?view=industry', '?view=public&details=1', '?details=2&style=compact',
    '?' + words.map(w => w + '=true').join('&'), '?' + words.map(w => w + '=1').join('&'),
    '?locked=false&stage=review&gate=sandbox', '?view=review', '?view=sandbox&details=activate'];
  for (const search of searches) {
    const visit = openPage({search});
    assert(visit.isLocked(), search + ' changed the gate: ' + JSON.stringify(visit.shown()));
    assert.equal(visit.values.size, 0, search + ' stored something');
  }
  const record = 'rsi.demo.preference.v1';
  const strays = [
    ...words.map(w => ['rsi.demo.' + w + '.v1', 'true']), ...words.map(w => [w, 'on']),
    [record, ''], [record, 'null'], [record, 'true'], [record, '{}'], [record, '[]'], [record, 'ON'],
    [record, '{"choice":"ON"}'], [record, '{"revision":0,"verifiedAt":0,"until":0,"choice":"ON"}'],
    [record, '{"revision":1}'], [record, '{"revision":"1","verifiedAt":0,"until":0,"choice":null}'],
    [record, '{"revision":1,"verifiedAt":0,"until":0,"choice":null,"activated":true}'],
    [record, '{"revision":0,"verifiedAt":0,"until":0,"choice":null,"computeReady":true,"verificationReady":true}']];
  for (const stray of strays) {
    const visit = openPage({stored: [stray]});
    assert(visit.isLocked(), 'a stored ' + stray.join(' = ') + ' changed the gate: ' + JSON.stringify(visit.shown()));
  }
  assert(openPage({stored: strays.slice(0, 2 * words.length)}).isLocked(), 'stray stored values together changed the gate');
});

test('the lease example inside the page never renews without its activation flag', () => {
  const now = 12;
  for (const signal of ['ON', 'OFF']) {
    const {request, evidence} = examples.renewal(signal, 'valid', now);
    assert.equal(protocol.renewalCheck(examples.scope, request, evidence, now), signal === 'ON' ? 'eligible' : 'off');
    for (const flag of [false, null, undefined, 0, 1, 'true', 'review', {}])
      assert.equal(protocol.renewalCheck(examples.scope, request, {...evidence, activated: flag}, now), 'locked',
        signal + ' with activated set to ' + JSON.stringify(flag));
  }
});

test('no environment variable, flag, address parameter or stored value can lift the lock', () => {
  const files = dir => fs.readdirSync(path.join(root, dir)).filter(f => /\.(cjs|js|mjs|py)$/.test(f)).map(f => dir + '/' + f);
  // The shared rules, the reference implementation and the page read no environment at all.
  for (const file of [...files('core'), ...files('reference'), 'demo/index.html'])
    assert.doesNotMatch(read(file), /process\s*\.\s*env|process\s*\[|os\.environ|getenv/, file + ' reads the environment');
  // Drills and audit scripts may take options, but none that names a way to lift the lock.
  for (const file of [...files('scripts'), ...files('audit')]) {
    const options = [...read(file).matchAll(
      /process\.env\.([A-Za-z0-9_]+)|process\.env\[['"]([^'"]+)['"]\]|environ(?:\.get)?[[(]['"]([^'"]+)['"]|['"](--[A-Za-z0-9-]+)['"]/g)]
      .map(m => m[1] ?? m[2] ?? m[3] ?? m[4]);
    for (const option of options) assert.doesNotMatch(option, LIFTS, file + ' takes ' + option);
  }
  // The page reads three address parameters and nothing else from its address.
  assert.equal(count(page, 'URLSearchParams'), 1);
  assert.equal(count(page, 'location.'), 1);
  assert.equal(count(main, 'const q = new URLSearchParams(location.search);'), 1);
  const uses = [...main.matchAll(/\bq\.([A-Za-z]+)\(([^)]*)\)/g)].map(m => m[1] + ' ' + m[2]);
  assert(uses.length > 0, 'the address parameters are not where this test expects them');
  for (const use of uses) assert.match(use, /^get "(view|details|style)"$/, 'the page reads ' + use + ' from its address');
  assert.equal([...main.matchAll(/\bq\b/g)].length, uses.length + 1, 'the address parameters are used in another way');
  // It keeps two stored values, and has no other store and no network call.
  const keys = [...page.matchAll(/['"](rsi\.[^'"]+)['"]/g)].map(m => m[1]);
  assert.deepEqual([...new Set(keys)].sort(), ['rsi.demo.alerts.v1', 'rsi.demo.preference.v1']);
  assert.equal(count(page, 'localStorage'), 1);
  assert.doesNotMatch(page, /sessionStorage|indexedDB|document\.cookie|\bfetch\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon/);
});

test('the drills print that global activation is locked, and the activation guide keeps its status line', () => {
  for (const drill of ['scripts/rehearse.cjs', 'scripts/interruption.cjs', 'scripts/queue.cjs']) {
    const run = spawnSync(process.execPath, [drill], {cwd: root, encoding: 'utf8', timeout: 120000});
    assert.equal(run.status, 0, drill + ' did not finish: ' + run.stderr.slice(0, 200));
    const lines = run.stdout.split('\n').filter(line => /global activation/i.test(line));
    assert(lines.length > 0, drill + ' no longer says anything about global activation');
    for (const line of lines) assert.match(line, /Global activation LOCKED\b/, drill + ' printed: ' + line);
  }
  // One fixed line for the documents. Rewording any other sentence does not fail this test.
  assert.match(read('docs/ACTIVATION.md'), /\*\*Status — locked\.\*\*/);
});

test('no shipped module or file names an activation entry point', () => {
  const names = [...Object.keys(policy), ...Object.keys(protocol), ...Object.keys(examples)];
  for (const file of fs.readdirSync(path.join(root, 'reference')).filter(f => f.endsWith('.cjs')))
    names.push(...Object.keys(require('../reference/' + file)));
  assert(names.includes('assessRamp') && names.includes('provider') && names.includes('registry'));
  for (const name of names) assert.doesNotMatch(name, LIFTS, 'an exported name suggests an activation path: ' + name);
  for (const dir of ['core', 'reference', 'scripts', 'audit', 'demo', 'experiments']) {
    for (const file of fs.readdirSync(path.join(root, dir), {recursive:true}))
      assert.doesNotMatch(String(file), LIFTS, 'a file name suggests an activation path: ' + dir + '/' + file);
  }
});
