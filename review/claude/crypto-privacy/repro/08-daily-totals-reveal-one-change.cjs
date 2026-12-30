// Uses only the public daily records and the knowledge of who changed.
'use strict';
const {reproduce} = require('./run.cjs');
const {START} = require('../../../../tests/support/fixtures.cjs');
const {DAY} = require('../../../../reference/proofs.cjs');
reproduce('subtracting two public days gives one member\'s old choice', f => {
  f.populate(11);
  const show = r => JSON.stringify({eligible:r.eligible, cast:r.cast, off:r.off, largest:r.largest});
  const days = [f.records.closeDay(START + DAY)];
  f.records.edit(...f.edit(0, 1, 'WITHDRAW', START + DAY));  // was OFF
  days.push(f.records.closeDay(START + 2*DAY));
  f.records.edit(...f.edit(15, 1, 'WITHDRAW', START + 2*DAY)); // was ON
  days.push(f.records.closeDay(START + 3*DAY));
  f.records.edit(...f.edit(16, 1, 'OFF', START + 3*DAY)); // ON to OFF
  days.push(f.records.closeDay(START + 4*DAY));
  const delta = days.slice(1).map((d,i) => ({cast:d.cast - days[i].cast, off:d.off - days[i].off}));
  days.forEach((d,i) => console.log('day', i+1, show(d), i ? 'change ' + JSON.stringify(delta[i-1]) : ''));
  console.log('reading: first withdrew an OFF, second withdrew an ON, third moved from ON to OFF');
  return JSON.stringify(delta) === '[{"cast":-1,"off":-1},{"cast":-1,"off":0},{"cast":0,"off":1}]';
});
