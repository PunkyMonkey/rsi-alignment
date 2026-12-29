// This gate only authorizes a fixed local trial task. There is no deployment API.
'use strict';
const assert = require('node:assert/strict');
const {DAY, STEP, token, natural, exact, digest} = require('./proofs.cjs');
const {openDatabase} = require('./database.cjs');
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

function provider(path, enrollment, trust, initialCheckpoint) {
  const scope = digest(scopeOf(enrollment));
  const state = openDatabase(path, initialCheckpoint !== undefined, ['SELECT * FROM lease ORDER BY id']);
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
      assert(['new','issued','off','fault','expired'].includes(row.state) &&
        natural(row.seen) && natural(row.expires) && row.expires <= row.seen + DAY, 'invalid state');
      const slot = Math.floor(now / STEP) * STEP;
      let event = 'withheld';
      if (now < row.seen) {
        row.state = 'fault';
      } else if (row.state !== 'fault') {
        if (row.state !== 'new' && now >= row.expires) {
          row.state = 'expired';
        } else if (row.state !== 'off' && packet) {
          let signal;
          try {
            signal = authorize(enrollment, {day: row.day, tip: row.tip}, packet, trust, now);
          } catch (error) {
            if (!(error instanceof assert.AssertionError || error instanceof TypeError)) throw error;
            // Unverifiable evidence never extends the deadline.
          }
          if (signal) {
            row.day = signal.day;
            row.tip = signal.tip;
            if (signal.signal === 'OFF') {
              row.state = 'off';
            } else if (slot > row.lastSlot) {
              row.lastSlot = slot;
              row.expires = slot + DAY; // Delayed delivery cannot move the deadline.
              row.state = 'issued';
              event = 'renewed';
            } else {
              event = 'already-applied';
            }
          }
        }
      }
      row.seen = Math.max(row.seen, now);
      db.prepare('UPDATE lease SET day=?,tip=?,seen=?,expires=?,lastSlot=?,state=? WHERE id=1')
        .run(row.day, row.tip, row.seen, row.expires, row.lastSlot, row.state);
      const allowed = ['issued','off'].includes(row.state) && now < row.expires;
      return {allowed, event, state: row.state, expires: row.expires};
    });
  }
  return {check, close: () => db.close()};
}

module.exports = {provider, leaseFields};
