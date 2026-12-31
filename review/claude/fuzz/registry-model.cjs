// Model-based test of the registry and its crash recovery.
//
// A small in-memory model applies only the operations the registry accepted.
// Random sequences of enrollments, choice edits, withdrawals, renewals,
// revocations, status reads and daily cutoffs run against the real registry.
// Each write may lose its own request before the witness sees it, or lose the
// reply after the witness accepted it. When an earlier interruption left a
// recovery step for the next write, that step may be interrupted the same two
// ways. After every step the registry's answer must match the model, and every
// published daily record must equal the model's count.
//
// "Witness" is the separate store that accepts one new version at a time.
// "Hold" is what recovery does with a holder edit the witness never accepted:
// the edit is set aside, and at that revision only the same request or a
// withdrawal may follow.
//
// Synthetic data only. No rule or reference code changes.
//
//   node review/claude/fuzz/registry-model.cjs [seed] [sequences] [steps] [tree]
'use strict';
const path = require('node:path');
const [seed = '1', sequences = '40', steps = '60', tree = path.join(__dirname, '../../..')] = process.argv.slice(2);
const from = name => require(path.join(tree, name));
const {fixture, START, checkpoint} = from('tests/support/fixtures.cjs');
const {registry} = from('reference/registry.cjs');
const {DAY, signAs, trust} = from('reference/proofs.cjs');
const {inspect} = from('reference/tally.cjs');
// The revocation fix on codex/issuer-revocation sets an unaccepted cutoff
// aside with one extra witness step. Main has no such step.
const holdsCutoff = from('reference/redo.cjs').CUTOFF !== undefined;

// Small seeded generator, so a failing sequence can be replayed.
function random(seedValue) {
  let s = (Number(seedValue) >>> 0) || 1;
  const next = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  return {int:n => Math.floor(next() * n), pick:list => list[Math.floor(next() * list.length)], chance:p => next() < p};
}
class Lost extends Error {}
const seen = new Map(); // what was exercised, for the summary
const note = key => seen.set(key, (seen.get(key) ?? 0) + 1);
const READ = {own:'plain', recovery:'pass'};

function sequence(rng, log) {
  const f = fixture();
  const members = new Map(); // index -> {serial, validUntil, revoked, revision, choice, last}
  const holds = [];          // holder edits the witness never accepted: {i, revision, action, open}
  const expected = [];       // the model's count for every published day
  // owed: recovery steps the next write must send to the witness before its own proposal.
  let now = START, day = START / DAY, owed = 0, mustClose = false;
  const fail = (what, detail) => { throw new Error(what + ' | ' + detail + ' | trace: ' + log.join(' ; ')); };

  // Run one operation. fate.own is what happens to its own proposal and
  // fate.recovery what happens to a recovery step that is still owed. With
  // nothing owed and nothing to interrupt, the long-lived handle is used.
  function run(fate, operation) {
    if (fate.own === 'plain' && owed === 0) return operation(f.records);
    const cfg = f.witness(f.file), due = owed;
    let advances = 0;
    const client = registry(f.file, trust(f.roster, f.witnessConfig(f.file)), f.secret, undefined, {...cfg, exchange: q => {
      if (q.next === null) return cfg.exchange(q);          // only reads the current version
      const how = advances++ < due ? fate.recovery : fate.own;
      if (how === 'request') throw new Lost();               // the witness never sees it
      const reply = cfg.exchange(q);
      if (how === 'reply') throw new Lost();                 // the witness accepted it, the reply is lost
      return reply;
    }});
    try { return operation(client); }
    finally {
      client.close();
      // A recovery step is settled once the witness has seen it.
      owed = due - (fate.recovery === 'request' ? 0 : Math.min(advances, due));
    }
  }
  function attempt(fate, operation) {
    const due = owed;
    try { return {ok:true, due, value:run(fate, operation)}; }
    catch (error) { return {ok:false, due, lost:error instanceof Lost, error:String(error.message).split('\n')[0]}; }
  }
  // Compare one answer with the model. `refusal` is a pattern, or null when the
  // model accepts. Returns true when the operation was applied or sent.
  function check(label, fate, result, refusal, value) {
    const stalled = result.due > 0 && fate.recovery !== 'pass';
    log.push(label + (stalled ? ' [recovery step, ' + fate.recovery + ' lost]' : fate.own === 'plain' ? '' : ' [' + fate.own + ' lost]'));
    const kind = label.split(' ')[0];
    if (stalled) {
      // Recovery comes first, so the operation itself never ran.
      if (!result.lost) fail(label, 'the recovery step was to be interrupted, registry answered ' + JSON.stringify(result));
      note('recovery step: ' + fate.recovery + ' lost');
      return false;
    }
    if (refusal) {
      if (result.ok || result.lost || !refusal.test(result.error))
        fail(label, 'model expects a refusal ' + refusal + ', registry answered ' + JSON.stringify(result));
      note(kind + ': refused as the model expects');
      return false;
    }
    if (fate.own !== 'plain') {
      if (!result.lost) fail(label, 'expected the planned interruption, registry answered ' + JSON.stringify(result));
      note(kind + ': ' + fate.own + ' lost');
      return true;
    }
    if (!result.ok) fail(label, 'model accepts, registry refused: ' + result.error);
    if (value !== undefined && result.value !== value) fail(label, 'model expects ' + value + ', registry returned ' + result.value);
    note(kind + ': accepted');
    return true;
  }
  const active = m => m && !m.revoked && m.validUntil > now;
  const fate = (own = ['request','reply']) => ({
    own: rng.chance(0.25) ? rng.pick(own) : 'plain',
    recovery: owed > 0 && rng.chance(0.25) ? rng.pick(['request','reply']) : 'pass'
  });

  try {
    // Start with ten members so most steps act on someone who is enrolled.
    for (let i = 0; i < 10; i++) {
      const until = now + (1 + rng.int(4)) * DAY + rng.int(DAY);
      f.records.enroll(...f.credential(i, f.issuers[i % 6], 1, now, until));
      members.set(i, {serial:1, validUntil:until, revoked:false, revision:0, choice:null, last:null});
    }
    for (let step = 0; step < Number(steps); step++) {
      now += 1 + rng.int(4000);
      const i = rng.int(14), m = members.get(i), holder = f.holders[i], issuer = f.issuers[i % 6];
      const kind = mustClose || Math.floor(now / DAY) > day ? 'close' : rng.pick(['enroll','edit','edit','edit','edit','edit','edit',
        'renew','revoke','status','status','repeat','repeat','close']);

      if (kind === 'close') {
        const cutoff = (day + 1) * DAY;
        now = Math.max(now, cutoff);
        const how = fate();
        const count = {eligible:0, cast:0, off:0, largest:0}, perIssuer = new Map();
        for (const [index, member] of members) {
          if (member.revoked || member.validUntil <= cutoff) continue;
          const n = (perIssuer.get(index % 6) ?? 0) + 1;
          perIssuer.set(index % 6, n);
          count.largest = Math.max(count.largest, n);
          count.eligible++;
          if (member.choice !== null) count.cast++;
          if (member.choice === 'OFF') count.off++;
        }
        const result = attempt(how, r => r.closeDay(now));
        if (!check('close day ' + (day + 1), how, result, null)) continue; // the day is still open
        if (how.own === 'plain') {
          for (const key of Object.keys(count)) {
            if (result.value[key] !== count[key]) fail('close day ' + (day + 1), 'model ' + JSON.stringify(count) +
              ', registry ' + JSON.stringify([result.value.eligible, result.value.cast, result.value.off, result.value.largest]));
          }
        }
        if (how.own === 'request') { mustClose = true; owed = holdsCutoff ? 1 : 0; continue; }
        mustClose = false;
        day++;
        expected.push(count);
        continue;
      }

      if (kind === 'enroll') {
        if (m) continue;
        const until = now + (1 + rng.int(4)) * DAY + rng.int(DAY);
        const how = fate();
        const result = attempt(how, r => r.enroll(...f.credential(i, issuer, 1, now, until)));
        if (check('enroll ' + i, how, result, null, 0) && how.own !== 'request')
          members.set(i, {serial:1, validUntil:until, revoked:false, revision:0, choice:null, last:null});
        continue;
      }

      if (kind === 'renew') {
        if (!m) continue;
        const until = Math.max(m.validUntil, now) + 1 + rng.int(3 * DAY);
        const how = fate();
        const result = attempt(how, r => r.enroll(...f.credential(i, issuer, m.serial + 1, now, until)));
        const refusal = m.revoked ? /duplicate or invalid renewal/ : null;
        if (check('renew ' + i, how, result, refusal, m.revision + 1) && how.own !== 'request') {
          m.choice = m.validUntil > now ? m.choice : null;
          Object.assign(m, {serial:m.serial + 1, validUntil:until, revision:m.revision + 1, last:null});
        }
        continue;
      }

      if (kind === 'revoke') {
        if (!m) continue;
        // A revocation the witness never saw stops the registry on main. The
        // contract on claude/issuer-revocation covers it. Only replies are lost here.
        const how = fate(['reply']);
        const fields = [holder.id, m.serial];
        const result = attempt(how, r => r.revoke(fields, signAs(issuer, 'revoke', fields), now));
        const refusal = m.revoked ? /unknown or stale credential/ : null;
        if (check('revoke ' + i, how, result, refusal)) Object.assign(m, {revoked:true, choice:null, revision:m.revision + 1, last:null});
        continue;
      }

      if (kind === 'status') {
        // Half of the time, ask for a member whose withdrawal is set aside.
        const waiting = holds.filter(h => h.open && h.action === 'WITHDRAW');
        const j = waiting.length && rng.chance(0.5) ? rng.pick(waiting).i : i, who = members.get(j);
        const revision = who ? Math.max(0, who.revision - rng.int(2)) : 0;
        const result = attempt(READ, r => r.withdrawalStatus(...f.status(j, revision, now)));
        const pending = who && holds.some(h => h.open && h.i === j && h.revision === revision && h.action === 'WITHDRAW');
        const answer = !active(who) ? null : who.revision === revision + 1 && who.choice === null && who.last ? 'accepted' :
          who.revision === revision && pending ? 'pending' : 'unknown';
        check('status ' + j + ' at revision ' + revision, READ, result, answer === null ? /inactive credential/ : null, answer ?? undefined);
        if (answer) note('status: answered ' + answer);
        continue;
      }

      if (kind === 'repeat') {
        // The same signed request again, inside its 60 second window: a lost acknowledgement.
        if (!active(m) || !m.last || now >= m.last[0][4]) continue;
        const how = fate();
        const result = attempt(how, r => r.edit(m.last[0], m.last[1], now));
        if (check('repeat last edit of ' + i, how, result, null, m.revision) && how.own === 'request') {
          holds.push({i, revision:m.last[0][1], action:m.last[0][2], open:true});
          owed = 1;
        }
        continue;
      }

      // edit
      const action = rng.pick(['ON','OFF','WITHDRAW']);
      // One edit in ten names a neighbouring revision. A revision cannot be negative.
      const revision = m && rng.chance(0.1) ? Math.max(0, m.revision + rng.pick([-1, 1])) : m ? m.revision : 0;
      const request = f.edit(i, revision, action, now);
      const blocked = m && holds.some(h => h.open && h.i === i && h.revision === revision && h.action !== action);
      const refusal = !active(m) ? /inactive credential/ : revision !== m.revision ? /stale revision/ :
        blocked && action !== 'WITHDRAW' ? /signed retry/ : null;
      const how = fate();
      const result = attempt(how, r => r.edit(...request));
      if (!check('edit ' + i + ' ' + action + ' at revision ' + revision, how, result, refusal, revision + 1)) continue;
      if (how.own === 'request') { holds.push({i, revision, action, open:true}); owed = 1; continue; }
      if (blocked) note('edit: withdrawal accepted over a held choice');
      for (const h of holds) if (h.i === i && h.revision === revision) h.open = false;
      Object.assign(m, {revision:revision + 1, choice:action === 'WITHDRAW' ? null : action, last:[request[0], request[1]]});
    }

    // The public record equals the model for every day, links correctly and carries nothing else.
    const rows = f.records.history();
    if (rows.length !== expected.length) fail('history', 'model has ' + expected.length + ' days, registry published ' + rows.length);
    rows.forEach((row, index) => {
      for (const key of Object.keys(expected[index])) {
        if (row[key] !== expected[index][key]) fail('history day ' + (index + 1), 'model ' + JSON.stringify(expected[index]) +
          ', registry ' + JSON.stringify([row.eligible, row.cast, row.off, row.largest]));
      }
    });
    if (rows.length) inspect(rows, checkpoint(rows[0]));
    return {days:rows.length, holds:holds.length};
  } finally { f.cleanup(); }
}

let stepsRun = 0, days = 0, holds = 0, failures = 0;
const rng = random(seed);
for (let n = 0; n < Number(sequences); n++) {
  const log = [];
  try {
    const result = sequence(rng, log);
    days += result.days;
    holds += result.holds;
    stepsRun += log.length;
  } catch (error) {
    failures++;
    console.log('MISMATCH in sequence ' + n + ' of seed ' + seed + ': ' + error.message);
    if (failures >= 3) break;
  }
}
console.log('seed ' + seed + ': ' + sequences + ' sequences, ' + stepsRun + ' checked answers, ' + days +
  ' published days, ' + holds + ' edits set aside, ' + failures + ' mismatches');
if (process.env.RSI_MODEL_DETAIL) for (const [key, n] of [...seen].sort()) console.log('  ' + String(n).padStart(6) + '  ' + key);
process.exitCode = failures ? 1 : 0;
