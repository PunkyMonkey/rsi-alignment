// Checks that HOLD UP. REPRODUCED here means every attempt was refused.
'use strict';
const {join} = require('node:path');
const {reproduce, attempt} = require('./run.cjs');
const {START, checkpoint} = require('../../../../tests/support/fixtures.cjs');
const {DAY, STEP, signAs, trust} = require('../../../../reference/proofs.cjs');
const {provider, leaseFields} = require('../../../../reference/provider.cjs');
reproduce('replay under another label, subject or context and quorum padding are all refused', f => {
  let good = true;
  const refuse = (name, wanted, body) => {
    const got = attempt(body); console.log(name + ':', got);
    if (!wanted.test(got)) good = false;
  };
  f.populate(5);
  const w = START + 60000, h = f.holders[0];
  const edit = f.edit(0, 1, 'WITHDRAW'), status = f.status(0, 1);
  refuse('status request as edit', /^rejected/, () => f.records.edit(status[0], status[1], START));
  const statusOnEdit = signAs(h, 'withdrawal-status', edit[0]);
  refuse('edit fields under status label', /bad signature/, () => f.records.edit(edit[0], statusOnEdit, START));
  refuse('edit label on status', /bad signature/, () => f.records.withdrawalStatus(status[0], signAs(h, 'edit', status[0]), START));
  refuse('another holder, name changed', /bad signature/, () => f.records.edit([f.holders[1].id, ...edit[0].slice(1)], {...edit[1], id:f.holders[1].id}, START));
  refuse('another revision', /bad signature/, () => f.records.edit([h.id, 2, 'WITHDRAW', START, w], edit[1], START));
  refuse('another window', /bad signature/, () => f.records.edit([h.id, 1, 'WITHDRAW', START, w - 1], edit[1], START));
  const cred = f.credential(0);
  refuse('credential as edit', /^rejected/, () => f.records.edit(cred[0], cred[2], START));
  refuse('credential replayed', /duplicate or invalid renewal/, () => f.records.enroll(...cred));
  const renewal = f.credential(0, f.issuers[0], 2, START, START + 90*DAY);
  refuse('acceptance moved to another issuer', /bad signature/, () =>
    f.records.enroll(renewal[0], signAs(f.issuers[1], 'credential', renewal[0]), renewal[2], START));
  refuse('credential signature as revocation', /^rejected/, () => f.records.revoke([h.id, 1], cred[1], START));
  f.records.edit(...edit);
  refuse('withdraw then replayed old OFF edit', /stale revision/, () => f.records.edit(...f.edit(0, 0, 'OFF')));

  f.records.closeDay(START + DAY); f.records.closeDay(START + 2*DAY);
  const now = START + 2*DAY, history = f.records.history(), anchor = checkpoint(history[0]);
  const packet = f.packet(0, now), base = packet.quorum;
  const fields = leaseFields(f.scope(), {day:now/DAY, tip:history.at(-1).tip, signal:'ON'}, now);
  const sig = (i, x = fields, kind = 'trial-window') => signAs(f.council[i], kind, x);
  let n = 0;
  const run = (authority, p, at = now, scope = f.scope()) => {
    const path = join(f.dir, 'p' + n++ + '.sqlite');
    const store = provider(path, scope, authority, anchor, f.witness(path));
    try { return store.check(at, p).event; } finally { store.close(); }
  };
  const deny = (name, authority, p, at, scope) => refuse(name, /^ok "withheld"$/, () => run(authority, p, at, scope));
  refuse('control, untouched packet', /^ok "renewed"$/, () => run(f.authority, packet));
  deny('next six-hour slot', f.authority, packet, now + STEP);
  deny('other provider', f.authority, packet, now, f.scope(1));
  const off = [...fields.slice(0, -1), 'OFF'];
  deny('council signatures for OFF used as ON', f.authority, {...packet, quorum:base.map((_, i) => sig(i, off))});
  deny('council signatures for another tip', f.authority, {...packet, quorum:base.map((_, i) => sig(i, fields.map((v, j) => j === 8 ? '0'.repeat(64) : v)))});
  deny('lab signature under another label', f.authority, {...packet, lab:signAs(f.labs[0], 'enrolled', fields)});
  deny('seven signatures', f.authority, {...packet, quorum:base.slice(0, 7)});
  deny('seven plus a repeat', f.authority, {...packet, quorum:[...base.slice(0, 7), base[0]]});
  deny('seven plus one key under a second name', f.authority, {...packet, quorum:[...base.slice(0, 7), {...base[0], id:'council8'}]});
  deny('seven plus an issuer', f.authority, {...packet, quorum:[...base.slice(0, 7), signAs(f.issuers[0], 'trial-window', fields)]});
  deny('seven plus an unknown name', f.authority, {...packet, quorum:[...base.slice(0, 7), {...base[7], id:'nobody'}]});
  const expired = trust(f.roster.map(e => e.id === 'council7' ? {...e, until:now} : e));
  deny('seven plus an expired seat', expired, packet);
  deny('eight good plus one bad (strict, not a forgery)', f.authority, {...packet, quorum:[...base, {...base[0], id:'council8'}]});
  refuse('roster with one key in two seats', /duplicate or invalid seat/, () =>
    trust(f.roster.map(e => e.id === 'council1' ? {...e, publicKey:f.council[0].publicKey} : e)));
  return good;
});
