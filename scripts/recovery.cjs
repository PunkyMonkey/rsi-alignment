// Known failure from fc4729b. Use only newly created synthetic trial files.
// Copy closed SQLite pairs, never a running service. The witness stays put.
'use strict';
const assert = require('node:assert/strict');
const {join} = require('node:path');
const {copyFileSync} = require('node:fs');
const {DAY, STEP, trust} = require('../reference/proofs.cjs');
const {registry} = require('../reference/registry.cjs');
const {provider} = require('../reference/provider.cjs');
const {fixture, START, checkpoint} = require('../tests/support/fixtures.cjs');

function copyPair(from, to) {
  for (const suffix of ['', '.checkpoint.sqlite']) copyFileSync(from + suffix, to + suffix);
}

function withdrawalTrial(f, log) {
  const path = join(f.dir,'consent.sqlite');
  const open = at => registry(path, trust(f.roster, f.witnessConfig(path)), f.secret, at, f.witness(path, true));
  let r = open(START);
  try {
    r.enroll(...f.credential(0));
    r.edit(...f.edit(0,0,'OFF'));
  } finally { r.close(); }
  copyPair(path, path+'.before');
  r = open();
  try {
    assert.equal(r.edit(...f.edit(0,1,'WITHDRAW',START+1)), 2);
  } finally { r.close(); }
  copyPair(path, path+'.current');
  copyPair(path+'.before', path);
  r = open();
  try {
    assert.throws(() => r.history(), /witness mismatch/);
    assert.throws(() => r.edit(...f.edit(0,1,'ON',START+2)), /witness mismatch/);
    assert.throws(() => r.closeDay(START+DAY), /witness mismatch/);
    log('BLOCKED   Pre-withdrawal restore   No history, edit or daily count released');
  } finally { r.close(); }
  copyPair(path+'.current',path);
  r = open();
  try {
    const {cast,off,eligible} = r.closeDay(START+DAY);
    assert.deepEqual([cast,off,eligible], [0,0,1]);
    log('CURRENT   Matching registry restored   1 eligible, 0 choices counted');
  } finally { r.close(); }
}

function providerTrial(f, log) {
  f.populate();
  const first = checkpoint(f.records.closeDay(START+DAY));
  const now = START+2*DAY;
  f.records.closeDay(now);
  const path = join(f.dir,'lease.sqlite');
  const open = anchor => provider(path, f.scope(), f.authority, anchor, f.witness(path, true));
  let gate = open(first);
  try {
    assert.equal(gate.check(now, f.packet(0,now)).allowed,true);
  } finally { gate.close(); }
  copyPair(path,path+'.before');
  gate = open();
  try {
    assert.equal(gate.check(now+DAY).state, 'expired');
  } finally { gate.close(); }
  copyPair(path,path+'.current');
  copyPair(path+'.before',path);
  gate = open();
  try {
    assert.throws(() => gate.check(now+STEP), /witness mismatch/);
    log('BLOCKED   Pre-expiry restore and earlier clock   No covered task authorized');
  } finally { gate.close(); }
  copyPair(path+'.current',path);
  gate = open();
  try {
    const result = gate.check(now+DAY+STEP);
    assert.equal(result.state, 'expired');
    assert.equal(result.allowed, false);
    log('CURRENT   Matching provider restored   Lease still expired');
  } finally { gate.close(); }
}

function recovery(log = console.log) {
  const f = fixture();
  try {
    log('LOCAL RECOVERY DRILL   Separate witness process on the same host');
    withdrawalTrial(f, log);
    providerTrial(f, log);
    log('PASS   Both local files restored together   Witness remained current');
  } finally { f.cleanup(); }
}
if (require.main === module) recovery();
module.exports = {recovery};
