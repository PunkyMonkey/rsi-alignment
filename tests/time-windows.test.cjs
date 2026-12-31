'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {join} = require('node:path');
const {signAs, trust} = require('../reference/proofs.cjs');
const {registry} = require('../reference/registry.cjs');
const {fixture, START} = require('./support/fixtures.cjs');

test('an issuer mandate begins at its stated millisecond', t => {
  const f = fixture();
  t.after(f.cleanup);
  const issuer = f.roster.find(entry => entry.role === 'issuer');
  const path = join(f.dir, 'mandate.sqlite');
  const authority = trust([{...issuer, from: START}], f.witnessConfig(path));
  const records = registry(path, authority, f.secret, START, f.witness(path));
  t.after(() => records.close());
  assert.throws(() => authority.active('issuer', issuer.id, START - 1), /inactive mandate/);
  assert.equal(authority.active('issuer', issuer.id, START), issuer.publicKey);
});

test('an edit window may last 60 seconds but no longer', t => {
  const f = fixture();
  t.after(f.cleanup);
  f.records.enroll(...f.credential(0));
  const holder = f.holders[0];
  function submit(duration) {
    const fields = [holder.id, 0, 'OFF', START, START + duration];
    return f.records.edit(fields, signAs(holder, 'edit', fields), START);
  }
  assert.throws(() => submit(60_001), /edit window/);
  assert.equal(submit(60_000), 1);
});
