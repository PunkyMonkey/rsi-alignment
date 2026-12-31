// What a person hears from the lease example and the settings, checked by
// running the page's own script. tests/accessibility.test.cjs checks markup
// and styles. Real key presses and a real screen reader are not covered here.
'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {openPage, page, scriptsOf} = require('./support/page.cjs');

// The text inside the status region of the lease example.
const status = visit => visit.$('lease-big').textContent + ' | ' + visit.$('lease-sub').textContent;

test('the lease status sits in a region that assistive technology announces', () => {
  const [region] = page.match(/<div[^>]*class="lease-state"[^>]*>[\s\S]*?id="lease-sub"/) ?? [];
  assert(region, 'the lease status is not where this test expects it');
  assert.match(region, /^<div[^>]*role="status"/);
  assert.match(region, /id="lease-big"/);
});

test('every press of Advance 6 hours changes the announced status of a healthy lease', () => {
  const visit = openPage();
  let last = status(visit);
  assert.equal(last, 'Lease active | 24 hours left. Renewal requires fresh evidence every 6 hours.');
  for (let press = 1; press <= 6; press++) {
    assert.equal(visit.use('sim-advance'), true);
    const now = status(visit);
    assert.notEqual(now, last, 'press ' + press + ' left the status unchanged, so nothing is announced');
    assert.equal(now, 'Lease active | Hour ' + 6 * press + '. 24 hours left. Renewal requires fresh evidence every 6 hours.');
    last = now;
  }
});

test('a lease that is running out names the hours left at every step, then says it is paused', () => {
  const visit = openPage();
  assert.equal(visit.use('sim-signal'), true); // ON to OFF
  const heard = [status(visit)];
  for (let press = 1; press <= 4; press++) {
    visit.use('sim-advance');
    heard.push(status(visit));
  }
  assert.deepEqual(heard, [
    'Renewal withheld | 24 hours left. The collective result is OFF.',
    'Renewal withheld | Hour 6. 18 hours left. The collective result is OFF.',
    'Renewal withheld | Hour 12. 12 hours left. The collective result is OFF.',
    'Renewal withheld | Hour 18. 6 hours left. The lease expires at the next check. It cannot renew at expiry.',
    'Rollout paused | Lease expired. Reset to start a separate example.']);
  assert.equal(new Set(heard).size, heard.length, 'two steps in a row read the same');
  // After expiry the clock cannot be advanced, and Reset starts a separate example.
  assert.equal(visit.use('sim-advance'), false);
  visit.use('sim-reset');
  assert.equal(status(visit), 'Lease active | 24 hours left. Renewal requires fresh evidence every 6 hours.');
});

test('turning alerts on or off keeps the withdrawal confirmation on screen', () => {
  const visit = openPage();
  for (const id of ['verify-btn', 'choose-on', 'withdraw']) assert.equal(visit.use(id, undefined, false), true, id);
  const confirmation = visit.$('sw-status').textContent;
  assert.match(confirmation, /^Withdrawn\./);
  for (const expected of ['true', 'false']) {
    visit.use('alerts', undefined, false);
    assert.equal(visit.$('alerts').getAttribute('aria-checked'), expected);
    assert.equal(visit.$('sw-status').textContent, confirmation);
  }
  assert.equal(visit.$('sw-state').textContent, 'No preference');
});

test('the script reader follows what browsers accept, and the page still yields its two scripts', () => {
  assert.deepEqual(scriptsOf('<SCRIPT type="x">a</SCRIPT ><script>b</script\n><p>c</p>'), ['a', 'b']);
  assert.deepEqual(scriptsOf('<scripting>no</scripting><script>yes</script>'), ['yes']);
  assert.deepEqual(scriptsOf('<script>x = "</scripting>";</script>'), ['x = "</scripting>";']);
  assert.deepEqual(scriptsOf('<p>none</p><script>never closed'), []);
  const scripts = scriptsOf(page);
  assert.equal(scripts.length, 2);
  assert.match(scripts[0], /assessRamp/);
});
