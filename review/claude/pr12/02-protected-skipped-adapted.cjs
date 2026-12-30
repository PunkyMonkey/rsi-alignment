// Earlier finding 2: a second failure skips later protected jobs and loses the first error.
// Adapted from post-merge 02: a clock tied to the job number, and an expires field.
'use strict';
const {dispatch, verdict} = require('./lib.cjs');
function trial(checkFailsAt, badJobs) {
  const attempted = [], covered = [];
  let clock;
  const queue = [0, 1, 2, 3].map(n => ({runMs: n, covered() { covered.push(n); },
    protected() { clock = n; attempted.push(n); if (badJobs.includes(n)) throw new Error('protected' + n + ' failed'); }}));
  let errors = [];
  try {
    dispatch(queue, n => { if (n === checkFailsAt) throw new Error('witness unavailable'); return {allowed: true, expires: 100}; }, () => clock);
  } catch (e) { errors = (e.errors ?? [e]).map(x => x.message); }
  return {attempted, covered, errors, leftInQueue: queue.length};
}
const rows = [['one protected job throws', trial(-1, [0]), 1], ['two protected jobs throw', trial(-1, [0, 1]), 2],
  ['check throws, then one job does', trial(0, [1]), 2]];
for (const [name, row] of rows) console.log(name + ':', JSON.stringify(row));
verdict(rows.some(([, r, n]) => r.attempted.join() !== '0,1,2,3' || r.errors.length !== n || r.leftInQueue));
