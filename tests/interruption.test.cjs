'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {DatabaseSync} = require('node:sqlite');
const {join} = require('node:path');
const {renameSync} = require('node:fs');
const {fixture, START, checkpoint} = require('./support/fixtures.cjs');
const {runWorker} = require('./support/run-worker.cjs');
const {trust} = require('../reference/proofs.cjs');
const {registry} = require('../reference/registry.cjs');
const {provider} = require('../reference/provider.cjs');
const {DAY, STEP, signAs} = require('../reference/proofs.cjs');
const {interruption} = require('../scripts/interruption.cjs');

function setup(t) {
  const f = fixture();
  t.after(f.cleanup);
  f.records.enroll(...f.credential(0));
  f.records.edit(...f.edit(0,0,'OFF'));
  return f;
}
function sql(path, run) {
  const db = new DatabaseSync(path);
  try { return run(db); } finally { db.close(); }
}
function pending(f) {
  return sql(f.file+'.redo.sqlite', db => db.prepare('SELECT * FROM pending').get());
}
function interrupt(f, action, before = false) {
  const cfg = f.witness(f.file);
  const client = registry(f.file, trust(f.roster, f.witnessConfig(f.file)), f.secret, undefined, {...cfg, exchange: req => {
    if (req.next && before) throw new Error('request lost');
    const reply = cfg.exchange(req);
    if (req.next) throw new Error('reply lost');
    return reply;
  }});
  try { assert.throws(() => action(client), before ? /request lost/ : /reply lost/); }
  finally { client.close(); }
}
const withdraw = f => db => db.edit(...f.edit(0,1,'WITHDRAW'));

test('process exits before acceptance, after acceptance and during repair preserve both boundaries', async () => {
  await interruption(() => {});
});

test('unconfirmed withdrawal isolates one revision and requires a signed retry', t => {
  const f = setup(t);
  interrupt(f,withdraw(f),true);
  const before = pending(f);
  const [fields,proof] = f.edit(0,1,'WITHDRAW',START+70000);
  assert.throws(() => f.records.edit(fields,{...proof,signature:'bad'},START+70000), /signature/);
  assert.throws(() => f.records.edit(...f.edit(0,1,'ON')), /signed retry/);
  assert.deepEqual(f.records.history(), []);
  const held = sql(f.file, db => db.prepare('SELECT * FROM held_edits').get());
  assert.equal(held.target,before.target);
  assert.deepEqual(held.patch,before.patch);
  assert.equal(held.resolvedDay,null);
  assert.equal(f.records.edit(fields,proof,START+70000), 2);
  assert.equal(f.records.closeDay(START+DAY).cast, 0);
});

test('a withdrawal that never reached the witness can retry after midnight without rewriting yesterday', t => {
  const f = setup(t);
  interrupt(f, r => r.edit(...f.edit(0,1,'WITHDRAW',START+DAY-1)),true);
  const first = f.records.closeDay(START+DAY);
  assert.deepEqual([first.eligible,first.cast,first.off],[1,1,1]);
  assert.equal(f.records.edit(...f.edit(0,1,'WITHDRAW',START+DAY+1)),2);
  const second = f.records.closeDay(START+2*DAY);
  assert.deepEqual([second.eligible,second.cast,second.off],[1,0,0]);
  assert.deepEqual(f.records.history(),[first,second]);
  assert.equal(second.previous,first.tip);
});

test('interrupted credential revocation blocks edits and removes the old choice', t => {
  const f = setup(t);
  const fields = ['holder0',1];
  const revoke = r => r.revoke(fields,signAs(f.issuers[0],'revoke',fields),START);
  interrupt(f,revoke,true);
  // The read sets the request aside and answers. An empty history hides nothing.
  assert.deepEqual(f.records.history(), []);
  assert.equal(sql(f.file, db => db.prepare('SELECT COUNT(*) n FROM held_revocations WHERE resolvedDay IS NULL').get().n), 1);
  assert.throws(() => f.records.edit(...f.edit(0,1,'ON')), /pending revocation requires signed retry/);
  interrupt(f,revoke);
  assert.throws(() => f.records.edit(...f.edit(0,1,'ON')), /inactive/);
  const row = f.records.closeDay(START+DAY);
  assert.deepEqual([row.eligible,row.cast], [0,0]);
});

test('recovery of an accepted cutoff does not publish a second day or reopen voting', t => {
  const f = setup(t);
  interrupt(f, r => r.closeDay(START+DAY));
  assert.throws(() => f.records.closeDay(START+DAY), /cutoff/);
  const first = f.records.history();
  assert.equal(first.length, 1);
  assert.equal(first[0].off, 1);
  f.records.edit(...f.edit(0,1,'WITHDRAW',START+DAY));
  const second = f.records.closeDay(START+2*DAY);
  assert.equal(second.cast, 0);
  assert.equal(second.previous,first[0].tip);
  assert.deepEqual(f.records.history(), [...first,second]);
});

test('empty patches still advance exactly one witnessed generation', t => {
  const f = setup(t);
  const duplicate = f.edit(0,0,'OFF');
  interrupt(f,r => r.edit(...duplicate));
  assert.equal(pending(f).patch.length,0);
  const version = () => sql(f.file+'.checkpoint.sqlite',
    db => db.prepare('SELECT generation FROM anchor').get().generation);
  const old = version();
  assert.deepEqual(f.records.history(),[]);
  assert.equal(version(),old+1);
  assert.deepEqual(f.records.history(),[]);
  assert.equal(version(),old+1);
  assert.equal(pending(f),undefined);
});

test('a crash after client commit only leaves cleanup and never applies a change twice', async t => {
  const f = setup(t);
  await assert.rejects(runWorker(f.roster, {
    kind:'edit', path:f.file, secret:f.secret.toString('base64'), witness:f.witnessConfig(f.file),
    request:f.edit(0,1,'WITHDRAW'), interrupt:'afterCommit'
  }), {exitCode:75});
  assert.ok(pending(f));
  assert.deepEqual(f.records.history(),[]);
  assert.equal(pending(f),undefined);
  assert.equal(f.records.edit(...f.edit(0,1,'WITHDRAW')),2);
  assert.equal(f.records.closeDay(START+DAY).cast,0);
});

test('repair is read-only at the witness and a false successor reply cannot consume the patch', t => {
  const f = setup(t);
  interrupt(f,withdraw(f));
  const original = pending(f);
  const cfg = f.witness(f.file);
  const calls = [];
  let corrupt = true;
  const client = registry(f.file,trust(f.roster, f.witnessConfig(f.file)),f.secret,undefined,{...cfg, exchange: req => {
    calls.push(req);
    const proof = cfg.exchange(req);
    return corrupt ? {...proof,signature:'bad'} : proof;
  }});
  try {
    assert.throws(() => client.history(), /signature/);
    assert.deepEqual(pending(f),original);
    corrupt = false;
    assert.deepEqual(client.history(),[]);
    assert.equal(pending(f),undefined);
    assert.ok(calls.every(req => req.next === null));
    assert.equal(new Set(calls.map(req => req.nonce)).size,calls.length);
    assert.ok(calls.some(req => req.tip === original.target));
  } finally { client.close(); }
  assert.equal(f.records.closeDay(START+DAY).cast,0);
});

test('missing, stale and damaged redo evidence cannot release an older count', t => {
  const f = setup(t);
  interrupt(f,withdraw(f));
  const before = pending(f);
  const file = f.file+'.redo.sqlite';
  for (const mutation of [
    "UPDATE pending SET base='other'",
    "UPDATE pending SET patch=X'00'",
    "UPDATE pending SET retry=''",
    "UPDATE pending SET state='wrong'",
    'DELETE FROM pending'
  ]) {
    sql(file,db => db.exec(mutation));
    assert.throws(() => f.records.history(), /recovery|witness mismatch/);
    assert.throws(() => f.records.closeDay(START+DAY), /recovery|witness mismatch/);
    sql(file,db => db.prepare('INSERT OR REPLACE INTO pending VALUES(1,?,?,?,?,?,?)')
      .run(before.base,before.target,before.state,before.patch,before.retry,before.observed));
  }
  assert.equal(f.records.closeDay(START+DAY).cast,0);
});

test('a later accepted version fences out an otherwise valid older patch', t => {
  const f = setup(t);
  interrupt(f,withdraw(f));
  const cfg = f.witness(f.file);
  const {connect} = require('../reference/witness.cjs');
  const tip = pending(f).target;
  const generation = sql(f.file+'.checkpoint.sqlite',
    db => db.prepare('SELECT generation FROM anchor').get().generation)+1;
  connect(cfg)({generation,tip},'a'.repeat(64));
  assert.throws(() => f.records.history(), /witness mismatch/);
  assert.throws(() => f.records.closeDay(START+DAY), /witness mismatch/);
  assert.equal(pending(f).target,tip);
});

test('a missing journal cannot bootstrap an empty replacement on reopen', t => {
  const f = setup(t);
  const path = join(f.dir,'separate.sqlite');
  const open = at => registry(path,trust(f.roster, f.witnessConfig(path)),f.secret,at,f.witness(path));
  open(START).close();
  renameSync(path+'.redo.sqlite',path+'.removed.sqlite');
  assert.throws(() => open(), /ENOENT/);
});

test('a renewal accepted before a crash retains its original deadline, even after a long outage', t => {
  const f = fixture();
  t.after(f.cleanup);
  f.populate();
  const first = checkpoint(f.records.closeDay(START+DAY));
  const now = START+2*DAY;
  f.records.closeDay(now);
  const path = join(f.dir,'renewal.sqlite');
  const cfg = f.witness(path);
  let lost = false;
  const open = at => provider(path,f.scope(),f.authority,at,{...cfg,exchange: req => {
    const reply = cfg.exchange(req);
    if (lost && req.next) throw new Error('lost reply');
    return reply;
  }});
  let gate = open(first);
  try {
    assert.equal(gate.check(now,f.packet(0,now)).allowed,true);
    lost = true;
    assert.throws(() => gate.check(now+STEP,f.packet(0,now+STEP)), /lost reply/);
  } finally { gate.close(); }
  lost = false;
  gate = open();
  try {
    const late = gate.check(now+3*DAY);
    assert.equal(late.allowed,false);
    assert.equal(late.expires,now+STEP+DAY);
    assert.equal(late.state,'expired');
  } finally { gate.close(); }
});
