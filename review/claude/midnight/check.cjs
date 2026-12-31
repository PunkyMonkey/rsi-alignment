// Midnight check: a pending withdrawal and a lost reply, against the count and
// the lease expiry. The expectations are in EXPECTED.md, which was committed
// before this script existed.
//
// M is the midnight under test. Two days before M the count is 11 OFF of 20,
// which does not qualify. One member then changes to OFF, so the day before M
// closes with 12 OFF of 20: the first qualifying count. A lease is live.
// Member W holds one of the 12 OFF choices and sends a withdrawal two seconds
// before M. Whether that withdrawal counts decides between a second qualifying
// count (a confirmed pause) and continued renewals. Each interrupted case is compared with a control that received the
// same accepted inputs without an interruption.
//
//   node review/claude/midnight/check.cjs            every case, about two minutes
//   node review/claude/midnight/check.cjs <tree>     registry and reference provider from another checkout
//
// Exit 0 when every expectation holds. Synthetic data only. No rule changes.
'use strict';
const path = require('node:path');
const own = path.join(__dirname, '../../..');
const tree = process.argv[2] ? path.resolve(process.argv[2]) : own;
const from = name => require(path.join(tree, name));
const {fixture, START, checkpoint} = from('tests/support/fixtures.cjs');
const {runWorker} = from('tests/support/run-worker.cjs');
const {registry} = from('reference/registry.cjs');
const {DAY, STEP, trust} = from('reference/proofs.cjs');
const {decision} = from('reference/tally.cjs');
const providers = {reference: from('reference/provider.cjs').provider};
// The independent adapter is compared only beside the code it was written against.
if (tree === own) providers.adapter = require('../adapter/provider.cjs').provider;

const HOUR = 3600000, M = START + 3 * DAY, W = 0, OTHER = 40;
class Lost extends Error {}
const attempt = fn => {
  try { return fn(); }
  catch (error) { return 'refused: ' + (error.code && error.code !== 'ERR_ASSERTION' ? error.code + ' ' : '') + String(error.message).split('\n')[0]; }
};
const lease = (result, at) => typeof result === 'string' ? {at, refused:result} :
  {at, state:result.state, allowed:result.allowed, expires:(result.expires - M) / HOUR, event:result.event};
const at = ms => ms >= 0 ? 'M+' + ms / 1000 + 's' : 'M' + ms / 1000 + 's';

// Two closed days before M: 11 OFF of 20, then 12 OFF of 20. Returns the first record.
function setup(f) {
  const r = f.records;
  f.populate(11);
  const first = r.closeDay(START + DAY);
  r.edit(...f.edit(11, 1, 'OFF', START + DAY + HOUR));
  r.closeDay(START + 2 * DAY);
  return first;
}

// kase: A accepted control, B previous-choice control, C lost reply, D pending.
// variant: 1 cutoff next, 2 status first, 3 another member's write first, 4 late cutoff.
// how: 'message' loses the message inside the process, 'exit' ends a real process.
async function world(kase, variant, how) {
  const f = fixture();
  const seen = {kase, variant, how, lease:{}};
  try {
    const r = f.records;
    const first = setup(f);
    const gates = {};
    for (const [name, open] of Object.entries(providers)) {
      const file = path.join(f.dir, name + '.state');
      gates[name] = open(file, f.scope(), f.authority, checkpoint(first), f.witness(file));
      seen.lease[name] = [];
      // The day before M: a check with evidence in each six-hour slot.
      for (const hour of [0, 6, 12, 18]) gates[name].check(M - DAY + hour * HOUR, f.packet(0, M - DAY + hour * HOUR));
    }
    const observe = (label, time, packet) => {
      for (const name of Object.keys(gates)) seen.lease[name].push(lease(attempt(() => gates[name].check(time, packet?.())), label));
    };

    // W's withdrawal, two seconds before M.
    const request = f.edit(W, 1, 'WITHDRAW', M - 2000);
    if (kase === 'A') seen.sent = attempt(() => r.edit(...request));
    if (kase === 'C' || kase === 'D') {
      const accepted = kase === 'C';
      if (how === 'exit') {
        seen.sent = await runWorker(f.roster, {kind:'edit', path:f.file, secret:f.secret.toString('base64'),
          witness:f.witnessConfig(f.file), request, interrupt:accepted ? 'afterWitness' : 'beforeWitness'})
          .then(() => 'worker finished', error => 'process exit ' + error.exitCode);
      } else {
        const cfg = f.witness(f.file);
        const client = registry(f.file, trust(f.roster, f.witnessConfig(f.file)), f.secret, undefined, {...cfg, exchange: q => {
          if (q.next === null) return cfg.exchange(q);
          if (!accepted) throw new Lost('request lost');
          cfg.exchange(q);
          throw new Lost('reply lost');
        }});
        try { seen.sent = attempt(() => client.edit(...request)); } finally { client.close(); }
      }
    }

    if (variant === 2) seen.statusBefore = attempt(() => r.withdrawalStatus(...f.status(W, 1, M - 500)));
    if (variant === 3) seen.other = attempt(() => r.edit(...f.edit(OTHER, 0, 'WITHDRAW', M - 1000)));
    const cutoff = variant === 4 ? M + 30000 : M;
    if (variant === 4) observe('M+10s, before the record exists', M + 10000);

    seen.closed = attempt(() => r.closeDay(cutoff));
    seen.statusAfter = attempt(() => r.withdrawalStatus(...f.status(W, 1, cutoff + 1000)));
    // The lost-reply case and its control send the same request again inside its 60 seconds.
    if (kase === 'A' || kase === 'C') seen.again = attempt(() => r.edit(request[0], request[1], cutoff + 5000));
    // The pending case and its control sign a new withdrawal one minute after M.
    if (kase === 'B' || kase === 'D') seen.retry = attempt(() => r.edit(...f.edit(W, 1, 'WITHDRAW', M + 60000)));
    seen.statusLater = attempt(() => r.withdrawalStatus(...f.status(W, 1, M + 90000)));

    const first5 = cutoff + 5000;
    observe(variant === 4 ? 'M+35s, first check with the record' : 'M+5s, first check with the record', first5, () => f.packet(0, first5));
    observe('M+18h less 1 ms', M + 18 * HOUR - 1);
    observe('M+18h', M + 18 * HOUR);
    observe('M+24h less 1 ms', M + 24 * HOUR - 1);
    observe('M+24h', M + 24 * HOUR);

    seen.next = attempt(() => r.closeDay(M + DAY));
    const later = M + DAY + 5000;
    observe('next day, with the newest record', later, () => f.packet(0, later));
    seen.rows = attempt(() => r.history());
    if (Array.isArray(seen.rows)) {
      seen.signals = seen.rows.map((row, i) => attempt(() => decision(seen.rows.slice(0, i + 1), checkpoint(seen.rows[0]), row.day).signal));
    }
    for (const gate of Object.values(gates)) gate.close();
    return seen;
  } finally { f.cleanup(); }
}

// What the documents do not say: can anyone withdraw between M and a late cutoff?
function betweenMidnightAndCutoff() {
  const f = fixture();
  try {
    const r = f.records;
    setup(f);
    return {
      w: attempt(() => r.edit(...f.edit(W, 1, 'WITHDRAW', M + 15000))),
      other: attempt(() => r.edit(...f.edit(OTHER, 0, 'WITHDRAW', M + 16000))),
      status: attempt(() => r.withdrawalStatus(...f.status(W, 1, M + 17000))),
      cutoff: typeof attempt(() => r.closeDay(M + 30000)) === 'string' ? 'refused' : 'accepted',
      after: attempt(() => r.edit(...f.edit(W, 1, 'WITHDRAW', M + 31000)))
    };
  } finally { f.cleanup(); }
}

const count = row => row && typeof row === 'object' ? row.off + ' OFF of ' + row.cast + ', ' + row.eligible + ' eligible' : String(row);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function judge(seen, control) {
  const lost = seen.kase === 'C';
  const items = [];
  const item = (id, name, pass, observed) => items.push({id, name, pass, observed});
  const day = Array.isArray(seen.rows) ? seen.rows[2] : null;
  item('E1', 'count for the day that ends at M', count(day) === (lost ? '11 OFF of 19, 100 eligible' : '12 OFF of 20, 100 eligible'), count(day));
  item('E2', 'public history equals the control in every field', same(seen.rows, control.rows), Array.isArray(seen.rows) ? seen.rows.length + ' records' : String(seen.rows));
  item('E3', 'result at M', seen.signals?.[2] === (lost ? 'ON' : 'OFF'), String(seen.signals?.[2]));
  const wanted = lost ? 'accepted' : 'pending';
  const before = seen.variant === 2 ? seen.statusBefore : wanted;
  item('E4', "W's status before and after the cutoff", before === wanted && seen.statusAfter === wanted, [seen.statusBefore ?? 'not asked', seen.statusAfter].join(' / '));
  if (lost) item('E5', 'the same request again returns the same revision', seen.again === 2 && seen.statusLater === 'accepted', seen.again + ', status ' + seen.statusLater);
  else item('E6', 'a new withdrawal after M is accepted and enters only the next count',
    seen.retry === 2 && same(seen.rows?.[2], control.rows?.[2]) && count(seen.rows?.[3]) === '11 OFF of 19, 100 eligible' && seen.signals?.[3] === 'OFF',
    'retry ' + seen.retry + ', next count ' + count(seen.rows?.[3]) + ', result ' + seen.signals?.[3]);
  if (seen.variant === 3) item('E7', "another member's write before M", seen.other === 1 && control.other === 1, String(seen.other));
  for (const name of Object.keys(seen.lease)) {
    const mine = seen.lease[name], theirs = control.lease[name];
    const find = (list, label) => list.find(entry => entry.at.includes(label));
    const firstCheck = find(mine, 'first check with the record');
    const end = lost ? 24 : 18;
    item('E8', name + ': lease after the first check with the record',
      lost ? firstCheck.state === 'issued' && firstCheck.allowed === true && firstCheck.expires === 24
           : firstCheck.state === 'off' && firstCheck.expires === 18,
      firstCheck.refused ?? firstCheck.state + ', ends M+' + firstCheck.expires + 'h');
    if (seen.variant === 4) {
      const early = find(mine, 'before the record exists');
      item('E9', name + ': no renewal before the record exists', early.event !== 'renewed' && early.expires === 18 && early.allowed === true,
        early.refused ?? early.event + ', ends M+' + early.expires + 'h');
      if (lost) item('E10', name + ': a late renewal runs from the start of the slot', firstCheck.expires === 24, 'ends M+' + firstCheck.expires + 'h');
    }
    const justBefore = find(mine, 'M+' + end + 'h less 1 ms'), atEnd = mine.find(entry => entry.at === 'M+' + end + 'h');
    item('E11', name + ': allowed until one millisecond before the end, not at the end',
      justBefore.allowed === true && atEnd.allowed === false, 'before ' + justBefore.allowed + ', at the end ' + atEnd.allowed);
    const strip = list => list.map(({at: label, state, allowed, expires, refused}) => ({label, state, allowed, expires, refused}));
    const latest = Math.max(...mine.map(entry => entry.expires ?? 0)), allowedLate = mine.filter(entry => entry.allowed && entry.at.startsWith('next day')).length;
    item('E12', name + ': the same lease as the control at every check, and none later',
      same(strip(mine), strip(theirs)) && latest <= Math.max(...theirs.map(entry => entry.expires ?? 0)) && (lost || allowedLate === 0),
      'latest end M+' + latest + 'h');
  }
  if (seen.lease.adapter) item('E8-E12', 'the reference provider and the adapter agree at every check',
    same(seen.lease.reference.map(({event, ...rest}) => rest), seen.lease.adapter.map(({event, ...rest}) => rest)), Object.keys(seen.lease).join(' and '));
  return items;
}

(async () => {
  console.log('Checked against ' + tree + '\nProviders: ' + Object.keys(providers).join(', ') + '\n');
  let failed = 0, total = 0;
  const names = {1:'cutoff next', 2:'status first', 3:"another member's write first", 4:'cutoff 30 seconds late'};
  for (const variant of [1, 2, 3, 4]) {
    const controls = {C: await world('A', variant, 'none'), D: await world('B', variant, 'none')};
    for (const kase of ['C', 'D']) {
      for (const how of ['message', 'exit']) {
        const seen = await world(kase, variant, how);
        const items = judge(seen, controls[kase]);
        const bad = items.filter(entry => !entry.pass);
        total += items.length; failed += bad.length;
        console.log((kase === 'C' ? 'Lost reply' : 'Pending   ') + ' | ' + names[variant].padEnd(29) + ' | ' + (how === 'exit' ? 'process exit' : 'lost message') +
          ' | sent: ' + String(seen.sent).slice(0, 34).padEnd(34) + ' | ' + (items.length - bad.length) + ' of ' + items.length + ' expectations hold');
        for (const entry of bad) console.log('    NOT MET ' + entry.id + ' ' + entry.name + ': ' + entry.observed);
        if (process.env.RSI_MIDNIGHT_DETAIL) for (const entry of items) console.log('    ' + (entry.pass ? 'ok   ' : 'NOT  ') + entry.id.padEnd(7) + entry.name + ': ' + entry.observed);
      }
    }
  }
  const gap = betweenMidnightAndCutoff();
  console.log('\nObserved, with no expectation attached: between M and a cutoff that runs 30 seconds late');
  console.log('  W withdraws at ' + at(15000) + '              : ' + gap.w);
  console.log('  another member withdraws at ' + at(16000) + ' : ' + gap.other);
  console.log('  W asks for the status at ' + at(17000) + '    : ' + gap.status);
  console.log('  the cutoff at ' + at(30000) + '               : ' + gap.cutoff);
  console.log('  W withdraws at ' + at(31000) + '              : ' + gap.after);
  console.log('\n' + (total - failed) + ' of ' + total + ' expectations hold' + (failed ? '. ' + failed + ' are not met.' : '.'));
  process.exitCode = failed ? 1 : 0;
})().catch(error => { console.error(error); process.exitCode = 2; });
