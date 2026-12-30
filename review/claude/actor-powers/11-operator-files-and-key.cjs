// The operator has the registry files, the storage key and the witness channel.
'use strict';
const {DatabaseSync} = require('node:sqlite');
const {createHash} = require('node:crypto');
const {rmSync} = require('node:fs');
const {script, attempt, show, count, lease, checkpoint, START, DAY, STEP, signal, invent, OFFDAY, extra} = require('./run.cjs');
const {privateState} = require('../../../reference/private-state.cjs');
const {connect} = require('../../../reference/witness.cjs');
const {version} = require('../../../reference/redo.cjs');
const {registry} = require('../../../reference/registry.cjs');
// Copied from the query list in reference/registry.cjs.
const queries = ['SELECT * FROM clock ORDER BY id',
  'SELECT tag, holder, issuer, serial, validUntil, revoked, revision, hex(sealed) AS value FROM members ORDER BY tag',
  'SELECT * FROM totals ORDER BY day',
  'SELECT target,base,generation,state,hex(patch) AS bytes,scope,intent,openedDay,resolvedDay FROM held_edits ORDER BY target'];
// Change the file, recompute the checkpoint and have the witness accept it.
function tamper(f, action) {
  const db = new DatabaseSync(f.file), pin = new DatabaseSync(f.file + '.checkpoint.sqlite');
  try {
    action(db);
    const hash = createHash('sha256');
    for (const sql of queries) { hash.update(sql+'\n'); for (const row of db.prepare(sql).iterate()) hash.update(JSON.stringify(row)+'\n'); }
    const a = pin.prepare('SELECT * FROM anchor').get();
    const next = version(a.stream,a.publicKey,a.generation+1,hash.digest('hex'),a.evidence);
    connect(f.witness(f.file))({generation:a.generation,tip:a.tip}, next.tip);
    pin.prepare('UPDATE anchor SET generation=?,tip=?').run(next.generation,next.tip);
  } finally { db.close(); pin.close(); }
}
const setChoice = (f, i, choice) => tamper(f, db => {
  const box = privateState(f.secret), row = db.prepare('SELECT * FROM members WHERE tag=?').get('holder'+i);
  db.prepare('UPDATE members SET sealed=? WHERE tag=?').run(box.seal(row,choice,box.open(row).lastEdit),row.tag);
});
script('11a The operator reads a choice', (f, say) => {
  f.populate(11);
  const db = new DatabaseSync(f.file), box = privateState(f.secret);
  const got = [0,12,50].map(i => box.open(db.prepare('SELECT * FROM members WHERE tag=?').get('holder'+i)).choice); db.close();
  say('holders 0, 12 and 50 opened with the storage key', got.join(', '));
  return [got[0] === 'OFF' && got[1] === 'ON' && got[2] === null];
});
for (const [off, i, to, before, want] of [[11,11,'OFF','ON','OFF'],[12,0,null,'OFF','ON']])
  script(`11b The operator rewrites holder${i} to ${to ?? 'no choice'}, true choices ${off} OFF and ${20-off} ON`, (f, say) => {
    f.populate(off); setChoice(f,i,to);
    const first = f.records.closeDay(START+DAY), t = START+2*DAY, second = f.records.closeDay(t), s = signal(f,first,second.day);
    say('without the change the result is', before + ' (see script 04)'); say('published', count(second)); say('result', show(s));
    const r = f.gate('g', checkpoint(first)).check(t, f.packet(0,t)); say('provider', lease(r));
    return [s.value === want, r.state === (want === 'OFF' ? 'off' : 'issued')];
  });
script('11c The operator rewrites a count that was already published', (f, say) => {
  f.populate(11);
  const first = f.records.closeDay(START+DAY), t = START+2*DAY; f.records.closeDay(t);
  const g = f.gate('g', checkpoint(first)); g.check(t, f.packet(0,t));
  tamper(f, db => {
    const {fingerprint} = require('../../../reference/tally.cjs');
    const rows = db.prepare('SELECT * FROM totals ORDER BY day').all().map(r => ({...r,...OFFDAY}));
    rows[0].tip = fingerprint(rows[0]); rows[1].previous = rows[0].tip; rows[1].tip = fingerprint(rows[1]);
    db.exec('DROP TRIGGER fixed_update; DROP TRIGGER fixed_delete');
    for (const r of rows) db.prepare('UPDATE totals SET eligible=?,cast=?,off=?,largest=?,previous=?,tip=? WHERE day=?').run(r.eligible,r.cast,r.off,r.largest,r.previous,r.tip,r.day);
    db.prepare('UPDATE clock SET tip=?').run(rows[1].tip);
  });
  const now = f.records.history(); say('registry now publishes', now.map(count).join(' | '));
  const u = t+STEP, p = f.packet(0,u);
  const pinned = g.check(u,p), fresh = f.gate('n', checkpoint(now[0])).check(u,p);
  say('provider that pinned the true record', lease(pinned)); say('provider set up with the rewritten checkpoint', lease(fresh));
  return [now[1].off === 20, pinned.event === 'withheld' && pinned.state === 'issued', fresh.state === 'off'];
});
script('11d The operator deletes the checkpoint file', (f, say) => {
  f.populate(11); f.records.closeDay(START+DAY);
  rmSync(f.file + '.checkpoint.sqlite');
  const r = attempt(() => registry(f.file,f.authority,f.secret,undefined,f.witness(f.file)));
  const again = attempt(() => registry(f.file+'.new',f.authority,f.secret,START+DAY,f.witness(f.file)));
  say('registry reopened', show(r)); say('new registry on the same witness stream', show(again));
  return [!r.ok, !again.ok];
});
