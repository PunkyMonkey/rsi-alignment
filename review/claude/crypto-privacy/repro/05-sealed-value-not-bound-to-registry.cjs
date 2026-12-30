// The associated data (values authenticated but not encrypted) has no registry
// name. If two registries are given one storage key, a sealed value fits both.
'use strict';
const {reproduce, attempt} = require('./run.cjs');
const {join} = require('node:path');
const {DatabaseSync} = require('node:sqlite');
const {START} = require('../../../../tests/support/fixtures.cjs');
const {registry} = require('../../../../reference/registry.cjs');
const {privateState} = require('../../../../reference/private-state.cjs');
reproduce('a sealed choice from one registry opens in another that shares the key', f => {
  const path = join(f.dir, 'second.sqlite');
  const second = registry(path, f.authority, f.secret, START, f.witness(path));
  const box = privateState(f.secret);
  const read = file => { const db = new DatabaseSync(file); try { return db.prepare('SELECT * FROM members').get(); } finally { db.close(); } };
  try {
    f.records.enroll(...f.credential(0)); f.records.edit(...f.edit(0, 0, 'OFF'));
    second.enroll(...f.credential(0)); second.edit(...f.edit(0, 0, 'ON'));
    const a = read(f.file), b = read(path);
    const moved = box.open({...b, sealed:a.sealed}).choice;
    console.log('second registry holds', box.open(b).choice, '| with the first registry\'s bytes it opens as', moved);
    const db = new DatabaseSync(path);
    db.prepare('UPDATE members SET sealed=?').run(a.sealed); db.close();
    const whole = attempt(() => second.history());
    console.log('the registry itself, checkpoint untouched:', whole);
    return moved === 'OFF' && /checkpoint mismatch/.test(whole);
  } finally { box.clear(); second.close(); }
});
