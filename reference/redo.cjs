// One disposable local slot. It never goes to the witness. A SQLite patchset
// contains the new sealed bytes and record metadata. It is private trial data.
// A proposal that is replaced before the witness answered is kept beside the
// slot until the client commits a newer version: its request may still arrive.
// Nothing here decides anything. The witness decides which proposal counts.
'use strict';
const assert = require('node:assert/strict');
const {DatabaseSync} = require('node:sqlite');
const {createHash} = require('node:crypto');
const {digest, natural} = require('./proofs.cjs');

const LIMIT = 1024 * 1024;
const KEPT = 32; // Replaced proposals kept for one version. An older one that wins later still stops the client.
const genesis = '0'.repeat(64);
// Disjoint from the proposed edit. A hold records evidence only.
const holdEvidence = (base,target) => digest(['trial-held-edit-v1',base,target]);
const isEdit = retry => typeof retry === 'string' && /^[a-f0-9]{64}\.[a-f0-9]{64}$/.test(retry);
// Older journals have only the keyed tag/serial digest. Only the new
// format carries an issuer signature that can be independently rechecked.
const isRevocation = retry => typeof retry === 'string' && /^[a-f0-9]{64}(:[A-Za-z0-9_-]{86})?$/.test(retry);
const CUTOFF = 'cutoff';
const canHold = retry => retry === CUTOFF || isEdit(retry) || isRevocation(retry);

function version(stream, publicKey, generation, state, evidence) {
  assert(natural(generation) && generation > 0, 'invalid generation');
  const tip = digest(['trial-state-v2',stream,publicKey,generation,state,evidence]);
  return {stream,publicKey,generation,tip,evidence};
}

function successor(prior, state, patch, {retry,observed}) {
  assert(patch instanceof Uint8Array && patch.length <= LIMIT, 'invalid recovery patch');
  assert(natural(observed) && (retry === '' || canHold(retry)),
    'invalid recovery guard');
  const bytes = createHash('sha256').update(patch).digest('hex');
  const evidence = digest(['trial-redo-v1',prior.tip,bytes,retry,observed]);
  return version(prior.stream,prior.publicKey,prior.generation+1,state,evidence);
}

function journal(file, create) {
  // This connection must commit independently of the two client files.
  const db = new DatabaseSync(file);
  try {
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL; PRAGMA secure_delete=ON');
    assert.equal(db.prepare('PRAGMA journal_mode').get().journal_mode,'delete','requires DELETE journals');
    if (create) db.exec(`CREATE TABLE pending (
      id INTEGER PRIMARY KEY CHECK(id=1), base TEXT NOT NULL, target TEXT NOT NULL,
      state TEXT NOT NULL, patch BLOB NOT NULL CHECK(length(patch)<=${LIMIT}),
      retry TEXT NOT NULL, observed INTEGER NOT NULL
    ) STRICT`);
    const put = db.prepare('INSERT OR REPLACE INTO pending VALUES(1,?,?,?,?,?,?)');
    const get = db.prepare('SELECT * FROM pending WHERE id=1');
    const remove = db.prepare('DELETE FROM pending WHERE id=1 AND target=?');
    // Replaced proposals have their own table. It is local and unwitnessed,
    // like the slot. It is created the first time a proposal has to be kept,
    // never by opening the journal, so opening an existing store writes nothing.
    const present = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='replaced'");
    let table = null;
    function replacedTable(create) {
      if (table) return table;
      if (create) db.exec(`CREATE TABLE IF NOT EXISTS replaced (
        target TEXT PRIMARY KEY, base TEXT NOT NULL, state TEXT NOT NULL,
        patch BLOB NOT NULL CHECK(length(patch)<=${LIMIT}), retry TEXT NOT NULL, observed INTEGER NOT NULL
      ) STRICT`);
      else if (!present.get()) return null;
      table = {
        keep: db.prepare('INSERT OR REPLACE INTO replaced VALUES(?,?,?,?,?,?)'),
        kept: db.prepare('SELECT * FROM replaced WHERE base=? ORDER BY rowid DESC'),
        trim: db.prepare('DELETE FROM replaced WHERE rowid NOT IN (SELECT rowid FROM replaced ORDER BY rowid DESC LIMIT ?)'),
        completed: db.prepare('SELECT * FROM replaced WHERE target=? AND base=?'),
        // Once the client has committed a version, nothing proposed from an earlier one can be accepted.
        forget: db.prepare('DELETE FROM replaced WHERE base<>?')};
      return table;
    }
    // Recompute the commitment of a stored proposal. Never trust a target read from disk.
    const sound = (prior,row) => successor(prior,row.state,row.patch,row).tip === row.target;
    return {
      prepare(prior, state, patch, guard) {
        const next = successor(prior,state,patch,guard);
        const old = get.get();
        // The witness may still receive the proposal this one replaces.
        if (old && old.base === prior.tip && old.target !== next.tip) {
          const {keep, trim} = replacedTable(true);
          keep.run(old.target,old.base,old.state,old.patch,old.retry,old.observed);
          trim.run(KEPT);
        }
        put.run(prior.tip,next.tip,state,patch,guard.retry,guard.observed);
        return next;
      },
      // Replaced proposals for this version whose stored evidence still adds up, newest first.
      replaced(prior) {
        const rows = replacedTable(false)?.kept.all(prior.tip) ?? [];
        return rows.filter(row => sound(prior,row))
          .map(row => ({next:successor(prior,row.state,row.patch,row), state:row.state, patch:row.patch,
            retry:row.retry, observed:row.observed}));
      },
      // Derive the commitment again. Never trust a target read from disk.
      candidate(prior) {
        const row = get.get();
        if (!row) return null;
        const held = canHold(row.retry) && prior.evidence === holdEvidence(row.base,row.target);
        if (row.target === prior.tip || held) {
          // A previous process committed the client but exited before cleanup.
          // Only a fresh signature on the current version allows removal.
          // A hold normally follows the version its proposal was made from. A
          // hold of a proposal that a late one overtook follows one version later.
          const made = back => prior.generation > back &&
            successor({...prior, generation:prior.generation-back, tip:row.base},row.state,row.patch,row).tip === row.target;
          assert(made(1) || (held && made(2)), 'recovery evidence damaged');
          return {committed:true, target:row.target};
        }
        if (row.base !== prior.tip) {
          // The client completed a replaced proposal that the witness had
          // accepted. The slot still holds the newest proposal for the version
          // before. It can never be accepted now.
          const base = {...prior, generation:prior.generation-1, tip:row.base};
          const done = replacedTable(false)?.completed.get(prior.tip,row.base);
          assert(done && prior.generation > 1 && sound(base,done) && sound(base,row), 'recovery predecessor mismatch');
          // Without a signed intent only its clock still binds the next
          // request, exactly as it did while it was pending.
          if (!canHold(row.retry)) return {superseded:true, retry:row.retry, observed:row.observed};
          // With one, it is set aside like any interrupted signed request.
          return {overtaken:base, next:successor(base,row.state,row.patch,row), state:row.state, patch:row.patch,
            retry:row.retry, observed:row.observed};
        }
        assert(row.base === prior.tip, 'recovery predecessor mismatch');
        const next = successor(prior,row.state,row.patch,row);
        assert(next.tip === row.target, 'recovery evidence damaged');
        return {next, state:row.state, patch:row.patch, retry:row.retry, observed:row.observed};
      },
      // A later writer may already own this slot when cleanup runs. `tip` is
      // the version the client has just committed, when that is not the target.
      clear(target, tip = target) {
        remove.run(target);
        replacedTable(false)?.forget.run(tip);
      },
      close: () => db.close()
    };
  } catch (error) {
    db.close();
    throw error;
  }
}

module.exports = {genesis, version, journal, holdEvidence, isEdit, isRevocation, canHold, CUTOFF};
