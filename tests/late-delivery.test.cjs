// A request can be given up on by its sender and still reach the witness
// later. The client replaces its proposal when it tries again, so the witness
// can end up holding a version that only the replaced proposal describes.
// Recovery keeps replaced proposals until a newer version is committed and
// completes whichever one the witness accepted. A request that a member or an
// issuer signed is never discarded: when a late proposal overtakes it, it is
// set aside like any interrupted signed request. Synthetic data only.
'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {DatabaseSync} = require('node:sqlite');
const {copyFileSync, mkdtempSync, readFileSync, rmSync} = require('node:fs');
const {createHash} = require('node:crypto');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const {fixture, START, checkpoint} = require('./support/fixtures.cjs');
const {registry} = require('../reference/registry.cjs');
const {provider} = require('../reference/provider.cjs');
const {openDatabase} = require('../reference/database.cjs');
const {DAY, STEP, signAs, trust} = require('../reference/proofs.cjs');
const {journal: openJournal, version, genesis} = require('../reference/redo.cjs');

// A link to the witness that can keep a request back and deliver it later,
// just before the next request, the way a slow network can.
function link(cfg) {
  const kept = [];
  let mode = 'pass', late = 0;
  return {
    config: {...cfg, exchange(request) {
      if (request.next !== null && mode === 'keep') { kept.push(request); mode = 'pass'; throw new Error('no reply'); }
      if (request.next !== null && mode === 'late') { mode = 'pass'; cfg.exchange(kept[late]); }
      if (request.next !== null && mode === 'accept') { mode = 'pass'; cfg.exchange(request); throw new Error('no reply'); }
      return cfg.exchange(request);
    }},
    keepNext() { mode = 'keep'; },
    // The witness accepts the next request and the reply is lost.
    loseReplyOfNext() { mode = 'accept'; },
    deliverBeforeNext(index = 0) { late = index; mode = 'late'; },
    kept
  };
}
// What the journal beside the store holds: the slot, and the proposals it replaced.
const journal = file => {
  const db = new DatabaseSync(file + '.redo.sqlite', {readOnly: true});
  try {
    const exists = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='replaced'").get();
    return {pending: db.prepare('SELECT retry FROM pending').all().map(row => row.retry),
      replaced: exists ? db.prepare('SELECT COUNT(*) n FROM replaced').get().n : 0, table: Boolean(exists)};
  } finally { db.close(); }
};
const outcome = fn => {
  try { const {allowed, expires, state} = fn(); return {allowed, expires, state}; }
  catch (error) { return {refused: String(error.message).split('\n')[0]}; }
};

function lease(t) {
  const f = fixture();
  t.after(f.cleanup);
  f.populate();
  const anchor = checkpoint(f.records.closeDay(START + DAY));
  const now = START + 2 * DAY;
  f.records.closeDay(now);
  const open = (name, wire = x => x) => {
    const path = join(f.dir, name);
    const net = link(f.witness(path));
    return {path, net, gate: provider(path, f.scope(), f.authority, anchor, wire(net.config))};
  };
  return {f, now, open};
}

test('a provider check that arrives late is completed, and every later check works as if it had never been lost', t => {
  const {f, now, open} = lease(t);
  const steps = gate => [
    outcome(() => gate.check(now + 3000)),
    outcome(() => gate.check(now + STEP - 1)),
    outcome(() => gate.check(now + STEP, f.packet(0, now + STEP))),
    outcome(() => gate.check(now + STEP + DAY - 1)),
    outcome(() => gate.check(now + STEP + DAY))];
  // Control: the first request is lost for good.
  const control = open('control.sqlite');
  t.after(() => control.gate.close());
  assert.equal(control.gate.check(now, f.packet(0, now)).expires, now + DAY);
  control.net.keepNext();
  assert.throws(() => control.gate.check(now + 1000), /no reply/);
  assert.equal(control.gate.check(now + 2000).allowed, true);
  const expected = steps(control.gate);
  assert.deepEqual(expected.map(step => step.allowed), [true, true, true, true, false]);
  // The same, but the first request reaches the witness just before the second.
  const late = open('late.sqlite');
  t.after(() => late.gate.close());
  assert.equal(late.gate.check(now, f.packet(0, now)).expires, now + DAY);
  late.net.keepNext();
  assert.throws(() => late.gate.check(now + 1000), /no reply/);
  late.net.deliverBeforeNext();
  assert.throws(() => late.gate.check(now + 2000), /witness mismatch/); // refused once, and nothing is allowed by it
  assert.deepEqual(steps(late.gate), expected);
});

test('the same holds after the provider is closed and opened again', t => {
  const {f, now, open} = lease(t);
  let {path, net, gate} = open('reopen.sqlite');
  assert.equal(gate.check(now, f.packet(0, now)).expires, now + DAY);
  net.keepNext();
  assert.throws(() => gate.check(now + 1000), /no reply/);
  net.deliverBeforeNext();
  assert.throws(() => gate.check(now + 2000), /witness mismatch/);
  gate.close();
  gate = provider(path, f.scope(), f.authority, undefined, f.witness(path));
  t.after(() => gate.close());
  assert.deepEqual(outcome(() => gate.check(now + 3000)), {allowed: true, expires: now + DAY, state: 'issued'});
  assert.equal(gate.check(now + STEP, f.packet(0, now + STEP)).expires, now + STEP + DAY);
});

test('with several proposals given up on, the one the witness accepted is completed', t => {
  const {f, now, open} = lease(t);
  for (const winner of [0, 1, 2]) {
    const {net, gate} = open('several' + winner + '.sqlite');
    t.after(() => gate.close());
    assert.equal(gate.check(now, f.packet(0, now)).expires, now + DAY);
    for (const at of [1000, 2000, 3000]) {
      net.keepNext();
      assert.throws(() => gate.check(now + at), /no reply/);
    }
    net.deliverBeforeNext(winner);
    assert.throws(() => gate.check(now + 4000), /witness mismatch/, 'winner ' + winner);
    assert.deepEqual(outcome(() => gate.check(now + 5000)), {allowed: true, expires: now + DAY, state: 'issued'}, 'winner ' + winner);
    assert.equal(gate.check(now + STEP, f.packet(0, now + STEP)).expires, now + STEP + DAY);
  }
});

test('a kept proposal whose record was changed is never applied', t => {
  const {f, now, open} = lease(t);
  // The time it was made at, and the fingerprint it is filed under.
  for (const [name, damage] of [['observed', 'observed=observed+1'], ['target', "target='" + 'f'.repeat(64) + "'"]]) {
    const {path, net, gate} = open('damaged-' + name + '.sqlite');
    t.after(() => gate.close());
    assert.equal(gate.check(now, f.packet(0, now)).expires, now + DAY);
    net.keepNext();
    assert.throws(() => gate.check(now + 1000), /no reply/);
    net.deliverBeforeNext();
    assert.throws(() => gate.check(now + 2000), /witness mismatch/);
    const db = new DatabaseSync(path + '.redo.sqlite');
    try { assert.equal(db.prepare('UPDATE replaced SET ' + damage).run().changes, 1); } finally { db.close(); }
    // The evidence no longer adds up, so the store stops and allows nothing.
    assert.deepEqual(outcome(() => gate.check(now + 3000)), {refused: 'witness mismatch'}, name);
    assert.deepEqual(outcome(() => gate.check(now + STEP, f.packet(0, now + STEP))), {refused: 'witness mismatch'}, name);
  }
});

test('opening a store and working without a lost request writes no new table, and opening alone writes nothing', t => {
  const f = fixture();
  t.after(f.cleanup);
  f.populate();
  f.records.closeDay(START + DAY);
  const bytes = () => createHash('sha256').update(readFileSync(f.file + '.redo.sqlite')).digest('hex');
  assert.deepEqual(journal(f.file), {pending: [], replaced: 0, table: false});
  const before = bytes();
  const r = registry(f.file, trust(f.roster, f.witnessConfig(f.file)), f.secret, undefined, f.witness(f.file));
  assert.equal(r.history().length, 1);
  r.close();
  assert.equal(bytes(), before, 'opening, reading and closing left the journal as it was');
  assert.deepEqual(journal(f.file), {pending: [], replaced: 0, table: false});
});

test('cleaning up after one version never removes a proposal made from a later one', t => {
  // Two writers can share a store. One may still be cleaning up after its own
  // commit while the other has already lost a request and tried again.
  const dir = mkdtempSync(join(tmpdir(), 'late-journal-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const slot = openJournal(join(dir, 'redo.sqlite'), true);
  t.after(() => slot.close());
  const state = n => String(n).repeat(64), none = new Uint8Array(0);
  const first = version('stream', 'key', 1, state(1), genesis);
  const second = slot.prepare(first, state(2), none, {retry: '', observed: 0});
  // The second writer starts from the committed second version, loses a request and tries again.
  const lost = slot.prepare(second, state(3), none, {retry: '', observed: 1});
  const retry = slot.prepare(second, state(4), none, {retry: '', observed: 2});
  // Now the first writer's cleanup for the second version arrives.
  slot.clear(second.tip);
  assert.equal(slot.candidate(second).next.tip, retry.tip, 'the slot of the later writer is untouched');
  assert.deepEqual(slot.replaced(second).map(entry => entry.next.tip), [lost.tip], 'its replaced proposal is still kept');
  // Once a successor of the second version is committed, both go.
  slot.clear(retry.tip);
  assert.equal(slot.candidate({...retry, generation: 3}), null);
  assert.deepEqual(slot.replaced(second), []);
});

test('a credential renewal that arrives late is applied once, and the registry keeps working', t => {
  const run = late => {
    const f = fixture();
    t.after(f.cleanup);
    f.populate();
    const first = f.records.closeDay(START + DAY);
    const now = START + DAY + 1000;
    const net = link(f.witness(f.file));
    const r = registry(f.file, trust(f.roster, f.witnessConfig(f.file)), f.secret, undefined, net.config);
    try {
      const renewal = f.credential(3, undefined, 2, now);
      net.keepNext();
      assert.throws(() => r.enroll(...renewal), /no reply/);
      if (late) {
        net.deliverBeforeNext();
        assert.throws(() => r.enroll(...renewal), /witness mismatch/);
        // The renewal the witness accepted is in place, so sending it again is a duplicate.
        assert.throws(() => r.enroll(...renewal), /duplicate or invalid renewal/);
      } else assert.equal(typeof r.enroll(...renewal), 'number');
      const seen = [r.history().length, r.edit(...f.edit(4, 1, 'WITHDRAW', now + 5000))];
      const second = r.closeDay(START + 2 * DAY);
      return {seen, first, second, history: r.history()};
    } finally { r.close(); }
  };
  const control = run(false), late = run(true);
  assert.deepEqual(late.seen, control.seen);
  assert.deepEqual(late.second, control.second);
  assert.deepEqual(late.history, control.history);
  assert.equal(late.second.previous, late.first.tip);
});

test('completing a late proposal leaves the journal alone, and the next accepted write clears it', t => {
  const f = fixture();
  t.after(f.cleanup);
  f.populate();
  f.records.closeDay(START + DAY);
  const now = START + DAY + 1000;
  const net = link(f.witness(f.file));
  const r = registry(f.file, trust(f.roster, f.witnessConfig(f.file)), f.secret, undefined, net.config);
  const renewal = f.credential(3, undefined, 2, now);
  net.keepNext();
  assert.throws(() => r.enroll(...renewal), /no reply/);
  net.deliverBeforeNext();
  assert.throws(() => r.enroll(...renewal), /witness mismatch/);
  r.close();
  assert.deepEqual(journal(f.file), {pending: [''], replaced: 1, table: true});
  // A second connection completes the late renewal by reading. It writes
  // nothing to the journal, so there is no half-cleaned state to recover from.
  assert.equal(f.records.history().length, 1);
  assert.deepEqual(journal(f.file), {pending: [''], replaced: 1, table: true});
  assert.equal(f.records.history().length, 1);
  assert.throws(() => f.records.enroll(...renewal), /duplicate or invalid renewal/);
  assert.deepEqual(journal(f.file), {pending: [''], replaced: 1, table: true});
  // The next accepted write replaces the slot and removes what can no longer be accepted.
  assert.equal(f.records.edit(...f.edit(4, 1, 'WITHDRAW', now + 5000)), 2);
  assert.deepEqual(journal(f.file), {pending: [], replaced: 0, table: true});
  assert.equal(f.records.closeDay(START + 2 * DAY).cast, 19);
});

test('after a late check is completed, a clock earlier than the newest interrupted check is still refused', t => {
  const {f, now, open} = lease(t);
  const run = late => {
    const {net, gate} = open(late ? 'clock-late.sqlite' : 'clock-control.sqlite');
    t.after(() => gate.close());
    assert.equal(gate.check(now, f.packet(0, now)).expires, now + DAY);
    for (const at of [1000, 5000]) {
      net.keepNext();
      assert.throws(() => gate.check(now + at), /no reply/);
    }
    if (late) {
      net.deliverBeforeNext(0);
      assert.throws(() => gate.check(now + 6000), /witness mismatch/);
    } else {
      net.keepNext();
      assert.throws(() => gate.check(now + 6000), /no reply/);
    }
    return [2000, 5999, 6000, 7000].map(at => outcome(() => gate.check(now + at)));
  };
  // Control: all three requests are lost for good.
  const control = run(false);
  assert.deepEqual(control.map(step => step.refused ?? step.allowed),
    ['clock before interrupted check', 'clock before interrupted check', true, true]);
  // The first request arrives late and is completed. The clock of the newest one still binds.
  assert.deepEqual(run(true), control);
});

test('after a late completion a read is served, also when the overtaken request carried a clock, and a write with an earlier clock is still refused', t => {
  // Neither shipped store has both a clock on its requests and a way to read,
  // so this uses the storage layer directly with a table of its own.
  const f = fixture();
  t.after(f.cleanup);
  const path = join(f.dir, 'plain.sqlite');
  const net = link(f.witness(path));
  const store = openDatabase(path, true, ['SELECT * FROM note ORDER BY id'], net.config);
  t.after(() => store.close());
  store.initialize(() => store.db.exec('CREATE TABLE note (id INTEGER PRIMARY KEY, text TEXT) STRICT'));
  const add = (text, observed) => store.write(() => { store.db.prepare('INSERT INTO note(text) VALUES(?)').run(text); }, {observed});
  const list = () => store.read(() => store.db.prepare('SELECT text FROM note ORDER BY id').all().map(row => row.text));
  add('first', 100);
  net.keepNext();
  assert.throws(() => add('lost', 200), /no reply/);
  net.deliverBeforeNext();
  assert.throws(() => add('second', 300), /witness mismatch/);
  // The read completes the late request and is served.
  assert.deepEqual(list(), ['first', 'lost']);
  assert.deepEqual(list(), ['first', 'lost']);
  // The request that was overtaken had seen the clock at 300.
  assert.throws(() => add('earlier', 250), /clock before interrupted check/);
  add('later', 300);
  assert.deepEqual(list(), ['first', 'lost', 'later']);
});

test('lowering the clock kept in the slot after a late completion is noticed', t => {
  const {f, now, open} = lease(t);
  const {path, net, gate} = open('lowered.sqlite');
  t.after(() => gate.close());
  assert.equal(gate.check(now, f.packet(0, now)).expires, now + DAY);
  net.keepNext();
  assert.throws(() => gate.check(now + 1000), /no reply/);
  net.deliverBeforeNext();
  assert.throws(() => gate.check(now + 6000), /witness mismatch/);
  // The late check is completed, and the clock of the one that replaced it still binds.
  assert.deepEqual(outcome(() => gate.check(now + 2000)), {refused: 'clock before interrupted check'});
  const db = new DatabaseSync(path + '.redo.sqlite');
  try { assert.equal(db.prepare('UPDATE pending SET observed=0').run().changes, 1); } finally { db.close(); }
  assert.deepEqual(outcome(() => gate.check(now + 2000)), {refused: 'recovery predecessor mismatch'});
});

test('only the newest 32 replaced proposals are kept: an older one that wins still stops the store, as before', t => {
  const {f, now, open} = lease(t);
  const run = winner => {
    const {path, net, gate} = open('many' + winner + '.sqlite');
    t.after(() => gate.close());
    assert.equal(gate.check(now, f.packet(0, now)).expires, now + DAY);
    for (let n = 0; n < 36; n++) {
      net.keepNext();
      assert.throws(() => gate.check(now + 1000 + n), /no reply/);
    }
    net.deliverBeforeNext(winner);
    assert.throws(() => gate.check(now + 2000), /witness mismatch/);
    assert.equal(journal(path).replaced, 32);
    return outcome(() => gate.check(now + 3000));
  };
  // Of 36 lost requests, the first four are forgotten by the time the next one is sent.
  assert.deepEqual(run(3), {refused: 'witness mismatch'});
  assert.deepEqual(run(4), {allowed: true, expires: now + DAY, state: 'issued'});
});

test('a journal put back from an earlier moment is refused, as before, and is not taken for a completed late proposal', t => {
  for (const later of [1, 2]) {
    const f = fixture();
    t.after(f.cleanup);
    f.populate();
    f.records.closeDay(START + DAY);
    const now = START + DAY + 1000;
    const net = link(f.witness(f.file));
    const r = registry(f.file, trust(f.roster, f.witnessConfig(f.file)), f.secret, undefined, net.config);
    const renewal = f.credential(3, undefined, 2, now);
    net.keepNext();
    assert.throws(() => r.enroll(...renewal), /no reply/);
    copyFileSync(f.file + '.redo.sqlite', f.file + '.redo.earlier');
    // The request is lost for good. The retry is accepted, and in the second run a withdrawal as well.
    assert.equal(typeof r.enroll(...renewal), 'number');
    if (later === 2) assert.equal(r.edit(...f.edit(4, 1, 'WITHDRAW', now + 5000)), 2);
    r.close();
    // The journal now describes a proposal for a version one or two steps back.
    copyFileSync(f.file + '.redo.earlier', f.file + '.redo.sqlite');
    // A made-up record that files the same proposal under the current version does not make it one.
    const pin = new DatabaseSync(f.file + '.checkpoint.sqlite', {readOnly: true});
    let tip;
    try { tip = pin.prepare('SELECT tip FROM anchor WHERE id=1').get().tip; } finally { pin.close(); }
    const db = new DatabaseSync(f.file + '.redo.sqlite');
    try {
      // The earlier journal never had to keep a proposal, so the made-up record brings its own table.
      db.exec(`CREATE TABLE IF NOT EXISTS replaced (target TEXT PRIMARY KEY, base TEXT NOT NULL, state TEXT NOT NULL,
        patch BLOB NOT NULL, retry TEXT NOT NULL, observed INTEGER NOT NULL) STRICT`);
      assert.equal(db.prepare('INSERT INTO replaced SELECT ?,base,state,patch,retry,observed FROM pending').run(tip).changes, 1);
    } finally { db.close(); }
    const again = registry(f.file, trust(f.roster, f.witnessConfig(f.file)), f.secret, undefined, f.witness(f.file));
    t.after(() => again.close());
    assert.throws(() => again.history(), /recovery predecessor mismatch/, later + ' later');
    assert.throws(() => again.edit(...f.edit(5, 1, 'WITHDRAW', now + 6000)), /recovery predecessor mismatch/, later + ' later');
  }
});

// A registry on the day after its first count, with a link that can lose and delay requests.
function day2(t) {
  const f = fixture();
  t.after(f.cleanup);
  f.populate();
  f.records.closeDay(START + DAY);
  const now = START + DAY + 1000;
  const net = link(f.witness(f.file));
  const r = registry(f.file, trust(f.roster, f.witnessConfig(f.file)), f.secret, undefined, net.config);
  t.after(() => { try { r.close(); } catch { /* A test may have closed it already. */ } });
  const rows = (sql, ...args) => {
    const db = new DatabaseSync(f.file, {readOnly: true});
    try { return db.prepare(sql).all(...args); } finally { db.close(); }
  };
  const renewal = f.credential(3, undefined, 2, now);
  return {f, r, net, now, rows, renewal, heldEdits: () => rows('SELECT COUNT(*) n FROM held_edits WHERE resolvedDay IS NULL')[0].n};
}

test('a signed withdrawal that a late renewal overtook is set aside, not discarded, and the day ends as if nothing was lost', t => {
  // Control: the renewal arrives, then both members withdraw.
  const control = day2(t);
  control.r.enroll(...control.renewal);
  control.r.edit(...control.f.edit(5, 1, 'WITHDRAW', control.now + 7000));
  control.r.edit(...control.f.edit(4, 1, 'WITHDRAW', control.now + 9000));
  const expected = control.r.closeDay(START + 2 * DAY);

  const {f, r, net, now, heldEdits} = day2(t);
  net.keepNext();
  assert.throws(() => r.enroll(...f.credential(3, undefined, 2, now)), /no reply/);
  // A member's withdrawal replaces the renewal in the slot. The renewal reaches the witness first.
  const [fields, proof] = f.edit(4, 1, 'WITHDRAW', now + 5000);
  net.deliverBeforeNext();
  assert.throws(() => r.edit(fields, proof, now + 5000), /witness mismatch/);
  // The renewal is completed. The withdrawal is not lost: its holder sees it as pending.
  assert.equal(r.history().length, 1);
  assert.equal(r.withdrawalStatus(...f.status(4, 1, now + 6000)), 'pending');
  assert.match(journal(f.file).pending[0], /^[a-f0-9]{64}\.[a-f0-9]{64}$/, 'the slot still holds the signed withdrawal');
  // The next write sets it aside in the registry's own private table, like any interrupted signed request.
  assert.equal(r.edit(...f.edit(5, 1, 'WITHDRAW', now + 7000)), 2);
  assert.equal(heldEdits(), 1);
  assert.deepEqual(journal(f.file), {pending: [], replaced: 0, table: true});
  assert.equal(r.withdrawalStatus(...f.status(4, 1, now + 8000)), 'pending');
  // The holder sends the same signed withdrawal again. It is accepted once.
  assert.equal(r.edit(fields, proof, now + 9000), 2);
  assert.equal(heldEdits(), 0);
  assert.equal(r.withdrawalStatus(...f.status(4, 1, now + 10000)), 'accepted');
  assert.deepEqual(r.closeDay(START + 2 * DAY), expected);
  assert.deepEqual(r.history(), control.r.history());
});

test('the same when the withdrawal got no reply either, and when the step that sets it aside loses its reply', t => {
  const {f, r, net, now, heldEdits} = day2(t);
  net.keepNext();
  assert.throws(() => r.enroll(...f.credential(3, undefined, 2, now)), /no reply/);
  const [fields, proof] = f.edit(4, 1, 'WITHDRAW', now + 5000);
  net.keepNext();
  assert.throws(() => r.edit(fields, proof, now + 5000), /no reply/);
  // The renewal arrives while the registry is setting the withdrawal aside. The first try gives up and says so.
  net.deliverBeforeNext(0);
  assert.throws(() => r.edit(...f.edit(5, 1, 'WITHDRAW', now + 7000)), /state changed during recovery, retry operation/);
  assert.equal(heldEdits(), 1);
  assert.equal(r.edit(...f.edit(5, 1, 'WITHDRAW', now + 7000)), 2);
  assert.equal(r.withdrawalStatus(...f.status(4, 1, now + 8000)), 'pending');
  assert.equal(r.edit(fields, proof, now + 9000), 2);
  assert.equal(heldEdits(), 0);

  // Second run: the witness accepts the step that sets the withdrawal aside, and that reply is lost.
  const second = day2(t);
  second.net.keepNext();
  assert.throws(() => second.r.enroll(...second.renewal), /no reply/);
  const again = second.f.edit(4, 1, 'WITHDRAW', second.now + 5000);
  second.net.deliverBeforeNext();
  assert.throws(() => second.r.edit(...again), /witness mismatch/);
  assert.equal(second.r.history().length, 1);
  second.net.loseReplyOfNext();
  assert.throws(() => second.r.edit(...second.f.edit(5, 1, 'WITHDRAW', second.now + 7000)), /no reply/);
  assert.equal(second.r.edit(...second.f.edit(5, 1, 'WITHDRAW', second.now + 7000)), 2);
  assert.equal(second.heldEdits(), 1, 'recorded once');
  assert.equal(second.r.edit(again[0], again[1], second.now + 9000), 2);
  assert.equal(second.heldEdits(), 0);
});

test('an issuer revocation that a late renewal overtook is set aside and completed by the next write, also across a stop before cleanup', t => {
  const revoke = (x, at) => x.r.revoke([x.f.holders[30].id, 1], signAs(x.f.issuers[30 % x.f.issuers.length], 'revoke', [x.f.holders[30].id, 1]), at);
  const control = day2(t);
  control.r.enroll(...control.renewal);
  revoke(control, control.now + 5000);
  control.r.edit(...control.f.edit(5, 1, 'WITHDRAW', control.now + 7000));
  const expected = control.r.closeDay(START + 2 * DAY);

  const x = day2(t);
  x.net.keepNext();
  assert.throws(() => x.r.enroll(...x.renewal), /no reply/);
  x.net.deliverBeforeNext();
  assert.throws(() => revoke(x, x.now + 5000), /witness mismatch/);
  // Keep the journal as it is now. A read completes the renewal and sets the
  // revocation aside. Then put the journal back, as if the process had
  // stopped after that step was committed and before the journal was cleaned.
  x.r.close();
  copyFileSync(x.f.file + '.redo.sqlite', x.f.file + '.redo.before');
  assert.equal(x.f.records.history().length, 1);
  assert.equal(x.rows('SELECT COUNT(*) n FROM held_revocations WHERE resolvedDay IS NULL')[0].n, 1);
  copyFileSync(x.f.file + '.redo.before', x.f.file + '.redo.sqlite');
  assert.equal(x.f.records.history().length, 1);
  assert.deepEqual(journal(x.f.file), {pending: [], replaced: 0, table: true});
  // The next write checks the kept signature again and completes the revocation.
  assert.equal(x.f.records.edit(...x.f.edit(5, 1, 'WITHDRAW', x.now + 7000)), 2);
  assert.equal(x.rows('SELECT revoked FROM members WHERE tag=?', x.f.holders[30].id)[0].revoked, 1);
  assert.equal(x.rows('SELECT COUNT(*) n FROM held_revocations WHERE resolvedDay IS NULL')[0].n, 0);
  assert.deepEqual(x.f.records.closeDay(START + 2 * DAY), expected);
});

test('a daily cutoff that a late renewal overtook is tried again and publishes the same count', t => {
  const control = day2(t);
  control.r.enroll(...control.renewal);
  const expected = control.r.closeDay(START + 2 * DAY);

  const {r, net, renewal} = day2(t);
  net.keepNext();
  assert.throws(() => r.enroll(...renewal), /no reply/);
  net.deliverBeforeNext();
  assert.throws(() => r.closeDay(START + 2 * DAY), /witness mismatch/);
  assert.deepEqual(r.closeDay(START + 2 * DAY + 1000), expected);
  assert.deepEqual(r.history(), control.r.history());
});
