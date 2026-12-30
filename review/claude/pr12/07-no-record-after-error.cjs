// Claim: after any failure the caller receives only errors. The records of finished
// pairs are lost, the queue is empty, and skipped covered jobs are not named.
'use strict';
const {dispatch, verdict} = require('./lib.cjs');
function trial(bad) {
  const ran = [];
  const queue = [0, 1, 2, 3].map(id => ({id, covered() { ran.push(id); },
    protected() { if (bad.includes(id)) throw new Error('protected' + id + ' failed'); }}));
  try { dispatch(queue, () => ({allowed: true, expires: 10}), () => 0); } catch (e) {
    return {coveredRan: ran, leftInQueue: queue.length, name: e.name, message: e.message,
      inner: e.errors?.map(x => x.message), fields: Object.getOwnPropertyNames(e).filter(k => k !== 'stack')};
  }
}
const one = trial([1]), two = trial([1, 2]);
console.log('one failure: ', JSON.stringify(one));
console.log('two failures:', JSON.stringify(two));
verdict([one, two].every(r => r.coveredRan.join() === '0' && r.leftInQueue === 0 &&
  r.fields.every(k => ['message', 'errors'].includes(k))));
