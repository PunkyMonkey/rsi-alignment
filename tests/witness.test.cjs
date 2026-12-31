'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {join} = require('node:path');
const {existsSync, renameSync, readFileSync} = require('node:fs');
const {fixture, START, checkpoint} = require('./support/fixtures.cjs');
const {registry} = require('../reference/registry.cjs');
const {provider} = require('../reference/provider.cjs');
const {connect, provision} = require('../reference/witness.cjs');
const {DAY, STEP, digest, trust} = require('../reference/proofs.cjs');
const {runWorker} = require('./support/run-worker.cjs');
const {recovery} = require('../scripts/recovery.cjs');

function setup(t) {
  const f = fixture();
  t.after(f.cleanup);
  return f;
}

test('paired backup restores cannot reinstate a choice or expired lease with a current witness', () => {
  recovery(() => {});
});

test('a witness cannot be omitted, substituted, silently recreated or reset', t => {
  const f = setup(t);
  assert.throws(() => registry(f.file,f.authority,f.secret), /witness required/);
  assert.throws(() => provider('unused',f.scope(),f.authority), /witness required/);
  const original = f.witness(f.file);
  const {file} = f.witnessConfig(f.file);
  assert.throws(() => provision(file), /EEXIST/);
  const otherKey = provision(join(f.dir,'other-key.sqlite'));
  for (const patch of [{stream:digest('other')}, {publicKey:otherKey}]) {
    assert.throws(() => registry(f.file, trust(f.roster, f.witnessConfig(f.file)), f.secret, undefined,
      {...original,...patch}), /revocations unloaded/);
  }
  const replacement = join(f.dir,'replacement.sqlite');
  assert.throws(() => registry(replacement,f.authority,f.secret,START,original), /already initialized/);
  renameSync(file, file + '.unavailable');
  assert.throws(() => f.records.history(), /ENOENT/);
  assert.equal(existsSync(file), false);
  renameSync(file + '.unavailable', file);
  assert.deepEqual(f.records.history(), []);
});

test('a substituted witness is refused when the stored pair is checked', t => {
  const f = setup(t);
  const original = f.witness(f.file);
  const otherKey = provision(join(f.dir, 'binding-key.sqlite'));
  f.records.close();
  for (const patch of [{stream: digest('other')}, {publicKey: otherKey}]) {
    const substituted = {...original, ...patch};
    const authority = trust(f.roster, substituted);
    const opened = registry(f.file, authority, f.secret, undefined, substituted);
    try {
      assert.throws(() => opened.history(), /wrong witness binding/);
    } finally { opened.close(); }
  }
});

test('a captured response cannot confirm another read, action or state stream', t => {
  const f = setup(t);
  const cfg = f.witness('one');
  let captured;
  const capture = connect({...cfg, exchange: request => {
    captured = cfg.exchange(request);
    assert.deepEqual(Object.keys(request).sort(), ['generation','next','nonce','publicKey','stream','tip']);
    return captured;
  }});
  const tip = digest('a');
  capture(null,tip);
  const cursor = {generation:1,tip};
  capture(cursor,null);
  const replay = connect({...cfg, exchange:() => captured});
  assert.throws(() => replay(cursor,null), /signature/);
  assert.throws(() => replay(cursor,digest('b')), /signature/);
  const other = connect({...cfg, stream:digest('other'), exchange:() => captured});
  assert.throws(() => other(cursor,null), /signature/);
  assert.throws(() => connect({...cfg,exchange:() => null})(cursor,null), /missing witness/);
});

test('only one successor is accepted after two clients observe the same state', t => {
  const f = setup(t);
  const a = connect(f.witness('shared'));
  const b = connect(f.witness('shared'));
  const tip = digest('first');
  const cursor = {generation:1,tip};
  a(null,tip);
  a(cursor,null);
  b(cursor,null);
  // Even if the bytes are unchanged, advancing the generation fences out B.
  a(cursor,tip);
  assert.throws(() => b(cursor,digest('competing')), /witness mismatch/);
  b({generation:2,tip}, null);
});

test('interruption before the witness writes allows retry without partial consent', t => {
  const f = setup(t);
  f.records.enroll(...f.credential(0));
  const cfg = f.witness(f.file);
  const r = registry(f.file,trust(f.roster, f.witnessConfig(f.file)),f.secret,undefined,{...cfg, exchange: request => {
    if (request.next !== null) throw new Error('offline');
    return cfg.exchange(request);
  }});
  const edit = f.edit(0,0,'OFF');
  try { assert.throws(() => r.edit(...edit), /offline/); }
  finally { r.close(); }
  assert.equal(f.records.edit(...edit), 1);
  assert.equal(f.records.closeDay(START+DAY).off, 1);
});

test('a lost reply recovers the witnessed withdrawal once and rejects the older choice', t => {
  const f = setup(t);
  f.records.enroll(...f.credential(0));
  f.records.edit(...f.edit(0,0,'OFF'));
  const cfg = f.witness(f.file);
  const r = registry(f.file,trust(f.roster, f.witnessConfig(f.file)),f.secret,undefined,{...cfg, exchange: request => {
    const response = cfg.exchange(request);
    if (request.next !== null) throw new Error('lost reply');
    return response;
  }});
  try { assert.throws(() => r.edit(...f.edit(0,1,'WITHDRAW')), /lost reply/); }
  finally { r.close(); }
  assert.deepEqual(f.records.history(), []);
  const reopened = registry(f.file,trust(f.roster, f.witnessConfig(f.file)),f.secret,undefined,cfg);
  try {
    assert.equal(reopened.edit(...f.edit(0,1,'WITHDRAW')), 2);
    assert.throws(() => reopened.edit(...f.edit(0,0,'OFF')), /stale revision/);
    assert.equal(reopened.closeDay(START+DAY).cast, 0);
  } finally { reopened.close(); }
});

test('an editor process dying between commits cannot release the earlier OFF count', async t => {
  const f = setup(t);
  f.records.enroll(...f.credential(0));
  f.records.edit(...f.edit(0,0,'OFF'));
  await assert.rejects(runWorker(f.roster, {
    kind:'edit', path:f.file, secret:f.secret.toString('base64'), witness:f.witnessConfig(f.file),
    request:f.edit(0,1,'WITHDRAW',START+1), interrupt:'afterWitness'
  }), {exitCode:73});
  const recovered = registry(f.file,trust(f.roster, f.witnessConfig(f.file)),f.secret,undefined,f.witness(f.file));
  try {
    const result = recovered.closeDay(START+DAY);
    assert.deepEqual([result.eligible,result.cast,result.off], [1,0,0]);
    assert.deepEqual(recovered.history(), [result]);
  } finally { recovered.close(); }
});

test('a provider dying at expiry cannot reuse its earlier lease after restart', async t => {
  const f = setup(t);
  f.populate();
  const initial = checkpoint(f.records.closeDay(START+DAY));
  const now = START+2*DAY;
  f.records.closeDay(now);
  const path = join(f.dir,'interrupted.sqlite');
  const run = (at, options = {}) => runWorker(f.roster, {
    kind:'check', path, enrollment:f.scope(), witness:f.witnessConfig(path), now:at,
    registry:f.file, registryWitness:f.witnessConfig(f.file), ...options
  });
  const issued = await run(now, {initial, packet:f.packet(0,now)});
  assert.equal(issued.allowed, true);
  assert.equal(issued.expires, now+DAY);
  await assert.rejects(run(issued.expires, {interrupt:'afterWitness'}), {exitCode:73});
  // The restarted client has the old lease and an earlier simulated clock.
  const restart = await run(now+STEP);
  assert.equal(restart.state, 'fault');
  assert.equal(restart.allowed, false);
  assert.equal(restart.expires, issued.expires);
  assert.equal((await run(issued.expires+STEP)).allowed, false);
  assert.equal(readFileSync(path+'.covered','utf8'), now+'\n');
  assert.equal(readFileSync(path+'.protected','utf8'), [now,issued.expires,now+STEP,issued.expires+STEP,''].join('\n'));
});

test('a provider witness outage prevents covered writes while the protected task runs', async t => {
  const f = setup(t);
  f.populate();
  const initial = checkpoint(f.records.closeDay(START+DAY));
  const now = START+2*DAY;
  f.records.closeDay(now);
  const path = join(f.dir,'outage.sqlite');
  const witness = f.witnessConfig(path);
  const run = (at, anchor) => runWorker(f.roster, {
    kind:'check', path, enrollment:f.scope(), witness, now:at, initial:anchor, packet:f.packet(0,at),
    registry:f.file, registryWitness:f.witnessConfig(f.file)
  });
  assert.equal((await run(now,initial)).allowed, true);
  renameSync(witness.file, witness.file+'.away');
  assert.equal(f.records.history().length, 2); // Separate registry witness remains available.
  await assert.rejects(run(now+STEP), /ENOENT/);
  assert.equal(readFileSync(path+'.covered','utf8'), now+'\n');
  assert.equal(readFileSync(path+'.protected','utf8'), now+'\n'+(now+STEP)+'\n');
  renameSync(witness.file+'.away',witness.file);
  assert.equal((await run(now+2*STEP)).expires,now+2*STEP+DAY);
});

test('an invalid witness reply cannot replace a committed client state', t => {
  const f = setup(t);
  const cfg = f.witness(f.file);
  const other = f.witness('independent');
  const r = registry(f.file, trust(f.roster, f.witnessConfig(f.file)), f.secret, undefined, {
    ...cfg, exchange: req => other.exchange(req)
  });
  try {
    assert.throws(() => r.history(), /unexpected witness key/);
    assert.throws(() => r.enroll(...f.credential(0)), /unexpected witness key/);
  } finally { r.close(); }
  assert.equal(f.records.enroll(...f.credential(0)),0);
});

test('a denied witness write leaves no local change and no fabricated success', t => {
  const f = setup(t);
  const cfg = f.witness(f.file);
  const r = registry(f.file, trust(f.roster, f.witnessConfig(f.file)), f.secret, undefined, {
    ...cfg, exchange: req => req.next === null ? cfg.exchange(req) : {id:'witness',signature:'bad'}
  });
  try { assert.throws(() => r.enroll(...f.credential(0)), /signature/); }
  finally { r.close(); }
  assert.equal(f.records.closeDay(START+DAY).eligible,0);
});
