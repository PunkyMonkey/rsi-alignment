// Checks that HOLD UP. REPRODUCED means tampering was refused and nothing
// about the key or the action's kind showed in file bytes or patch lengths.
'use strict';
const {readdirSync, readFileSync} = require('node:fs');
const {join} = require('node:path');
const {DatabaseSync} = require('node:sqlite');
const {reproduce, attempt, interrupted} = require('./run.cjs');
const {fixture} = require('../../../../tests/support/fixtures.cjs');
const {privateState} = require('../../../../reference/private-state.cjs');
reproduce('sealed values resist swaps and truncation, patches have one size, the key is not on disk', f => {
  const box = privateState(f.secret);
  const db = new DatabaseSync(f.file);
  const row = i => db.prepare('SELECT * FROM members WHERE tag=?').get(f.holders[i].id);
  try {
    f.populate(11);
    const old = row(0); f.records.edit(...f.edit(0, 1, 'WITHDRAW'));
    const now = row(0);
    const tries = {
      'older value, current row':() => box.open({...now, sealed:old.sealed}),
      'value of another member':() => box.open({...now, sealed:row(1).sealed}),
      'truncated by one byte':() => box.open({...now, sealed:now.sealed.slice(0, -1)}),
      'revoked flag flipped':() => box.open({...now, revoked:1}),
      'validity extended':() => box.open({...now, validUntil:now.validUntil + 1}),
      'issuer changed':() => box.open({...now, issuer:'issuer1'})};
    const results = Object.entries(tries).map(([name, run]) => { const got = attempt(run); console.log(name + ':', got); return got; });
    const nonces = new Set();
    for (let i = 0; i < 20000; i++) nonces.add(box.seal(now, 'ON').subarray(0,12).toString('hex'));
    console.log('distinct nonces in 20000 seals:', nonces.size);
    const sizes = {};
    for (const action of ['ON','OFF','WITHDRAW']) {
      const g = fixture();
      try {
        g.populate(11);
        const c = interrupted(g, 0); attempt(() => c.edit(...g.edit(0, 1, action))); c.close();
        const j = new DatabaseSync(g.file + '.redo.sqlite', {readOnly:true});
        sizes[action] = j.prepare('SELECT length(patch) n FROM pending').get().n; j.close();
      } finally { g.cleanup(); }
    }
    console.log('redo patch bytes by action:', JSON.stringify(sizes));
    const forms = [f.secret, Buffer.from(f.secret.toString('hex')), Buffer.from(f.secret.toString('hex').toUpperCase()),
      Buffer.from(f.secret.toString('base64')), Buffer.from(f.secret.toString('base64url'))];
    const files = readdirSync(f.dir).map(n => join(f.dir, n));
    const leaks = files.filter(p => { const bytes = readFileSync(p); return forms.some(x => bytes.includes(x)); });
    console.log('files searched for the storage key:', files.length, '| containing it:', leaks.length);
    return results.every(r => r.startsWith('rejected')) && nonces.size === 20000 &&
      new Set(Object.values(sizes)).size === 1 && files.length === 3 && leaks.length === 0;
  } finally { db.close(); box.clear(); }
});
