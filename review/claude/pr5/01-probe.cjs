'use strict';
const L = require('./lib.cjs');
const now = L.START + 1000;
const f = L.setup();
try {
  L.log('revocation of holder0', L.show(L.interrupted(f, 'before', r => r.revoke(...L.revocation(f, 0, now)))));
  const on = L.attempt(() => f.records.edit(...f.edit(0, 1, 'ON', now)));
  L.log('holder0 edits to ON', L.show(on));
  const [fields, proof] = f.edit(0, 1, 'ON', now);
  const forged = L.attempt(() => f.records.edit(fields, {...proof, signature:f.edit(1, 1, 'ON', now)[1].signature}, now));
  L.log('same edit with someone else\'s signature', L.show(forged));
  const other = L.attempt(() => f.edit(1, 1, 'ON', now) && f.records.edit(...f.edit(1, 1, 'ON', now)));
  L.log('unrelated holder1 edits to ON', L.show(other));
  L.log('holder0 after that unrelated write', L.member(f, 0));
} finally { f.cleanup(); }
const g = L.setup();
try {
  L.interrupted(g, 'before', r => r.revoke(...L.revocation(g, 0, now)));
  const on = L.attempt(() => g.records.edit(...g.edit(0, 1, 'ON', now)));
  const off = L.attempt(() => g.records.edit(...g.edit(0, 1, 'OFF', now)));
  const out = L.attempt(() => g.records.edit(...g.edit(0, 1, 'WITHDRAW', now)));
  L.log('fresh run, holder0 edits to ON', L.show(on));
  L.log('fresh run, holder0 edits to OFF', L.show(off));
  L.log('fresh run, holder0 withdraws', L.show(out));
  L.verdict('claim 1', !on.ok && /pending revocation requires signed retry/.test(on.error) && out.ok);
} finally { g.cleanup(); }
