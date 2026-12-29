// This gate only authorizes a fixed local trial task. There is no deployment API.
'use strict';
const assert = require('node:assert/strict');
const {DAY, STEP, token, natural, exact, digest} = require('./proofs.cjs');
const {openDatabase} = require('./database.cjs');
const {advanceLease} = require('../core/policy.cjs');
const {decision} = require('./tally.cjs');

function scopeOf(enrollment) {
  assert(exact(enrollment, ['provider','lab','release','capacity','revision']), 'enrollment');
  const {provider, lab, release, capacity, revision} = enrollment;
  const scope = [provider, lab, release, capacity, revision];
  assert(scope.every(token), 'invalid scope');
  return scope;
}

function leaseFields(enrollment, result, tick) {
  return [...scopeOf(enrollment), tick, tick + STEP, result.day, result.tip, result.signal];
}

// Quorum attests the aggregate and this particular rehearsal slot. A confirmed
// OFF cannot be suppressed by omitting a lab's signature on renewal evidence.
function authorize(enrollment, anchor, packet, trust, now) {
  const tick = Math.floor(now / STEP) * STEP;
  const result = decision(packet.history, anchor, Math.floor(now / DAY));
  const fields = leaseFields(enrollment, result, tick);
  trust.quorum('trial-window', fields, packet.quorum, now);
  if (result.signal === 'ON') {
    assert(exact(packet, ['history','quorum','lab','provider','evaluator','auditor']), 'renewal shape');
    assert.equal(trust.check('lab','release',fields,packet.lab,now), enrollment.lab);
    assert.equal(trust.check('provider','enrolled',fields,packet.provider,now), enrollment.provider);
    trust.check('evaluator','pass-no-hold',fields,packet.evaluator,now);
    trust.check('auditor','inspection-pass',fields,packet.auditor,now);
  }
  return result;
}

function provider(path, enrollment, trust, initialCheckpoint, witness) {
  const scope = digest(scopeOf(enrollment));
  const state = openDatabase(path, initialCheckpoint !== undefined, ['SELECT * FROM lease ORDER BY id'], witness);
  const {db} = state;
  if (initialCheckpoint !== undefined) state.initialize(() => {
    assert(natural(initialCheckpoint.day) && /^[0-9a-f]{64}$/.test(initialCheckpoint.tip), 'initial anchor');
    db.exec(`CREATE TABLE lease (
      id INTEGER PRIMARY KEY CHECK(id=1), scope TEXT, day INTEGER, tip TEXT,
      seen INTEGER, expires INTEGER, lastSlot INTEGER, state TEXT
    ) STRICT;`);
    db.prepare("INSERT INTO lease VALUES(1,?,?,?,0,0,-1,'new')")
      .run(scope, initialCheckpoint.day, initialCheckpoint.tip);
  });

  function check(now, packet) {
    assert(natural(now) && natural(now + DAY), 'invalid time');
    return state.write(() => {
      const row = db.prepare('SELECT * FROM lease WHERE id=1').get();
      assert(row && row.scope === scope && scope === digest(scopeOf(enrollment)), 'wrong enrollment');
      let result = null;
      if (packet && now >= row.seen && (row.state === 'new' || (row.state === 'issued' && now < row.expires))) {
        try {
          result = authorize(enrollment, {day:row.day, tip:row.tip}, packet, trust, now);
        } catch (error) {
          if (!(error instanceof assert.AssertionError || error instanceof TypeError)) throw error;
          // Unverifiable evidence never extends the deadline.
        }
      }
      const next = advanceLease(row, now, result?.signal ?? null);
      db.prepare('UPDATE lease SET day=?,tip=?,seen=?,expires=?,lastSlot=?,state=? WHERE id=1')
        .run(result?.day ?? row.day, result?.tip ?? row.tip, next.seen, next.expires, next.lastSlot, next.state);
      const {allowed, event, state:status, expires} = next;
      return {allowed, event, state:status, expires};
    }, {observed:now});
  }
  return {check, close: state.close};
}

module.exports = {provider, leaseFields};
