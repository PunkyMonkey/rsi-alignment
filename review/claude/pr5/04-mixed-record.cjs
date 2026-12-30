'use strict';
const {copyFileSync, mkdtempSync, rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const {DatabaseSync} = require('node:sqlite');
const L = require('./lib.cjs');
const rows = db => db.prepare('SELECT tag,revoked,revision FROM members ORDER BY tag').all().map(r => ({...r}));

function run(mode, after) {
  console.log(`holder1's triggering write is interrupted ${mode} the witness, next step: ${after}`);
  const f = L.setup();
  const scratch = mkdtempSync(join(tmpdir(), 'pr5-mixed-'));
  const r = f.records;
  try {
    const t = L.MIDNIGHT - 10000;
    L.interrupted(f, 'before', c => c.revoke(...L.revocation(f, 0, t)));
    L.log('holder1 withdraws', L.show(L.interrupted(f, 'before', c => c.edit(...f.edit(1, 1, 'WITHDRAW', t + 1000)))));
    // That client could not record the hold, so nothing was proposed for holder1 yet.
    L.log('held revocations', L.holds(f));
    // Record the hold with a read, then interrupt holder1's own proposal.
    L.attempt(() => r.history());
    // The stored patch starts from exactly this state. Keep a throwaway copy of it.
    const copy = join(scratch, 'copy.sqlite');
    copyFileSync(f.file, copy);
    L.log('holder1 withdraws after the hold is stored', L.show(L.interrupted(f, mode, c => c.edit(...f.edit(1, 1, 'WITHDRAW', t + 2000)))));
    let touched = null;
    if (after === 'unrelated write') L.log('holder2 edits to OFF', L.show(L.attempt(() => r.edit(...f.edit(2, 1, 'OFF', t + 3000)))));
    if (after === 'holder1 repeats') L.log('holder1 repeats', L.show(L.attempt(() => r.edit(...f.edit(1, 1, 'WITHDRAW', t + 3000)))));
    // Close the day first: with no later write, the cutoff itself stores holder1's record.
    const cut = L.attempt(() => r.closeDay(L.MIDNIGHT));
    L.log('cutoff', L.counts(cut));
    r.close();
    const held = L.sql(f.file, db => db.prepare('SELECT patch,openedDay,resolvedDay FROM held_edits').all());
    L.log('held_edits rows', held.length);
    if (held.length) {
      const patch = Buffer.from(held[0].patch);
      L.log('patch contains the text holder0 / holder1 / holder2', ['holder0','holder1','holder2'].map(x => patch.includes(x)));
      // Apply the stored bytes to the copy, to see which members they change.
      const db = new DatabaseSync(copy);
      const before = rows(db);
      L.log('patch applies cleanly to the copy', db.applyChangeset(patch));
      touched = rows(db).filter((x, i) => JSON.stringify(x) !== JSON.stringify(before[i]));
      L.log('members the patch would change', touched);
      L.log('tables named in the patch', ['members','held_edits','held_revocations','revocation_proofs'].filter(name => patch.includes(name)));
      db.close();
    }
    const row = L.member(f, 0), holds = L.holds(f);
    L.log('holder0 row', row); L.log('held revocations', holds);
    return {mixed: !!touched?.some(x => x.tag === 'holder0' && x.revoked === 1), row, holds, cut, one: L.member(f, 1)};
  } finally {
    try { r.close(); } catch { /* already closed */ }
    try { f.cleanup(); } catch { /* the fixture's own client was closed above */ }
    rmSync(scratch, {recursive:true, force:true});
  }
}
const a = run('before', 'unrelated write'), b = run('before', 'holder1 repeats'), c = run('after', 'unrelated write'), d = run('before', 'nothing');
const once = x => x.row.revoked === 1 && x.row.revision === 2 && x.holds.length === 1 && x.holds[0].resolvedDay !== null;
L.verdict('claim 4, the record set aside for holder1 contains holder0\'s changes', a.mixed && b.mixed && d.mixed);
console.log('  later retried by a write: ' + ([a, b, c].every(once) ? 'applied exactly once' : 'NOT exactly once'));
console.log('  no later write before midnight: ' + (d.row.revoked === 0 && d.cut.code === 'ERR_CUTOFF_WITHHELD' ? 'not applied, still held, count withheld' : 'other'));
