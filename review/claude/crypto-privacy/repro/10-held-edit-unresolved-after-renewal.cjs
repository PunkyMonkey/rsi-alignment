// Claim (b). Renewal raises the revision, so nothing can match the old scope.
'use strict';
const {DatabaseSync} = require('node:sqlite');
const {reproduce, attempt, interrupted} = require('./run.cjs');
const {START} = require('../../../../tests/support/fixtures.cjs');
reproduce('a held edit stays unresolved after renewal, whatever the holder signs next', f => {
  const t = START + 5000;
  f.records.enroll(...f.credential(0, f.issuers[0], 1, START, t));
  f.records.edit(...f.edit(0, 0, 'OFF'));
  const c = interrupted(f, 0);
  console.log('withdrawal:', attempt(() => c.edit(...f.edit(0, 1, 'WITHDRAW')))); c.close();
  f.records.enroll(...f.credential(0, f.issuers[0], 2, t)); // isolates the edit, then renews
  const tries = [];
  for (const action of ['WITHDRAW','ON','OFF']) tries.push(attempt(() => f.records.edit(...f.edit(0, 1, action, t))));
  tries.push(attempt(() => f.records.edit(...f.edit(0, 2, 'ON', t))), attempt(() => f.records.edit(...f.edit(0, 3, 'WITHDRAW', t))));
  console.log('old revision:', tries.slice(0,3).join(' | ')); console.log('new revisions:', tries.slice(3).join(' | '));
  const db = new DatabaseSync(f.file, {readOnly:true});
  const rows = db.prepare('SELECT openedDay,resolvedDay FROM held_edits').all(); db.close();
  console.log('held_edits:', JSON.stringify(rows));
  return rows.length === 1 && rows[0].resolvedDay === null && tries.slice(0,3).every(s => /stale revision/.test(s)) &&
    tries[3] === 'ok 3' && tries[4] === 'ok 4';
});
