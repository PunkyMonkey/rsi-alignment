'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const {join} = require('node:path');
const {DAY, STEP, SUNSET, signAs, trust} = require('../reference/proofs.cjs');
const {decision, fingerprint} = require('../reference/tally.cjs');
const {provider, leaseFields} = require('../reference/provider.cjs');
const {fixture, START, checkpoint} = require('./support/fixtures.cjs');
const {rehearse} = require('../scripts/rehearse.cjs');
const now = START+2*DAY;

function setup(t, off = 11) {
  const f = fixture();
  t.after(f.cleanup);
  f.populate(off);
  const anchor = checkpoint(f.records.closeDay(START+DAY));
  f.records.closeDay(now);
  const path = join(f.dir, 'a.sqlite');
  const gate = provider(path, f.scope(), f.authority, anchor, f.witness(path));
  t.after(() => gate.close());
  return {...f, anchor, path, gate};
}

test('8 distinct authorized council seats and all four private roles are required', t => {
  const f = setup(t);
  const valid = f.packet(0, now);
  const check = packet => assert.equal(f.gate.check(now, packet).allowed, false);
  check({...valid, quorum:valid.quorum.slice(0,7)});
  check({...valid, quorum:Array(8).fill(valid.quorum[0])});
  for (const name of ['lab','provider','evaluator','auditor','history','quorum']) {
    const incomplete = {...valid};
    delete incomplete[name];
    check(incomplete);
  }
  check({...valid, evaluator:valid.lab});
  check({...valid, auditor:{...valid.auditor,signature:'bad'}});
  check({...valid, safetyHold:false});
  check({stage:'review'});
  assert.equal(f.gate.check(now, valid).event, 'renewed');
  assert.equal(f.gate.check(now+STEP, valid).expires, now+DAY);
  const fresh = f.packet(0, now+STEP);
  assert.equal(f.gate.check(now+STEP, {...fresh, lab:valid.lab}).expires, now+DAY);
  assert.equal(f.gate.check(now+STEP, fresh).expires, now+DAY+STEP);
});

test('only the enrolled lab and provider can approve their lease', t => {
  const f = setup(t);
  const valid = f.packet(0, now);
  const fields = leaseFields(f.scope(), decision(valid.history, f.anchor, now / DAY), now);
  for (const [role, kind, other] of [['lab', 'release', f.labs[1]], ['provider', 'enrolled', f.providers[1]]]) {
    const approval = signAs(other, kind, fields);
    assert.equal(f.authority.check(role, kind, fields, approval, now), other.id);
    assert.equal(f.gate.check(now, {...valid, [role]: approval}).allowed, false, role);
  }
  assert.equal(f.gate.check(now, valid).event, 'renewed');
});

test('one key cannot occupy two seats, and revoked or expired mandates cannot approve', t => {
  const f = setup(t);
  assert.throws(() => trust([...f.roster, {...f.roster[0],id:'alias'}], f.witnessConfig(f.file)), /duplicate/);
  const approvals = f.council.slice(0,8).map(signer => signAs(signer,'check',[12]));
  f.authority.quorum('check',[12],approvals,SUNSET-1);
  assert.throws(() => f.authority.quorum('check',[12],approvals,SUNSET), /mandate/);
  f.authority.revoke('council0');
  assert.equal(f.gate.check(now, f.packet(0,now)).allowed, false);
});

test('a packet cannot move to another provider, claim another history or drift in time', t => {
  const f = setup(t);
  assert.equal(f.gate.check(now, f.packet(1,now)).allowed, false);
  const changed = f.packet(0,now);
  changed.history[1].off = 10;
  changed.history[1].tip = fingerprint(changed.history[1]);
  assert.equal(f.gate.check(now, changed).allowed, false);
  assert.equal(f.gate.check(now, f.packet(0,now+STEP)).allowed, false);
  const valid = f.packet(0, now);
  assert.equal(f.gate.check(now+1000, valid).expires, now+DAY);
  assert.equal(f.gate.check(now+2000, valid).event, 'already-applied');
  assert.equal(f.gate.check(now+STEP, valid).event, 'withheld');
});

test('expiry survives restart and a fresh quorum cannot revive an expired lease', t => {
  const f = setup(t);
  f.gate.check(now, f.packet(0, now));
  const fresh = provider(f.path, f.scope(), f.authority, undefined, f.witness(f.path));
  try {
    assert.equal(fresh.check(now+DAY-1).allowed, true);
    f.records.closeDay(now+DAY);
    assert.equal(fresh.check(now+DAY, f.packet(0,now+DAY)).state, 'expired');
    assert.equal(fresh.check(now+DAY+STEP, f.packet(0,now+DAY+STEP)).allowed, false);
    assert.throws(() => provider(f.path, f.scope(), f.authority, f.anchor, f.witness(f.path)), /EEXIST/);
    assert.throws(() => provider(f.path+'-missing', f.scope(), f.authority, undefined, f.witness(f.path)), /ENOENT/);
  } finally { fresh.close(); }
});

test('backward clock latches a fault and a different enrollment cannot reuse state', t => {
  const f = setup(t);
  assert.equal(f.gate.check(now, f.packet(0, now)).allowed, true);
  assert.equal(f.gate.check(now-1).state, 'fault');
  const other = provider(f.path, f.scope(1), f.authority, undefined, f.witness(f.path));
  try {
    assert.throws(() => other.check(now, f.packet(1,now)), /enrollment/);
    assert.equal(f.gate.check(now+STEP, f.packet(0, now+STEP)).allowed, false);
  } finally { other.close(); }
});

test('confirmed OFF withholds renewal and cannot be undone by later counts', t => {
  const f = setup(t);
  const anchor = f.anchor;
  f.records.edit(...f.edit(11, 1, 'OFF', now));
  const next = now+DAY;
  f.records.closeDay(next);
  assert.equal(f.gate.check(next+STEP, f.packet(0,next+STEP)).allowed, true);
  f.records.closeDay(next+DAY);
  const halted = f.gate.check(next+DAY, f.packet(0,next+DAY));
  assert.equal(halted.state, 'off');
  assert.equal(halted.expires, next+STEP+DAY);
  assert.equal(f.gate.check(halted.expires).allowed, false);
  f.records.edit(...f.edit(11, 2, 'ON', next+DAY));
  for (let i=2; i<=3; i++) f.records.closeDay(next+i*DAY);
  assert.equal(decision(f.records.history(), anchor, (next+3*DAY)/DAY).signal, 'OFF');
});

test('signed local rehearsal stops covered writes while protected writes continue', async () => {
  const totals = await rehearse(() => {});
  assert.deepEqual(totals, require('../audit/example.json'));
});

const {providerContract} = require('./support/provider-contract.cjs');
providerContract('SQLite reference', provider);
