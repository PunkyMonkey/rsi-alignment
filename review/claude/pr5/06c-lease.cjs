// Does the deliberate block extend a provider's lease?
'use strict';
const {join} = require('node:path');
const {fixture, checkpoint} = require((process.env.RSI_TREE ?? '../../..') + '/tests/support/fixtures.cjs');
const {provider} = require((process.env.RSI_TREE ?? '../../..') + '/reference/provider.cjs');
const L = require('./lib.cjs');
const H = 3600000, D2 = L.START + 2 * L.DAY, D3 = D2 + L.DAY;
const f = fixture();
let gate;
try {
  f.populate(0);
  const first = f.records.closeDay(L.MIDNIGHT); f.records.closeDay(D2);
  const path = join(f.dir, 'lease.sqlite');
  gate = provider(path, f.scope(), f.authority, checkpoint(first), f.witness(path));
  const at = now => { const p = L.attempt(() => f.packet(0, now)); const x = gate.check(now, p.ok ? p.value : undefined);
    L.log(`day 3 ${(now - D2) / H} h`, `${x.event}, allowed ${x.allowed}, expires at ${(x.expires - D2) / H} h`); return x; };
  at(D2); const last = at(D2 + 18 * H);
  L.interrupted(f, 'before', r => r.revoke(...L.revocation(f, 0, D3 - 5000)));
  f.records.edit(...f.edit(0, 1, 'WITHDRAW', D3 - 4000));
  L.log('cutoff 3', L.counts(L.attempt(() => f.records.closeDay(D3))));
  const after = [D3, D3 + 6 * H, D3 + 18 * H - 1, D3 + 18 * H, D3 + 24 * H].map(at);
  L.verdict('a withheld count does not extend the lease and the lease stops at its old deadline',
    after.every(x => x.expires === last.expires || !x.allowed) && !after[3].allowed && !after[4].allowed);
} finally { gate?.close(); f.cleanup(); }
