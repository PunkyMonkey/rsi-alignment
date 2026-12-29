'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {DatabaseSync} = require('node:sqlite');
const {join} = require('node:path');
const {fixture, START, checkpoint} = require('./support/fixtures.cjs');
const {runWorker} = require('./support/run-worker.cjs');
const {registry} = require('../reference/registry.cjs');
const {DAY, STEP, signAs} = require('../reference/proofs.cjs');
const {decision} = require('../reference/tally.cjs');
const {provider} = require('../reference/provider.cjs');

const midnight = START + DAY;
function setup(t, until = START+90*DAY) {
  const f = fixture();
  t.after(f.cleanup);
  for (let i=0; i<3; i++) {
    f.records.enroll(...f.credential(i,f.issuers[0],1,START,i ? START+90*DAY : until));
    f.records.edit(...f.edit(i,0,'OFF'));
  }
  return f;
}

function revoke(f,now,i=0,serial=1,issuer=f.issuers[0]) {
  const fields = [f.holders[i].id,serial];
  return [fields,signAs(issuer,'revoke',fields),now];
}

function client(f,intercept,run) {
  const cfg = f.witness(f.file);
  const r = registry(f.file,f.authority,f.secret,undefined,{...cfg,exchange:q => intercept(q,cfg.exchange)});
  try { return run(r); } finally { r.close(); }
}

// Lose either the proposal or its reply, then discard this connection.
function interrupt(f,run,accepted=false) {
  let proposal;
  client(f,(q,send) => {
    if (!q.next) return send(q);
    proposal = q;
    if (accepted) send(q);
    throw new Error('interrupted');
  },r => assert.throws(() => run(r), /interrupted/));
  return proposal;
}

function rows(path,sql) {
  const db = new DatabaseSync(path,{readOnly:true});
  try { return db.prepare(sql).all(); } finally { db.close(); }
}
const held = f => rows(f.file,'SELECT * FROM held_revocations ORDER BY generation');
const pending = f => rows(f.file+'.redo.sqlite','SELECT * FROM pending')[0];
const frozen = f => rows(f.file,'SELECT * FROM withheld_days ORDER BY day');
const withheld = {code:'ERR_CUTOFF_WITHHELD',message:/withheld.*independent review/i};

test('unaccepted revocation allows other withdrawals across midnight and a real-time retry', t => {
  const f = setup(t);
  const r = f.records;
  const first = r.closeDay(midnight);
  const at = midnight+DAY;
  const delayed = interrupt(f,c => c.revoke(...revoke(f,at-2)));
  const original = pending(f);
  assert.equal(r.edit(...f.edit(1,1,'WITHDRAW',at-1)),2);
  assert.throws(() => f.witness(f.file).exchange(delayed), /witness mismatch/);
  assert.throws(() => r.closeDay(at),withheld);
  assert.deepEqual(r.history(),[first]);
  assert.throws(() => decision(r.history(),checkpoint(first),first.day+1),/incomplete/);
  assert.throws(() => r.revoke(...revoke(f,at-1)),/rollback/);
  assert.equal(r.edit(...f.edit(2,1,'WITHDRAW',at+1)),2);
  r.revoke(...revoke(f,at+2));
  assert.equal(r.withdrawalStatus(...f.status(1,1,at+2)),'accepted');
  assert.throws(() => r.edit(...f.edit(0,2,'ON',at+2)),/inactive/);
  assert.throws(() => r.closeDay(at+DAY),withheld);
  assert.deepEqual(r.history(),[first]);
  const [hold] = held(f);
  assert.equal(hold.target,original.target);
  assert.deepEqual(hold.patch,original.patch);
  assert.equal(hold.resolvedDay,first.day+1);
  const [one,two] = frozen(f);
  assert.equal(JSON.parse(one.known).cast,1);
  const exceptions = JSON.parse(one.uncertain);
  assert.equal(exceptions.length,1);
  assert.deepEqual(Object.keys(exceptions[0]).sort(),['revision','scope','sealed']);
  assert.equal(exceptions[0].scope,hold.scope);
  assert.equal(JSON.parse(two.known).cast,0);
  assert.deepEqual(JSON.parse(two.uncertain),[]);
});

test('accepted revocation with a lost reply matches the uninterrupted history exactly', t => {
  const f = setup(t);
  const control = setup(t);
  interrupt(f,c => c.revoke(...revoke(f,midnight-2)),true);
  control.records.revoke(...revoke(control,midnight-2));
  for (const trial of [f,control]) {
    const r = trial.records;
    r.edit(...trial.edit(1,1,'WITHDRAW',midnight-1));
    const row = r.closeDay(midnight);
    assert.deepEqual([row.eligible,row.cast,row.off,row.largest],[2,1,1,2]);
    assert.throws(() => r.revoke(...revoke(trial,midnight+1)),/stale/);
    r.closeDay(midnight+DAY);
  }
  assert.deepEqual(f.records.history(),control.records.history());
  assert.deepEqual(held(f),[]);
});

test('only the original issuer and serial can clear a hold, even after holder withdrawal', t => {
  const f = setup(t);
  const r = f.records;
  const now = midnight-1;
  interrupt(f,c => c.revoke(...revoke(f,now)));
  assert.throws(() => r.revoke(...revoke(f,now-1)),/rollback/);
  const [fields,proof] = revoke(f,now);
  assert.throws(() => r.revoke(fields,{...proof,signature:'bad'},now),/signature/);
  assert.throws(() => r.revoke(...revoke(f,now,0,1,f.issuers[1])),/stale/);
  assert.throws(() => r.revoke(...revoke(f,now,0,2)),/stale/);
  assert.throws(() => r.enroll(...f.credential(0,f.issuers[0],2,now)),/pending revocation/);
  assert.throws(() => r.edit(...f.edit(0,1,'ON',now)),/pending revocation/);
  assert.equal(r.edit(...f.edit(0,1,'WITHDRAW',now)),2);
  assert.equal(held(f)[0].resolvedDay,null);
  r.revoke(...revoke(f,now));
  assert.equal(held(f)[0].resolvedDay,START/DAY);
  assert.equal(r.closeDay(midnight).eligible,2);
});

test('a credential expiring at the cutoff cannot affect eligibility in either outcome', t => {
  const f = setup(t,midnight);
  interrupt(f,c => c.revoke(...revoke(f,midnight-1)));
  const row = f.records.closeDay(midnight);
  assert.deepEqual([row.eligible,row.cast,row.off,row.largest],[2,2,2,2]);
  assert.equal(held(f)[0].resolvedDay,null);
  f.records.revoke(...revoke(f,midnight+1));
  assert.equal(f.records.closeDay(midnight+DAY).previous,row.tip);
});

test('two holds resolve separately and cannot conceal an unresolved nonvoter', t => {
  const f = setup(t);
  const r = f.records;
  r.edit(...f.edit(1,1,'WITHDRAW'));
  interrupt(f,c => c.revoke(...revoke(f,START)));
  r.enroll(...f.credential(3));
  interrupt(f,c => c.revoke(...revoke(f,START,1)));
  r.revoke(...revoke(f,START));
  assert.deepEqual(held(f).map(h => h.resolvedDay),[START/DAY,null]);
  assert.equal(r.edit(...f.edit(2,1,'WITHDRAW')),2);
  assert.throws(() => r.closeDay(midnight),withheld);
  assert.deepEqual(r.history(),[]);
  assert.equal(JSON.parse(frozen(f)[0].uncertain).length,1);
});

test('a delayed original winning the witness race is applied before isolation', t => {
  const f = setup(t);
  const delayed = interrupt(f,c => c.revoke(...revoke(f,midnight-2)));
  let delivered = false;
  client(f,(q,send) => {
    if (q.next && !delivered) {
      send(delayed);
      delivered = true;
    }
    return send(q);
  },c => assert.equal(c.edit(...f.edit(1,1,'WITHDRAW',midnight-1)),2));
  assert.equal(delivered,true);
  assert.deepEqual(held(f),[]);
  assert.equal(f.records.closeDay(midnight).eligible,2);
});

test('a pending holder edit and repeated interrupted issuer retries retain separate evidence', t => {
  const f = setup(t);
  const r = f.records;
  interrupt(f,c => c.edit(...f.edit(0,1,'WITHDRAW')));
  r.edit(...f.edit(2,1,'WITHDRAW'));
  for (const at of [START+1,START+2]) {
    interrupt(f,c => c.revoke(...revoke(f,at)));
    assert.equal(r.withdrawalStatus(...f.status(0,1,at)),'pending');
  }
  assert.equal(r.edit(...f.edit(0,1,'WITHDRAW',START+3)),2);
  assert.deepEqual(held(f).map(h => h.resolvedDay),[null,null]);
  r.revoke(...revoke(f,START+4));
  assert.deepEqual(held(f).map(h => h.resolvedDay),[START/DAY,START/DAY]);
  assert.equal(r.closeDay(midnight).cast,1);
});

test('missing witness confirmation and damaged held evidence both block a count', t => {
  const f = setup(t);
  interrupt(f,c => c.revoke(...revoke(f,midnight-2)));
  const before = pending(f);
  client(f,() => { throw new Error('offline'); },c => {
    assert.throws(() => c.closeDay(midnight),/offline/);
  });
  assert.deepEqual(pending(f),before);
  f.records.edit(...f.edit(1,1,'WITHDRAW',midnight-1));
  const db = new DatabaseSync(f.file);
  try { db.exec('UPDATE held_revocations SET resolvedDay=openedDay'); } finally { db.close(); }
  assert.throws(() => f.records.closeDay(midnight),/checkpoint/);
  assert.equal(rows(f.file,'SELECT * FROM totals').length,0);
});

test('process exits on both sides of the hold and during cleanup retain the original bytes once', async t => {
  const f = setup(t);
  interrupt(f,c => c.revoke(...revoke(f,midnight-2)));
  const original = pending(f);
  const request = f.edit(1,1,'WITHDRAW',midnight-1);
  const worker = interrupt => runWorker(f.roster,{kind:'edit',path:f.file,request,interrupt,
    secret:f.secret.toString('base64'),witness:f.witnessConfig(f.file)});
  for (const [point,exitCode] of [['beforeWitness',72],['afterWitness',73],['afterCommit',75]]) {
    await assert.rejects(worker(point),{exitCode});
    assert.deepEqual(pending(f),original);
  }
  assert.deepEqual(await worker(),{revision:2});
  assert.equal(held(f).length,1);
  assert.deepEqual(held(f)[0].patch,original.patch);
  assert.equal(pending(f),undefined);
  assert.throws(() => f.records.closeDay(midnight),withheld);
});

test('a lost cutoff reply and a second crash during retry cannot publish or erase the disputed day', t => {
  const f = setup(t);
  interrupt(f,c => c.revoke(...revoke(f,midnight-2)));
  f.records.edit(...f.edit(1,1,'WITHDRAW',midnight-1));
  interrupt(f,c => c.closeDay(midnight),true);
  assert.throws(() => f.records.closeDay(midnight),{...withheld,day:midnight/DAY});
  interrupt(f,c => c.revoke(...revoke(f,midnight+1)),true);
  assert.deepEqual(f.records.history(),[]);
  assert.equal(held(f)[0].resolvedDay,midnight/DAY);
  assert.equal(frozen(f).length,1);
  assert.equal(f.records.edit(...f.edit(2,1,'WITHDRAW',midnight+2)),2);
  const db = new DatabaseSync(f.file);
  try { db.exec('DELETE FROM withheld_days'); } finally { db.close(); }
  assert.throws(() => f.records.closeDay(midnight+DAY),/checkpoint/);
  assert.throws(() => f.records.history(),/checkpoint/);
});

test('an issuer that loses its mandate cannot resolve the hold or force a public count', t => {
  const f = setup(t);
  f.records.enroll(...f.credential(3));
  f.records.edit(...f.edit(3,0,'OFF'));
  for (const i of [1,2]) f.records.revoke(...revoke(f,START,i));
  interrupt(f,c => c.revoke(...revoke(f,midnight-2)));
  f.authority.revoke('issuer0');
  assert.throws(() => f.records.revoke(...revoke(f,midnight-1)),/untrusted role/);
  assert.equal(f.records.edit(...f.edit(3,1,'WITHDRAW',midnight-1)),2);
  assert.throws(() => f.records.closeDay(midnight),withheld);
  assert.equal(held(f)[0].resolvedDay,null);
});

test('withholding a day prevents renewal and preserves the original 24-hour deadline', t => {
  const f = fixture();
  t.after(f.cleanup);
  f.populate();
  const anchor = checkpoint(f.records.closeDay(midnight));
  f.records.closeDay(midnight+DAY);
  const cutoff = midnight+2*DAY;
  const path = join(f.dir,'lease.sqlite');
  const gate = provider(path,f.scope(),f.authority,anchor,f.witness(path));
  t.after(() => gate.close());
  const packet = f.packet(0,cutoff-STEP);
  const issued = gate.check(cutoff-STEP,packet);
  assert.equal(issued.expires,cutoff-STEP+DAY);
  interrupt(f,c => c.revoke(...revoke(f,cutoff-1)));
  assert.throws(() => f.records.closeDay(cutoff),withheld);
  assert.throws(() => f.packet(0,cutoff),/incomplete history/);
  const stale = gate.check(cutoff,packet);
  assert.equal(stale.event,'withheld');
  assert.equal(stale.expires,issued.expires);
  f.records.revoke(...revoke(f,cutoff+1));
  const expired = gate.check(issued.expires,packet);
  assert.equal(expired.allowed,false);
  assert.equal(expired.expires,issued.expires);
});
