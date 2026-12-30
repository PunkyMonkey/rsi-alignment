// Confirms the published timing numbers from trialSignal and advanceLease only.
// No test helper is used. Here REPRODUCED means that the wording matches the code.
'use strict';
const {join} = require('node:path');
const root = join(__dirname, '../../../..');
const {HOUR, DAY, STEP, trialSignal, advanceLease} = require(join(root, 'core/policy.cjs'));
const {GENESIS, fingerprint, decision} = require(join(root, 'reference/tally.cjs'));
const {readFileSync} = require('node:fs');
const vm = require('node:vm');
const D = 100; // arbitrary UTC day; the choice is made near its first midnight

function pause(offset) {
  const change = D * DAY + offset;
  const row = day => ({day, eligible: 30, cast: day * DAY >= change ? 5 : 4, off: day * DAY >= change ? 3 : 2});
  let lease = {state: 'new', seen: 0, expires: 0, lastSlot: -1}, confirmed, left;
  for (let now = (D - 2) * DAY; ; now += STEP) {
    const days = [];
    for (let day = D - 4; day <= now / DAY; day++) days.push(row(day));
    const signal = trialSignal(days);
    // The registry's hash chain and decision() must agree with the pure rule.
    let previous = GENESIS;
    const chain = days.map(r => { const c = {...r, largest: 6, previous}; c.tip = previous = fingerprint(c); return c; });
    const last = chain.at(-1);
    if (decision(chain, {day: last.day, tip: last.tip}, last.day).signal !== signal) throw new Error('decision differs');
    const next = advanceLease(lease, now, signal);
    if (signal === 'OFF' && confirmed === undefined) { confirmed = now - change; left = lease.expires - now; }
    lease = next;
    if (next.state === 'expired') break;
  }
  const before = advanceLease({...lease, state: 'off', seen: lease.expires - 1}, lease.expires - 1, 'OFF').allowed;
  const at = advanceLease({...lease, state: 'off', seen: lease.expires - 1}, lease.expires, 'OFF').allowed;
  return {offset, confirmed, left, pause: lease.expires - change, before, at};
}
const a = pause(-1), b = pause(1);
for (const r of [a, b]) console.log(JSON.stringify(r), '= confirmed', r.confirmed / HOUR, 'h, pause', r.pause / HOUR, 'h');
let min = Infinity, max = 0;
for (let m = -720; m <= 720; m++) for (const e of [-1, 0, 1]) { const p = pause(m * 60000 + e).pause; min = Math.min(min, p); max = Math.max(max, p); }
console.log('24-hour sweep each minute +/- 1 ms: shortest', min, 'ms =', min / HOUR, 'h; longest', max, 'ms =', max / HOUR, 'h');

const html = readFileSync(join(root, 'demo/index.html'), 'utf8');
const body = html.match(/function newLease\([\s\S]*?\n  }/)[0];
const preview = ['ON', 'OFF'].map(s => vm.runInNewContext('const DAY = 24;(' + body + ')')(s).remaining);
console.log('hours left at the start of the page simulator (ON, OFF):', preview.join(', '));
const ok = a.pause === 42 * HOUR + 1 && b.pause === 66 * HOUR - 1 && a.confirmed === 24 * HOUR + 1 &&
  b.confirmed === 48 * HOUR - 1 && a.left === 18 * HOUR && b.left === 18 * HOUR &&
  a.before && !a.at && b.before && !b.at && preview.join() === '24,24';
console.log(ok ? 'REPRODUCED' : 'NOT REPRODUCED');
process.exitCode = ok ? 0 : 1;
