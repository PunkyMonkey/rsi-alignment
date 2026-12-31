'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {DatabaseSync} = require('node:sqlite');
const {DAY, signAs, keyId, trust} = require('../reference/proofs.cjs');
const {registry} = require('../reference/registry.cjs');
const {inspect, decision, fingerprint} = require('../reference/tally.cjs');
const {fixture, START, checkpoint} = require('./support/fixtures.cjs');
const {runWorker} = require('./support/run-worker.cjs');

function setup(t) {
  const f = fixture();
  t.after(f.cleanup);
  return f;
}

test('one synthetic entitlement per tag and holder key across issuers', t => {
  const f = setup(t);
  f.records.enroll(...f.credential(0));
  assert.throws(() => f.records.enroll(...f.credential(0, f.issuers[1])), /duplicate/);
  const fields = ['another', keyId(f.holders[0].publicKey), 1, START, START + DAY];
  const issuer = signAs(f.issuers[1], 'credential', fields);
  const holder = signAs({...f.holders[0], id:'another'}, 'accept', [issuer.id, ...fields]);
  assert.throws(() => f.records.enroll(fields, issuer, holder, START), /UNIQUE/);
  assert.equal(f.records.closeDay(START + DAY).eligible, 1);
});

test('issuance requires a trusted issuer and possession of the enrolled key', t => {
  const f = setup(t);
  const [fields, issuer, holder] = f.credential(0);
  const otherKey = signAs({...f.holders[1], id:fields[0]}, 'accept', [issuer.id, ...fields]);
  assert.throws(() => f.records.enroll(fields, issuer, otherKey, START), /signature/);
  assert.throws(() => f.records.enroll(fields, signAs(f.auditors[0], 'credential', fields), holder, START), /role/);
  assert.throws(() => f.records.enroll(...f.credential(0, undefined, 1, START, START+91*DAY)), /credential/);
  assert.equal(f.records.closeDay(START+DAY).eligible, 0);
});

test('renewal keeps the enrolled holder key and the existing choice', t => {
  const f = setup(t);
  f.records.enroll(...f.credential(0));
  f.records.edit(...f.edit(0, 0, 'OFF'));
  const renew = i => f.records.enroll(...f.credential(i, f.issuers[0], 2, START+1));
  // Same tag, issuer and renewal dates. Only the holder key differs.
  f.holders[1].id = f.holders[0].id;
  assert.throws(() => renew(1), /invalid renewal/);
  assert.equal(renew(0), 2);
  assert.equal(f.records.closeDay(START+DAY).off, 1);
});

test('edits require the enrolled issuer to remain active', t => {
  const f = setup(t);
  for (const i of [0, 1]) f.records.enroll(...f.credential(i));
  assert.equal(f.records.edit(...f.edit(0, 0, 'ON')), 1);
  f.authority.revoke(f.issuers[0].id);
  assert.throws(() => f.records.edit(...f.edit(0, 1, 'OFF')), /untrusted role/);
  assert.equal(f.records.edit(...f.edit(1, 0, 'OFF')), 1);
});

test('a signed action cannot be altered, transferred or accepted outside its time window', t => {
  const f = setup(t);
  f.records.enroll(...f.credential(0));
  const [fields, proof] = f.edit(0, 0, 'ON');
  assert.throws(() => f.records.edit([...fields.slice(0,2),'OFF',...fields.slice(3)], proof, START), /signature/);
  assert.throws(() => f.records.edit(fields, signAs(f.holders[0], 'accept', fields), START), /signature/);
  assert.throws(() => f.records.edit(fields, signAs(f.holders[1], 'edit', fields), START), /action/);
  assert.throws(() => f.records.edit(fields, proof, START + 60000), /window/);
  assert.equal(f.records.closeDay(START+DAY).cast, 0);
});

test('two writers race for one revision, one succeeds and retries do not restore consent', async t => {
  const f = setup(t);
  f.records.enroll(...f.credential(0));
  const requests = ['ON','OFF'].map(action => f.edit(0, 0, action));
  const results = await Promise.all(requests.map(request =>
    runWorker(f.roster, {kind:'edit', path:f.file, witness:f.witnessConfig(f.file),
      secret:f.secret.toString('base64'), request})));
  assert.equal(results.filter(r => r.revision === 1).length, 1);
  assert.equal(results.filter(r => r.conflict).length, 1);
  assert.equal(f.records.edit(...requests[results.findIndex(r => r.revision === 1)]), 1);
  const withdrawal = f.edit(0, 1, 'WITHDRAW');
  assert.equal(f.records.edit(...withdrawal), 2);
  const recovered = registry(f.file, trust(f.roster, f.witnessConfig(f.file)), f.secret, undefined, f.witness(f.file));
  try {
    assert.equal(recovered.edit(...withdrawal), 2);
    for (const request of requests) assert.throws(() => recovered.edit(...request), /stale/);
    assert.equal(recovered.closeDay(START+DAY).cast, 0);
  } finally { recovered.close(); }
});

test('a cutoff orders edits, rejects rollback and freezes previous totals', t => {
  const f = setup(t);
  f.records.enroll(...f.credential(0));
  f.records.edit(...f.edit(0, 0, 'OFF', START+1));
  assert.throws(() => f.records.edit(...f.edit(0, 1, 'ON')), /rollback/);
  const atCutoff = f.edit(0, 1, 'WITHDRAW', START+DAY);
  assert.throws(() => f.records.edit(...atCutoff), /close/);
  assert.equal(f.records.closeDay(START+DAY).off, 1);
  f.records.edit(...atCutoff);
  assert.throws(() => f.records.closeDay(START+DAY), /cutoff/);
  assert.equal(f.records.closeDay(START+2*DAY).off, 0);
  assert.deepEqual(f.records.history().map(r => r.cast), [1,0]);
  const db = new DatabaseSync(f.file);
  try {
    assert.throws(() => db.exec('DELETE FROM totals'), /closed count/);
    assert.throws(() => db.exec('UPDATE totals SET off=0'), /closed count/);
  } finally { db.close(); }
});

test('a lapse clears consent on renewal, early revalidation preserves it', t => {
  const f = setup(t);
  for (const i of [0,1]) {
    f.records.enroll(...f.credential(i, undefined, 1, START, START+DAY+i));
    f.records.edit(...f.edit(i,0,'ON'));
  }
  assert.equal(f.records.closeDay(START+DAY).eligible, 1);
  for (const i of [0,1]) f.records.enroll(...f.credential(i, undefined, 2, START+DAY));
  const second = f.records.closeDay(START+2*DAY);
  assert.equal(second.eligible, 2);
  assert.equal(second.cast, 1);
});

test('revocation is scoped to the issuer and serial, and blocks re-enrollment', t => {
  const f = setup(t);
  f.records.enroll(...f.credential(0));
  f.records.edit(...f.edit(0, 0, 'OFF'));
  const revoke = (i, serial) => {
    const fields = ['holder0',serial];
    f.records.revoke(fields, signAs(f.issuers[i], 'revoke', fields), START);
  };
  assert.throws(() => revoke(1,1), /unknown/);
  assert.throws(() => revoke(0,2), /stale/);
  revoke(0,1);
  assert.throws(() => f.records.edit(...f.edit(0, 2, 'ON')), /inactive/);
  assert.throws(() => f.records.enroll(...f.credential(0)), /duplicate/);
  assert.equal(f.records.closeDay(START+DAY).eligible, 0);
});

test('public history contains aggregates only, detects edits and requires an external anchor', t => {
  const f = setup(t);
  f.populate(12);
  const first = f.records.closeDay(START+DAY);
  const second = f.records.closeDay(START+2*DAY);
  const history = f.records.history();
  const anchor = checkpoint(second);
  assert.equal(inspect(history, anchor), second.tip);
  assert.deepEqual(Object.keys(first).sort(), ['cast','day','eligible','largest','off','previous','tip']);
  for (const rows of [[null,second], [first,null]]) {
    assert.throws(() => inspect(rows, anchor), {code:'ERR_ASSERTION', message:'unexpected aggregate fields'});
  }
  assert.throws(() => inspect([first], anchor), /checkpoint/);
  assert.throws(() => inspect([second,first], anchor), /chain/);
  assert.throws(() => inspect([first,{...second,off:11}],anchor), /chain/);
  const altered = {...second,off:11};
  altered.tip = fingerprint(altered);
  assert.throws(() => inspect([first,altered],anchor), /checkpoint/);
  assert.equal(decision(history, anchor, second.day).signal, 'OFF');
});

test('issuer concentration and untrusted issuers block authorization', t => {
  const f = setup(t);
  f.records.enroll(...f.credential(1));
  const anchor = checkpoint(f.records.closeDay(START+DAY));
  const second = f.records.closeDay(START+2*DAY);
  assert.throws(() => decision(f.records.history(),anchor,second.day), /concentration/);
  f.authority.revoke('issuer1');
  assert.throws(() => f.records.closeDay(START+3*DAY), /role/);
  assert.equal(f.records.history().length, 2);
});

test('private values are sealed at fixed length and opening requires the separate key', t => {
  const f = setup(t);
  for (const i of [0,1,2]) f.records.enroll(...f.credential(i));
  f.records.edit(...f.edit(0,0,'ON'));
  f.records.edit(...f.edit(1,0,'OFF'));
  assert.throws(() => registry(f.file, f.authority, Buffer.alloc(32), undefined, f.witness(f.file)), /wrong registry key/);
  const db = new DatabaseSync(f.file);
  try {
    const members = db.prepare('SELECT * FROM members').all();
    assert.equal(members.length, 3);
    assert(members.every(row => !('choice' in row) && !('lastEdit' in row)));
    assert.deepEqual(members.map(row => row.sealed.byteLength), [93,93,93]);
    assert.notDeepEqual(members[0].sealed, members[1].sealed);
  } finally { db.close(); }
});

test('a copied or damaged encrypted value halts the count and leaves no partial totals', t => {
  const f = setup(t);
  f.records.enroll(...f.credential(0));
  f.records.enroll(...f.credential(1));
  f.records.edit(...f.edit(0,0,'ON'));
  f.records.edit(...f.edit(1,0,'OFF'));
  const db = new DatabaseSync(f.file);
  try {
    const original = db.prepare('SELECT sealed FROM members ORDER BY tag').all();
    const restore = value => db.prepare("UPDATE members SET sealed=? WHERE tag='holder0'").run(value);
    const damaged = Buffer.from(original[0].sealed);
    damaged[12] ^= 1;
    for (const value of [original[1].sealed, damaged, Buffer.alloc(0)]) {
      restore(value);
      assert.throws(() => f.records.closeDay(START+DAY));
      assert.throws(() => f.records.history(), /checkpoint/);
      assert.equal(db.prepare('SELECT COUNT(*) AS n FROM totals').get().n, 0);
    }
    restore(original[0].sealed);
    assert.equal(f.records.closeDay(START+DAY).off, 1);
  } finally { db.close(); }
});
