// One missed cutoff cannot be repaired at the actual time. The registry accepts
// only the next day in order, so after a two-day gap neither the count nor any
// edit goes through. It continues only when its caller supplies a time in the
// past, and the public record then looks exactly like one closed on time.
// Synthetic data, disposable files. Calls the reference code, changes no rule.
'use strict';
const assert = require('node:assert/strict');
const {fixture, START, checkpoint, DAY, attempt, show, finish} = require('../lib.cjs');
const {decision, inspect} = require('../../../reference/tally.cjs');
const now = START + 3 * DAY + 5000; // Five seconds after the third cutoff. The registry was last used at the first.

// 100 members, 11 of 20 choices OFF. Close day 1, then run `rest`.
function trial(rest) {
  const f = fixture();
  try {
    const r = f.records;
    f.populate();
    const first = r.closeDay(START + DAY);
    return {first, ...rest(f, r, first)};
  } finally { f.cleanup(); }
}

const late = trial((f, r, first) => {
  const close = attempt(() => r.closeDay(now));
  const edit = attempt(() => r.edit(...f.edit(0, 1, 'WITHDRAW', now)));
  const read = attempt(() => r.history().length);
  // The operator reports yesterday's cutoff as the current time, then the actual time.
  const past = attempt(() => r.closeDay(START + 2 * DAY));
  const today = attempt(() => r.closeDay(now));
  const rows = r.history();
  return {close, edit, read, past, today, rows,
    tip: attempt(() => inspect(rows, checkpoint(first))),
    signal: attempt(() => decision(rows, checkpoint(first), Math.floor(now / DAY)).signal)};
});
const onTime = trial((f, r) => {
  r.closeDay(START + 2 * DAY);
  r.closeDay(START + 3 * DAY);
  return {rows:r.history()};
});
const identical = attempt(() => assert.deepEqual(late.rows, onTime.rows));

finish('04', 'One missed cutoff cannot be repaired at the actual time', [
  ['Closing the day at the actual time, after two days without the registry',
    'The missed day is recorded as missed and counting continues.',
    show(late.close) + ' | closed history still readable: ' + (late.read.ok ? late.read.value + ' record' : show(late.read)),
    !late.close.ok && /cutoff/.test(late.close.error) && late.read.ok && late.read.value === 1],
  ['A member withdraws at the actual time',
    'Accepted.',
    show(late.edit), !late.edit.ok && /close the previous day first/.test(late.edit.error)],
  ['The operator supplies yesterday\'s cutoff as the current time',
    'Refused, like any clock earlier than the actual time.',
    'day 2 ' + (late.past.ok ? 'closes with clock = cutoff 2' : show(late.past)) + ' | day 3 then ' +
      (late.today.ok ? 'closes at the actual time' : show(late.today)),
    late.past.ok && late.today.ok],
  ['The public record afterwards',
    'Some sign that a cutoff was closed more than a day late.',
    (identical.ok ? 'all three records, links and fingerprints equal a run that closed every day on time' : show(identical)) +
      ' | chain check ' + show(late.tip) + ' | decision ' + (late.signal.ok ? late.signal.value : show(late.signal)),
    identical.ok && late.tip.ok && late.tip.value === late.rows.at(-1).tip && late.signal.ok && late.signal.value === 'ON']
]);
