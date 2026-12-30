// Guard for the global activation lock. It adds no rule and changes none.
//
// Today the lock is not a mechanism. Nothing in the repository can perform
// activation. The readiness rule stops at "review", the page uses its sandbox
// only after an explicit press, and fixed labels say "locked". This file pins
// each of those facts. Loosening one of them then fails a test and needs a
// deliberate edit here, which a person should review.
// What this cannot detect is listed in review/claude/activation-lock/NOTES.md.
// Synthetic data only.
'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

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
  assert.equal(count(body, 'const result = (stage, reason) => ({ stage, reason });'), 1);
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

test('the page uses its sandbox only after an explicit press, and the readiness panel cannot reach it', () => {
  assert.equal(count(page, 'const sandbox = { computeReady: true, verificationReady: true };'), 1);
  assert.equal(count(page, 'const locked = { computeReady: false, verificationReady: false };'), 1);
  // The two flags appear in the gate check and in those two fixed objects, nowhere else.
  assert.equal(count(page, 'computeReady'), 3);
  assert.equal(count(page, 'verificationReady'), 3);
  // One place chooses the gate, from a stored record that only a press creates.
  assert.equal(count(main, 'const inSandbox = record.revision > 0;'), 1);
  assert.equal(count(main, 'const gate = inSandbox ? sandbox : locked;'), 1);
  assert.equal(count(main, ' gate = '), 1, 'the gate is chosen in more than one place');
  // Apart from that line, the sandbox object is passed directly in three
  // previews that are shown only inside the sandbox. It has no other use and no alias.
  assert.equal(count(main, '(sandbox'), 3, 'the sandbox gate is passed directly in a new place');
  assert.equal(count(main, '? sandbox'), 1);
  for (const use of [', sandbox', '= sandbox', '[sandbox', 'sandbox.', 'sandbox[', '...sandbox'])
    assert.equal(count(main, use), 0, 'the sandbox gate is used as "' + use + '"');
  // The readiness panel writes its own text, always marked Locked, and touches nothing else.
  const from = main.indexOf('function renderRamp()');
  const to = main.indexOf('$("ramp-case").onchange = renderRamp;');
  assert(from > 0 && to > from, 'renderRamp is not where this test expects it');
  const panel = main.slice(from, to);
  assert.equal(count(main, '$("ramp-result").textContent ='), 1);
  assert(panel.includes('$("ramp-result").textContent = label[stage] + " · Locked\\n"'), 'the panel must mark every stage Locked');
  assert.doesNotMatch(panel, /\b(sandbox|locked(?!:)|gate|storage|record|syncSettings|computeReady|verificationReady|active)\b/,
    'the readiness panel reaches a gate, the stored record or the settings');
  assert.match(page, /<summary><span>Global activation<\/span><span>Locked<\/span><\/summary>/);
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

test('drills and documents still say that global activation is locked', () => {
  for (const file of ['scripts/rehearse.cjs', 'scripts/interruption.cjs', 'scripts/queue.cjs'])
    assert(read(file).includes('Global activation LOCKED'), file);
  for (const file of ['README.md', 'AGENTS.md', 'REVIEW.md', 'INDUSTRY.md'])
    assert.match(read(file), /global activation (is|stays|remains) locked/i, file);
  assert.match(read('docs/ACTIVATION.md'), /\*\*Status — locked\.\*\*/);
  for (const file of ['README.md', 'AGENTS.md', 'REVIEW.md', 'INDUSTRY.md', 'docs/ACTIVATION.md', 'demo/index.html'])
    assert.doesNotMatch(read(file), /global activation[^.\n]{0,40}\b(unlocked|enabled|live|switched on|is active)\b/i, file);
});

test('no shipped module or file names an activation entry point', () => {
  const names = [...Object.keys(policy), ...Object.keys(protocol), ...Object.keys(examples)];
  for (const file of fs.readdirSync(path.join(root, 'reference')).filter(f => f.endsWith('.cjs')))
    names.push(...Object.keys(require('../reference/' + file)));
  assert(names.includes('assessRamp') && names.includes('provider') && names.includes('registry'));
  for (const name of names) assert.doesNotMatch(name, LIFTS, 'an exported name suggests an activation path: ' + name);
  for (const dir of ['core', 'reference', 'scripts', 'audit', 'demo']) {
    for (const file of fs.readdirSync(path.join(root, dir), {recursive:true}))
      assert.doesNotMatch(String(file), LIFTS, 'a file name suggests an activation path: ' + dir + '/' + file);
  }
});
