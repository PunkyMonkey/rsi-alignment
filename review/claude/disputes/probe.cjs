// Reviewer probe for the dispute-reporting trial in reference/disputes.cjs.
// Written for the review of PR #69, re-run on main after that merge.
// Reviewer tooling: not part of the project's checks, and it changes no file.
// Synthetic data only.
//
//   node review/claude/disputes/probe.cjs            this checkout
//   node review/claude/disputes/probe.cjs <path>     another checkout
//
// Sections A, F, G and H must hold. The probe exits with 1 if one does not.
// Sections B, C, D, E and I print behaviour that is left for a decision.
// What each one means is in NOTES.md beside this file.
'use strict';
const assert = require('node:assert/strict');
const {createHash, generateKeyPairSync} = require('node:crypto');
const {join} = require('node:path');
const R = process.argv[2] ?? join(__dirname, '..', '..', '..');
const {fixture, START} = require(join(R, 'tests/support/fixtures.cjs'));
const {DAY, digest, signAs} = require(join(R, 'reference/proofs.cjs'));
const {KIND, disputeReports} = require(join(R, 'reference/disputes.cjs'));
const policy = require(join(R, 'core/policy.cjs'));

const first = START / DAY + 3;
function setup() {
  const f = fixture();
  const keepers = Array.from({length: 4}, (_, i) => ({id: 'keeper' + i, ...generateKeyPairSync('ed25519')}));
  const roster = keepers.map(({id, publicKey}) => ({id, publicKey}));
  const path = join(f.dir, 'reports.sqlite');
  const witness = f.witness(path);
  const reports = disputeReports(path, witness, roster, first);
  const packets = (day, rows, ids = [0, 1, 2]) => {
    const root = digest(rows);
    return ids.map(i => ({day, root, rows, proof: signAs(keepers[i], KIND, [witness.stream, day, root])}));
  };
  return {f, reports, packets, roster, path, witness, done() { try { reports.close(); } catch {} f.cleanup(); }};
}
// A third count, written from docs/DISPUTES.md and not from the module.
function reference(rows, cutoff) {
  const perIssuer = {}; let eligible = 0, cast = 0, off = 0;
  for (const [, issuer, from, until, cancelled, edits] of rows) {
    const valid = from < cutoff && cutoff < until && (cancelled === null || cancelled >= cutoff);
    if (!valid) continue;
    let choice = null;
    for (const [at, value] of edits) if (at < cutoff) choice = value;
    eligible++; perIssuer[issuer] = (perIssuer[issuer] || 0) + 1;
    if (choice !== null) cast++;
    if (choice === 'OFF') off++;
  }
  return {eligible, cast, off, largest: Math.max(0, ...Object.values(perIssuer))};
}
// mulberry32. Small, seeded and reproducible. Safe in JavaScript: every step
// stays inside 32-bit integer multiply, unlike seed * 1103515245.
let state = 20270104 >>> 0;
function rand() {
  state = (state + 0x6D2B79F5) >>> 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const rnd = n => Math.floor(rand() * n);
const EDGE = [-2, -1, 0, 1, 2];
const EDGE_MIN = 5;
function emptyHits() {
  return {start: {}, end: {}, cancellation: {}, choice: {}};
}
function noteHit(hits, field, time, cutoff) {
  const delta = time - cutoff;
  if (EDGE.includes(delta)) hits[field][delta] = (hits[field][delta] || 0) + 1;
}
function recordHits(hits, rows, cutoff) {
  for (const [, , from, until, cancelled, edits] of rows) {
    noteHit(hits, 'start', from, cutoff);
    noteHit(hits, 'end', until, cutoff);
    if (cancelled !== null) noteHit(hits, 'cancellation', cancelled, cutoff);
    for (const [at] of edits) noteHit(hits, 'choice', at, cutoff);
  }
}
function assertEdgeCoverage(hits) {
  for (const field of ['start', 'end', 'cancellation', 'choice']) {
    for (const delta of EDGE) {
      const n = hits[field][delta] || 0;
      assert(n >= EDGE_MIN, 'A: ' + field + ' at cutoff ' + (delta > 0 ? '+' : '') + delta + ' hit ' + n + ' times, need ' + EDGE_MIN);
    }
  }
}
function formatHits(hits) {
  return ['start', 'end', 'cancellation', 'choice'].map(field =>
    field + ' ' + EDGE.map(delta => (delta > 0 ? '+' : '') + delta + ':' + (hits[field][delta] || 0)).join(' ')).join('; ');
}
function randomRows(cutoff, issuers) {
  const near = () => cutoff + [-2, -1, 0, 1, 2, -DAY, DAY, -3 * DAY][rnd(8)];
  const rows = [];
  const n = 40 + rnd(60);
  for (let i = 0; i < n; i++) {
    const from = rnd(6) ? START : Math.min(near(), cutoff + 2);
    let until = rnd(6) ? START + 400 * DAY : near();
    if (until <= from) until = from + 1 + rnd(3);
    let cancelled = rnd(5) ? null : near();
    if (cancelled !== null && cancelled < from) cancelled = from;
    const edits = []; let at = from;
    for (let k = rnd(4); k > 0; k--) {
      at = Math.max(at, rnd(2) ? near() : at + rnd(3));
      if (at >= until || (cancelled !== null && at > cancelled)) break;
      edits.push([at, [null, 'ON', 'OFF'][rnd(3)]]);
    }
    rows.push(['m' + String(i).padStart(4, '0'), 'issuer' + (i % issuers), from, until, cancelled, edits]);
  }
  // One credential per cutoff offset so start, end, cancellation and choice
  // each land on cutoff -2, -1, 0, +1 and +2 even if a later generator change
  // stops the random rows from doing so. Tags sort after the random members.
  for (const [j, delta] of EDGE.entries()) {
    const t = cutoff + delta;
    rows.push(['z' + j + 's', 'issuer0', t, START + 400 * DAY, null, [[Math.max(t, START), 'OFF']]]);
    rows.push(['z' + j + 'e', 'issuer1', START, Math.max(t, START + 1), null, []]);
    rows.push(['z' + j + 'c', 'issuer2', START, START + 400 * DAY, Math.max(t, START), []]);
    const choiceAt = Math.max(t, START);
    rows.push(['z' + j + 'h', 'issuer3', START, START + 400 * DAY, null, [[choiceAt, 'ON']]]);
  }
  rows.sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
  return rows;
}
function checkChain(entries, stream) {
  let previous = digest([KIND, stream, first]);
  const latest = new Map();
  for (const entry of entries) {
    const {tip, ...body} = entry;
    assert.equal(createHash('sha256').update(JSON.stringify([KIND, body])).digest('hex'), tip, 'tip');
    assert.equal(entry.previous, previous, 'previous link');
    assert.equal(entry.replaces, latest.get(entry.day) ?? null, 'replaces link');
    previous = tip; latest.set(entry.day, tip);
  }
}
const out = (label, value) => console.log(label.padEnd(74), value);

// A. Do the module's two counts agree with each other and with a third, on boundary-heavy snapshots?
{
  const s = setup();
  let verified = 0, capped = 0, wrong = 0, gapButAllowed = 0, days = 0;
  const hits = emptyHits();
  try {
    for (let d = 0; d < 250; d++) {
      const day = first + d, cutoff = day * DAY;
      const rows = randomRows(cutoff, rnd(5) ? 9 : 4);
      recordHits(hits, rows, cutoff);
      const want = reference(rows, cutoff);
      const allowed = policy.issuerAllowed(want.eligible, want.largest);
      const {entries} = s.reports.advance(cutoff, s.packets(day, rows));
      const entry = entries.filter(e => e.day === day).at(-1);
      days++;
      if (entry?.status === 'verified') { verified++; try { assert.deepEqual(entry.totals, want); } catch { wrong++; } }
      else if (allowed) gapButAllowed++;
      else capped++;
    }
    checkChain(s.reports.read().entries, s.witness.stream);
  } finally { s.done(); }
  out('A. random days', days);
  out('   verified, and equal to the third count', (verified - wrong) + ' of ' + verified);
  out('   not published although the third count is within the issuer limit', gapButAllowed);
  out('   not published because one issuer holds more than 20%', capped);
  out('   chain of tips, previous and replaces links recomputed', 'ok');
  out('   cutoff-edge hits (need ' + EDGE_MIN + ' each)', formatHits(hits));
  assertEdgeCoverage(hits);
  assert(verified > 100 && wrong === 0 && gapButAllowed === 0, 'A: the counts do not agree');
}

const qualifying = () => Array.from({length: 100}, (_, i) => ['member' + String(i).padStart(3, '0'), 'issuer' + i % 6, START, START + 400 * DAY, null, i < 20 ? [[START, i < 12 ? 'OFF' : 'ON']] : []]);
const other = () => { const rows = qualifying(); rows[0][5].push([START + 1, 'ON']); return rows; };
const M = first * DAY;

// B. The same evidence inside the same 24-hour window, in a different arrival order.
{
  const HOUR = 3600000, results = [];
  for (const order of ['dissent 23 hours after the third receipt', 'dissent 1 hour before the third receipt']) {
    const s = setup();
    try {
      const day2 = s.packets(first + 1, qualifying()), dissent = s.packets(first + 1, other(), [3]);
      s.reports.advance(M, s.packets(first, qualifying()));
      let seenPause;
      if (order.includes('after')) {
        seenPause = s.reports.advance(M + DAY + 1, day2).pause;                // one millisecond after day 2's cutoff
        s.reports.advance(M + DAY + 23 * HOUR, dissent);
      } else {
        s.reports.advance(M + DAY + 1, day2.slice(0, 2));
        s.reports.advance(M + DAY + 22 * HOUR, dissent);
        seenPause = s.reports.advance(M + DAY + 23 * HOUR, day2.slice(2)).pause;
      }
      const end = s.reports.advance(M + 3 * DAY);
      checkChain(end.entries, s.witness.stream);
      const last = day => end.entries.filter(e => e.day === day).at(-1).status;
      results.push(order + ': day 2 ends ' + last(first + 1) + ', pause ' + end.pause);
    } finally { s.done(); }
  }
  console.log('B. three keepers sign day 2, the fourth signs a different day 2, all within 24 hours of its cutoff');
  for (const line of results) console.log('   ' + line);
}

// C. One keeper contradicts every second day. Every day qualifies for the other three.
{
  const s = setup();
  try {
    let end;
    for (let d = 0; d < 12; d++) {
      const day = first + d, batch = s.packets(day, qualifying());
      if (d % 2 === 0) batch.push(...s.packets(day, other(), [3]));
      end = s.reports.advance(day * DAY, batch);
    }
    end = s.reports.advance((first + 13) * DAY);
    const final = new Map(end.entries.map(e => [e.day, e.status]));
    out('C. 12 qualifying days, one keeper contradicts 6 of them', 'verified ' + [...final.values()].filter(v => v === 'verified').length + ', pause ' + end.pause);
  } finally { s.done(); }
}

// D. One clock reading far ahead.
{
  const s = setup();
  try {
    s.reports.advance(M, s.packets(first, qualifying()));
    const jumped = s.reports.advance(M + 300 * DAY + 5);
    let later;
    try { s.reports.advance(M + DAY, s.packets(first + 1, qualifying())); later = 'accepted'; }
    catch (error) { later = 'refused: ' + error.message.split('\n')[0]; }
    out('D. one reading 300 days ahead', jumped.entries.filter(e => e.status === 'unverifiable').length + ' days marked unverifiable');
    out('   the next call with the true time', later);
    const fill = s.reports.advance(M + 300 * DAY + 6, s.packets(first + 1, qualifying()));
    out('   late proof for day 2, delivered with the wrong clock', fill.entries.at(-1).status + ', pause ' + fill.pause);
  } finally { s.done(); }
}

// E. What does the public entry say when the count is agreed but one issuer is over the limit?
{
  const s = setup();
  try {
    const rows = qualifying(); for (const row of rows.slice(0, 30)) row[1] = 'issuer0';
    s.reports.advance(M, s.packets(first, rows, [0, 1, 2, 3]));
    const end = s.reports.advance(M + DAY);
    const silent = setup();
    try {
      const nothing = silent.reports.advance(M + DAY);
      const strip = e => ({status: e.status, keys: Object.keys(e).sort().join(',')});
      out('E. four keepers agree, one issuer holds 30%', JSON.stringify(strip(end.entries[0])));
      out('   no keeper sends anything', JSON.stringify(strip(nothing.entries[0])));
    } finally { silent.done(); }
  } finally { s.done(); }
}

// F. Packets that are not well formed must be ignored, never thrown.
{
  const s = setup();
  try {
    const good = s.packets(first, qualifying());
    const junk = [null, undefined, 7, 'x', [], {}, {day: first}, {day: first, root: 'zz'}, {...good[0], proof: null}, {...good[0], proof: {id: 'keeper0'}},
      {...good[0], proof: {id: 'keeper0', signature: 5}}, {...good[0], proof: {id: 'keeper0', signature: 'A'.repeat(86)}}, {...good[0], proof: {id: {}, signature: good[0].proof.signature}},
      {...good[0], day: -1}, {...good[0], day: 1.5}, {...good[0], day: first + 1}, {...good[0], root: good[0].root.toUpperCase()}, {...good[0], rows: 'rows'}, {...good[0], rows: [[1, 2, 3]]},
      {...good[0], rows: [['a', 'b', 1, 2, null, [[1]]]]}, {...good[0], proof: {...good[0].proof, extra: 1}}, {...good[1], rows: undefined}];
    let thrown = 0;
    for (const packet of junk) { try { s.reports.advance(M, [packet]); } catch { thrown++; } }
    const end = s.reports.advance(M + 1, [good[2]]);
    out('F. ' + junk.length + ' malformed packets, one at a time', thrown + ' thrown');
    out('   then the third good receipt', end.entries.at(-1)?.status + ' (rows had arrived with the first two)');
    assert(thrown === 0 && end.entries.at(-1)?.status === 'verified', 'F: a malformed packet was not ignored');
  } finally { s.done(); }
}

// G. Provider isolation, checked while the lease is still running.
{
  const {provider} = require(join(R, 'reference/provider.cjs'));
  const {checkpoint} = require(join(R, 'tests/support/fixtures.cjs'));
  const {STEP} = policy;
  const s = setup();
  const f = fixture();
  let gate;
  try {
    f.populate();
    const anchor = checkpoint(f.records.closeDay(START + DAY));
    f.records.closeDay(START + 2 * DAY);
    const path = join(f.dir, 'gate.sqlite');
    gate = provider(path, f.scope(), f.authority, anchor, f.witness(path));
    const issuedAt = START + 2 * DAY;
    const issued = gate.check(issuedAt, f.packet(0, issuedAt));
    // A report stream that starts on the same days and shows two verified ON-qualifying days.
    const on = () => { const rows = qualifying(); for (const row of rows) if (row[5].length) row[5][0][1] = 'ON'; return rows; };
    const r2 = (() => { const g = fixture(); const keepers = Array.from({length: 4}, (_, i) => ({id: 'keeper' + i, ...generateKeyPairSync('ed25519')}));
      const p = join(g.dir, 'r.sqlite'), w = g.witness(p), day0 = START / DAY + 1;
      const rep = disputeReports(p, w, keepers.map(({id, publicKey}) => ({id, publicKey})), day0);
      const pk = (day, rows) => { const root = digest(rows); return [0, 1, 2].map(i => ({day, root, rows, proof: signAs(keepers[i], KIND, [w.stream, day, root])})); };
      rep.advance(day0 * DAY, pk(day0, on()));
      const end = rep.advance((day0 + 1) * DAY, pk(day0 + 1, on()));
      rep.close(); g.cleanup(); return end.entries; })();
    const good = f.packet(0, issuedAt + STEP);
    const tries = {
      'report entries as the history': {history: r2},
      'a valid packet with its history swapped for report entries': {...good, history: r2},
      'a valid packet with report entries appended': {...good, history: [...good.history, ...r2]}};
    const lines = [];
    for (const [label, packet] of Object.entries(tries)) {
      const result = gate.check(issuedAt + STEP, packet);
      lines.push(label + ': ' + result.event + ', expiry ' + (result.expires === issued.expires ? 'unchanged' : 'CHANGED'));
    }
    const real = gate.check(issuedAt + STEP, good);
    console.log('G. provider, six hours into a 24-hour lease');
    for (const line of lines) console.log('   ' + line);
    console.log('   the real renewal, for comparison: ' + real.event + ', expiry ' + (real.expires === issued.expires + STEP ? 'moved six hours' : 'other'));
    assert(lines.every(line => line.endsWith('withheld, expiry unchanged')) && real.event === 'renewed', 'G: a report reached the provider');
  } finally { gate?.close(); f.cleanup(); s.done(); }
}

// H. Opening an existing report store as if it were new.
{
  const s = setup();
  try {
    s.reports.advance(M, s.packets(first, qualifying()));
    let again;
    try { const x = disputeReports(s.path, s.witness, s.roster, first + 5); again = 'opened'; try { again += ', read: ' + x.read().entries.length + ' entries'; } catch (e) { again += ', read refused: ' + e.message.split('\n')[0]; } x.close(); }
    catch (error) { again = 'refused: ' + (error.code ?? error.message.split('\n')[0].slice(0, 60)); }
    out('H. create again over an existing store', again);
    out('   original still reads', s.reports.read().entries.length + ' entry');
    assert(again.startsWith('refused') && s.reports.read().entries.length === 1, 'H: an existing store was opened as new');
  } finally { s.done(); }
}

// I. An empty snapshot, the cost of a call as the record grows, and the label of an old day contradicted later.
{
  const s = setup();
  const reports = s.reports, packets = s.packets;
  try {
    const empty = reports.advance(M, packets(first, []));
    out('I. empty snapshot signed by three keepers', empty.entries.length ? empty.entries[0].status : 'nothing published yet');
    const rows = Array.from({length: 100}, (_, i) => ['member' + String(i).padStart(3, '0'), 'issuer' + i % 6, START, START + 900 * DAY, null, i < 20 ? [[START, 'OFF']] : []]);
    const t = process.hrtime.bigint();
    for (let d = 1; d <= 300; d++) reports.advance(M + d * DAY, packets(first + d, rows));
    out('   300 daily calls, average per call', (Number(process.hrtime.bigint() - t) / 300e6).toFixed(1) + ' ms');
    const late = reports.advance(M + 300 * DAY + 5, packets(first + 100, rows.slice(0, 99), [3]));
    const e = late.entries.at(-1);
    out('   a verified day contradicted 200 days later', 'status ' + e.status + ', replaces a ' + late.entries.find(x => x.tip === e.replaces)?.status + ' entry');
    checkChain(late.entries, s.witness.stream);
  } finally { s.done(); }
}

console.log('Probe finished. A, F, G and H hold. B, C, D, E and I are printed for a decision. Synthetic data only.');
