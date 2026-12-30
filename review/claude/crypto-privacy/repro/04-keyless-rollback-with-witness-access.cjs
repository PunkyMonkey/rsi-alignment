// The state tip is an unkeyed hash and the witness does not authenticate the
// caller. Someone with write access to the client files plus the witness
// channel can put back one member's old row without knowing the storage key.
'use strict';
const {createHash, randomBytes} = require('node:crypto');
const {DatabaseSync} = require('node:sqlite');
const {reproduce, attempt} = require('./run.cjs');
const {START} = require('../../../../tests/support/fixtures.cjs');
const {DAY} = require('../../../../reference/proofs.cjs');
const {version} = require('../../../../reference/redo.cjs');
// Public knowledge: copied from the query list in reference/registry.cjs.
const queries = [
  'SELECT * FROM clock ORDER BY id',
  'SELECT tag, holder, issuer, serial, validUntil, revoked, revision, hex(sealed) AS value FROM members ORDER BY tag',
  'SELECT * FROM totals ORDER BY day',
  'SELECT target,base,generation,state,hex(patch) AS bytes,scope,intent,openedDay,resolvedDay FROM held_edits ORDER BY target'];
reproduce('a withdrawn OFF is counted again after a rollback made without the storage key', f => {
  f.populate(11);
  const db = new DatabaseSync(f.file), pin = new DatabaseSync(f.file + '.checkpoint.sqlite');
  try {
    const old = db.prepare('SELECT * FROM members WHERE tag=?').get(f.holders[0].id);
    f.records.edit(...f.edit(0, 1, 'WITHDRAW'));
    db.prepare('UPDATE members SET revision=?, sealed=? WHERE tag=?').run(old.revision, old.sealed, old.tag);
    const one = attempt(() => f.records.history());
    const hash = createHash('sha256');
    for (const sql of queries) {
      hash.update(sql + '\n');
      for (const row of db.prepare(sql).iterate()) hash.update(JSON.stringify(row) + '\n');
    }
    const anchor = pin.prepare('SELECT * FROM anchor').get();
    const next = version(anchor.stream, anchor.publicKey, anchor.generation + 1, hash.digest('hex'), anchor.evidence);
    pin.prepare('UPDATE anchor SET generation=?, tip=?').run(next.generation, next.tip);
    const two = attempt(() => f.records.history());
    f.witness(f.file).exchange({publicKey:anchor.publicKey, stream:anchor.stream,
      nonce:randomBytes(32).toString('hex'), generation:anchor.generation, tip:anchor.tip, next:next.tip});
    const row = f.records.closeDay(START + DAY);
    console.log('row put back only:               ', one);
    console.log('row and checkpoint rewritten:    ', two);
    console.log('witness advanced as well: closeDay gives off', row.off, 'of cast', row.cast, '(correct: 10 of 19)');
    return /checkpoint mismatch/.test(one) && /witness mismatch/.test(two) && row.off === 11 && row.cast === 20;
  } finally { db.close(); pin.close(); }
});
