'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const {DatabaseSync} = require('node:sqlite');
const {fixture,START} = require('./support/fixtures.cjs');
const {registry} = require('../reference/registry.cjs');
const {runWorker} = require('./support/run-worker.cjs');
const {DAY,signAs,trust} = require('../reference/proofs.cjs');
const {midnight} = require('../scripts/midnight.cjs');

function setup(t,n=3) {
  const f = fixture();
  t.after(f.cleanup);
  for (let i=0; i<n; i++) {
    f.records.enroll(...f.credential(i));
    f.records.edit(...f.edit(i,0,'OFF'));
  }
  return f;
}
function withExchange(f,intercept,run) {
  const cfg = f.witness(f.file);
  const r = registry(f.file,trust(f.roster, f.witnessConfig(f.file)),f.secret,undefined,{
    ...cfg, exchange:q => intercept(q,cfg.exchange)
  });
  try { return run(r); } finally { r.close(); }
}
function delay(f,i=0,action='WITHDRAW',at=START) {
  // When the prior write was interrupted, the first advance preserves that
  // request. Interrupt only the new member's own proposal.
  const db = new DatabaseSync(f.file+'.redo.sqlite',{readOnly:true});
  let advances;
  try { advances = db.prepare('SELECT COUNT(*) AS n FROM pending').get().n; }
  finally { db.close(); }
  let delayed;
  withExchange(f,(q,send) => {
    if (q.next && advances-- === 0) { delayed = q; throw new Error('not sent'); }
    return send(q);
  }, r => assert.throws(() => r.edit(...f.edit(i,1,action,at)), /not sent/));
  return delayed;
}
function worker(f,request,interrupt) {
  return runWorker(f.roster, {kind:'edit', path:f.file, secret:f.secret.toString('base64'),
    witness:f.witnessConfig(f.file),request,interrupt});
}
function held(f) {
  const db = new DatabaseSync(f.file);
  try { return db.prepare('SELECT * FROM held_edits ORDER BY target').all(); }
  finally { db.close(); }
}

test('public totals and pause decisions match both uninterrupted controls', async () => {
  await midnight(() => {});
});

test('two unresolved withdrawals cannot block a third member, new enrollment or consecutive counts', t => {
  const f = setup(t);
  delay(f,0);
  delay(f,1);
  f.records.enroll(...f.credential(3));
  assert.equal(f.records.edit(...f.edit(2,1,'WITHDRAW')),2);
  const one = f.records.closeDay(START+DAY);
  assert.deepEqual([one.eligible,one.cast,one.off],[4,2,2]);
  assert.equal(held(f).length,2);
  for (const i of [0,1]) assert.equal(f.records.withdrawalStatus(...f.status(i,1,START+DAY)),'pending');
  assert.equal(f.records.edit(...f.edit(0,1,'WITHDRAW',START+DAY)),2);
  assert.equal(f.records.edit(...f.edit(3,0,'ON',START+DAY)),1);
  const two = f.records.closeDay(START+2*DAY);
  assert.deepEqual([two.eligible,two.cast,two.off],[4,2,1]);
  assert.equal(two.previous,one.tip);
  assert.equal(held(f).filter(row => row.resolvedDay === null).length,1);
  assert.equal(f.records.withdrawalStatus(...f.status(1,1,START+2*DAY)),'pending');
  assert.equal(f.records.withdrawalStatus(...f.status(0,1,START+2*DAY)),'accepted');
  for (const row of f.records.history()) {
    assert.deepEqual(Object.keys(row).sort(),['cast','day','eligible','largest','off','previous','tip']);
  }
});

test('crashes before and after the hold commit preserve the original pending bytes once', async t => {
  const f = setup(t);
  const old = delay(f);
  const other = f.edit(1,1,'WITHDRAW');
  await assert.rejects(worker(f,other,'beforeWitness'),{exitCode:72});
  assert.equal(held(f).length,0);
  await assert.rejects(worker(f,other,'afterWitness'),{exitCode:73});
  assert.equal(held(f).length,0);
  await assert.rejects(worker(f,other,'afterCommit'),{exitCode:75});
  assert.equal(held(f).length,1);
  assert.equal(held(f)[0].target,old.next);
  assert.deepEqual(await worker(f,other),{revision:2});
  assert.equal(held(f).length,1);
  assert.equal(f.records.closeDay(START+DAY).off,2);
  assert.equal(f.records.withdrawalStatus(...f.status(0,1,START+DAY)),'pending');
});

test('a delayed original cannot advance a witness after isolation or overwrite a fresh signed retry', t => {
  const f = setup(t);
  const original = delay(f);
  const row = f.records.closeDay(START+DAY);
  assert.equal(row.off,3);
  assert.throws(() => f.witness(f.file).exchange(original), /witness mismatch/);
  const retry = f.edit(0,1,'WITHDRAW',START+DAY);
  assert.equal(f.records.edit(...retry),2);
  assert.equal(f.records.edit(...retry),2);
  assert.throws(() => f.records.edit(...f.edit(0,1,'ON',START+DAY)),/stale revision/);
  assert.throws(() => f.witness(f.file).exchange(original), /witness mismatch/);
  assert.equal(f.records.closeDay(START+2*DAY).off,2);
  assert.deepEqual(f.records.history()[0],row);
});

test('a lost hold acknowledgement recovers with read-only witness checks, even after reopen', t => {
  const f = setup(t);
  delay(f);
  withExchange(f,(q,send) => {
    const reply = send(q);
    if (q.next) throw new Error('lost hold acknowledgement');
    return reply;
  },client => assert.throws(() => client.closeDay(START+DAY),/lost hold/));
  assert.equal(held(f).length,0);
  withExchange(f,(q,send) => {
    assert.equal(q.next,null);
    return send(q);
  },client => assert.equal(client.withdrawalStatus(...f.status(0,1)),'pending'));
  assert.equal(held(f).length,1);
  assert.equal(f.records.closeDay(START+DAY).off,3);
});

test('unconfirmed ON, OFF and withdrawal leave prior choices unchanged and cannot prevent withdrawal', t => {
  const f = setup(t);
  for (const [i,action] of ['ON','OFF','WITHDRAW'].entries()) delay(f,i,action);
  const first = f.records.closeDay(START+DAY);
  assert.deepEqual([first.eligible,first.cast,first.off],[3,3,3]);
  for (let i=0;i<3;i++) {
    assert.equal(f.records.withdrawalStatus(...f.status(i,1,START+DAY)),i===2?'pending':'unknown');
    assert.equal(f.records.edit(...f.edit(i,1,'WITHDRAW',START+DAY)),2);
  }
  const second = f.records.closeDay(START+2*DAY);
  assert.deepEqual([second.eligible,second.cast,second.off],[3,0,0]);
});

test('status is private, purpose-bound, time-limited and never substitutes for a signed edit', t => {
  const f = setup(t);
  assert.equal(f.records.withdrawalStatus(...f.status(0,1)),'unknown');
  delay(f);
  const [fields,proof,now] = f.status(0,1);
  const check = (...args) => f.records.withdrawalStatus(...args);
  assert.equal(check(fields,proof,now),'pending');
  assert.equal(check(...f.status(1,1)),'unknown');
  assert.throws(() => check(fields,signAs(f.holders[0],'edit',fields),now),/signature/);
  assert.throws(() => check(fields,signAs(f.holders[1],'withdrawal-status',fields),now),/credential/);
  assert.throws(() => check(fields,proof,now+60000),/status window/);
  assert.throws(() => f.records.edit(f.edit(0,1,'WITHDRAW')[0],proof,now),/signature/);
  assert.equal(check(fields,proof,now),'pending');
  f.records.edit(...f.edit(0,1,'WITHDRAW'));
  assert.equal(check(fields,proof,now),'accepted');
  f.records.edit(...f.edit(0,2,'ON'));
  assert.equal(check(fields,proof,now),'unknown');
});

test('a pending edit cannot change expiration, revocation or the issuer concentration calculation', t => {
  const f = setup(t,0);
  for (let i=0;i<3;i++) {
    f.records.enroll(...f.credential(i,f.issuers[0],1,START,START+(i?2:1)*DAY));
    f.records.edit(...f.edit(i,0,'OFF'));
    delay(f,i);
  }
  const fields = ['holder1',1];
  f.records.revoke(fields,signAs(f.issuers[0],'revoke',fields),START);
  const day = f.records.closeDay(START+DAY);
  assert.deepEqual([day.eligible,day.cast,day.off,day.largest],[1,1,1,1]);
  for (const i of [0,1]) {
    assert.throws(() => f.records.withdrawalStatus(...f.status(i,1,START+DAY)),/inactive/);
    assert.throws(() => f.records.edit(...f.edit(i,1,'WITHDRAW',START+DAY)),/inactive/);
  }
  f.records.enroll(...f.credential(0,f.issuers[0],2,START+DAY));
  assert.equal(f.records.withdrawalStatus(...f.status(0,1,START+DAY)),'unknown');
  assert.equal(f.records.closeDay(START+2*DAY).cast,0);
});

test('a missing witness or corrupted private hold cannot authorize a cutoff', t => {
  const f = setup(t);
  delay(f);
  withExchange(f,() => {throw new Error('offline');},client => {
    assert.throws(() => client.closeDay(START+DAY),/offline/);
    assert.throws(() => client.withdrawalStatus(...f.status(0,1)),/offline/);
  });
  assert.equal(held(f).length,0);
  f.records.edit(...f.edit(1,1,'WITHDRAW'));
  const db = new DatabaseSync(f.file);
  try { db.exec('DELETE FROM held_edits'); } finally { db.close(); }
  assert.throws(() => f.records.closeDay(START+DAY), /checkpoint/);
  assert.throws(() => f.records.history(), /checkpoint/);
});

test('a delayed withdrawal winning the witness race is recovered before an unrelated edit', t => {
  const f = setup(t);
  const original = delay(f);
  let delivered = false;
  withExchange(f,(q,send) => {
    if (!delivered && q.next) {
      send(original);
      delivered = true;
    }
    return send(q);
  }, r => assert.equal(r.edit(...f.edit(1,1,'WITHDRAW',START+1)),2));
  assert.equal(delivered,true);
  assert.equal(held(f).length,0);
  assert.equal(f.records.withdrawalStatus(...f.status(0,1,START+2)),'accepted');
  assert.equal(f.records.closeDay(START+DAY).cast,1);
});

test('exactly 60% OFF counts twice only when the second snapshot still qualifies', t => {
  const {decision} = require('../reference/tally.cjs');
  const {checkpoint} = require('./support/fixtures.cjs');
  for (const accepted of [false,true]) {
    const f = setup(t,0);
    const r = f.records;
    for (let i=0;i<10;i++) {
      r.enroll(...f.credential(i));
      if (i<5) r.edit(...f.edit(i,0,i<3?'OFF':'ON'));
    }
    const anchor = checkpoint(r.closeDay(START+DAY));
    const cutoff = START+2*DAY;
    const delayed = delay(f,0,'WITHDRAW',cutoff-1);
    if (accepted) f.witness(f.file).exchange(delayed);
    const row = r.closeDay(cutoff);
    assert.deepEqual([row.eligible,row.cast,row.off,row.largest],accepted?[10,4,2,2]:[10,5,3,2]);
    const expected = accepted ? 'ON' : 'OFF';
    assert.equal(decision(r.history(),anchor,row.day).signal,expected);
    if (!accepted) r.edit(...f.edit(0,1,'WITHDRAW',cutoff+1));
    const next = r.closeDay(cutoff+DAY);
    assert.equal(decision(r.history(),anchor,next.day).signal,expected);
  }
});
