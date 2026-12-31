'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {copyFileSync, unlinkSync} = require('node:fs');
const {join} = require('node:path');
const {DatabaseSync} = require('node:sqlite');
const {DAY, STEP, trust} = require('../reference/proofs.cjs');
const {registry} = require('../reference/registry.cjs');
const {privateState} = require('../reference/private-state.cjs');
const {provider} = require('../reference/provider.cjs');
const {fixture, START, checkpoint} = require('./support/fixtures.cjs');

test('an old primary from before withdrawal cannot replace current registry state', t => {
  const f = fixture();
  t.after(f.cleanup);
  const path = join(f.dir,'isolated.sqlite');
  const old = path + '.old';
  const open = at => registry(path, trust(f.roster, f.witnessConfig(path)), f.secret, at, f.witness(path));
  let r = open(START);
  r.enroll(...f.credential(0));
  r.edit(...f.edit(0,0,'ON'));
  r.close();
  copyFileSync(path, old);
  r = open();
  r.edit(...f.edit(0,1,'WITHDRAW'));
  r.close();
  copyFileSync(path,path+'.current');
  copyFileSync(old,path);
  r = open();
  try {
    assert.throws(() => r.edit(...f.edit(0,1,'OFF')), /checkpoint/);
    assert.throws(() => r.closeDay(START+DAY), /checkpoint/);
    assert.throws(() => r.history(), /checkpoint/);
  } finally { r.close(); }
  copyFileSync(path+'.current',path);
  r = open();
  assert.equal(r.closeDay(START+DAY).cast,0);
  r.close();
  unlinkSync(path+'.checkpoint.sqlite');
  assert.throws(() => open(), /ENOENT/);
});

test('a missing member blocks closure instead of silently lowering the denominator', t => {
  const f = fixture();
  t.after(f.cleanup);
  f.records.enroll(...f.credential(0));
  const db = new DatabaseSync(f.file);
  db.exec('DELETE FROM members');
  db.close();
  assert.throws(() => f.records.closeDay(START+DAY), /checkpoint/);
});

test('a previous provider snapshot cannot undo a recorded expiry', t => {
  const f = fixture();
  t.after(f.cleanup);
  const path = join(f.dir,'provider.sqlite');
  f.populate();
  const anchor = checkpoint(f.records.closeDay(START+DAY));
  const now = START+2*DAY;
  f.records.closeDay(now);
  const open = pin => provider(path,f.scope(),f.authority,pin,f.witness(path));
  let p = open(anchor);
  assert.equal(p.check(now,f.packet(0,now)).allowed,true);
  p.close();
  copyFileSync(path,path+'.old');
  p = open();
  assert.equal(p.check(now+DAY).state,'expired');
  p.close();
  copyFileSync(path+'.old',path);
  p = open();
  try {
    assert.throws(() => p.check(now+STEP,f.packet(0,now+STEP)), /checkpoint/);
  } finally { p.close(); }
});

test('the private field independently checks metadata binding and damaged bytes', t => {
  const f = fixture();
  t.after(f.cleanup);
  const box = privateState(f.secret);
  const row = {tag:'demo', holder:'one', issuer:'A', serial:1, validUntil:START+DAY, revoked:0, revision:1};
  row.sealed = box.seal(row,'OFF');
  assert.equal(box.open(row).choice,'OFF');
  for (const field of ['tag','holder','issuer','serial','validUntil','revoked','revision']) {
    assert.throws(() => box.open({...row,[field]:'changed'}));
  }
  row.sealed[20] ^= 1;
  assert.throws(() => box.open(row));
  box.clear();
});
