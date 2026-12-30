// Only a withdrawal may conflict with a held edit. Two held rows with one scope
// and two intents therefore show, without the key, that the later is a withdrawal.
'use strict';
const {DatabaseSync} = require('node:sqlite');
const {reproduce, attempt, interrupted} = require('./run.cjs');
reproduce('two interrupted edits reveal a withdrawal without the storage key', f => {
  f.populate(11);
  const guess = first => {
    const member = first === 'ON' ? 0 : 1;
    let c = interrupted(f, 0);
    const one = attempt(() => c.edit(...f.edit(member, 1, first))); c.close();
    // First write isolates the old edit, second (the new edit) is interrupted.
    c = interrupted(f, 1);
    const opposite = first === 'ON' ? 'OFF' : 'ON';
    const swap = attempt(() => c.edit(...f.edit(member, 1, opposite))); c.close();
    c = interrupted(f, 0);
    const two = attempt(() => c.edit(...f.edit(member, 1, 'WITHDRAW'))); c.close();
    f.records.edit(...f.edit(50 + member, 0, 'ON')); // unrelated member, isolates the second edit
    console.log('member', member, '|', first, one, '|', opposite, swap, '| WITHDRAW', two);
    return /outage/.test(one) && /requires signed retry/.test(swap) && /outage/.test(two);
  };
  const ran = [guess('ON'), guess('OFF')];
  const db = new DatabaseSync(f.file, {readOnly:true});
  const rows = db.prepare('SELECT scope,intent,generation,resolvedDay FROM held_edits ORDER BY scope,generation').all();
  db.close();
  const scopes = new Map();
  for (const r of rows) scopes.set(r.scope, [...(scopes.get(r.scope) ?? []), r]);
  let found = 0;
  for (const [scope, list] of scopes) {
    const conflict = list.length === 2 && list[0].intent !== list[1].intent;
    if (conflict) found++;
    console.log('scope', scope.slice(0,8), 'intents', list.map(r => r.intent.slice(0,8)).join(' then '),
      conflict ? '=> later edit must be WITHDRAW' : '');
  }
  return ran.every(Boolean) && found === 2;
});
