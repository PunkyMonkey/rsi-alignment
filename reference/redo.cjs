// One disposable local slot. It never goes to the witness. A SQLite patchset
// contains the new sealed bytes and record metadata. It is private trial data.
'use strict';
const assert = require('node:assert/strict');
const {DatabaseSync} = require('node:sqlite');
const {createHash} = require('node:crypto');
const {digest, natural} = require('./proofs.cjs');

const LIMIT = 1024 * 1024;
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
    return {
      prepare(prior, state, patch, guard) {
        const next = successor(prior,state,patch,guard);
        put.run(prior.tip,next.tip,state,patch,guard.retry,guard.observed);
        return next;
      },
      // Derive the commitment again. Never trust a target read from disk.
      candidate(prior) {
        const row = get.get();
        if (!row) return null;
        const held = canHold(row.retry) && prior.evidence === holdEvidence(row.base,row.target);
        if (row.target === prior.tip || held) {
          // A previous process committed the client but exited before cleanup.
          // Only a fresh signature on the current version allows removal.
          const base = {...prior, generation:prior.generation-1, tip:row.base};
          assert(prior.generation > 1 && successor(base,row.state,row.patch,row).tip === row.target,
            'recovery evidence damaged');
          return {committed:true, target:row.target};
        }
        assert(row.base === prior.tip, 'recovery predecessor mismatch');
        const next = successor(prior,row.state,row.patch,row);
        assert(next.tip === row.target, 'recovery evidence damaged');
        return {next, state:row.state, patch:row.patch, retry:row.retry, observed:row.observed};
      },
      // A later writer may already own this slot when cleanup runs.
      clear: target => remove.run(target),
      close: () => db.close()
    };
  } catch (error) {
    db.close();
    throw error;
  }
}

module.exports = {genesis, version, journal, holdEvidence, isEdit, isRevocation, canHold, CUTOFF};
