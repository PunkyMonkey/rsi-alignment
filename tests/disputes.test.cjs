'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const {join} = require('node:path');
const {DatabaseSync} = require('node:sqlite');
const {DAY, STEP, digest, signAs, trust} = require('../reference/proofs.cjs');
const {disputeReports} = require('../reference/disputes.cjs');
const {decision} = require('../reference/tally.cjs');
const {provider} = require('../reference/provider.cjs');
const {registry} = require('../reference/registry.cjs');
const {START, fixture, checkpoint} = require('./support/fixtures.cjs');
const {example, snapshot, monday} = require('../scripts/disputes.cjs');

const M = monday*DAY;
function trial(t) {
  const f = example();
  t.after(()=>{ f.reports.close(); f.cleanup(); });
  return f;
}

test('three distinct keepers agree, duplicate deliveries and untrusted receipts do not count', t => {
  const {packets,reports} = trial(t);
  const other = trial(t);
  const [a,b,c] = packets(monday,snapshot());
  const bad = {...c,root:digest(snapshot(7))};
  const wrongDay = {...packets(monday+1,snapshot())[2],day:monday};
  const untrusted = other.packets(monday,snapshot());
  const pending = reports.advance(M,[a,b,b,b,bad,wrongDay,...untrusted]);
  assert.deepEqual(pending.entries,[]);
  const published = reports.advance(M+1,[c]);
  assert.deepEqual(published.entries[0].totals,{eligible:100,cast:20,off:12,largest:17});
  assert.deepEqual(reports.advance(M+2,[a,c]),published);
  assert.doesNotMatch(JSON.stringify(published),/keeper|signature|member|issuer|root/);
});

test('a signed commitment needs the matching rows and both counts', t => {
  const {packets,reports} = trial(t);
  const original = packets(monday,snapshot());
  const mismatch = original.map(packet=>({...packet,rows:snapshot(5)}));
  assert.deepEqual(reports.advance(M,mismatch).entries,[]);
  const corrected = reports.advance(M+1,[original[0]]);
  assert.equal(corrected.entries[0].totals.off,12);
});

test('a gap lasts 24 hours before publication, then later consecutive days can pause', t => {
  const {packets,reports} = trial(t);
  const verified = day=>packets(day,snapshot());
  reports.advance(M,verified(monday));
  const tuesday = packets(monday+1,snapshot(8));
  const waiting = reports.advance(M+2*DAY-1,tuesday.slice(0,2));
  assert.equal(waiting.entries.length,1);
  const wed = reports.advance(M+2*DAY,verified(monday+2));
  assert.deepEqual(wed.entries.map(r=>r.status),['verified','unverifiable','verified']);
  assert.equal('totals' in wed.entries[1],false);
  assert.equal(wed.pause,false);
  const thu = reports.advance(M+3*DAY,verified(monday+3));
  assert.equal(thu.pause,true);
  const corrected = reports.advance(M+3*DAY+1,[tuesday[2]]);
  assert.deepEqual(corrected.entries.slice(0,4),thu.entries);
  const last = corrected.entries.at(-1);
  assert.equal(last.replaces,wed.entries[1].tip);
  assert.equal(last.previous,thu.entries.at(-1).tip);
  assert.equal(last.totals.off,8);
  assert.equal(corrected.pause,true);
  assert.deepEqual(reports.advance(M+3*DAY+2,tuesday),corrected);
});

test('recovery records completely missed days and late proof can establish a past pause', t => {
  const {packets,reports} = trial(t);
  const later = reports.advance(M+3*DAY,packets(monday+3,snapshot()));
  assert.deepEqual(later.entries.map(r=>r.day),[monday,monday+1,monday+2,monday+3]);
  assert.deepEqual(later.entries.slice(0,3).map(r=>r.status),Array(3).fill('unverifiable'));
  assert.equal(later.pause,false);
  const correction = reports.advance(M+3*DAY+1,packets(monday+2,snapshot()));
  assert.equal(correction.pause,true);
  assert.equal(correction.entries.at(-1).replaces,later.entries[2].tip);
});

test('a valid contradiction blocks a 3 to 1 split, in either delivery order', t => {
  for (const reverse of [false,true]) {
    const {packets,reports} = trial(t);
    const batch = [...packets(monday,snapshot()),...packets(monday,snapshot(9),[3])];
    assert.deepEqual(reports.advance(M,reverse ? batch.reverse() : batch).entries,[]);
    assert.equal(reports.advance(M+DAY).entries[0].status,'unverifiable');
    assert.equal(reports.advance(M+DAY+1,batch).entries.length,1);
  }
});

test('a contradiction before the third match blocks the day, and one after it does not undo a pause', t => {
  const before = trial(t);
  before.reports.advance(M, before.packets(monday, snapshot()));
  const early = before.packets(monday+1, snapshot());
  const earlyChallenge = before.packets(monday+1, snapshot(9), [3]);
  before.reports.advance(M+DAY, [...early.slice(0,2), ...earlyChallenge]);
  const blocked = before.reports.advance(M+DAY+1, [early[2]]);
  assert.equal(blocked.pause, false);
  assert.equal(blocked.entries.some(entry => entry.day === monday+1 && entry.status === 'verified'), false);
  const closed = before.reports.advance(M+2*DAY);
  assert.equal(closed.entries.find(entry => entry.day === monday+1).status, 'unverifiable');
  assert.equal(closed.pause, false);

  const after = trial(t);
  after.reports.advance(M, after.packets(monday, snapshot()));
  const recorded = after.reports.advance(M+DAY, after.packets(monday+1, snapshot()));
  assert.equal(recorded.pause, true);
  const marked = after.reports.advance(M+DAY+1, after.packets(monday+1, snapshot(9), [3]));
  assert.equal(marked.entries.at(-1).status, 'disputed');
  assert.equal(marked.entries.at(-1).replaces, recorded.entries.at(-1).tip);
  assert.equal(marked.pause, true);
});

test('a late conflict records the dispute without deleting a pause, even on reopen', t => {
  const {reports,packets,path,witness,roster} = trial(t);
  reports.advance(M,packets(monday,snapshot()));
  const previous = reports.advance(M+DAY,packets(monday+1,snapshot()));
  assert(previous.pause);
  const challenge = reports.advance(M+DAY+1,packets(monday+1,snapshot(9),[0]));
  assert.equal(challenge.entries.at(-1).status,'disputed');
  assert.equal(challenge.entries.at(-1).replaces,previous.entries.at(-1).tip);
  const reopened = disputeReports(path,witness,roster);
  try {
    assert.deepEqual(reopened.read(),challenge);
    assert.throws(()=>reopened.advance(M+DAY),/rollback/);
    const next = reopened.advance(M+2*DAY);
    assert(next.pause);
    assert.equal(next.entries.at(-1).status,'unverifiable');
    assert.deepEqual(next.entries.slice(0,2),previous.entries);
  } finally { reopened.close(); }
});

test('cutoff uses accepted edits, withdrawals, expiry and revocation times', t => {
  const {reports,packets} = trial(t);
  const rows = snapshot();
  rows[0][4] = M-1; // credential cancelled before midnight
  rows[1][4] = M;   // at midnight belongs to the new day
  rows[2][5].push([M-1,null],[M,'ON']);
  rows[3][5].push([M+1,null]);
  rows[4][3] = M;
  rows[5][5].push([M-2,'ON'],[M-2,'OFF']);
  const first = reports.advance(M+100,packets(monday,rows));
  assert.deepEqual(first.entries[0].totals,{eligible:98,cast:17,off:9,largest:17});
  const next = reports.advance(M+DAY,packets(monday+1,rows));
  assert.deepEqual(next.entries[1].totals,{eligible:97,cast:16,off:7,largest:17});
});

test('malformed snapshots and an issuer over the cap cannot be published', t => {
  const {reports,packets} = trial(t);
  const a = snapshot(), b = snapshot(), c = snapshot();
  a[1][0] = a[0][0];
  b[1][5].push([START+2,'ON'],[START+1,null]);
  for (const row of c) row[1] = 'same';
  for (const [n,rows] of [a,b,c].entries()) {
    const result = reports.advance(M+n*DAY,packets(monday+n,rows));
    assert(result.entries.every(e=>e.status==='unverifiable'));
  }
});

test('keeper keys are distinct and pinned across restarts, and edits to the log are refused', t => {
  const {reports,packets,path,witness,roster} = trial(t);
  assert.throws(()=>disputeReports(path,witness,[...roster.slice(0,3),
    {...roster[3],publicKey:roster[0].publicKey}]),/distinct/);
  reports.advance(M,packets(monday,snapshot()));
  const switched = disputeReports(path,witness,trial(t).roster);
  try { assert.throws(()=>switched.read(),/different record keepers/); }
  finally { switched.close(); }
  const db = new DatabaseSync(path);
  try { db.exec('DELETE FROM reports'); } finally { db.close(); }
  assert.throws(()=>reports.read(),/checkpoint/);
});

test('the provider never renews or restarts from a gap report or a correction', t => {
  const {reports,packets} = trial(t);
  const f = fixture();
  t.after(f.cleanup);
  f.populate();
  const anchor = checkpoint(f.records.closeDay(START+DAY));
  f.records.closeDay(START+2*DAY);
  const path = join(f.dir,'gate.sqlite');
  const gate = provider(path,f.scope(),f.authority,anchor,f.witness(path));
  t.after(()=>gate.close());
  const issued = gate.check(M-STEP,f.packet(0,M-STEP));
  assert(issued.allowed);
  // A cancellation does not reach the registry witness before Monday's cutoff.
  const cfg = f.witness(f.file);
  const client = registry(f.file,trust(f.roster,f.witnessConfig(f.file)),f.secret,undefined,
    {...cfg, exchange(q) { if (q.next) throw new Error('interrupted'); return cfg.exchange(q); }});
  const fields = [f.holders[0].id,1];
  const proof = signAs(f.issuers[0],'revoke',fields);
  try { assert.throws(()=>client.revoke(fields,proof,M-1),/interrupted/); }
  finally { client.close(); }
  const held = {code:'ERR_CUTOFF_WITHHELD'};
  assert.throws(()=>f.records.closeDay(M),held);
  const original = packets(monday,snapshot(11));
  const waiting = reports.advance(M,original.slice(0,2));
  assert.deepEqual(waiting.entries,[]);
  const stale = gate.check(M,{history:f.records.history()});
  assert.equal(stale.event,'withheld');
  assert.equal(stale.expires,issued.expires);

  // The record keepers observe these accepted changes on the new day.
  const rows = snapshot(11);
  assert.equal(f.records.edit(...f.edit(1,1,'WITHDRAW',M+1)),2);
  rows[1][5].push([M+1,null]);
  f.records.revoke(fields,proof,M+2);
  rows[0][4] = M+2;
  assert.equal(f.records.withdrawalStatus(...f.status(1,1,M+2)),'accepted');
  assert.equal(gate.check(issued.expires,null).allowed,false);
  assert.throws(()=>f.records.closeDay(M+DAY),held);
  const gap = reports.advance(M+DAY,packets(monday+1,rows));
  assert.equal(gap.entries[0].status,'unverifiable');
  assert.deepEqual(gap.entries[1].totals,{eligible:99,cast:18,off:9,largest:17});
  const fixed = reports.advance(M+DAY+1,[original[2]]);
  assert.equal(fixed.entries[2].totals.eligible,100);
  assert.equal(fixed.entries[2].totals.off,11);
  assert.equal(f.records.history().length,2);
  for (const result of [gap,fixed]) {
    assert.throws(()=>decision(result.entries,anchor,monday+1),/unexpected aggregate/);
    assert.equal(gate.check(M+DAY+1,{history:result.entries}).state,'expired');
  }
});

test('one advance call catches up at most 366 gap days', t => {
  const {reports} = trial(t);
  assert.throws(() => reports.advance(M+367*DAY), /catch-up/);
  assert.deepEqual(reports.read().entries, []);
  const caught = reports.advance(M+366*DAY);
  assert.equal(caught.entries.length, 366);
  assert.equal(caught.entries.every(entry => entry.status === 'unverifiable'), true);
});

test('a lost acknowledgement replays the exact publication once', t => {
  const {reports,path,roster,witness,packets} = trial(t);
  let lost = false;
  const other = disputeReports(path,{...witness,exchange(request) {
    const reply = witness.exchange(request);
    if (request.next && !lost) {
      lost = true;
      throw new Error('lost acknowledgement');
    }
    return reply;
  }},roster);
  const records = packets(monday,snapshot());
  try { assert.throws(()=>other.advance(M,records),/lost acknowledgement/); }
  finally { other.close(); }
  const recovered = reports.read();
  assert.equal(recovered.entries.length,1);
  assert.deepEqual(reports.advance(M+1,records),recovered);
  assert.throws(()=>reports.advance(M+367*DAY),/catch-up/);
  assert.deepEqual(reports.read(),recovered);
});
