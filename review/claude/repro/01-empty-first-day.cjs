// A first cutoff with an empty pool, or with a single member, blocks every
// later decision. Each decision rechecks every earlier day and the history
// must start at its first record, so the record can never begin on a valid day.
// Synthetic data, disposable files. Calls the reference code, changes no rule.
'use strict';
const {spawnSync} = require('node:child_process');
const {writeFileSync} = require('node:fs');
const {join} = require('node:path');
const {fixture, START, checkpoint, DAY, attempt, show, finish} = require('../lib.cjs');
const {decision} = require('../../../reference/tally.cjs');
const {issuerAllowed} = require('../../../core/policy.cjs');
const root = join(__dirname, '../../..');
const blocked = result => !result.ok && /issuer concentration or empty pool/.test(result.error);

// The separate Python checker, given the same public records and their last fingerprint.
function recount(f, rows) {
  const file = join(f.dir, 'history.json');
  writeFileSync(file, JSON.stringify(rows));
  const last = rows.at(-1);
  const run = spawnSync('python3', ['-B', join(root, 'audit/recount.py'), file, '--day', String(last.day), '--tip', last.tip],
    {encoding:'utf8', timeout:20000});
  return {status:run.status, text:(run.stderr || run.stdout || String(run.error ?? '')).trim()};
}

// `early` members enroll before the first cutoff. The other members enroll on
// day 1, spread over six issuers, and 20 of them choose. Days 2 and 3 then close.
function trial(early) {
  const f = fixture();
  try {
    const r = f.records;
    for (let i = 0; i < early; i++) r.enroll(...f.credential(i));
    const first = r.closeDay(START + DAY);
    for (let i = early; i < 100; i++) r.enroll(...f.credential(i, undefined, 1, START + DAY));
    for (let i = 0; i < 20; i++) r.edit(...f.edit(i, 0, i < 11 ? 'OFF' : 'ON', START + DAY));
    r.closeDay(START + 2 * DAY);
    const third = r.closeDay(START + 3 * DAY);
    const rows = r.history();
    return {first, rows,
      anchors: rows.map(row => attempt(() => decision(rows, checkpoint(row), third.day))),
      trimmed: attempt(() => decision(rows.slice(1), checkpoint(rows[1]), third.day)),
      packet: attempt(() => f.packet(0, START + 3 * DAY)),
      python: recount(f, rows)};
  } finally { f.cleanup(); }
}

const checks = [];
for (const [early, label] of [[0, 'nobody enrolled'], [1, 'one member enrolled']]) {
  const t = trial(early);
  const later = t.rows.slice(1);
  checks.push(
    ['Day 1 closes with ' + label,
      'A record can begin before enrollment is spread over five or more issuers.',
      t.first.eligible + ' eligible, largest issuer ' + t.first.largest + ', record published',
      t.rows.length === 3 && t.first.eligible === early && t.first.largest === early],
    ['Days 2 and 3 after 100 members enrolled (' + label + ' on day 1)',
      'Both days meet the 20% issuer cap on their own.',
      later.map(row => row.eligible + ' eligible, largest issuer ' + row.largest + ', ' + row.off + ' of ' + row.cast + ' OFF').join(' | '),
      later.every(row => row.eligible === 100 && row.largest === 17 && issuerAllowed(row.eligible, row.largest))],
    ['Decision on day 3, anchored at record 1, 2 or 3 (' + label + ' on day 1)',
      'ON or OFF from the two valid days.',
      t.anchors.map(show).join(' | '), t.anchors.every(blocked)],
    ['The same history without its first day (' + label + ')',
      'Some way to start the public record at the first valid day.',
      show(t.trimmed), !t.trimmed.ok && /broken chain/.test(t.trimmed.error)],
    ['Signed renewal packet for day 3 (' + label + ')',
      'The council can sign the current result for providers.',
      show(t.packet), blocked(t.packet)],
    ['Python recount of the same three records (' + label + ')',
      'A separate check that can accept the valid days.',
      'exit ' + t.python.status + ', ' + t.python.text, t.python.status === 1 && /^REJECTED/.test(t.python.text)]);
}
finish('01', 'A first day with an empty pool or one member blocks every later decision', checks);
