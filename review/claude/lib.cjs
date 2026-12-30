// Shared helpers for the independent-review reproductions.
// Synthetic data only. Every script creates disposable temporary files through
// the repository's own test fixture and removes them before it exits.
// Nothing here changes the voting rules, the reference code or the demo.
'use strict';
const major = Number(process.versions.node.split('.')[0]);
if (major < 24) {
  console.error('These reproductions need Node.js 24 (found ' + process.versions.node + ').');
  process.exit(2);
}
const {generateKeyPairSync} = require('node:crypto');
const {fixture, START, checkpoint} = require('../../tests/support/fixtures.cjs');
const {DAY, STEP, HOUR, keyId, signAs} = require('../../reference/proofs.cjs');

// An additional synthetic holder beyond the 100 the fixture creates.
function extraHolder(id) {
  return {id, role:'holder', ...generateKeyPairSync('ed25519')};
}

// Same tuple layout as fixture.credential(), for any holder and issuer.
function credentialFor(holder, issuer, now = START, until = now + 90 * DAY, serial = 1) {
  const fields = [holder.id, keyId(holder.publicKey), serial, now, until];
  return [fields, signAs(issuer, 'credential', fields), signAs(holder, 'accept', [issuer.id, ...fields]), now];
}

function editFor(holder, revision, action, now = START) {
  const fields = [holder.id, revision, action, now, now + 60000];
  return [fields, signAs(holder, 'edit', fields), now];
}

// Run fn and describe what happened without throwing.
function attempt(fn) {
  try { return {ok:true, value:fn()}; }
  catch (error) { return {ok:false, error:String(error.message).split('\n')[0]}; }
}
const show = result => result.ok ? 'ok' : 'refused: ' + result.error;

// One finding per script. `checks` is a list of [label, expected, observed, reproduced].
// Exit 0 when every documented observation still holds, 1 when behaviour changed.
function finish(id, title, checks) {
  console.log(id + '  ' + title);
  let reproduced = true;
  for (const [label, expected, observed, same] of checks) {
    reproduced &&= same;
    console.log('  ' + (same ? 'REPRODUCED' : 'CHANGED   ') + '  ' + label);
    console.log('      intended: ' + expected);
    console.log('      observed: ' + observed);
  }
  console.log(reproduced ? '  => finding still reproduces at this revision' :
    '  => behaviour changed since the review; update review/claude/REVIEW.md');
  process.exitCode = reproduced ? 0 : 1;
}

module.exports = {fixture, START, checkpoint, DAY, STEP, HOUR, keyId, signAs,
  extraHolder, credentialFor, editFor, attempt, show, finish};
