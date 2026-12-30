// Observations cited by TABLE.md rows that are not classified "code differs".
'use strict';
const {join} = require('node:path');
const {fixture, START, checkpoint} = require('../../../tests/support/fixtures.cjs');
const {DAY, STEP, SUNSET, signAs, trust, keyId} = require('../../../reference/proofs.cjs');
const {registry} = require('../../../reference/registry.cjs');
const {provider} = require('../../../reference/provider.cjs');
const {decision} = require('../../../reference/tally.cjs');
const attempt = f => { try { return f(); } catch (e) { return 'refused: ' + e.message.split('\n')[0]; } };
function probe(name, run) {
  const f = fixture();
  const open = [];
  try { console.log(name); run(f, (k, v) => console.log('  ' + k + ': ' + v), x => { open.push(x); return x; }); }
  finally { for (const x of open) x.close(); f.cleanup(); }
}
const now = START + 2 * DAY;
function gate(f, keep, off = 11) {
  f.populate(off);
  const anchor = checkpoint(f.records.closeDay(START + DAY));
  f.records.closeDay(now);
  const path = join(f.dir, 'probe.sqlite');
  return {path, g: keep(provider(path, f.scope(), f.authority, anchor, f.witness(path)))};
}

probe('P1 registration spike', (f, say) => {
  for (let i = 0; i < 80; i++) f.records.enroll(...f.credential(i, f.issuers[i % 5]));
  const first = f.records.closeDay(START + DAY);
  for (let i = 80; i < 100; i++) f.records.enroll(...f.credential(i, f.issuers[5], 1, START + DAY));
  const second = f.records.closeDay(START + 2 * DAY);
  say('new issuer enrolls 20 members in one millisecond', `eligible ${first.eligible} to ${second.eligible}, largest ${second.largest}`);
  say('decision', decision(f.records.history(), checkpoint(first), second.day).signal);
});
probe('P2 lost holder key', (f, say) => {
  f.records.enroll(...f.credential(0));
  f.records.edit(...f.edit(0, 0, 'OFF'));
  const old = f.holders[0].id;
  f.holders[1].id = old; // the same person holding a replacement key
  say('issuer renews the tag with a new key', attempt(() => f.records.enroll(...f.credential(1, f.issuers[0], 2, START + 1))));
  say('next count still includes the old choice, OFF', f.records.closeDay(START + DAY).off);
  const fields = [old, 1];
  f.records.revoke(fields, signAs(f.issuers[0], 'revoke', fields), START + DAY);
  say('same tag, new key, after revocation', attempt(() => f.records.enroll(...f.credential(1, f.issuers[0], 2, START + DAY))));
  f.holders[1].id = 'replacement';
  say('a different tag with the new key, revision', attempt(() => f.records.enroll(...f.credential(1, f.issuers[0], 1, START + DAY))));
});
probe('P3 council term and human flag', (f, say) => {
  const seats = f.roster.filter(r => r.role === 'council');
  say('mandate length accepted, years', Math.round((seats[0].until - seats[0].from) / DAY / 365.25));
  const proofs = f.council.slice(0, 8).map(k => signAs(k, 'check', [1]));
  const sign = (roster, at) => attempt(() => { trust(roster).quorum('check', [1], proofs, at); return 'accepted'; });
  say('1 ms before 2046-01-01T00:00Z', sign(seats, SUNSET - 1));
  say('at 2046-01-01T00:00Z', sign(seats, SUNSET));
  say('same time, roster says human:false', sign(seats.map(s => ({...s, human: false})), SUNSET));
});
probe('P4 voting after the 2045 deadline', (f, say, keep) => {
  for (const human of [false, true]) {
    const authority = trust(f.roster.map(r => r.role === 'issuer' ? {...r, human} : r));
    const path = join(f.dir, 'late-' + human + '.sqlite');
    const start = SUNSET - DAY;
    const r = keep(registry(path, authority, f.secret, start, f.witness(path)));
    r.enroll(...f.credential(0, undefined, 1, start));
    r.edit(...f.edit(0, 0, 'OFF', start));
    say(`issuer marked human:${human}, cutoff at the deadline`, attempt(() => 'closed, OFF ' + r.closeDay(SUNSET).off));
    say(`issuer marked human:${human}, edit after the deadline`, attempt(() => 'accepted, revision ' + r.edit(...f.edit(0, 1, 'ON', SUNSET))));
  }
});
probe('P5 nine signatures, one from a removed seat', (f, say, keep) => {
  const {g} = gate(f, keep);
  const packet = f.packet(0, now);
  const {leaseFields} = require('../../../reference/provider.cjs');
  const result = decision(packet.history, checkpoint(packet.history[0]), now / DAY);
  const ninth = signAs(f.council[8], 'trial-window', leaseFields(f.scope(), result, now));
  f.authority.revoke('council8');
  say('eight valid plus the ninth', g.check(now, {...packet, quorum: [...packet.quorum, ninth]}).event);
  say('the same eight alone', g.check(now, packet).event);
});
probe('P6 a pause confirmed before the first lease', (f, say, keep) => {
  const {g} = gate(f, keep, 12);
  const one = g.check(now, f.packet(0, now)), two = g.check(now + 1);
  say('first check', JSON.stringify(one));
  say('1 ms later', JSON.stringify(two));
});
probe('P7 pause state after reopen', (f, say, keep) => {
  gate(f, keep);
  f.records.edit(...f.edit(11, 1, 'OFF', now));
  f.records.closeDay(now + DAY);
  const stop = now + 2 * DAY;
  // A provider takes a lease on day 3 and then receives the confirmed pause.
  const other = join(f.dir, 'second.sqlite');
  const rows = f.records.history();
  const open = anchor => provider(other, f.scope(), f.authority, anchor, f.witness(other));
  const h = open(checkpoint(rows[0]));
  h.check(now + DAY + STEP, f.packet(0, now + DAY + STEP));
  f.records.closeDay(stop);
  const paused = h.check(stop, f.packet(0, stop));
  h.close();
  const again = keep(open());
  say('state before reopen', paused.state);
  say('state after reopen, with no packet', again.check(stop + 1).state);
});
probe('P8 enrollment interrupted before witness acceptance', (f, say, keep) => {
  const w = f.witness(f.file);
  const failing = keep(registry(f.file, f.authority, f.secret, undefined,
    {...w, exchange(q) { if (q.next) throw new Error('connection lost'); return w.exchange(q); }}));
  say('enrollment', attempt(() => failing.enroll(...f.credential(0))));
  say('next cutoff, eligible', f.records.closeDay(START + DAY).eligible);
});
probe('P9 safety hold during a live lease', (f, say, keep) => {
  const {g} = gate(f, keep);
  g.check(now, f.packet(0, now));
  const {evaluator, ...held} = f.packet(0, now + STEP);
  void evaluator;
  const r = g.check(now + STEP, held);
  say('evaluator withholds approval six hours in', `${r.event}, allowed ${r.allowed}, hours left ${(r.expires - now - STEP) / 3600000}`);
});
probe('P10 what the registry keeps', (f, say) => {
  const {DatabaseSync} = require('node:sqlite');
  f.records.enroll(...f.credential(0, undefined, 1, START, START + 1000));
  f.records.edit(...f.edit(0, 0, 'OFF'));
  for (let d = 1; d <= 100; d++) f.records.closeDay(START + d * DAY);
  const db = new DatabaseSync(f.file);
  try { say('rows 100 days after a lapse', db.prepare('SELECT COUNT(*) n, MAX(length(sealed)) b FROM members').get().n);
    say('visible columns', db.prepare('PRAGMA table_info(members)').all().map(c => c.name).join(', ')); }
  finally { db.close(); }
});
