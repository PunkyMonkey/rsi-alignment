// How long after the electorate reaches the OFF threshold does a covered task stop?
// One registry and one provider, simulated clock, synthetic members. The
// provider checks at every six-hour slot and renews whenever valid ON evidence
// can be built. A member's switch to OFF lifts the active choices to exactly
// 60% OFF with 20% participation. The script then follows the two qualifying
// daily counts and the last lease to the first refused covered check.
// It measures the existing rules. It changes none of them.
'use strict';
const {join} = require('node:path');
const {fixture, START, checkpoint, DAY, STEP, HOUR, attempt, finish} = require('../lib.cjs');
const {provider} = require('../../../reference/provider.cjs');
const {decision} = require('../../../reference/tally.cjs');
const {qualifies} = require('../../../core/policy.cjs');

const BASE = START + 2 * DAY; // The second cutoff. The first decision and lease exist from here.
const clock = ms => {
  const sign = ms < 0 ? '-' : '+', abs = Math.abs(ms);
  const pad = (n, width = 2) => String(n).padStart(width, '0');
  return sign + pad(Math.floor(abs / HOUR)) + ':' + pad(Math.floor(abs % HOUR / 60000)) + ':' +
    pad(Math.floor(abs % 60000 / 1000)) + (abs % 1000 ? '.' + pad(abs % 1000, 3) : '');
};

// switchAt: when holder11 changes ON to OFF, taking 11 of 20 OFF to 12 of 20.
function run(switchAt) {
  const f = fixture();
  let gate;
  try {
    const r = f.records;
    f.populate(11); // 100 eligible. 11 OFF and 9 ON, 55%, does not qualify.
    const first = r.closeDay(START + DAY);
    r.closeDay(BASE);
    const path = join(f.dir, 'latency.sqlite');
    gate = provider(path, f.scope(), f.authority, checkpoint(first), f.witness(path));
    const at = ms => clock(ms - switchAt);
    const log = [], seen = {cutoffs:[], offState:[]};
    let switched = false, expires = 0;
    for (let now = BASE, slots = 0; seen.refused === undefined && slots < 40; now += STEP, slots++) {
      if (!switched && switchAt <= now) {
        r.edit(...f.edit(11, 1, 'OFF', switchAt));
        switched = true;
        log.push(at(switchAt) + '  holder11 switches ON to OFF: 12 of 20 active choices are OFF, 20 of 100 participate');
      }
      if (now > BASE && now % DAY === 0) {
        const row = r.closeDay(now);
        if (qualifies(row)) seen.cutoffs.push(now);
        log.push(at(now) + '  daily count: ' + row.off + ' of ' + row.cast + ' OFF, ' +
          (qualifies(row) ? 'qualifying count ' + seen.cutoffs.length : 'does not qualify'));
      }
      const result = attempt(() => decision(r.history(), checkpoint(first), Math.floor(now / DAY)).signal);
      const packet = attempt(() => f.packet(0, now));
      if (expires && now >= expires && seen.beforeDeadline === undefined) {
        // One extra check a millisecond before the stored deadline.
        seen.beforeDeadline = gate.check(expires - 1).allowed;
        log.push(at(expires - 1) + '  covered check ' + (seen.beforeDeadline ? 'allowed' : 'refused') + ' one millisecond before the deadline');
      }
      const check = gate.check(now, packet.ok ? packet.value : undefined);
      expires = check.expires;
      if (result.ok && result.value === 'OFF' && seen.firstOff === undefined) seen.firstOff = now;
      if (check.state === 'off') seen.offState.push(check.allowed);
      if (check.allowed) seen.lastAllowed = now;
      else if (switched) seen.refused = now;
      log.push(at(now) + '  slot check: result ' + (result.ok ? result.value : 'unavailable') + ', ' + check.event +
        ', state ' + check.state + ', covered task ' + (check.allowed ? 'allowed' : 'REFUSED') + ', lease ends ' + at(check.expires));
    }
    return {log, seen, elapsed:seen.refused - switchAt, deadline:expires - switchAt};
  } finally {
    try { gate?.close(); } finally { f.cleanup(); }
  }
}

const worst = run(BASE + 1000);       // One second after a cutoff.
const best = run(BASE + DAY - 1000);  // One second before the next cutoff.
for (const [label, trial] of [['Threshold reached one second after a cutoff', worst],
  ['Threshold reached one second before a cutoff', best]]) {
  console.log(label + '. Times are measured from that moment.');
  for (const line of trial.log) console.log('  ' + line);
}

const hours = ms => clock(ms).slice(1);
finish('06', 'A covered task keeps running for up to 66 hours after the electorate reaches the OFF threshold', [
  ['Threshold reached one second after a cutoff, provider renews at every slot',
    'Two qualifying daily counts stop renewals. The covered task stops when its current 24-hour lease expires.',
    'first refused covered check ' + hours(worst.elapsed) + ' after the threshold: ' +
      hours(worst.seen.cutoffs[0] - BASE - 1000) + ' to the first qualifying count, 24:00:00 to the second, ' +
      hours(worst.seen.refused - worst.seen.cutoffs[1]) + ' left on the lease renewed at 18:00',
    worst.elapsed === 66 * HOUR - 1000 && worst.seen.cutoffs.length === 2 && worst.seen.firstOff === worst.seen.cutoffs[1]],
  ['The same run between the confirmed OFF and the deadline',
    'A confirmed OFF stops renewals. It does not stop the task before expiry.',
    'state off at ' + hours(worst.seen.firstOff - BASE - 1000) + ', then ' + worst.seen.offState.filter(Boolean).length +
      ' slot checks still allowed, allowed one millisecond before the deadline: ' + worst.seen.beforeDeadline,
    worst.seen.offState.join() === 'true,true,true' && worst.seen.beforeDeadline === true &&
      worst.seen.refused - worst.seen.firstOff === 18 * HOUR],
  ['Threshold reached one second before a cutoff, provider renews at every slot',
    'Same rules. This is the shortest delay for a provider that renews at every slot.',
    'first refused covered check ' + hours(best.elapsed) + ' after the threshold',
    best.elapsed === 42 * HOUR + 1000 && best.seen.cutoffs.length === 2]
]);
