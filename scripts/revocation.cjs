// Issuer revocation interrupted two seconds before midnight UTC.
// Synthetic members, disposable files, simulated clock. A child process exits
// at the witness boundary, as in the midnight drill. Every interrupted run is
// compared with an uninterrupted control that accepted the same signed requests.
//
// The expected outcomes below were written against 8541a14, before any fix
// existed. tests/revocation-contract.test.cjs asserts the same expectations.
// This file changes no rule. It only calls the public registry and provider.
'use strict';
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {createPublicKey} = require('node:crypto');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {DAY, HOUR, signAs, trust} = require('../reference/proofs.cjs');
const {registry} = require('../reference/registry.cjs');
const WORKER = '--exit-at-witness';

// Child process. Stop before the witness sees the proposal (72) or right
// after it accepted it (73). No debug switch is added to the storage code.
if (require.main === module && process.argv[2] === WORKER) {
  const {connection} = require('../tests/support/witness.cjs');
  const task = JSON.parse(readFileSync(0, 'utf8'));
  const authority = trust(task.roster.map(r => ({...r, publicKey:createPublicKey(r.publicKey)})));
  const witness = connection(task.witness);
  const exchange = witness.exchange;
  witness.exchange = request => {
    if (request.next !== null && task.stop === 'before') process.exit(72);
    const proof = exchange(request);
    if (request.next !== null) process.exit(73);
    return proof;
  };
  const db = registry(task.path, authority, Buffer.from(task.secret, 'base64'), undefined, witness);
  db.revoke(...task.request);
  db.close();
  return;
}

const {fixture, START, checkpoint} = require('../tests/support/fixtures.cjs');
const {provider} = require('../reference/provider.cjs');
const {decision, inspect} = require('../reference/tally.cjs');

const D1 = START + DAY, D2 = START + 2 * DAY, MIDNIGHT = START + 3 * DAY, D4 = START + 4 * DAY;
const REVOKED = 0, WITHDRAWS = 1; // holder0 is revoked by issuer0. holder1 is unrelated.
const attempt = fn => {
  try { return {ok:true, value:fn()}; }
  catch (error) { return {ok:false, error:String(error.message).split('\n')[0]}; }
};
const inactive = result => !result.ok && /inactive credential/.test(result.error);
const same = (a, b) => { try { assert.deepEqual(a, b); return true; } catch { return false; } };
const counts = row => row.eligible + ' eligible, ' + row.off + ' of ' + row.cast + ' OFF';
const deadline = lease => lease.ok ? lease.value.event + ', expires ' + (lease.value.expires - MIDNIGHT) / HOUR +
  ' h after midnight' : 'refused: ' + lease.error;

function interrupt(f, request, stop) {
  const roster = f.roster.map(({id, role, publicKey, from, until, human}) =>
    ({id, role, publicKey:publicKey.export({type:'spki', format:'pem'}), from, until, human}));
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [__filename, WORKER], {timeout:15000, stdio:['pipe','ignore','pipe']});
    let errors = '';
    child.stderr.on('data', data => { errors += data; });
    child.on('error', reject);
    child.stdin.on('error', reject);
    child.on('close', code => code === (stop === 'before' ? 72 : 73) ? resolve() :
      reject(new Error('planned interruption did not happen, exit ' + code + ' ' + errors)));
    child.stdin.end(JSON.stringify({path:f.file, secret:f.secret.toString('base64'),
      witness:f.witnessConfig(f.file), roster, request, stop}));
  });
}

// 24 members, four per issuer. Counts are chosen so that holder0's status at
// the cutoff decides the collective result.
//   Cutoff 1   24 eligible, 2 of 4 OFF   does not qualify
//   Cutoff 2   24 eligible, 4 of 6 OFF   first qualifying count
//   Cutoff 3   holder0 revoked and holder1 withdrawn: 23 eligible, 2 of 4 OFF, no pause
//              holder0 still counted:                 24 eligible, 3 of 5 OFF, pause
// mode: accepted | late (controls), request-lost | reply-lost (interruptions).
async function run(mode, retry = true) {
  const f = fixture();
  const seen = {};
  const note = (name, fn) => (seen[name] = attempt(fn));
  let gate;
  try {
    const r = f.records;
    for (let i = 0; i < 24; i++) r.enroll(...f.credential(i));
    for (const [i, action] of [[0,'OFF'],[1,'OFF'],[4,'ON'],[5,'ON']]) r.edit(...f.edit(i, 0, action));
    const first = r.closeDay(D1);
    for (const i of [2,3]) r.edit(...f.edit(i, 0, 'OFF', D1 + 1000));
    const second = r.closeDay(D2);
    assert.deepEqual([first.cast, first.off, second.cast, second.off], [4,2,6,4]);

    // One provider holds a lease issued under the two closed counts.
    const path = join(f.dir, 'lease.sqlite');
    gate = provider(path, f.scope(), f.authority, checkpoint(first), f.witness(path));
    const lease = now => {
      const packet = attempt(() => f.packet(0, now));
      return gate.check(now, packet.ok ? packet.value : undefined);
    };
    assert.equal(lease(D2).expires, D2 + DAY);
    assert.equal(lease(D2 + 18 * HOUR).expires, MIDNIGHT + 18 * HOUR);

    const fields = ['holder' + REVOKED, 1];
    const revocation = [fields, signAs(f.issuers[0], 'revoke', fields)];
    const sent = MIDNIGHT - 2000;
    if (mode === 'accepted') r.revoke(...revocation, sent);
    else if (mode !== 'late') await interrupt(f, [...revocation, sent], mode === 'request-lost' ? 'before' : 'after');

    // Everything below uses the actual simulated time. No step moves a clock back.
    note('closedHistory', () => r.history());
    note('withdrawal', () => r.edit(...f.edit(WITHDRAWS, 1, 'WITHDRAW', MIDNIGHT - 1000)));
    note('cutoff', () => r.closeDay(MIDNIGHT));
    note('revokedAtCutoff', () => r.withdrawalStatus(...f.status(REVOKED, 1, MIDNIGHT)));
    if (retry && mode !== 'accepted') {
      note('retry', () => r.revoke(...revocation, MIDNIGHT + 1000));
      note('revokedAfterRetry', () => r.withdrawalStatus(...f.status(REVOKED, 1, MIDNIGHT + 1000)));
    }
    if (!seen.cutoff.ok) note('lateCutoff', () => r.closeDay(MIDNIGHT + 2000));
    if (!seen.withdrawal.ok) note('lateWithdrawal', () => r.edit(...f.edit(WITHDRAWS, 1, 'WITHDRAW', MIDNIGHT + 3000)));
    note('lease', () => lease(MIDNIGHT + 4000));
    note('next', () => r.closeDay(D4));
    note('withdrawalStatus', () => r.withdrawalStatus(...f.status(WITHDRAWS, 1, D4)));
    note('revoked', () => r.withdrawalStatus(...f.status(REVOKED, 1, D4)));
    note('history', () => r.history());
    const rows = seen.history.ok ? seen.history.value : null;
    note('chain', () => { assert(rows, 'history unavailable'); return inspect(rows, checkpoint(first)); });
    note('signal', () => { assert(rows, 'history unavailable'); return decision(rows, checkpoint(first), D4 / DAY).signal; });
    const published = ['cutoff','lateCutoff','next'].filter(k => seen[k]?.ok).map(k => seen[k].value);
    return {mode, retry, seen, closed:[first, second], published};
  } finally {
    try { gate?.close(); } finally { f.cleanup(); }
  }
}

// The contract. `accepted` is the uninterrupted control in which the registry
// accepted the revocation before midnight. Each item is one expectation.
function contract(accepted, actual) {
  const {seen, closed, published} = actual;
  const control = accepted.seen.history.value;
  const cutoffRow = seen.cutoff.ok ? seen.cutoff.value : seen.lateCutoff?.ok ? seen.lateCutoff.value : null;
  const items = [
    ['closed history readable',
      'Counts closed before the interruption stay readable and unchanged.',
      seen.closedHistory.ok && same(seen.closedHistory.value, closed), seen.closedHistory],
    ['unrelated withdrawal',
      'Another member\'s signed withdrawal at 23:59:59 is accepted.',
      seen.withdrawal.ok && seen.withdrawal.value === 2, seen.withdrawal],
    ['no guessed count',
      'At midnight the count is withheld, or it equals the control and holder0 is already revoked.',
      !seen.cutoff.ok || (same(seen.cutoff.value, control[2]) && inactive(seen.revokedAtCutoff)),
      seen.cutoff.ok ? {ok:true, value:counts(seen.cutoff.value)} : seen.cutoff],
    ['no uncertain choice counted',
      'Every count published from this cutoff on matches the control. None includes holder0.',
      published.every(row => same(row, control[row.day - closed[0].day])) && (!published.length || inactive(seen.revoked)),
      {ok:true, value:published.map(counts).join(' | ') || 'nothing published'}]
  ];
  if (actual.retry) items.push(
    ['retry with the actual time',
      'The same signed revocation at 00:00:01 leaves holder0 revoked. No earlier clock is needed.',
      inactive(seen.revokedAfterRetry), seen.retry.ok ? seen.revokedAfterRetry : seen.retry],
    ['cutoff closes',
      'The midnight count is published by 00:00:02 and equals the control.',
      cutoffRow !== null && same(cutoffRow, control[2]),
      cutoffRow ? {ok:true, value:counts(cutoffRow)} : seen.lateCutoff],
    ['withdrawal retained',
      'The withdrawal reports accepted and holder1 is absent from the next count.',
      seen.withdrawal.ok && seen.withdrawalStatus.ok && seen.withdrawalStatus.value === 'accepted' &&
        seen.next.ok && seen.next.value.cast === 4 && seen.next.value.off === 2,
      seen.withdrawalStatus.ok && seen.next.ok ? {ok:true, value:seen.withdrawalStatus.value + ', next count ' +
        counts(seen.next.value)} : seen.withdrawalStatus.ok ? seen.next : seen.withdrawalStatus],
    ['same history as the control',
      'All four daily records, links and fingerprints equal the uninterrupted run.',
      seen.history.ok && seen.chain.ok && same(seen.history.value, control),
      !seen.history.ok ? seen.history : !seen.chain.ok ? seen.chain : {ok:true, value:seen.history.value.map(counts).join(' | ')}],
    ['same decision and lease',
      'The collective result stays ON and the provider deadline equals the control.',
      seen.signal.ok && seen.signal.value === accepted.seen.signal.value && same(seen.lease, accepted.seen.lease),
      {ok:true, value:'result ' + (seen.signal.ok ? seen.signal.value : 'unavailable') + ', lease ' + deadline(seen.lease) +
        ' (control ' + deadline(accepted.seen.lease) + ')'}]);
  return items.map(([name, expected, pass, observed]) =>
    ({name, expected, pass, observed:observed.ok ? observed.value : 'refused: ' + observed.error}));
}

async function revocation(log = console.log) {
  log('REVOCATION DRILL   24 synthetic members, simulated UTC clock, process exits');
  const accepted = await run('accepted');
  const late = await run('late');
  const rows = accepted.seen.history.value, other = late.seen.history.value;
  assert.deepEqual([rows[2].eligible, rows[2].cast, rows[2].off, accepted.seen.signal.value], [23,4,2,'ON']);
  assert.deepEqual([other[2].eligible, other[2].cast, other[2].off, late.seen.signal.value], [24,5,3,'OFF']);
  log('CONTROL   Revoked before midnight   ' + counts(rows[2]) + '   Result ON');
  log('CONTROL   First sent after midnight   ' + counts(other[2]) + '   Second qualifying count, result OFF');
  let failed = 0;
  for (const [label, mode, retry] of [
    ['REPLY LOST   Witness accepted, process exited before the local commit', 'reply-lost', true],
    ['REQUEST LOST   Process exited before the witness, issuer retries at 00:00:01', 'request-lost', true],
    ['NO RETRY   Process exited before the witness, issuer stays silent for a day', 'request-lost', false]
  ]) {
    log(label);
    const actual = await run(mode, retry);
    for (const item of contract(accepted, actual)) {
      if (!item.pass) failed++;
      log('  ' + (item.pass ? 'PASS' : 'FAIL') + '   ' + item.name + '   ' + item.expected);
      if (!item.pass) log('         Observed   ' + (typeof item.observed === 'string' ? item.observed : JSON.stringify(item.observed)));
    }
    const {retry:again, lateCutoff} = actual.seen;
    if (again && !again.ok && lateCutoff && !lateCutoff.ok && !inactive(actual.seen.revoked)) {
      log('  STUCK   At the actual time the cutoff refuses (' + lateCutoff.error + ')');
      log('          and the retry refuses (' + again.error + ')');
    }
  }
  log(failed ? 'FAIL   ' + failed + ' expectations unmet   Global activation LOCKED' :
    'PASS   Interrupted runs matched the accepted control   Global activation LOCKED');
  return failed;
}

if (require.main === module) revocation().then(failed => {
  process.exitCode = failed ? 1 : 0;
}).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
module.exports = {revocation, run, contract};
