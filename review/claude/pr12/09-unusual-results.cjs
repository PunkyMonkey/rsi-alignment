// Question: can a provider result other than exactly allowed: true start covered work?
'use strict';
const {dispatch, verdict} = require('./lib.cjs');
const cases = {
  'allowed 1': {allowed: 1, expires: 10}, 'allowed "true"': {allowed: 'true', expires: 10},
  'no allowed': {expires: 10}, 'null': null, 'undefined': undefined, 'bare true': true,
  'no expires': {allowed: true}, 'expires "10"': {allowed: true, expires: '10'},
  'expires NaN': {allowed: true, expires: NaN}, 'expires Infinity': {allowed: true, expires: Infinity},
  'expires now': {allowed: true, expires: 5}, 'expires negative': {allowed: true, expires: -1}
};
let bad = 0;
function trial(result) {
  let started = 0, protectedRuns = 0, error = '';
  try {
    dispatch([0, 1].map(() => ({protected() { protectedRuns++; }, covered() { started++; }})), () => result, () => 5);
  } catch (e) { error = e.message.split('\n')[0]; }
  return {started, protectedRuns, error};
}
for (const [name, result] of Object.entries(cases)) {
  const r = trial(result);
  if (r.started || r.protectedRuns !== 2) bad++;
  console.log(name.padEnd(18), JSON.stringify(r));
}
console.log('control, valid    ', JSON.stringify(trial({allowed: true, expires: 6})));
console.log('expires in year 2286, trusted as given:', JSON.stringify(trial({allowed: true, expires: 1e13})));
verdict(bad > 0);
