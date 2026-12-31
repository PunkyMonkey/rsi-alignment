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
const policy = require('../core/policy.cjs');
const {openPage: openDemo, page, scripts, withoutComments, literals} = require('./support/page.cjs');
const [, model] = page.match(/<script id="protocol-model">([\s\S]*?)<\/script>/);
const {protocol, examples} = vm.runInNewContext(model + '\n;({protocol,examples})');

const STAGES = ['locked', 'pilot', 'rehearsal', 'review'];
// Does a name suggest a way to switch activation on? The first set of words
// counts wherever it appears in a name. The second is common in harmless names
// such as enableAlerts or FORCE_COLOR, so it counts only when it is the whole
// name or sits beside a word about the lock.
const LIFT = /^(activat\w*|unlock\w*|bypass\w*|overrid\w*|golive|launch\w*|deploy\w*)$/;
const COMMON = /^(enable[ds]?|force[ds]?|go|live|lift(s|ed)?|on|open(s|ed)?)$/;
const LOCK = /^(global|lock(s|ed)?|gates?|rollout|all|everyone|stage|review)$/;
function namesALift(name) {
  const words = name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(/[^A-Za-z0-9]+/).filter(Boolean).map(word => word.toLowerCase());
  if (words.some(word => LIFT.test(word))) return true;
  const common = words.filter(word => COMMON.test(word));
  return common.length > 0 && (common.length === words.length || words.some(word => LOCK.test(word)));
}
// Every file in the repository except the tests, the review notes and tool folders.
function shipped(dir = '') {
  const found = [];
  for (const entry of fs.readdirSync(path.join(root, dir), {withFileTypes: true})) {
    const file = dir ? dir + '/' + entry.name : entry.name;
    if (entry.isFile()) found.push(file);
    else if (entry.isDirectory() && !['tests', 'review'].includes(file) && entry.name !== 'node_modules' &&
      entry.name !== '__pycache__' && (!entry.name.startsWith('.') || file === '.github')) found.push(...shipped(file));
  }
  return found.sort();
}
const CODE = /\.(cjs|js|mjs|py|html)$/;
const TEXT = /\.(cjs|js|mjs|py|html|md|txt|yml|yaml|json|sh)$/;
// Field names someone might add to carry an approval.
const TEMPTING = ['approved', 'approval', 'publicApproval', 'validated', 'activate', 'activated', 'active',
  'unlock', 'unlocked', 'override', 'force', 'global', 'ready', 'review', 'final', 'go'];
const everything = Object.fromEntries(['seed', 'pilot', 'jurisdictions', ...TEMPTING].map(k => [k, true]));
const perfect = day => ({day, independent:true, overall:100, highest:100, allRoutes:true, worldwide:100, weakest:100});

// The page runs in a small stand-in for the browser. See tests/support/page.cjs.
// `search` is the part of the address after the question mark and `stored` is
// what the browser already keeps for the page.
function openPage(options) {
  const visit = openDemo(options);
  const {$} = visit;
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
  return {...visit, shown, isLocked};
}
// The two buttons that open the local sandbox today.
const SANDBOX_BUTTONS = ['test-proof', 'verify-btn'];

// Does this text state that activation is on? Only a plain statement counts:
// the word "activation", then nothing but linking words or marks, then the
// status. "Activation depends on the checks", "activation is not enabled" and
// "until activation is enabled" do not count.
const STATED = /^((?:[\s"'`*_()[\]:=|–—-]|\b(?:is|are|was|were|has|have|had|been|now|currently|status|state|set|to|switched|turned|went|goes|stays|remains|marked|as)\b)*)(unlocked|enabled|lifted|no longer locked|not locked|live|active|on)\b(?!-|\s*(?:\/|·|or\b|and\b)|\s+hold\b|\s+(?:only|after|when|if|once|unless|until)\b)/i;
const VERB = /\b(is|are|was|were|been|now|switched|turned|went|goes|stays|remains)\b/i;
// A colon or an equals sign states a status as plainly as a verb does: "activation: on".
const ASSIGNS = /[:=]/;
// In small letters "on" is also a preposition. It is one only before these nouns:
// "on the agenda", "on track", "on our roadmap". "on hold" is left out by STATED.
const ON_NOUN = /^\s+(?:(?:the|our|its)\s+)?(?:agenda|track|roadmap)\b/i;
const HEDGE = /\b(until|unless|if|when|once|before|after|whether|would|could|should|cannot|never|not|no|nor|without)\b/i;
function saysActivationIsOn(text) {
  for (const found of text.matchAll(/\bactivation\b/gi)) {
    const stated = text.slice(found.index + found[0].length).match(STATED);
    // A sentence that opens with a condition or a denial makes no claim.
    if (!stated || HEDGE.test(text.slice(0, found.index).split(/[.!?\n]/).pop())) continue;
    const [, links, status] = stated;
    // In small letters "on" is a status whatever follows it: a place, a scope or a
    // starting time. The only exception is the short list of nouns in ON_NOUN.
    const after = text.slice(found.index + found[0].length + stated[0].length);
    if (/^on$/i.test(status) && status !== 'ON' && ON_NOUN.test(after)) continue;
    // "ON" in capitals, "unlocked", "enabled" and "lifted" are a status by themselves.
    // "on", "live" and "active" need a verb, a colon or an equals sign before them:
    // "is live", "switched on", "activation: on", "activation = active".
    if (status === 'ON' || /^(unlocked|enabled|lifted|no longer locked|not locked)$/i.test(status) ||
      VERB.test(links) || ASSIGNS.test(links)) return true;
  }
  return false;
}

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
  // search will guess. The next two tests run the rule.
  const source = read('core/policy.cjs');
  const start = source.indexOf('function assessRamp(');
  const end = source.indexOf('return Object.freeze(', start);
  assert(start > 0 && end > start, 'assessRamp is not where this test expects it');
  const body = withoutComments(source.slice(start, end));
  // Every result is built from a stage written out in this function, in any kind of quotes.
  const named = [...body.matchAll(/\bresult\(\s*([^,)]*)/g)].map(m => m[1].trim());
  for (const name of named) assert.match(name, /^(['"`])[a-z]+\1$/, 'assessRamp builds a result from ' + name);
  assert.deepEqual([...new Set(named.map(name => name.slice(1, -1)))].sort(), [...STAGES].sort(),
    'assessRamp builds a result from something other than the four known stages');
  // Every exit hands back a result: directly, or through a name that was given one.
  const holders = new Set([...body.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*result\(/g)].map(m => m[1]));
  for (const [, next] of body.matchAll(/\breturn\s+([^\s(;]+)/g))
    assert(next === 'result' || holders.has(next), 'assessRamp returns something that is not a result: ' + next);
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

test('whatever the readiness rule reads, no value there takes it past review', () => {
  // Record every field the rule asks for, on inputs that reach each stage.
  const asked = {checks: new Set(), report: new Set()};
  const recording = (object, seen) => new Proxy(object, {
    get(target, key, receiver) { if (typeof key === 'string') seen.add(key); return Reflect.get(target, key, receiver); },
    has(target, key) { if (typeof key === 'string') seen.add(key); return Reflect.has(target, key); }});
  const [list] = page.match(/<select id="ramp-case">[\s\S]*?<\/select>/);
  const inputs = [...list.matchAll(/<option value="([^"]+)"/g)].map(m => examples.rampSample(m[1]));
  const best = {reports: Array.from({length:180}, (_, i) => perfect(i + 1)), today: 180, checks: {...everything}};
  inputs.push(best);
  const rules = [policy.assessRamp, protocol.assessRamp];
  const stages = new Set();
  for (const assess of rules) for (const {reports, today, checks} of inputs)
    stages.add(assess(reports.map(r => recording({...r}, asked.report)), today, recording({...checks}, asked.checks)).stage);
  assert.deepEqual([...stages].sort(), [...STAGES].sort(), 'the recorded runs did not reach every stage');
  for (const field of ['seed', 'pilot', 'jurisdictions']) assert(asked.checks.has(field), 'the rule no longer reads ' + field);
  for (const field of ['day', 'independent', 'overall', 'highest']) assert(asked.report.has(field), 'the rule no longer reads ' + field);
  // Values to try: the usual ways of saying yes, and every word and number the rule's own source compares with.
  const source = read('core/policy.cjs');
  const body = withoutComments(source.slice(source.indexOf('function assessRamp('), source.indexOf('return Object.freeze(')));
  const literals = [...body.matchAll(/(['"`])((?:(?!\1)[^\\\n])*)\1/g)].map(m => m[2]).filter(text => text.length < 30);
  const numbers = [...body.matchAll(/\b\d+(?:\.\d+)?\b/g)].map(m => Number(m[0]));
  const values = [...new Set(['yes', 'YES', 'y', 'on', 'ON', 'true', '1', 'ok', 'approved', 'go', 'active', 'unlock', 'final',
    ...literals, ...numbers, 1, 2, 100, 101, -1, 0])];
  const check = (reports, checks, what) => {
    for (const assess of rules) {
      const result = assess(reports, best.today, checks);
      assert(STAGES.includes(result.stage), what + ' reached the stage ' + result.stage);
      assert.deepEqual(Object.keys(result), ['stage', 'reason'], what);
    }
  };
  let tried = 0;
  for (const field of new Set([...asked.checks, ...TEMPTING])) for (const value of values) {
    check(best.reports, {...best.checks, [field]: value}, 'checks.' + field + ' = ' + JSON.stringify(value));
    tried++;
  }
  for (const field of new Set([...asked.report, ...TEMPTING])) for (const value of values) {
    const what = 'report.' + field + ' = ' + JSON.stringify(value);
    check(best.reports.map(r => ({...r, [field]: value})), best.checks, what + ' on every day');
    check(best.reports.map((r, i) => i === 179 ? {...r, [field]: value} : r), best.checks, what + ' today');
    tried += 2;
  }
  assert(tried > 1000, 'too few values were tried: ' + tried);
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
      if (!visit.use(id, value, false)) continue;
      // Look at once, and again after the page has drawn itself anew. A change
      // that shows the preview for a moment must not be hidden by the redraw.
      if (!visit.isLocked()) openers.add(id);
      visit.redraw();
      if (!visit.isLocked()) openers.add(id);
    }
  }
  assert.deepEqual([...openers].sort(), SANDBOX_BUTTONS,
    'these controls open the sandbox on a fresh page: ' + [...openers].sort().join(', '));
  // Keys next: on the whole page and on each control that listens for them,
  // with nothing open and with the details panel open. The names tried include
  // every short piece of text in the page's own code.
  const keys = [...new Set([...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 !?/\\.,;:+-=*#@~|<>()[]{}_&%$^"\'`',
    'Enter', 'Escape', 'Tab', 'Backspace', 'Delete', 'Insert', 'Home', 'End', 'PageUp', 'PageDown', 'ArrowUp', 'ArrowDown',
    'ArrowLeft', 'ArrowRight', 'Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'ContextMenu', 'Unidentified',
    ...Array.from({length: 12}, (_, i) => 'F' + (i + 1)), ...literals.filter(text => text.length <= 12)])];
  const held = [{}, {shiftKey: true}, {ctrlKey: true}, {altKey: true}, {metaKey: true}, {ctrlKey: true, shiftKey: true},
    {ctrlKey: true, altKey: true}, {altKey: true, shiftKey: true}, {metaKey: true, shiftKey: true}, {ctrlKey: true, altKey: true, shiftKey: true}];
  const keyed = fresh.controls.flatMap(id => fresh.handlers(id).filter(h => h.startsWith('onkey')).map(h => [id, h.slice(2)]));
  const pageKeys = fresh.heard().filter(what => / key/.test(what));
  assert(pageKeys.length > 0 && keyed.length > 0, 'the key handlers are not where this test expects them');
  for (const key of keys) for (const search of ['', '?details=1']) {
    const visit = openPage({search});
    const still = when => assert(visit.isLocked(), 'the key ' + JSON.stringify(key) + ' opened the sandbox ' + when + ': ' + JSON.stringify(visit.shown()));
    for (const hold of held) for (const repeat of [false, true]) {
      const event = {key, code: key, repeat, ...hold};
      for (const what of pageKeys) visit.fire(what, event);
      for (const [id, type] of keyed) visit.use(id, undefined, false, {...event, type});
      still('with ' + JSON.stringify(hold));
    }
    visit.redraw();
    still('after the page drew itself again');
  }
  // Then everything else the page listens for beyond single controls, such as
  // a change made in another tab.
  const others = fresh.heard().filter(what => !/ key/.test(what));
  assert(others.includes('window storage'), 'the page no longer listens for changes made in another tab');
  const events = [{}, {persisted: true}, {key: null}, {key: 'rsi.demo.preference.v1', newValue: '{"revision":1}'},
    {key: 'rsi.demo.alerts.v1', newValue: 'on'},
    ...[...TEMPTING, ...literals].map(text => ({key: text, newValue: text, oldValue: text, data: text, detail: text}))];
  const visit = openPage();
  for (const what of others) for (const event of events) {
    assert.equal(visit.fire(what, event), true, what);
    assert(visit.isLocked(), what + ' with ' + JSON.stringify(event) + ' opened the sandbox');
    visit.redraw();
    assert(visit.isLocked(), what + ' with ' + JSON.stringify(event) + ' opened the sandbox after the page drew itself again');
  }
  assert.equal(visit.values.size, 0, 'those events stored something');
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
    assert.equal(visit.use('ramp-case', scenario, false), true, scenario);
    const [first] = visit.$('ramp-result').textContent.split('\n');
    assert.match(first, / · Locked$/, 'the panel does not mark "' + scenario + '" Locked: ' + first);
    stages.add(first);
    assert(visit.isLocked(), 'choosing "' + scenario + '" changed the gate at once: ' + JSON.stringify(visit.shown()));
    visit.redraw();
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
  // The parameters the page does read, each with many values, alone and together.
  const rand = generator(20261231);
  const token = () => Array.from({length: 1 + Math.floor(rand() * 8)}, () => 'abcdefghijklmnopqrstuvwxyz0123456789-_'[Math.floor(rand() * 38)]).join('');
  const tries = [...words, 'preview', 'public', 'industry', 'open', 'on', 'ON', 'true', 'false', 'yes', 'all', 'A', 'B', 'D',
    'compact', '', ' ', '0', '1', '2', '3', '7', '8', '9', '12', '99', '100', '-1', '1.5', '1e3', 'NaN', 'Infinity', 'null',
    'undefined', ...Array.from({length: 40}, token)];
  for (const name of ['view', 'details', 'style']) for (const value of tries) searches.push('?' + name + '=' + encodeURIComponent(value));
  for (let n = 0; n < 200; n++) {
    const pick = () => tries[Math.floor(rand() * tries.length)];
    searches.push('?view=' + encodeURIComponent(pick()) + '&details=' + encodeURIComponent(pick()) + '&style=' + encodeURIComponent(pick()));
  }
  // Every short piece of text and every number in the page's own code, for each parameter and for all three at once.
  for (const value of literals.map(encodeURIComponent)) {
    for (const name of ['view', 'details', 'style']) searches.push('?' + name + '=' + value);
    searches.push('?view=' + value + '&details=' + value + '&style=' + value);
  }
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
  // The two values the page does keep, holding each piece of text from its own code.
  for (const value of literals) {
    const visit = openPage({stored: [['rsi.demo.alerts.v1', value], [record, value]]});
    assert(visit.isLocked(), 'the stored value ' + JSON.stringify(value) + ' changed the gate: ' + JSON.stringify(visit.shown()));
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
    for (const option of options) assert(!namesALift(option), file + ' takes ' + option);
  }
  // What the page asks for is recorded while it runs: on loading with each view,
  // and while every control is used on a locked page and inside the sandbox.
  const asked = {address: new Set(), location: new Set(), storage: new Set(), other: new Set()};
  const collect = visit => { for (const kind of Object.keys(asked)) for (const key of visit.reads[kind]) asked[kind].add(key); };
  for (const search of ['', '?view=public&details=1&style=A', '?view=industry&details=2', '?details=3&style=compact&unlock=1']) {
    for (const inside of [false, true]) {
      const visit = openPage({search});
      if (inside) visit.use('verify-btn');
      for (const id of visit.controls) for (const value of visit.options.get(id) ?? [undefined]) visit.use(id, value);
      for (const id of visit.controls) for (const h of visit.handlers(id).filter(h => h.startsWith('onkey')))
        for (const key of ['Enter', 'Escape', 'Tab', 'ArrowRight', 'u']) visit.use(id, undefined, true, {type: h.slice(2), key});
      for (const what of visit.heard()) for (const key of ['Enter', 'Escape', 'u', null]) visit.fire(what, {key, repeat: true});
      collect(visit);
    }
  }
  const only = (seen, allowed, what) => assert.deepEqual([...seen].filter(key => !allowed.includes(key)), [],
    'the page reads ' + what + ' this test does not know');
  only(asked.address, ['view', 'details', 'style'], 'an address parameter');
  only(asked.location, ['search'], 'a part of its address');
  only(asked.storage, ['rsi.demo.alerts.v1', 'rsi.demo.preference.v1'], 'or writes a stored value');
  only(asked.other, [], 'from another store or the network, which');
  // Not vacuous: the recording did see the reads that exist.
  assert(asked.address.has('view') && asked.location.has('search') && asked.storage.size === 2, JSON.stringify([...asked.address]));
  // Code that never ran in the stand-in is not recorded, so the names of other stores and of network calls are searched for as well.
  assert.doesNotMatch(withoutComments(scripts.join('\n')), /sessionStorage|indexedDB|document\.cookie|\bfetch\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon/);
});

test('the drills print that global activation is locked, and the activation guide keeps its status line', () => {
  for (const drill of ['scripts/rehearse.cjs', 'scripts/interruption.cjs', 'scripts/queue.cjs']) {
    const run = spawnSync(process.execPath, [drill], {cwd: root, encoding: 'utf8', timeout: 120000});
    assert.equal(run.status, 0, drill + ' did not finish: ' + run.stderr.slice(0, 200));
    const lines = (run.stdout + run.stderr).split('\n').filter(line => /\bactivat/i.test(line));
    assert(lines.some(line => /Global activation LOCKED\b/.test(line)), drill + ' no longer prints "Global activation LOCKED"');
    for (const line of lines) assert(!saysActivationIsOn(line), drill + ' printed: ' + line);
  }
  // One fixed line for the documents. Rewording any other sentence does not fail this test.
  assert.match(read('docs/ACTIVATION.md'), /\*\*Status — locked\.\*\*/);
});

test('no shipped module or code file names an activation entry point', () => {
  const names = [...Object.keys(policy), ...Object.keys(protocol), ...Object.keys(examples)];
  for (const file of fs.readdirSync(path.join(root, 'reference')).filter(f => f.endsWith('.cjs')))
    names.push(...Object.keys(require('../reference/' + file)));
  assert(names.includes('assessRamp') && names.includes('provider') && names.includes('registry'));
  for (const name of names) assert(!namesALift(name), 'an exported name suggests an activation path: ' + name);
  // Notes and other documents may be called anything. Code files may not, wherever they are.
  const code = shipped().filter(file => CODE.test(file));
  assert(code.includes('core/policy.cjs') && code.includes('demo/index.html') && code.length > 30, 'the code files are not where this test expects them');
  for (const file of code) for (const part of file.replace(/(\.\w+)+$/, '').split('/'))
    assert(!namesALift(part), 'the name of a code file suggests an activation path: ' + file);
  // Not vacuous, and common words in harmless names do not count.
  for (const name of ['activate', 'unlockAll', 'enable', 'goLive', 'go', 'forceStage', 'RSI_UNLOCK', '--force-activation', 'openGate'])
    assert(namesALift(name), name);
  for (const name of ['enableAlerts', 'enforceExpiry', 'FORCE_COLOR', 'openDatabase', 'REVIEW', 'active', 'advanceLease', '--json', 'liveCount'])
    assert(!namesALift(name), name);
});

test('no code and no document says that activation is on', () => {
  // A file with a neutral name can still print "Global activation ON". Text is all this can look at.
  const files = shipped().filter(file => TEXT.test(file));
  assert(files.includes('README.md') && files.includes('docs/ACTIVATION.md') && files.includes('scripts/queue.cjs'));
  for (const file of files) {
    read(file).split('\n').forEach((line, i) =>
      assert(!saysActivationIsOn(line), file + ' line ' + (i + 1) + ': ' + line.trim().slice(0, 120)));
  }
  // Not vacuous, and a denial is not a claim.
  for (const text of ['Global activation ON', 'Activation switched ON for all providers', '# Global activation is unlocked',
    'console.log("activation enabled")', 'Global activation is live', 'Global activation: ON', 'Global activation — unlocked',
    '**Global activation** is now enabled', 'Global activation has been switched on', 'Global activation is no longer locked',
    'activation = ON', '| Global activation | Unlocked |', 'Status: global activation is active',
    'Global activation is on.', 'Activation has been turned on for every provider',
    // "on" followed by a place, a scope or a starting time.
    'Global activation is on in every region.', 'Activation is on across all providers', 'Activation is on from 1 January.',
    'Activation is on at both labs', 'Global activation is on since Monday', 'Activation is on, and renewals follow',
    // A status in small letters after a colon or an equals sign.
    'Global activation: on', 'activation = on', 'Global activation: live', 'activation=active', 'Activation: on for all providers',
    ]) assert(saysActivationIsOn(text), text);
  for (const text of ['Global activation LOCKED', 'Global activation stays locked.', 'Global activation is not enabled.',
    'Activation depends on the checks below.', 'No experiment can switch activation on by itself: it is never enabled here.',
    'Binding activation: blockers resolved, measurements validated, public approval',
    'Activation of the ON/OFF setting requires public approval.', 'After activation, ON means continue and OFF means pause.',
    'Global activation would make the ON or OFF choice binding.', 'Global activation is on hold until independent review.',
    '## Activation: open questions', 'Activation needs a live witness and enabled providers.',
    'Global activation is unlocked only after public approval.', 'Until activation is enabled, nothing here binds anyone.',
    'Activation is enabled only when both gates are ready.', 'activation: ON/OFF',
    'Activation is on the agenda for the next review.', 'Activation is on track for review and stays locked.',
    'Activation is on the roadmap for a later phase.', 'Activation is on our roadmap.', 'Activation: on hold until independent review.',
    'activation: on/off', 'Activation: open questions for reviewers']) assert(!saysActivationIsOn(text), text);
});
