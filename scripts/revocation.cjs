// Issuer revocation interrupted two seconds before midnight UTC.
// Synthetic members, disposable files, simulated clock. A child process exits
// at the witness boundary, as in the midnight drill. Every interrupted run is
// compared with an uninterrupted control that accepted the same signed requests.
//
// The first version (299306f) was written against 8541a14 before any fix
// existed. tests/revocation-contract.test.cjs lists the expectations and what
// changed after the first cross-run. This file changes no rule. It only calls
// the public registry and provider.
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
  const authority = trust(task.roster.map(r => ({...r, publicKey:createPublicKey(r.publicKey)})), task.witness);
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
const DEADLINE = MIDNIGHT + 18 * HOUR; // The lease renewed at 18:00 the day before.
const REVOKED = 0, WITHDRAWS = 1; // holder0 is revoked by issuer0. holder1 is unrelated.
const attempt = fn => {
  try { return {ok:true, value:fn()}; }
  catch (error) { return {ok:false, error:String(error.message).split('\n')[0], code:error.code, day:error.day}; }
};
const inactive = result => !result.ok && /inactive credential/.test(result.error);
// Only the explicit signal counts. Any other refusal is a failure, not a withheld result.
const withheld = (result, day) => !result.ok && result.code === 'ERR_CUTOFF_WITHHELD' && result.day === day;
const same = (a, b) => { try { assert.deepEqual(a, b); return true; } catch { return false; } };
const counts = row => row.eligible + ' eligible, ' + row.off + ' of ' + row.cast + ' OFF';
const outcome = result => result.ok ? (result.value?.eligible ? counts(result.value) : JSON.stringify(result.value)) :
  'refused: ' + result.error;
const deadline = lease => lease.ok ? lease.value.event + ', ' + (lease.value.allowed ? 'allowed' : 'stopped') +
  ', expires ' + (lease.value.expires - MIDNIGHT) / HOUR + ' h after midnight' : 'refused: ' + lease.error;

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
// the cutoff decides the collective result when holder1 withdraws in time.
//   Cutoff 1   24 eligible, 2 of 4 OFF   does not qualify
//   Cutoff 2   24 eligible, 4 of 6 OFF   first qualifying count
//   Cutoff 3   holder0 revoked and holder1 withdrawn: 23 eligible, 2 of 4 OFF, no pause
//              holder0 still counted:                 24 eligible, 3 of 5 OFF, pause
// mode       accepted | late (controls), request-lost | reply-lost (interruptions)
// recovery   before: another member's withdrawal reaches the registry at 23:59:59
//            read:   only a history read reaches it before midnight
//            after:  nothing touches the registry until 00:00:01
// self       the member being revoked withdraws first, at 23:59:58.5
async function run(mode, {retry = true, recovery = 'before', self = false} = {}) {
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
    assert.equal(lease(D2 + 18 * HOUR).expires, DEADLINE);

    const fields = ['holder' + REVOKED, 1];
    const revocation = [fields, signAs(f.issuers[0], 'revoke', fields)];
    const sent = MIDNIGHT - 2000;
    if (mode === 'accepted') r.revoke(...revocation, sent);
    else if (mode !== 'late') await interrupt(f, [...revocation, sent], mode === 'request-lost' ? 'before' : 'after');

    // Everything below uses the actual simulated time. No step moves a clock back.
    const withdraw = now => r.edit(...f.edit(WITHDRAWS, 1, 'WITHDRAW', now));
    const status = (i, now) => r.withdrawalStatus(...f.status(i, 1, now));
    const early = recovery === 'before';
    const [closeAt, withdrawAt, retryAt] = early ? [0, -1000, 1000] : [1000, 2000, 3000];
    // The control refuses this one, because holder0 is already revoked.
    if (self) note('ownWithdrawal', () => r.edit(...f.edit(REVOKED, 1, 'WITHDRAW', MIDNIGHT - 1500)));
    if (recovery !== 'after') note('closedHistory', () => r.history());
    if (early) note('withdrawal', () => withdraw(MIDNIGHT + withdrawAt));
    note('cutoff', () => r.closeDay(MIDNIGHT + closeAt));
    note('revokedAtCutoff', () => status(REVOKED, MIDNIGHT + closeAt));
    if (recovery === 'after') note('closedHistory', () => r.history());
    if (!early) note('withdrawal', () => withdraw(MIDNIGHT + withdrawAt));
    if (retry && mode !== 'accepted') {
      note('retry', () => r.revoke(...revocation, MIDNIGHT + retryAt));
      note('revokedAfterRetry', () => status(REVOKED, MIDNIGHT + retryAt));
    }
    if (!seen.cutoff.ok) {
      note('lateCutoff', () => r.closeDay(MIDNIGHT + retryAt + 1000));
      note('revokedAtLateCutoff', () => status(REVOKED, MIDNIGHT + retryAt + 1000));
    }
    if (!seen.withdrawal.ok) note('lateWithdrawal', () => withdraw(MIDNIGHT + retryAt + 2000));
    note('lease', () => lease(MIDNIGHT + retryAt + 3000));
    note('leaseAtDeadline', () => lease(DEADLINE));
    note('next', () => r.closeDay(D4));
    note('receipt', () => status(WITHDRAWS, D4));
    note('revoked', () => status(REVOKED, D4));
    note('history', () => r.history());
    const rows = seen.history.ok ? seen.history.value : null;
    note('chain', () => { assert(rows, 'history unavailable'); return inspect(rows, checkpoint(first)); });
    note('signal', () => { assert(rows, 'history unavailable'); return decision(rows, checkpoint(first), D4 / DAY).signal; });
    const published = ['cutoff','lateCutoff','next'].filter(k => seen[k]?.ok).map(k => seen[k].value);
    return {mode, retry, recovery, self, seen, closed:[first, second], published};
  } finally {
    try { gate?.close(); } finally { f.cleanup(); }
  }
}

// The contract. `accepted` is the uninterrupted control with the same
// schedule, in which the registry accepted the revocation before midnight.
// Items marked open wait for a human decision and never fail the drill.
function contract(accepted, actual) {
  const {seen, closed, published, recovery} = actual;
  const control = accepted.seen.history.value;
  const cutoffDay = MIDNIGHT / DAY;
  const cutoffRow = seen.cutoff.ok ? seen.cutoff.value : seen.lateCutoff?.ok ? seen.lateCutoff.value : null;
  const leaseOk = seen.lease.ok && seen.leaseAtDeadline.ok;
  // Each attempt to close a day publishes the control record with holder0
  // already revoked, or reports the explicit signal for exactly that day.
  const attempts = [['cutoff', cutoffDay, 2, 'revokedAtCutoff'], ['lateCutoff', cutoffDay, 2, 'revokedAtLateCutoff'],
    ['next', cutoffDay + 1, 3, 'revoked']].filter(([name]) => seen[name]);
  const explicit = ([name, day, index, revoked]) => withheld(seen[name], day) ||
    (seen[name].ok && same(seen[name].value, control[index]) && inactive(seen[revoked]));
  const items = [
    ['closed history readable',
      'Counts closed before the interruption stay readable and unchanged.',
      seen.closedHistory.ok && same(seen.closedHistory.value.slice(0, 2), closed),
      seen.closedHistory.ok ? seen.closedHistory.value.map(counts).join(' | ') : outcome(seen.closedHistory)],
    ['unrelated withdrawal',
      'Another member\'s signed withdrawal is accepted at ' + (recovery === 'before' ? '23:59:59' : '00:00:02') + '.',
      seen.withdrawal.ok && seen.withdrawal.value === 2, outcome(seen.withdrawal)],
    ['no guessed count',
      'Every attempt to close a day reports ERR_CUTOFF_WITHHELD for that day, or publishes the control count with holder0 already revoked.',
      attempts.every(explicit), attempts.map(([name]) => outcome(seen[name])).join(' | ')],
    ['withdrawal receipt',
      'The unrelated member\'s status check reports accepted.',
      seen.withdrawal.ok && seen.receipt.ok && seen.receipt.value === 'accepted', outcome(seen.receipt)],
    // The control refuses the same request because holder0 is already revoked there.
    ...(actual.self ? [['own withdrawal',
      'The affected member\'s withdrawal is accepted as revision 2, or refused because the revocation is already complete.',
      (seen.ownWithdrawal.ok && seen.ownWithdrawal.value === 2) || inactive(seen.ownWithdrawal),
      outcome(seen.ownWithdrawal)],
    // A refusal alone does not show that the revocation finished, and an
    // acceptance alone does not show that the withdrawal was stored.
    ['own withdrawal matches status',
      'At the cutoff holder0\'s status agrees with that response: revoked after a refusal, withdrawn or revoked after an acceptance.',
      seen.ownWithdrawal.ok ? (seen.revokedAtCutoff.ok && seen.revokedAtCutoff.value === 'accepted') || inactive(seen.revokedAtCutoff) :
        inactive(seen.ownWithdrawal) && inactive(seen.revokedAtCutoff),
      'response ' + outcome(seen.ownWithdrawal) + ', status at the cutoff ' + outcome(seen.revokedAtCutoff)]] : []),
    ['no uncertain choice counted',
      'Every count published from this cutoff on matches the control. None includes holder0.',
      published.every(row => same(row, control[row.day - closed[0].day])) && (!published.length || inactive(seen.revoked)),
      published.map(counts).join(' | ') || 'nothing published'],
    ['history unchanged',
      'The public history is the closed counts plus complete control counts. No partial or altered record.',
      seen.history.ok && seen.chain.ok && seen.history.value.length >= 2 &&
        same(seen.history.value, control.slice(0, seen.history.value.length)),
      !seen.history.ok ? outcome(seen.history) : !seen.chain.ok ? outcome(seen.chain) : seen.history.value.map(counts).join(' | ')],
    ['no extra lease time',
      'A lease never outlasts the control. Without a published midnight count it keeps its original deadline and stops there.',
      leaseOk && seen.lease.value.expires <= accepted.seen.lease.value.expires &&
        seen.leaseAtDeadline.value.expires <= accepted.seen.leaseAtDeadline.value.expires &&
        (cutoffRow !== null || (seen.lease.value.expires === DEADLINE && seen.leaseAtDeadline.value.expires === DEADLINE &&
          seen.leaseAtDeadline.value.allowed === false)),
      deadline(seen.lease) + ' | at the old deadline: ' + deadline(seen.leaseAtDeadline)]
  ];
  if (actual.retry) {
    // What a test can establish stops here. Whether a count may be published
    // is an eligibility decision for human reviewers in these two situations.
    const open = actual.mode !== 'request-lost' ? false :
      actual.self ? 'does the original signed request still establish eligibility after the affected member withdraws' :
      recovery !== 'before' ? 'what resolves a disputed cutoff when no timed write arrived before midnight' : false;
    items.push(
      ['retry with the actual time',
        'The same signed revocation, retried after midnight, leaves holder0 revoked. No earlier clock is needed.',
        inactive(seen.revokedAfterRetry), seen.retry.ok ? outcome(seen.revokedAfterRetry) : outcome(seen.retry)],
      ['cutoff published',
        'After the retry the midnight count is published and equals the control.',
        cutoffRow !== null && same(cutoffRow, control[2]),
        cutoffRow ? counts(cutoffRow) : outcome(seen.lateCutoff ?? seen.cutoff), open],
      ['same history as the control',
        'All four daily records, links and fingerprints equal the uninterrupted run.',
        seen.history.ok && seen.chain.ok && same(seen.history.value, control),
        !seen.history.ok ? outcome(seen.history) : seen.history.value.map(counts).join(' | '), open],
      ['same decision and lease',
        'The collective result and the provider deadline equal the control.',
        seen.signal.ok && seen.signal.value === accepted.seen.signal.value && same(seen.lease, accepted.seen.lease) &&
          same(seen.leaseAtDeadline, accepted.seen.leaseAtDeadline),
        'result ' + (seen.signal.ok ? seen.signal.value : 'unavailable') + ', lease ' + deadline(seen.lease) +
          ' (control ' + accepted.seen.signal.value + ', ' + deadline(accepted.seen.lease) + ')', open]);
  }
  return items.map(([name, expected, pass, observed, open = false]) => ({name, expected, pass, observed, open}));
  // open is false, or the question a human has to answer.
}

const cases = [
  ['REPLY LOST   Witness accepted, process exited before the local commit', 'reply-lost', {}],
  ['REPLY LOST   Same, and nothing touches the registry until 00:00:01', 'reply-lost', {recovery:'after'}],
  ['REQUEST LOST   Process exited before the witness, another member withdraws 23:59:59, retry 00:00:01', 'request-lost', {}],
  ['REQUEST LOST   Same, but the member being revoked withdraws first at 23:59:58.5', 'request-lost', {self:true}],
  ['REQUEST LOST   Only a history read reaches the registry before midnight, retry 00:00:03', 'request-lost', {recovery:'read'}],
  ['REQUEST LOST   Nothing touches the registry until 00:00:01, retry 00:00:03', 'request-lost', {recovery:'after'}],
  ['NO RETRY   Another member withdraws 23:59:59, issuer stays silent for a day', 'request-lost', {retry:false}],
  ['NO RETRY   Nothing touches the registry until 00:00:01, issuer stays silent for a day', 'request-lost', {recovery:'after', retry:false}]
];
// The uninterrupted control with the same schedule. A read changes nothing.
const controlFor = ({recovery = 'before', self = false} = {}) =>
  ({recovery:recovery === 'read' ? 'after' : recovery, self});

async function revocation(log = console.log) {
  log('REVOCATION DRILL   24 synthetic members, simulated UTC clock, process exits');
  const controls = new Map();
  const control = async options => {
    const key = JSON.stringify(controlFor(options));
    if (!controls.has(key)) controls.set(key, await run('accepted', controlFor(options)));
    return controls.get(key);
  };
  const late = await run('late');
  const summary = c => counts(c.seen.history.value[2]) + '   Result ' + c.seen.signal.value;
  assert.equal(summary(await control({})), '23 eligible, 2 of 4 OFF   Result ON');
  assert.equal(summary(await control({self:true})), '23 eligible, 2 of 4 OFF   Result ON');
  assert.equal(summary(await control({recovery:'after'})), '23 eligible, 3 of 5 OFF   Result OFF');
  assert.equal(summary(late), '24 eligible, 3 of 5 OFF   Result OFF');
  log('CONTROL   Revoked 23:59:58, other member withdraws 23:59:59   ' + summary(await control({})));
  log('CONTROL   Revoked 23:59:58, other member withdraws 00:00:02   ' + summary(await control({recovery:'after'})));
  log('CONTROL   Revocation first sent 00:00:01                      ' + summary(late));
  let failed = 0, undecided = 0;
  for (const [label, mode, options] of cases) {
    log(label);
    const actual = await run(mode, options);
    for (const item of contract(await control(options), actual)) {
      const mark = item.pass ? 'PASS' : item.open ? 'OPEN' : 'FAIL';
      if (mark === 'FAIL') failed++;
      if (mark === 'OPEN') undecided++;
      log('  ' + mark + '   ' + item.name + '   ' + item.expected);
      if (!item.pass) log('         Observed   ' + item.observed);
      if (mark === 'OPEN') log('         Decision   ' + item.open);
    }
    const {retry:again, lateCutoff} = actual.seen;
    if (again && !again.ok && lateCutoff && !lateCutoff.ok && !withheld(lateCutoff, MIDNIGHT / DAY) && !inactive(actual.seen.revoked)) {
      log('  STUCK   At the actual time the cutoff refuses (' + lateCutoff.error + ')');
      log('          and the retry refuses (' + again.error + ')');
    }
  }
  if (undecided) log('OPEN   ' + undecided + ' expectations wait for a human decision on eligibility at a disputed cutoff');
  log(failed ? 'FAIL   ' + failed + ' expectations unmet   Global activation LOCKED' :
    'PASS   No expectation failed   Human review pending   Global activation LOCKED');
  return failed;
}

if (require.main === module) revocation().then(failed => {
  process.exitCode = failed ? 1 : 0;
}).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
module.exports = {revocation, run, contract, cases, controlFor};
