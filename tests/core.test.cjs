'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {join} = require('node:path');
const {readFileSync} = require('node:fs');
const {render} = require('../scripts/sync-demo.cjs');
const policy = require('../core/policy.cjs');
const vectors = require('../core/vectors.json');

test('offline copy matches the shared policy exactly', () => {
  const page = readFileSync(join(__dirname,'../demo/index.html'),'utf8');
  assert(render() === page, 'Run node scripts/sync-demo.cjs and commit the regenerated HTML');
  assert(Object.isFrozen(policy));
});

test('trial-v1 decision vectors are portable and cover invalid inputs', () => {
  assert.equal(vectors.version, 'trial-v1');
  assert.deepEqual(vectors.dailyColumns, ['day','eligible','cast','off']);
  for (const vector of vectors.decisions) {
    const rows = vector.days.map(([day,eligible,cast,off]) => Object.freeze({day,eligible,cast,off}));
    assert.equal(policy.trialSignal(Object.freeze(rows)), vector.result, vector.case);
  }
});

test('trial-v1 lease vectors bind expiry to the slot and keep terminal states closed', () => {
  assert.equal(policy.HOUR, 3600000);
  assert.deepEqual(vectors.leaseColumns, ['hour','verifiedSignal','allowed','expiryHour','state']);
  for (const vector of vectors.leases) {
    let prior = {state:'new', seen:0, expires:0, lastSlot:-1};
    for (const [hour, signal, allowed, expiry, state] of vector.steps) {
      prior = policy.advanceLease(Object.freeze(prior), hour * policy.HOUR, signal);
      assert.deepEqual([prior.allowed, prior.expires, prior.state], [allowed, expiry * policy.HOUR, state], vector.case);
    }
  }
});

test('readiness statuses, malformed prior leases and invalid times supply no authorization', () => {
  const prior = {state:'new',seen:0,expires:0,lastSlot:-1};
  for (const signal of ['review','PENDING',false,{},undefined]) {
    assert.throws(() => policy.advanceLease(prior,0,signal), /Invalid trial/);
  }
  for (const invalid of [{state:'issued'},{expires:1},{lastSlot:0},{seen:-1},{state:'bogus'}]) {
    assert.throws(() => policy.advanceLease({...prior,...invalid},0,'ON'), /Invalid trial/);
  }
  for (const now of [NaN,-1,Infinity,Number.MAX_SAFE_INTEGER]) {
    assert.throws(() => policy.advanceLease(prior,now,'ON'), /Invalid trial/);
  }
});
