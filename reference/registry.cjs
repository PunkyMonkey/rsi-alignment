// Single-site, synthetic entitlements only. The SQLite file contains private
// metadata. Never import real identities, keys or preferences.
'use strict';
const assert = require('node:assert/strict');
const {DAY, natural, token, digest, checkSignature, decodeHolder} = require('./proofs.cjs');
const {openDatabase} = require('./database.cjs');
const {GENESIS, fingerprint} = require('./tally.cjs');

const {REVIEW} = require('../core/policy.cjs');
const {privateState} = require('./private-state.cjs');

const schema = `
  CREATE TABLE clock (id INTEGER PRIMARY KEY CHECK(id=1), seen INTEGER, day INTEGER, tip TEXT, keyId TEXT) STRICT;
  CREATE TABLE members (
    tag TEXT PRIMARY KEY, holder TEXT UNIQUE NOT NULL, issuer TEXT NOT NULL,
    serial INTEGER NOT NULL, validUntil INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0,
    revision INTEGER NOT NULL DEFAULT 0, sealed BLOB NOT NULL
  ) STRICT;
  CREATE TABLE totals (
    day INTEGER PRIMARY KEY, eligible INTEGER, cast INTEGER, off INTEGER, largest INTEGER,
    previous TEXT, tip TEXT UNIQUE
  ) STRICT;
  CREATE TRIGGER fixed_update BEFORE UPDATE ON totals BEGIN SELECT RAISE(ABORT,'closed count'); END;
  CREATE TRIGGER fixed_delete BEFORE DELETE ON totals BEGIN SELECT RAISE(ABORT,'closed count'); END;
`;

function registry(path, trust, secret, createAt, witness) {
  const box = privateState(secret);
  const state = openDatabase(path, createAt !== undefined, [
    'SELECT * FROM clock ORDER BY id',
    'SELECT tag, holder, issuer, serial, validUntil, revoked, revision, hex(sealed) AS value FROM members ORDER BY tag',
    'SELECT * FROM totals ORDER BY day'
  ], witness);
  const {db} = state;
  const clock = () => db.prepare('SELECT * FROM clock WHERE id=1').get();
  const find = tag => db.prepare('SELECT * FROM members WHERE tag=?').get(tag);
  if (createAt !== undefined) state.initialize(() => {
    assert(natural(createAt), 'clock');
    db.exec(schema);
    db.prepare('INSERT INTO clock VALUES(1,?,?,?,?)').run(createAt, Math.floor(createAt / DAY), GENESIS, box.id);
  });

  if (clock()?.keyId !== box.id) {
    state.close();
    box.clear();
    throw new Error('wrong registry key');
  }
  db.function('readChoice', {directOnly:true}, (tag,holder,issuer,serial,validUntil,revoked,revision,sealed) =>
    box.open({tag,holder,issuer,serial,validUntil,revoked,revision,sealed}).choice);

  function replace(row, patch, choice, lastEdit) {
    const next = {...row, ...patch, revision:row.revision + 1};
    const sealed = box.seal(next, choice, lastEdit);
    const result = db.prepare(`UPDATE members SET serial=?, validUntil=?, revoked=?, revision=?, sealed=?
      WHERE tag=? AND revision=?`).run(next.serial, next.validUntil, next.revoked, next.revision,
      sealed, row.tag, row.revision);
    assert.equal(result.changes, 1, 'stale revision');
    return next.revision;
  }

  function change(now, apply, retry) {
    return state.write(() => {
      const c = clock();
      assert(natural(now) && now >= c.seen, 'clock rollback');
      assert(Math.floor(now / DAY) === c.day, 'close the previous day first');
      const result = apply();
      db.prepare('UPDATE clock SET seen=?').run(now);
      return result;
    }, {retry});
  }

  // Independent issuers must supply the same synthetic tag for the same
  // entitlement. Real cross-issuer matching remains outside this implementation.
  function enroll(fields, issuer, holder, now) {
    return change(now, () => {
      const [tag, key, serial, issued, until] = fields;
      assert(fields.length === 5 && token(tag) && natural(serial) && natural(issued) &&
        natural(until) && issued <= now && now < until && until - issued <= REVIEW, 'credential');
      const source = trust.check('issuer', 'credential', fields, issuer, now);
      assert.equal(holder.id, tag);
      checkSignature(decodeHolder(key), 'accept', [source, ...fields], holder);
      const old = find(tag);
      if (!old) {
        assert.equal(serial, 1);
        const sealed = box.seal({tag, holder:key, issuer:source, serial, validUntil:until, revoked:0, revision:0});
        db.prepare('INSERT INTO members(tag, holder, issuer, serial, validUntil, sealed) VALUES(?,?,?,?,?,?)')
          .run(tag, key, source, serial, until, sealed);
        return 0;
      }
      assert(!old.revoked && old.issuer === source && old.holder === key &&
        serial === old.serial + 1 && until > old.validUntil, 'duplicate or invalid renewal');
      const {choice} = box.open(old);
      return replace(old, {serial, validUntil:until}, old.validUntil > now ? choice : null);
    });
  }

  function edit(fields, proof, now) {
    return change(now, () => {
      const [tag, revision, action, from, until] = fields;
      assert(fields.length === 5 && token(tag) && natural(revision) && natural(from) &&
        natural(until) && from <= now && now < until && until - from <= 60000, 'edit window');
      assert(['ON','OFF','WITHDRAW'].includes(action) && proof.id === tag, 'action');
      const row = find(tag);
      assert(row && !row.revoked && row.validUntil > now, 'inactive credential');
      trust.active('issuer', row.issuer, now);
      checkSignature(decodeHolder(row.holder), 'edit', fields, proof);
      const id = digest(fields);
      if (box.open(row).lastEdit === id) return row.revision; // lost acknowledgement
      assert(revision === row.revision, 'stale revision');
      const choice = action === 'WITHDRAW' ? null : action;
      return replace(row, {}, choice, id);
    }, box.retryId('edit',fields.slice(0,3)));
  }

  function revoke(fields, proof, now) {
    return change(now, () => {
      const [tag, serial] = fields;
      assert(fields.length === 2 && token(tag) && natural(serial), 'revocation');
      const issuer = trust.check('issuer', 'revoke', fields, proof, now);
      const row = find(tag);
      assert(row && !row.revoked && row.issuer === issuer && row.serial === serial, 'unknown or stale credential');
      box.open(row);
      replace(row, {revoked:1}, null);
    }, box.retryId('revoke',fields));
  }

  function closeDay(now) {
    return state.write(() => {
      const c = clock();
      const day = c.day + 1;
      assert(natural(now) && now >= c.seen && Math.floor(now / DAY) === day, 'cutoff');
      const cutoff = day * DAY;
      // Compare SQL aggregates with a separate row scan of the same transaction.
      const sql = db.prepare(`WITH current AS (
        SELECT issuer, readChoice(tag,holder,issuer,serial,validUntil,revoked,revision,sealed) AS choice
        FROM members WHERE revoked=0 AND validUntil>?
      ), groups AS (
        SELECT issuer, COUNT(*) n, COUNT(choice) votes, SUM(CASE WHEN choice='OFF' THEN 1 ELSE 0 END) pauses
        FROM current GROUP BY issuer)
        SELECT COALESCE(SUM(n),0) eligible, COALESCE(SUM(votes),0) cast,
        COALESCE(SUM(pauses),0) off, COALESCE(MAX(n),0) largest FROM groups`).get(cutoff);
      const seen = new Map();
      const tally = {eligible: 0, cast: 0, off: 0, largest: 0};
      for (const row of db.prepare('SELECT * FROM members').iterate()) {
        const {choice} = box.open(row);
        if (row.revoked || row.validUntil <= cutoff) continue;
        trust.active('issuer', row.issuer, now);
        const n = (seen.get(row.issuer) ?? 0) + 1;
        seen.set(row.issuer, n);
        tally.largest = Math.max(tally.largest, n);
        tally.eligible++;
        if (choice !== null) tally.cast++;
        if (choice === 'OFF') tally.off++;
      }
      assert.deepEqual(tally, {...sql}, 'counter disagreement');
      const row = {day, ...tally, previous: c.tip};
      row.tip = fingerprint(row);
      db.prepare('INSERT INTO totals VALUES(?,?,?,?,?,?,?)')
        .run(day, row.eligible, row.cast, row.off, row.largest, row.previous, row.tip);
      db.prepare('UPDATE clock SET seen=?, day=?, tip=?').run(now, day, row.tip);
      return row;
    });
  }

  return {enroll, edit, revoke, closeDay,
    history: () => state.read(() => db.prepare('SELECT * FROM totals ORDER BY day').all().map(r => ({...r}))),
    close() { state.close(); box.clear(); }};
}
module.exports = {registry};
