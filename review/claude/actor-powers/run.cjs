// Runs every numbered script in this folder. Also holds their shared helpers.
// Synthetic data only. Disposable files. Nothing here changes a rule.
'use strict';
const {readdirSync} = require('node:fs');
const {spawnSync} = require('node:child_process');
const {join} = require('node:path');
const {generateKeyPairSync} = require('node:crypto');
const {fixture, START, checkpoint} = require('../../../tests/support/fixtures.cjs');
const {DAY, STEP, keyId, signAs} = require('../../../reference/proofs.cjs');
const {decision, fingerprint, GENESIS} = require('../../../reference/tally.cjs');
const {provider, leaseFields} = require('../../../reference/provider.cjs');

function attempt(fn) {
  try { return {ok:true, value:fn()}; }
  catch (error) { return {ok:false, error:String(error.message).split('\n')[0]}; }
}
const show = r => r.ok ? (r.value === undefined ? 'accepted' : typeof r.value === 'object' ? JSON.stringify(r.value) : String(r.value)) : 'refused: ' + r.error;
const count = r => `${r.off} OFF of ${r.cast} choices, ${r.eligible} eligible, largest issuer ${r.largest}`;
const lease = r => `${r.event}, state ${r.state}, covered work ${r.allowed ? 'allowed' : 'stopped'}`;

const extra = id => ({id, role:'holder', ...generateKeyPairSync('ed25519')});
function credentialFor(holder, issuer, now = START, serial = 1, until = now + 90*DAY) {
  const fields = [holder.id, keyId(holder.publicKey), serial, now, until];
  return [fields, signAs(issuer,'credential',fields), signAs(holder,'accept',[issuer.id,...fields]), now];
}
function editFor(holder, revision, action, now = START) {
  const fields = [holder.id, revision, action, now, now+60000];
  return [fields, signAs(holder,'edit',fields), now];
}
function revokeFor(f, i, now, serial = 1) {
  const fields = ['holder'+i, serial];
  return [fields, signAs(f.issuers[i%6],'revoke',fields), now];
}
// The published rows, plus invented rows with correct fingerprints.
function invent(history, rows) {
  const out = history.map(r => ({...r}));
  for (const counts of rows) {
    const last = out.at(-1);
    const row = {day:last ? last.day+1 : 1, ...counts, previous:last ? last.tip : GENESIS};
    row.tip = fingerprint(row);
    out.push(row);
  }
  return out;
}
const OFFDAY = {eligible:100, cast:20, off:20, largest:17};
const ONDAY = {eligible:100, cast:20, off:0, largest:17};
const signal = (f, first, day) => attempt(() => decision(f.records.history(), checkpoint(first), day).signal);

// `body` prints values with say() and returns a list of booleans. SHOWN means
// that every one of them is true, so the described behaviour was observed.
function script(title, body) {
  console.log(title);
  const f = fixture(), open = [];
  const say = (label, value) => console.log('  ' + label + ': ' + value);
  f.gate = (name, anchor, i = 0, witness) => {
    const path = join(f.dir, name + '.sqlite');
    const g = provider(path, f.scope(i), f.authority, anchor, witness ?? f.witness(path));
    open.push(g);
    return g;
  };
  f.keep = x => { open.push(x); return x; };
  try {
    const checks = body(f, say);
    console.log(checks.every(x => x === true) ? 'SHOWN' : 'NOT SHOWN ' + JSON.stringify(checks));
  } finally {
    for (const g of open) try { g.close(); } catch { /* already closed */ }
    f.cleanup();
  }
}
module.exports = {script, attempt, show, count, lease, extra, credentialFor, editFor, revokeFor, invent,
  OFFDAY, ONDAY, signal, START, DAY, STEP, checkpoint, signAs, decision, leaseFields, provider};

if (require.main === module) {
  let bad = 0;
  for (const file of readdirSync(__dirname).filter(n => /^\d\d-.*\.cjs$/.test(n)).sort()) {
    const r = spawnSync(process.execPath, ['--no-warnings', join(__dirname,file)], {encoding:'utf8', timeout:120000});
    const good = r.status === 0 && r.stdout.trimEnd().endsWith('\nSHOWN');
    if (!good) bad++;
    console.log('== ' + file + ' (exit ' + r.status + ')\n' + r.stdout + r.stderr);
  }
  console.log(bad ? bad + ' scripts did not show their behaviour' : 'Every script printed SHOWN');
  process.exitCode = bad ? 1 : 0;
}
