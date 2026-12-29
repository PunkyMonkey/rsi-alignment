'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');
const {auditDay} = require('../reference/coverage.cjs');
const {DAY} = require('../reference/proofs.cjs');
const {fixture, START} = require('./support/fixtures.cjs');
const day = START / DAY;
const page = readFileSync(join(__dirname,'../demo/index.html'),'utf8');
const [, source] = page.match(/<script id="protocol-model">([\s\S]*?)<\/script>/);
const model = vm.runInNewContext(source + '\n;protocol');
const checks = {seed:true, pilot:true, jurisdictions:true};

function setup(t) {
  const f = fixture();
  t.after(f.cleanup);
  function verify(report, proofs = f.certify(report), today = day) {
    return auditDay(report, proofs, ['north','south'], f.authority, today);
  }
  return {...f, verify};
}

test('two distinct auditors sign the exact inventory for the correct day', t => {
  const f = setup(t);
  const r = f.report(day);
  const signatures = f.certify(r);
  assert.throws(() => f.verify(r,[signatures[0],signatures[0]]), /duplicate auditor/);
  assert.throws(() => f.verify(r,signatures,day+1), /stale/);
  r.units[0][2]--;
  assert.throws(() => f.verify(r,signatures), /signature/);
  f.authority.revoke('auditor0');
  assert.throws(() => f.verify(r), /role/);
});

test('double-counted capacity, missing groups and impossible denominators fail even if signed', t => {
  const f = setup(t);
  for (const mutate of [
    r => { r.units[1][0] = r.units[0][0]; },
    r => { r.units[1][2]++; },
    r => { r.units[0][4]++; },
    r => { r.highestUpper = 0; },
    r => { r.groups.pop(); },
    r => { r.groups[0][0] = 'south'; },
    r => { r.globalBps = 10001; }
  ]) {
    const r = f.report(day);
    mutate(r);
    assert.throws(() => f.verify(r));
  }
});

test('exempt, untested, uncertain and stale capacity cannot inflate tested coverage', t => {
  const f = setup(t);
  const r = f.report(day);
  assert.equal(f.verify(r).overall, 95);
  r.totalUpper = 110;
  assert.equal(f.verify(r).overall, 86.36);
  r.units[0][4] -= 30;
  assert.equal(f.verify(r).highest, 0);
});

test('180 audited days feed the shipped ramp and still cannot authorize a lease', t => {
  const f = setup(t);
  const rows = Array.from({length:180}, (_,i) => f.verify(f.report(day+i),undefined,day+i));
  const assess = () => model.assessRamp(rows,day+179,checks);
  assert.equal(assess().stage, 'review');
  assert.equal(model.active(assess()), false);
  const excluded = f.report(day);
  excluded.groups[0][2] = 'excluded';
  rows[0] = f.verify(excluded);
  assert.equal(assess().stage, 'rehearsal');
  excluded.groups[0] = ['north',9499,'available'];
  rows[0] = f.verify(excluded);
  assert.equal(assess().stage, 'rehearsal');
});
