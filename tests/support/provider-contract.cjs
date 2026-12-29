// Reusable black-box checks for a synchronous local provider adapter.
// No private issuer, council, lab or holder keys pass into openProvider().
'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {join} = require('node:path');
const {DAY, STEP} = require('../../reference/proofs.cjs');
const {fixture, START, checkpoint} = require('./fixtures.cjs');

function providerContract(label, openProvider) {
  test(label + ' honors the signed provider contract across reopen and expiry', t => {
    const f = fixture();
    let gate;
    t.after(() => {
      try { gate?.close(); } finally { f.cleanup(); }
    });
    f.populate();
    const initial = checkpoint(f.records.closeDay(START + DAY));
    const now = START + 2 * DAY;
    f.records.closeDay(now);
    const path = join(f.dir, 'contract.sqlite');
    const witness = f.witness(path);
    let connected = true, loseReply = false;
    const open = anchor => openProvider(path, f.scope(), f.authority, anchor, {
      ...witness,
      exchange(request) {
        if (!connected) throw new Error('trial witness offline');
        const reply = witness.exchange(request);
        if (loseReply && request.next !== null) throw new Error('lost expiry reply');
        return reply;
      }
    });
    gate = open(initial);
    const valid = f.packet(0,now);
    assert.equal(gate.check(now).allowed,false);
    assert.equal(gate.check(now, f.packet(1,now)).allowed,false);
    assert.equal(gate.check(now, {...valid, quorum: valid.quorum.slice(1)}).allowed,false);
    const issued = gate.check(now,valid);
    assert.equal(issued.allowed,true);
    assert.equal(issued.expires, now+DAY);
    assert.equal(gate.check(now+1,valid).expires, now+DAY);
    connected = false;
    assert.throws(() => gate.check(now+2,valid), /trial witness offline/);
    connected = true;
    gate.close();
    gate = undefined;
    gate = open();
    const next = now+STEP;
    assert.equal(gate.check(next,valid).expires,now+DAY);
    const fresh = f.packet(0,next);
    assert.equal(gate.check(next,{...fresh,evaluator:valid.evaluator}).expires,now+DAY);
    assert.equal(gate.check(next,fresh).expires,next+DAY);
    f.records.closeDay(now+DAY);
    assert.equal(gate.check(next+DAY-1).allowed,true);
    loseReply = true;
    assert.throws(() => gate.check(next+DAY), /lost expiry reply/);
    gate.close();
    gate = undefined;
    loseReply = false;
    gate = open();
    const recovered = gate.check(next+DAY, f.packet(0,next+DAY));
    assert.equal(recovered.allowed,false);
    assert.equal(recovered.expires,next+DAY);
    assert.equal(recovered.state,'expired');
    assert.equal(gate.check(next+DAY+STEP, f.packet(0,next+DAY+STEP)).allowed,false);
  });
}
module.exports = {providerContract};
