// The state fingerprint covers table rows, not the database schema.
// A trigger added to the registry file changes none of the fingerprinted rows,
// so the local checkpoint and the witness both keep confirming the state.
// Here the trigger undoes one member's edits inside the same transaction. The
// registry reports the withdrawal as accepted, yet the old choice still counts.
// Synthetic data only. The file is disposable. No rule or reference code changes.
'use strict';
const {DatabaseSync} = require('node:sqlite');
const {fixture, START, DAY, attempt, show, finish} = require('../lib.cjs');

const f = fixture();
try {
  const r = f.records;
  for (const i of [0, 1]) {
    r.enroll(...f.credential(i));
    r.edit(...f.edit(i, 0, 'OFF'));
  }

  // One write to the file by someone without the storage key or the witness key.
  const db = new DatabaseSync(f.file);
  try {
    db.exec(`CREATE TRIGGER review_undo AFTER UPDATE ON members
      WHEN OLD.tag='holder0' AND NEW.revision>OLD.revision BEGIN
        UPDATE members SET serial=OLD.serial, validUntil=OLD.validUntil, revoked=OLD.revoked,
          revision=OLD.revision, sealed=OLD.sealed WHERE tag=OLD.tag;
      END`);
  } finally { db.close(); }

  const read = attempt(() => r.history());
  const withdrawal = attempt(() => r.edit(...f.edit(0, 1, 'WITHDRAW', START + 1000)));
  const control = attempt(() => r.edit(...f.edit(1, 1, 'WITHDRAW', START + 2000)));
  const status = attempt(() => r.withdrawalStatus(...f.status(0, 1, START + 3000)));
  const row = attempt(() => r.closeDay(START + DAY));
  const counts = row.ok ? row.value.eligible + ' eligible, ' + row.value.off + ' of ' + row.value.cast + ' OFF' : show(row);

  finish('07', 'A schema change is invisible to the checkpoint and the witness', [
    ['A changed registry file is detected before it is used',
      'refused with a checkpoint or witness mismatch', 'history(): ' + show(read), read.ok],
    ['An acknowledged withdrawal takes effect',
      'holder0 reaches revision 2 and stops counting; 2 eligible, 0 of 0 OFF',
      'edit returned ' + show(withdrawal) + (withdrawal.ok ? ' revision ' + withdrawal.value : '') +
        ', other member ' + show(control) + ', status check says ' + (status.ok ? status.value : show(status)) +
        ', cutoff: ' + counts,
      withdrawal.ok && withdrawal.value === 2 && row.ok && row.value.cast === 1 && row.value.off === 1]
  ]);
} finally { f.cleanup(); }
