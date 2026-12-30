// Shared helpers for the check scripts in this folder. Synthetic data only.
// Nothing here changes the registry. Interruptions wrap the witness connection.
'use strict';
const {DatabaseSync} = require('node:sqlite');
const {fixture, START} = require((process.env.RSI_TREE ?? '../../..') + '/tests/support/fixtures.cjs');
const {registry} = require((process.env.RSI_TREE ?? '../../..') + '/reference/registry.cjs');
const {DAY, signAs} = require((process.env.RSI_TREE ?? '../../..') + '/reference/proofs.cjs');

const MIDNIGHT = START + DAY;
const attempt = fn => {
  try { return {ok:true, value:fn()}; }
  catch (e) { return {ok:false, error:String(e.message).split('\n')[0], code:e.code}; }
};
const show = r => r.ok ? 'accepted ' + JSON.stringify(r.value ?? null) : 'refused: ' + (r.code ? r.code + ' ' : '') + r.error;
const sql = (path, run) => {
  const db = new DatabaseSync(path);
  try { return run(db); } finally { db.close(); }
};
// mode 'before': a request to advance is lost before the witness sees it.
// mode 'after': the witness accepts it and the reply is lost.
// mode 'down': the witness cannot be reached at all, not even for a check.
function interrupted(f, mode, action) {
  const cfg = f.witness(f.file);
  const client = registry(f.file, f.authority, f.secret, undefined, {...cfg, exchange: request => {
    if (mode === 'down' || (mode === 'before' && request.next !== null)) throw new Error('request lost');
    const reply = cfg.exchange(request);
    if (mode === 'after' && request.next !== null) throw new Error('reply lost');
    return reply;
  }});
  try { return attempt(() => action(client)); } finally { client.close(); }
}
const revocation = (f, i, now, serial = 1) => {
  const fields = [f.holders[i].id, serial];
  return [fields, signAs(f.issuers[i % f.issuers.length], 'revoke', fields), now];
};
// Six members, one per issuer. The listed choices are made at START.
function setup(choices = ['OFF','OFF','ON']) {
  const f = fixture();
  for (let i = 0; i < 6; i++) f.records.enroll(...f.credential(i));
  choices.forEach((c, i) => f.records.edit(...f.edit(i, 0, c)));
  return f;
}
const member = (f, i) => sql(f.file, db => ({...db.prepare('SELECT tag,serial,revoked,revision FROM members WHERE tag=?').get('holder' + i)}));
const holds = f => sql(f.file, db => db.prepare('SELECT openedDay,resolvedDay FROM held_revocations').all().map(r => ({...r})));
const proofs = f => sql(f.file, db => db.prepare('SELECT tag,revision FROM revocation_proofs').all().map(r => ({...r})));
const counts = r => r.ok ? `published eligible=${r.value.eligible} cast=${r.value.cast} off=${r.value.off}` : show(r);
function verdict(claim, ok) { console.log((ok ? 'CONFIRMED' : 'REFUTED') + ' ' + claim); }
const log = (label, value) => console.log('  ' + label + ': ' + (typeof value === 'string' ? value : JSON.stringify(value)));
module.exports = {START, DAY, MIDNIGHT, attempt, show, sql, interrupted, revocation, setup, member, holds, proofs, counts, verdict, log};
