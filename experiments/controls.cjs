// Test-only adapter. Run the exact, inspected event handlers on the project's
// DOM/storage test double. A VM here provides a JS context, not process isolation.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {join} = require('node:path');
const root = join(__dirname,'..');
const page = fs.readFileSync(join(root, 'demo/index.html'), 'utf8');
const scripts = [...page.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
assert.equal(scripts.length, 2);
const settings = fs.readFileSync(join(root,'tests/settings.test.cjs'), 'utf8');
const a = settings.indexOf('function load(values');
const b = settings.indexOf("\ntest('a second Enter", a);
assert(a > 0 && b > a);
// Load just the reviewed, digest-pinned test helper, never the test runner.
const load = vm.compileFunction(settings.slice(a,b) + '\nreturn load;',
  ['page','scripts','vm','assert','URLSearchParams'])(page,scripts,vm,assert,URLSearchParams);

function controls() {
  let values = new Map(), view = load(values);
  const log = [];
  function read() {
    const label = view('sw-state').textContent;
    const choice = new Map([['Locked · Demo only','locked'],['No preference','none'],
      ['ON · Continue rollout','ON'],['OFF · Pause rollout','OFF']]).get(label);
    assert(choice, 'unrecognized setting');
    const empty = choice === 'none' || choice === 'locked';
    assert.equal(view('sw').hidden, empty);
    assert.equal(view('withdraw').hidden, empty);
    assert.equal(view('choose').hidden, choice !== 'none');
    assert.equal(view('sw').getAttribute('aria-checked'), String(choice === 'ON'));
    const alerts = view('alerts').getAttribute('aria-checked');
    assert(['true','false'].includes(alerts));
    assert.equal(view('alert-preview').hidden, alerts === 'false');
    assert.equal(view('storage-note').hidden, true);
    return [choice, alerts === 'true'];
  }
  function press(id) {
    const [before, alerts] = read();
    const prior = values.get('rsi.demo.preference.v1');
    if (id === 'empty-storage') {
      // Simulate a new local device. This must never generate a signed edit.
      values = new Map();
      view = load(values);
    } else {
      const button = view(id);
      assert(!button.closest('[hidden], :disabled'));
      button.focus();
      view.enter();
      // Hold Enter. The second event must not choose twice or undo withdrawal.
      const once = [...values];
      view.enter(true);
      assert.deepEqual([...values], once);
    }
    const [after, enabled] = read();
    view = load(values);
    assert.deepEqual(read(), [after, enabled], 'setting changed across reload');
    log.push([id,after,enabled]);
    if (id === 'empty-storage') {
      assert.deepEqual([after,enabled],['locked',false]);
      return null;
    }
    if (id === 'alerts') {
      assert.equal(prior, values.get('rsi.demo.preference.v1'));
      assert.deepEqual([after,enabled], [before,!alerts]);
      return null;
    }
    assert.equal(enabled, alerts);
    const next = JSON.parse(values.get('rsi.demo.preference.v1'));
    assert.equal(next.revision, (prior ? JSON.parse(prior).revision : 0) + 1);
    if (id === 'verify-btn') {
      assert.deepEqual([before,after,next.choice], ['locked','none',null]);
      return null;
    }
    if (id === 'withdraw') {
      assert(['ON','OFF'].includes(before));
      assert.deepEqual([after,next.choice], ['none',null]);
      return 'WITHDRAW';
    }
    assert(['choose-on','choose-off','sw'].includes(id));
    assert(['ON','OFF'].includes(after) && after !== before);
    assert.equal(next.choice, after);
    return after;
  }
  assert.deepEqual(read(), ['locked',false]);
  assert.equal(press('verify-btn'),null);
  assert.equal(press('alerts'),null);
  return {press,log};
}
module.exports = {controls};
