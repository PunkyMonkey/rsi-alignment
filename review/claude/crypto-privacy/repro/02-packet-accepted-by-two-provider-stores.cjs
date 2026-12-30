// The packet names an enrollment, not a provider store. After one store has
// expired, a newly created store for the same enrollment accepts a fresh packet.
'use strict';
const {join} = require('node:path');
const {reproduce} = require('./run.cjs');
const {START, checkpoint} = require('../../../../tests/support/fixtures.cjs');
const {DAY} = require('../../../../reference/proofs.cjs');
const {provider} = require('../../../../reference/provider.cjs');
reproduce('one packet starts a lease in two stores, and a new store undoes an expiry', f => {
  f.populate(5);
  f.records.closeDay(START + DAY);
  f.records.closeDay(START + 2*DAY);
  const anchor = checkpoint(f.records.history()[0]);
  const open = name => { const p = join(f.dir, name); return provider(p, f.scope(), f.authority, anchor, f.witness(p)); };
  const a = open('a.sqlite'), b = open('b.sqlite');
  let c;
  try {
    const now = START + 2*DAY, packet = f.packet(0, now);
    const first = a.check(now, packet), copy = b.check(now, packet);
    console.log('store a:', first.event, '| store b, same packet:', copy.event);
    f.records.closeDay(START + 3*DAY);
    const later = START + 3*DAY, fresh = f.packet(0, later);
    const dead = a.check(later, fresh);
    c = open('c.sqlite');
    const reborn = c.check(later, fresh);
    console.log('24 h later store a:', dead.state, '| new store c:', reborn.state, reborn.event);
    return copy.event === 'renewed' && dead.state === 'expired' && reborn.event === 'renewed';
  } finally { a.close(); b.close(); c?.close(); }
});
