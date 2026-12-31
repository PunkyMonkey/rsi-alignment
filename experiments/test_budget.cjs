'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {jobBudget} = require('./budget.cjs');
const {DAY} = require('../core/policy.cjs');
const at = {utc:5,elapsed:100};
const grant = {allowed:true, state:'issued', expires:8};
test('reject ambiguous, expired or longer grants', () => {
  for (const patch of [{allowed:'true'},{state:'expired'},{state:'fault'},{state:null},
                      {expires:5},{expires:DAY+6},{expires:'8'},{expires:Infinity}]) {
    assert.equal(jobBudget({...grant,...patch},at)(at,1),false);
  }
  assert.equal(jobBudget(null,at)(at,1),false);
  assert.equal(jobBudget(grant,null)(at,1),false);
});
test('OFF keeps exactly the remaining duration and never renews', () => {
  const original = {...grant,state:'off'};
  const take = jobBudget(original,at);
  original.expires += DAY;
  assert.equal(take(at,3),true);
  assert.equal(take({utc:5,elapsed:103},1),false);
  assert.equal(take(at,1),false);
});
test('deny stale, premature, missing or contradictory observations permanently', () => {
  for (const patch of [{utc:4},{utc:8},{elapsed:99},{elapsed:103},{elapsed:100.1},
                       {utc:null},{elapsed:false},{utc:NaN},{elapsed:Infinity}]) {
    const take = jobBudget(grant,at);
    assert.equal(take({...at,...patch},1),false);
    assert.equal(take(at,1),false);
  }
  for (const bound of [0, -1, 4, undefined, true, 0.5, NaN, '1']) {
    const take = jobBudget(grant,at);
    assert.equal(take(at,bound),false);
    assert.equal(take(at,1),false);
  }
});
test('exception cannot leave reusable time', () => {
  const take = jobBudget(grant,at);
  assert.throws(() => take({get utc(){throw Error('clock unavailable');}},1), /unavailable/);
  assert.equal(take(at,1),false);
});
test('reject overlapping reservations, overflow and movement backwards', () => {
  const take = jobBudget(grant,at);
  assert.equal(take(at,2),true);
  assert.equal(take({utc:6,elapsed:101},1),false);
  const retry = jobBudget(grant,at);
  assert.equal(retry({utc:6,elapsed:100},1),true);
  assert.equal(retry({utc:5,elapsed:101},1),false);
  assert.equal(jobBudget(grant,at)({utc:5,elapsed:Number.MAX_SAFE_INTEGER},1),false);
});
test('a forward UTC correction followed by a frozen reading cannot reuse the last millisecond', () => {
  const take = jobBudget(grant,at);
  assert.equal(take({utc:7,elapsed:100},1),true);
  assert.equal(take({utc:7,elapsed:101},1),false);
});
