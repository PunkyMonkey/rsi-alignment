// Extra black-box checks for a synchronous local provider adapter. They add to
// tests/support/provider-contract.cjs and use the same openProvider interface.
// No private issuer, council, lab or holder keys pass into openProvider().
// Synthetic data only. See CONTRACT-EXTRA.md in this folder.
'use strict';
const {test, after} = require('node:test');
const assert = require('node:assert/strict');
const {generateKeyPairSync} = require('node:crypto');
const {join} = require('node:path');
const {DAY, STEP, signAs, trust} = require('../../../reference/proofs.cjs');
const {loadKeyRevocations} = require('../../../reference/registry.cjs');
const {GENESIS, fingerprint} = require('../../../reference/tally.cjs');
const {leaseFields} = require('../../../reference/provider.cjs');
const {fixture, START, checkpoint} = require('../../../tests/support/fixtures.cjs');

// The usual lease starts at 18:00 UTC on day 3, so its first renewal falls on
// day 4 and needs a new daily record while the lease is still running.
const DAYS = 6;
const ISSUE = START + 3 * DAY + 3 * STEP;
const RENEW = ISSUE + STEP;
const EXPIRY = ISSUE + DAY;
const NEVER = 0; // The expiry reported before any lease was issued.
// OFF without a lease has no deadline to wait for. The shared rules report
// 'expired' from the next check on. Both names are final and allow nothing.
const STOPPED = ['off', 'expired'];
const dayAt = now => Math.floor((now - START) / DAY);

// The purpose label under which each role signs a renewal.
const PURPOSE = {lab:'release', provider:'enrolled', evaluator:'pass-no-hold', auditor:'inspection-pass'};

// Link daily records again after a change, so that only the change is wrong.
function relink(records) {
  let previous = GENESIS;
  return records.map(record => {
    const next = {...record, previous};
    next.tip = fingerprint(next);
    previous = next.tip;
    return next;
  });
}
const change = (records, day, values) =>
  relink(records.map((record, i) => i === day - 1 ? {...record, ...values} : record));

// One registry with six closed days. Only day 3 qualifies for a pause (12 of 20
// choose OFF, the other days 11 of 20), so the real result is always ON.
function createWorld() {
  const f = fixture();
  try {
    f.populate(11);
    const records = [];
    for (let day = 1; day <= DAYS; day++) {
      if (day === 3) f.records.edit(...f.edit(11, 1, 'OFF', START + 2 * DAY + 1000));
      if (day === 4) f.records.edit(...f.edit(11, 2, 'ON', START + 3 * DAY + 1000));
      records.push(Object.freeze({...f.records.closeDay(START + day * DAY)}));
    }
    assert.deepEqual(records.map(r => r.off), [11,11,12,11,11,11]);
    assert.deepEqual(relink(records), records);
    // The fixture keeps its evaluator key to itself and only signs histories
    // that verify. Signing defective ones needs a second synthetic evaluator.
    const evaluator = {id:'evalextra', role:'evaluator', ...generateKeyPairSync('ed25519'),
      from:0, until:Date.UTC(2050, 0, 1), human:false};
    const {privateKey, ...publicEntry} = evaluator;
    const authority = trust([...f.roster, publicEntry], f.witnessConfig(f.file));
    authority.remember(loadKeyRevocations(f.file, f.witness(f.file)));
    const signers = {lab:f.labs[0], provider:f.providers[0], evaluator, auditor:f.auditors[0]};
    const real = now => records.slice(0, dayAt(now));

    // Sign exactly what is asked, also when the history is defective.
    function fieldsFor(history, now, signal = 'ON', day = history.at(-1).day) {
      return leaseFields(f.scope(), {day, tip:history.at(-1).tip, signal}, Math.floor(now / STEP) * STEP);
    }
    function seats(fields, count = 8) {
      return f.council.slice(0, count).map(seat => signAs(seat, 'trial-window', fields));
    }
    function on(now, history = real(now), day) {
      const fields = fieldsFor(history, now, 'ON', day);
      const packet = {history, quorum:seats(fields)};
      for (const role of Object.keys(PURPOSE)) packet[role] = signAs(signers[role], PURPOSE[role], fields);
      return packet;
    }
    // OFF needs only the history and the council, so no lab can suppress it.
    const off = (now, history) => ({history, quorum:seats(fieldsFor(history, now, 'OFF'))});
    // Day 3 already qualifies. A qualifying day 4 confirms the pause.
    const paused = now => change(real(now), 4, {off:12});
    return {f, authority, records, signers, real, fieldsFor, seats, on, off, paused};
  } catch (error) {
    f.cleanup();
    throw error;
  }
}

function providerContractExtra(label, openProvider) {
  let shared, sessions = 0;
  const world = () => shared ??= createWorld();
  after(() => shared?.f.cleanup());

  // One adapter with its own state and witness. Every check compares what is
  // allowed and when the lease expires, since no extra lease time is the rule.
  function start(t, authority = world().authority) {
    const w = world();
    const path = join(w.f.dir, 'extra-' + sessions++ + '.state');
    const witness = w.f.witness(path);
    const open = anchor => openProvider(path, w.f.scope(), authority, anchor, witness);
    let gate = open(checkpoint(w.records[0]));
    t.after(() => gate?.close());
    const session = {
      check(now, packet, allowed, expires, state, why) {
        const result = gate.check(now, packet);
        assert.deepEqual({allowed:result.allowed, expires:result.expires}, {allowed, expires}, why);
        if (state) assert([state].flat().includes(result.state), why + ', state ' + result.state);
      },
      reopen() {
        gate.close();
        gate = undefined;
        gate = open();
      },
      issue() { session.check(ISSUE, w.on(ISSUE), true, EXPIRY, 'issued', 'the first lease is issued'); }
    };
    return session;
  }

  // Evidence with one defect may neither start a lease nor renew a running
  // one. The same evidence without the defect then works in the same slot, so
  // the refusal has no other cause.
  function refuses(name, variants) {
    test(label + ': ' + name, t => {
      for (const [what, defective] of variants) {
        const session = start(t);
        session.check(ISSUE, defective(ISSUE), false, NEVER, null, what + ' must not start a lease');
        session.issue();
        session.check(RENEW, defective(RENEW), true, EXPIRY, null, what + ' must not renew');
        session.reopen();
        session.check(RENEW, undefined, true, EXPIRY, null, what + ' must not renew after reopening');
        session.check(RENEW, world().on(RENEW), true, RENEW + DAY, 'issued', 'correct evidence renews after ' + what);
      }
    });
  }

  // ---- OFF ------------------------------------------------------------------

  test(label + ': a confirmed OFF stops renewal and a later ON does not undo it', t => {
    const w = world(), session = start(t);
    session.issue();
    session.check(RENEW, w.off(RENEW, w.paused(RENEW)), true, EXPIRY, 'off', 'OFF adds no time');
    session.check(RENEW + 1, w.on(RENEW + 1), true, EXPIRY, 'off', 'ON for the same slot');
    session.check(RENEW + STEP, w.on(RENEW + STEP), true, EXPIRY, 'off', 'ON for the next slot');
    session.reopen();
    session.check(RENEW + 2 * STEP, w.on(RENEW + 2 * STEP), true, EXPIRY, 'off', 'ON for a later slot after reopening');
  });

  test(label + ': after OFF, covered work stays allowed only until the lease already issued expires', t => {
    const w = world(), session = start(t);
    session.issue();
    session.check(RENEW, w.off(RENEW, w.paused(RENEW)), true, EXPIRY, 'off', 'the issued lease keeps running');
    session.reopen();
    session.check(EXPIRY - 1, undefined, true, EXPIRY, 'off', 'the last covered millisecond');
    session.check(EXPIRY, undefined, false, EXPIRY, 'expired', 'covered work stops at expiry');
    session.check(EXPIRY + 1, w.on(EXPIRY + 1), false, EXPIRY, 'expired', 'ON after expiry');
    session.reopen();
    session.check(EXPIRY + STEP, w.on(EXPIRY + STEP), false, EXPIRY, 'expired', 'ON after expiry and reopening');
  });

  // After OFF or expiry nothing can renew. The provider should not even look:
  // looking costs signature checks, and it moves the stored checkpoint to a
  // day the lease never covered.
  test(label + ': once the lease is paused or over, later evidence is not looked at', t => {
    const w = world();
    let looked = 0;
    const counting = {...w.authority};
    for (const name of ['active', 'check', 'quorum'])
      counting[name] = (...args) => { looked++; return w.authority[name](...args); };

    // Paused. The evidence offered afterwards has no defect: it continues the
    // history the provider stored and carries eight valid seats. A provider
    // that still reads it has to check those signatures, and is caught here.
    // Evidence from another history would be dropped before any signature.
    const paused = start(t, counting);
    paused.issue();
    assert(looked > 0, 'issuing a lease looks at the evidence');
    paused.check(RENEW, w.off(RENEW, w.paused(RENEW)), true, EXPIRY, 'off', 'OFF adds no time');
    looked = 0;
    const later = RENEW + STEP, last = RENEW + 2 * STEP;
    paused.check(later, w.off(later, w.paused(later)), true, EXPIRY, 'off', 'valid OFF evidence after OFF');
    paused.check(later, w.on(later, w.paused(later)), true, EXPIRY, 'off', 'ON signed over the paused history');
    paused.check(later, w.on(later), true, EXPIRY, 'off', 'ON after OFF');
    paused.reopen();
    paused.check(last, w.off(last, w.paused(last)), true, EXPIRY, 'off', 'valid OFF evidence after OFF and reopening');
    paused.check(last, w.on(last), true, EXPIRY, 'off', 'ON after OFF and reopening');
    assert.equal(looked, 0, 'evidence was looked at after OFF');

    // The expiry instant, from both sides. One millisecond earlier the same
    // kind of evidence is read and renews. At the instant it is not read.
    const before = start(t, counting);
    before.issue();
    looked = 0;
    before.check(EXPIRY - 1, w.on(EXPIRY - 1), true, EXPIRY - STEP + DAY, 'issued', 'ON one millisecond before expiry renews');
    assert(looked > 0, 'evidence one millisecond before expiry is looked at');
    const instant = start(t, counting);
    instant.issue();
    looked = 0;
    instant.check(EXPIRY, w.on(EXPIRY), false, EXPIRY, 'expired', 'ON at the expiry instant');
    instant.reopen();
    instant.check(EXPIRY, w.on(EXPIRY), false, EXPIRY, 'expired', 'ON at the expiry instant, after reopening');
    assert.equal(looked, 0, 'evidence was looked at at the expiry instant');

    // Over, with no evidence at the instant and correct evidence afterwards.
    const over = start(t, counting);
    over.issue();
    over.check(EXPIRY, undefined, false, EXPIRY, 'expired', 'the lease runs out');
    looked = 0;
    over.check(EXPIRY + STEP, w.on(EXPIRY + STEP), false, EXPIRY, 'expired', 'ON after expiry');
    over.reopen();
    over.check(EXPIRY + 2 * STEP, w.on(EXPIRY + 2 * STEP), false, EXPIRY, 'expired', 'ON after expiry and reopening');
    assert.equal(looked, 0, 'evidence was looked at after expiry');
  });

  test(label + ': a first signal of OFF never issues a lease, also when ON follows', t => {
    const w = world(), session = start(t);
    session.check(RENEW, w.off(RENEW, w.paused(RENEW)), false, NEVER, 'off', 'OFF as the first signal');
    session.check(RENEW + 1, w.on(RENEW + 1), false, NEVER, STOPPED, 'ON for the same slot');
    session.reopen();
    session.check(RENEW + STEP, w.on(RENEW + STEP), false, NEVER, STOPPED, 'ON for the next slot after reopening');
  });

  test(label + ': a pause confirmed earlier in the history still gives OFF when a later day does not qualify', t => {
    const w = world();
    // Days 2 and 3 qualify and confirm the pause. Day 4 does not qualify.
    const history = change(w.real(RENEW), 2, {off:12});
    assert.deepEqual(history.map(r => r.off), [11,12,12,11]);
    const claimed = start(t);
    claimed.check(RENEW, w.on(RENEW, history), false, NEVER, null, 'signatures claiming ON for a paused history');
    const session = start(t);
    session.check(RENEW, w.off(RENEW, history), false, NEVER, 'off', 'the paused history gives OFF');
    session.reopen();
    session.check(RENEW + STEP, w.on(RENEW + STEP), false, NEVER, STOPPED, 'ON for the next slot after reopening');
  });

  refuses('a paused history that everyone signs as ON does not renew', [
    ['a paused history signed as ON', now => {
      const history = now === ISSUE ? change(world().real(now), 2, {off:12}) : world().paused(now);
      return world().on(now, history);
    }]
  ]);

  test(label + ': an OFF result with only seven council signatures changes nothing', t => {
    const w = world(), session = start(t);
    session.issue();
    const evidence = w.off(RENEW, w.paused(RENEW));
    session.check(RENEW, {...evidence, quorum:evidence.quorum.slice(1)}, true, EXPIRY, 'issued', 'unconfirmed OFF');
    session.check(RENEW, w.on(RENEW), true, RENEW + DAY, 'issued', 'a correct ON still renews');
  });

  // ---- Clock ----------------------------------------------------------------

  test(label + ': a clock that runs backwards during a lease ends in the fault state for good', t => {
    const w = world(), session = start(t);
    session.issue();
    session.check(ISSUE + 1000, undefined, true, EXPIRY, 'issued', 'time moves forward');
    session.check(ISSUE + 999, undefined, false, EXPIRY, 'fault', 'one millisecond backwards');
    session.check(ISSUE + 1000, undefined, false, EXPIRY, 'fault', 'the clock is right again');
    session.check(RENEW, w.on(RENEW), false, EXPIRY, 'fault', 'correct evidence after the fault');
    session.reopen();
    session.check(RENEW + STEP, w.on(RENEW + STEP), false, EXPIRY, 'fault', 'correct evidence after reopening');
  });

  test(label + ': a clock that runs backwards across a reopen ends in the fault state', t => {
    const w = world(), session = start(t);
    session.issue();
    session.check(ISSUE + 1000, undefined, true, EXPIRY, 'issued', 'time moves forward');
    session.reopen();
    session.check(ISSUE + 999, w.on(ISSUE + 999), false, EXPIRY, 'fault', 'one millisecond backwards after reopening');
    session.reopen();
    session.check(RENEW, w.on(RENEW), false, EXPIRY, 'fault', 'correct evidence after reopening again');
  });

  test(label + ': a clock that runs backwards before the first lease prevents any lease', t => {
    const w = world(), session = start(t);
    session.check(ISSUE + 1000, undefined, false, NEVER, 'new', 'no evidence yet');
    session.check(ISSUE + 999, w.on(ISSUE + 999), false, NEVER, 'fault', 'correct evidence at an earlier time');
    session.reopen();
    session.check(RENEW, w.on(RENEW), false, NEVER, 'fault', 'correct evidence after reopening');
  });

  // ---- Signatures of the lab, provider, evaluator and auditor ---------------

  for (const role of Object.keys(PURPOSE)) {
    refuses('evidence without the ' + role + ' signature does not renew', [
      ['a missing ' + role + ' signature', now => {
        const packet = world().on(now);
        delete packet[role];
        return packet;
      }]
    ]);
    const wrong = (what, proof) => [what, now => {
      const w = world();
      return {...w.on(now), [role]:proof(w, w.fieldsFor(w.real(now), now), now)};
    }];
    const variants = [
      wrong('a ' + role + ' signature for the previous slot', (w, fields, now) =>
        signAs(w.signers[role], PURPOSE[role], w.fieldsFor(w.real(now), now - STEP))),
      wrong('a ' + role + ' signature made for another purpose', (w, fields) =>
        signAs(w.signers[role], 'trial-window', fields)),
      wrong('a council member signing as ' + role, (w, fields) =>
        signAs(w.f.council[0], PURPOSE[role], fields)),
      wrong('another key using the name of the ' + role, (w, fields) =>
        signAs({...w.f.council[0], id:w.signers[role].id}, PURPOSE[role], fields))
    ];
    if (role === 'lab' || role === 'provider') {
      variants.push(wrong('a trusted ' + role + ' that is not enrolled here', (w, fields) =>
        signAs(w.f[role + 's'][1], PURPOSE[role], fields)));
    }
    refuses('evidence with a wrong ' + role + ' signature does not renew', variants);
  }

  // ---- Council --------------------------------------------------------------

  const council = (what, seats) => [what, now => {
    const w = world(), packet = w.on(now);
    return {...packet, quorum:seats(packet.quorum, w, w.fieldsFor(packet.history, now), now)};
  }];
  refuses('fewer than eight council signatures do not renew', [
    council('no council signature', () => []),
    council('seven council signatures', quorum => quorum.slice(1))
  ]);
  refuses('a council member who signs twice does not count twice', [
    council('seven members, one of them twice', quorum => [...quorum.slice(0, 7), quorum[0]]),
    council('one member eight times', quorum => Array(8).fill(quorum[0]))
  ]);
  refuses('eight council signatures of which one is wrong do not renew', [
    council('one seat signing the previous slot', (quorum, w, fields, now) =>
      [...quorum.slice(0, 7), signAs(w.f.council[7], 'trial-window', w.fieldsFor(w.real(now), now - STEP))]),
    council('an auditor in a council seat', (quorum, w, fields) =>
      [...quorum.slice(0, 7), signAs(w.f.auditors[1], 'trial-window', fields)])
  ]);

  // ---- History. All signatures match the defective history. -----------------

  // Sign with the day of the last record and with today, because a defective
  // adapter could expect either.
  const histories = (what, build) => [
    [what, now => world().on(now, build(now))],
    [what + ', signed for today', now => world().on(now, build(now), world().real(now).at(-1).day)]
  ];
  refuses('a history that ends before today does not renew',
    histories('a history that ends yesterday', now => world().real(now).slice(0, -1)));
  refuses('a history without the stored checkpoint does not renew', [
    ...histories('a history with another first day', now => change(world().real(now), 1, {off:10})),
    ...histories('a history that starts one day later', now => relink(world().real(now).slice(1)))
  ]);
  const withoutDay2 = now => world().real(now).filter((_, i) => i !== 1);
  refuses('a history with a missing day does not renew', [
    ...histories('a history without day 2, linked again', now => relink(withoutDay2(now))),
    ...histories('a history without day 2, original links', withoutDay2)
  ]);
  // Day 2 is altered and the later days stay as they were, so the last record,
  // the checkpoint and every signature are the correct ones.
  const alteredDay2 = (now, recompute) => world().real(now).map((record, i) => {
    if (i !== 1) return record;
    const next = {...record, off:10};
    if (recompute) next.tip = fingerprint(next);
    return next;
  });
  refuses('a history with an altered earlier day does not renew', [
    ['a changed count that no longer matches its fingerprint', now => world().on(now, alteredDay2(now, false))],
    ['a changed day that the next day does not link to', now => world().on(now, alteredDay2(now, true))]
  ]);
  refuses('a history with one issuer above 20% does not renew', [
    ...histories('an issuer at 21% today', now => change(world().real(now), dayAt(now), {largest:21})),
    ...histories('an issuer at 21% yesterday', now => change(world().real(now), dayAt(now) - 1, {largest:21}))
  ]);

  test(label + ': a history with one issuer at exactly 20% renews', t => {
    const w = world(), session = start(t);
    session.issue();
    const history = change(w.real(RENEW), 4, {largest:20});
    session.check(RENEW, w.on(RENEW, history), true, RENEW + DAY, 'issued', 'the cap is at most 20%');
  });

  // ---- Deadline -------------------------------------------------------------

  test(label + ': renewal within the same six-hour slot does not move the deadline', t => {
    const w = world(), session = start(t);
    const late = ISSUE + STEP / 2;
    session.check(late, w.on(late), true, EXPIRY, 'issued', 'the lease counts from the start of the slot');
    session.check(late, w.on(late), true, EXPIRY, 'issued', 'the same evidence again');
    session.check(RENEW - 1, w.on(RENEW - 1), true, EXPIRY, 'issued', 'the last millisecond of the slot');
    session.reopen();
    session.check(RENEW - 1, w.on(RENEW - 1), true, EXPIRY, 'issued', 'the same slot after reopening');
    session.check(RENEW, w.on(RENEW - 1), true, EXPIRY, 'issued', 'evidence for the old slot in the next slot');
    session.check(RENEW, w.on(RENEW), true, RENEW + DAY, 'issued', 'the next slot renews once');
    session.check(RENEW + 1, w.on(RENEW + 1), true, RENEW + DAY, 'issued', 'and only once');
  });

  for (const [when, time] of [['at expiry', EXPIRY], ['one millisecond after expiry', EXPIRY + 1],
    ['one slot after expiry', EXPIRY + STEP]]) {
    test(label + ': correct evidence ' + when + ' does not renew, also after reopening', t => {
      const w = world();
      for (const reopenFirst of [false, true]) {
        const session = start(t);
        session.issue();
        session.check(EXPIRY - 1, undefined, true, EXPIRY, 'issued', 'the last covered millisecond');
        if (reopenFirst) session.reopen();
        session.check(time, w.on(time), false, EXPIRY, 'expired', 'correct evidence ' + when);
        session.reopen();
        session.check(time + STEP, w.on(time + STEP), false, EXPIRY, 'expired', 'correct evidence one slot later');
      }
    });
  }
}

module.exports = {providerContractExtra};
