// After a cutoff attempt whose request never reached the witness, an edit
// stamped before midnight is still accepted and counted at that cutoff.
// The registry had already tried to close the day at 00:00:00.
// Synthetic data only. No rule or reference code changes.
'use strict';
const {registry} = require('../../../reference/registry.cjs');
const {fixture, START, DAY, attempt, show, finish} = require('../lib.cjs');

function run(interrupted) {
  const f = fixture();
  try {
    const r = f.records;
    for (let i = 0; i < 24; i++) r.enroll(...f.credential(i));
    r.edit(...f.edit(0, 0, 'OFF'));
    let first = {ok:true};
    if (interrupted) {
      // The cutoff is attempted at midnight. Its proposal is lost on the way to the witness.
      const cfg = f.witness(f.file);
      const client = registry(f.file, f.authority, f.secret, undefined, {...cfg, exchange: request => {
        if (request.next !== null) throw new Error('request lost');
        return cfg.exchange(request);
      }});
      try { first = attempt(() => client.closeDay(START + DAY)); } finally { client.close(); }
    }
    const late = interrupted ? attempt(() => r.edit(...f.edit(1, 0, 'OFF', START + DAY - 100))) : null;
    const row = attempt(() => r.closeDay(START + DAY));
    return {first, late, row};
  } finally { f.cleanup(); }
}

const control = run(false), actual = run(true);
const counts = result => result.ok ? result.value.eligible + ' eligible, ' + result.value.off + ' of ' +
  result.value.cast + ' OFF' : show(result);
finish('08', 'A choice stamped before midnight counts after the registry already tried to close the day', [
  ['An edit stamped 23:59:59.9 arrives after the failed attempt at 00:00:00',
    'refused: the registry clock has already reached midnight',
    'first attempt ' + show(actual.first) + '; edit ' + show(actual.late) +
      (actual.late.ok ? ', revision ' + actual.late.value : ''),
    !actual.first.ok && actual.late.ok],
  ['The count when the cutoff is retried',
    'the same as without the interruption: ' + counts(control.row),
    counts(actual.row),
    actual.row.ok && control.row.ok && actual.row.value.cast === control.row.value.cast + 1]
]);
