// A proposal that was given up on, then delivered late, stops the reference for good.
//
// Every write prepares one proposal in a one-slot journal and asks the witness
// to accept it. The witness is the separate store that accepts one new version
// at a time. If no reply comes, the next write prepares a new proposal in the
// same slot. If the first request then reaches the witness before the second,
// the witness holds a version whose contents are stored nowhere. Every later
// read and write is refused with "witness mismatch", also after a restart.
//
// The witness used by the repository's tests is called in-process and answers
// at once, so this order cannot happen there. It can on any transport that may
// deliver a request after the sender gave up on it. This script models such a
// transport with a wrapper around the exchange function.
//
// Holder edits are not affected: recovery keeps their journal entry until the
// witness has decided. Provider checks, daily cutoffs, enrollments and
// renewals are.
//
//   node review/claude/adapter/repro-late-proposal.cjs [tree]              exit 0 while all three cases stop
//   node review/claude/adapter/repro-late-proposal.cjs --contract [tree]   exit 0 once none of them does
//
// The contract, for a fix: the step during which the late request arrives may
// be refused once. After it, nothing is refused with a witness mismatch, and
// every step that works when the first request is lost for good also works
// here and gives the same result.
// Synthetic data only. No rule or reference code changes.
'use strict';
const {join} = require('node:path');
const args = process.argv.slice(2);
const contract = args.includes('--contract');
const root = args.find(arg => arg !== '--contract') ?? join(__dirname, '../../..');
const {DAY, STEP} = require(join(root, 'reference/proofs.cjs'));
const {fixture, START, checkpoint} = require(join(root, 'tests/support/fixtures.cjs'));
const {provider} = require(join(root, 'reference/provider.cjs'));
const {registry} = require(join(root, 'reference/registry.cjs'));

const attempt = fn => {
  try { return {ok:true, value:fn()}; }
  catch (error) { return {ok:false, error:String(error.message).split('\n')[0]}; }
};
const brief = value => Array.isArray(value) ? value.length + ' daily records' :
  value && typeof value === 'object' ? JSON.stringify(Object.fromEntries(Object.entries(value).filter(([k]) => !['previous', 'tip'].includes(k)))) :
  JSON.stringify(value ?? null);
const print = (label, result) => console.log('    ' + label.padEnd(50) + (result.ok ? 'ok   ' + brief(result.value) : 'REFUSED   ' + result.error));
const stuck = result => !result.ok && /witness mismatch/.test(result.error);

// A transport that can keep one request back and deliver it just before the next one.
function transport(cfg) {
  let mode = 'direct', kept = null;
  return {
    hold() { mode = 'hold'; },
    deliverLate() { mode = 'late'; },
    forget() { kept = null; mode = 'direct'; },
    config: {...cfg, exchange(request) {
      if (request.next !== null && mode === 'hold') { kept = request; mode = 'direct'; throw new Error('no reply from the witness'); }
      if (request.next !== null && mode === 'late' && kept) { mode = 'direct'; cfg.exchange(kept); kept = null; }
      return cfg.exchange(request);
    }}
  };
}

// Provider: a lease is live. Check A gets no reply. Check B follows a second later.
function providerCase(late) {
  const f = fixture();
  try {
    f.populate();
    const anchor = checkpoint(f.records.closeDay(START + DAY));
    const now = START + 2 * DAY;
    f.records.closeDay(now);
    const path = join(f.dir, 'provider-late.state');
    const net = transport(f.witness(path));
    let gate = provider(path, f.scope(), f.authority, anchor, net.config);
    const steps = [];
    steps.push(['lease issued with valid evidence', attempt(() => gate.check(now, f.packet(0, now)))]);
    net.hold();
    steps.push(['check A, no reply from the witness', attempt(() => gate.check(now + 1000))]);
    if (late) net.deliverLate(); else net.forget();
    steps.push([late ? 'check B, A reaches the witness first' : 'check B, A never arrives', attempt(() => gate.check(now + 2000))]);
    steps.push(['check C', attempt(() => gate.check(now + 3000))]);
    steps.push(['renewal with fresh evidence, six hours on', attempt(() => gate.check(now + STEP, f.packet(0, now + STEP)))]);
    gate.close();
    gate = provider(path, f.scope(), f.authority, undefined, f.witness(path));
    steps.push(['after a restart, renewal with fresh evidence', attempt(() => gate.check(now + STEP + 1000, f.packet(0, now + STEP + 1000)))]);
    gate.close();
    return steps;
  } finally { f.cleanup(); }
}

// Registry: the daily cutoff gets no reply and is tried again a second later.
function registryCase(late) {
  const f = fixture();
  try {
    f.populate();
    f.records.closeDay(START + DAY);
    const cutoff = START + 2 * DAY;
    const net = transport(f.witness(f.file));
    let records = registry(f.file, f.authority, f.secret, undefined, net.config);
    const steps = [];
    net.hold();
    steps.push(['cutoff for day 2, no reply from the witness', attempt(() => records.closeDay(cutoff))]);
    if (late) net.deliverLate(); else net.forget();
    steps.push([late ? 'cutoff again, the first reaches the witness first' : 'cutoff again, the first never arrives', attempt(() => records.closeDay(cutoff + 1000))]);
    steps.push(['cutoff a third time', attempt(() => records.closeDay(cutoff + 2000))]);
    steps.push(['read the public history', attempt(() => records.history())]);
    steps.push(['holder 3 withdraws', attempt(() => records.edit(...f.edit(3, 1, 'WITHDRAW', cutoff + 3000)))]);
    records.close();
    records = registry(f.file, f.authority, f.secret, undefined, f.witness(f.file));
    steps.push(['after a restart, read the public history', attempt(() => records.history())]);
    steps.push(['after a restart, holder 4 withdraws', attempt(() => records.edit(...f.edit(4, 1, 'WITHDRAW', cutoff + 4000)))]);
    records.close();
    return steps;
  } finally { f.cleanup(); }
}

// Registry: an issuer's renewal gets no reply and is sent again a second later.
function renewalCase(late) {
  const f = fixture();
  try {
    f.populate();
    f.records.closeDay(START + DAY);
    const now = START + DAY + 60000;
    const net = transport(f.witness(f.file));
    let records = registry(f.file, f.authority, f.secret, undefined, net.config);
    const steps = [];
    net.hold();
    steps.push(['issuer renews member 5, no reply from the witness', attempt(() => records.enroll(...f.credential(5, undefined, 2, now)))]);
    if (late) net.deliverLate(); else net.forget();
    steps.push([late ? 'renewal again, the first reaches the witness first' : 'renewal again, the first never arrives',
      attempt(() => records.enroll(...f.credential(5, undefined, 2, now + 1000)))]);
    steps.push(['holder 3 withdraws', attempt(() => records.edit(...f.edit(3, 1, 'WITHDRAW', now + 2000)))]);
    steps.push(['read the public history', attempt(() => records.history())]);
    records.close();
    records = registry(f.file, f.authority, f.secret, undefined, f.witness(f.file));
    steps.push(['after a restart, holder 4 withdraws', attempt(() => records.edit(...f.edit(4, 1, 'WITHDRAW', now + 3000)))]);
    steps.push(['after a restart, cutoff for day 2', attempt(() => records.closeDay(START + 2 * DAY))]);
    records.close();
    return steps;
  } finally { f.cleanup(); }
}

// Compare results without the event label and the lease clock, which differ by design.
const plain = value => JSON.stringify(value, (key, v) => key === 'event' ? undefined : v);
function meetsContract(control, late) {
  // The late request arrives during the step that says so. Judge the steps after it.
  const arrives = late.findIndex(([label]) => label.includes('reaches the witness first'));
  for (let i = arrives + 1; i < late.length; i++) {
    const [label, after] = late[i], [, same] = control[i];
    if (stuck(after)) return 'refused with a witness mismatch: ' + label;
    if (same.ok && !after.ok) return 'works in the control, refused here: ' + label;
    if (same.ok && after.ok && plain(same.value) !== plain(after.value)) return 'different result: ' + label;
  }
  return null;
}

let reproduced = true, met = true;
for (const [name, run] of [['Provider check', providerCase], ['Registry cutoff', registryCase], ['Registry renewal', renewalCase]]) {
  console.log(name);
  const control = run(false), late = run(true);
  console.log('  Control: the first request is lost for good');
  for (const [label, result] of control) print(label, result);
  console.log('  The first request is delivered late');
  for (const [label, result] of late) print(label, result);
  // After the late delivery every step must be refused with a witness mismatch.
  // In the control none is, and the work goes on. (The third cutoff is refused
  // there for the ordinary reason that the day is already closed.)
  const after = late.slice(2), same = control.slice(2);
  const here = after.every(([, result]) => stuck(result)) && same.every(([, result]) => !stuck(result)) &&
    same.filter(([, result]) => result.ok).length >= same.length - 1;
  console.log('  ' + name + ': ' + (here ? 'stopped for good after the late delivery, fine in the control' : 'did not stop'));
  reproduced &&= here;
  const broken = meetsContract(control, late);
  console.log('  ' + name + ': contract ' + (broken ? 'NOT MET, ' + broken : 'met'));
  met &&= !broken;
}
if (contract) {
  console.log(met ? 'CONTRACT MET in all three cases' : 'CONTRACT NOT MET in at least one case');
  process.exitCode = met ? 0 : 1;
} else {
  console.log(reproduced ? 'REPRODUCED in all three cases' : 'NOT REPRODUCED in at least one case');
  process.exitCode = reproduced ? 0 : 1;
}
