// Emit outcomes of the actual JS trial rules to the separate Python test.
'use strict';
const {GENESIS, fingerprint, decision} = require('../../reference/tally.cjs');
function record(day, cast, off, previous) {
  const row = {day, eligible:100, cast, off, largest:20, previous};
  row.tip = fingerprint(row);
  return row;
}
const first = record(1,20,12,GENESIS);
for (let cast = 0; cast <= 100; cast++) {
  for (let off = 0; off <= cast; off++) {
    const last = record(2,cast,off,first.tip);
    const result = decision([first,last], {day:1,tip:first.tip}, 2);
    console.log(JSON.stringify([cast,off,result.tip,result.signal]));
  }
}
