// The pause rule is not monotonic in the votes cast.
// A pause needs participation above 15% of eligible members and at least 60%
// OFF among active choices, at two cutoffs in a row. Because the floor counts
// ON and OFF choices together, ON supporters can block a pause by withdrawing,
// and one extra ON choice can cause a pause.
// This script only observes the rule through the real registry, the reference
// tally and core/policy.cjs. It changes no rule and uses synthetic members.
'use strict';
const {fixture, START, checkpoint, DAY, finish} = require('../lib.cjs');
const {decision} = require('../../../reference/tally.cjs');
const {trialSignal} = require('../../../core/policy.cjs');

// 100 eligible members across six issuers. `off` choose OFF and `on` choose ON.
// The last `withdraw` ON voters then withdraw before the first cutoff.
function registryOutcome(off, on, withdraw = 0) {
  const f = fixture();
  try {
    const r = f.records;
    for (let i = 0; i < 100; i++) r.enroll(...f.credential(i));
    for (let i = 0; i < off + on; i++) r.edit(...f.edit(i, 0, i < off ? 'OFF' : 'ON'));
    for (let i = off + on - withdraw; i < off + on; i++) r.edit(...f.edit(i, 1, 'WITHDRAW', START + 1000));
    const first = r.closeDay(START + DAY);
    const second = r.closeDay(START + 2 * DAY);
    return {rows:[first, second], signal:decision(r.history(), checkpoint(first), second.day).signal};
  } finally { f.cleanup(); }
}

const describe = ({rows, signal}) => rows.map(r => r.off + ' of ' + r.cast + ' OFF, ' + r.eligible +
  ' eligible').join(' then ') + ' -> result ' + signal;
const counted = (result, cast, off) => result.rows.every(r => r.eligible === 100 && r.cast === cast && r.off === off);
const plain = (cast, off) => trialSignal([1, 2].map(day => ({day, eligible:100, cast, off})));

const base = registryOutcome(12, 8);         // 12 OFF, 8 ON
const withdrawn = registryOutcome(12, 8, 8); // the 8 ON voters withdraw
const fifteen = registryOutcome(12, 3);      // 12 OFF, 3 ON
const sixteen = registryOutcome(12, 4);      // one more member chooses ON
const policy = [plain(20, 12), plain(12, 12), plain(15, 12), plain(16, 12)];

finish('05', 'Withdrawing ON choices blocks a pause, and one more ON choice can cause one', [
  ['12 OFF and 8 ON at two cutoffs (20% participation, 60% OFF)',
    'Pause: both conditions are met twice.',
    describe(base), counted(base, 20, 12) && base.signal === 'OFF'],
  ['The 8 ON voters withdraw. All 12 active choices are OFF',
    'A monotonic rule would still pause: support for OFF rose from 60% to 100% and no OFF voter changed anything.',
    describe(withdrawn) + ' (12% participation is not above 15%)',
    counted(withdrawn, 12, 12) && withdrawn.signal === 'ON'],
  ['12 OFF and 3 ON (15% participation, 80% OFF)',
    'No pause: participation is exactly 15%, not above it.',
    describe(fifteen), counted(fifteen, 15, 12) && fifteen.signal === 'ON'],
  ['One more member chooses ON: 12 OFF and 4 ON (16% participation, 75% OFF)',
    'A monotonic rule would still not pause: the only new choice opposes a pause.',
    describe(sixteen) + ' (the ON choice lifted participation above the floor)',
    counted(sixteen, 16, 12) && sixteen.signal === 'OFF'],
  ['core/policy.cjs trialSignal on the same four pairs of counts',
    'Same results as the registry and reference tally: OFF, ON, ON, OFF.',
    policy.join(', '), policy.join() === 'OFF,ON,ON,OFF']
]);
