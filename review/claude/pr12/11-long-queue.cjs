// Claim: taking pairs with queue.shift() becomes slow on very long queues.
'use strict';
const {dispatch, verdict} = require('./lib.cjs');
const time = n => {
  let ran = 0;
  const queue = Array.from({length: n}, () => ({protected() { ran++; }, covered() {}}));
  const t = process.hrtime.bigint();
  dispatch(queue, () => ({allowed: true, expires: 10}), () => 0);
  if (ran !== n) throw new Error('lost protected jobs');
  return Number(process.hrtime.bigint() - t) / 1e6;
};
time(1000);
const small = time(25_000), large = time(100_000);
console.log(`25,000 pairs: ${small.toFixed(0)} ms   100,000 pairs: ${large.toFixed(0)} ms   ratio ${(large / small).toFixed(1)} (4 would be proportional)`);
verdict(large / small > 12);
