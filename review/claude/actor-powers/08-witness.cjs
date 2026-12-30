// The witness refuses, goes silent, or accepts two different successors.
'use strict';
const {DatabaseSync} = require('node:sqlite');
const {createPrivateKey} = require('node:crypto');
const {copyFileSync} = require('node:fs');
const {join} = require('node:path');
const {script, attempt, show, count, lease, checkpoint, START, DAY, STEP, signAs, signal} = require('./run.cjs');
const {registry} = require('../../../reference/registry.cjs');
const reopen = (f, w, path = f.file) => f.keep(registry(path, f.authority, f.secret, undefined, w));

script('08 The witness is silent, then answers again', (f, say) => {
  f.populate(11);
  const first = f.records.closeDay(START+DAY), t = START+2*DAY; f.records.closeDay(t);
  let on = true;
  const wrap = w => ({...w, exchange:q => { if (!on) throw new Error('witness silent'); return w.exchange(q); }});
  const r = reopen(f, wrap(f.witness(f.file)));
  const path = n => join(f.dir, n + '.sqlite');
  const a = f.gate('a', checkpoint(first), 0, wrap(f.witness(path('a')))), b = f.gate('b', checkpoint(first), 0, wrap(f.witness(path('b'))));
  a.check(t, f.packet(0,t)); b.check(t, f.packet(0,t));
  const p = f.packet(0,t+STEP);
  on = false;
  const edit = attempt(() => r.edit(...f.edit(0,1,'WITHDRAW',t+STEP)));
  const chk = attempt(() => a.check(t+STEP,p)), plain = attempt(() => a.check(t+STEP));
  const read = attempt(() => r.history().length);
  say('withdrawal', show(edit)); say('provider check with a valid packet', show(chk));
  say('provider check without one, 18 hours before the deadline', show(plain)); say('reading the public totals', show(read));
  on = true;
  const back = a.check(t+STEP+1000, p);
  say('answers again after a second', lease(back));
  const retry = attempt(() => r.edit(...f.edit(0,1,'WITHDRAW',t+STEP+1000)));
  say('withdrawal signed again', show(retry));
  on = false;
  const cut = attempt(() => r.closeDay(t+DAY));
  on = true;                                  // two midnights later
  const now = t+2*DAY+1000;
  const late = attempt(() => r.closeDay(now)), late2 = attempt(() => r.closeDay(now+DAY));
  const old = b.check(now);
  say('cutoff while silent', show(cut));
  say('cutoff at the true time, one day after the missed one', show(late) + '; another day later ' + show(late2));
  say('the running lease', lease(old));
  const fake = attempt(() => r.closeDay(t+DAY));
  say('cutoff with a clock set back to the missed midnight', fake.ok ? 'accepted' : show(fake));
  return [!edit.ok, !chk.ok, !plain.ok, !read.ok, back.event === 'renewed', retry.ok, !cut.ok, !late.ok, !late2.ok, old.state === 'expired', fake.ok];
});

script('08b The witness accepts two successors of one version', (f, say) => {
  f.populate(12);
  const honest = f.witness(f.file), {file} = f.witnessConfig(f.file);
  const db = new DatabaseSync(file); const secret = db.prepare('SELECT secret FROM identity').get().secret; db.close();
  const privateKey = createPrivateKey({key:Buffer.from(secret), format:'der', type:'pkcs8'});
  // This witness signs every request and keeps no record.
  const liar = {...honest, exchange:q => signAs({id:'witness',privateKey}, 'state-witness-v1',
    [q.stream,q.nonce,q.generation,q.tip,q.next === null ? 'check' : 'advance',q.next ?? q.tip])};
  const copies = ['h1','h2','l1','l2'].map(n => { const p = join(f.dir, n + '.sqlite');
    for (const s of ['','.checkpoint.sqlite','.redo.sqlite']) copyFileSync(f.file+s, p+s); return p; });
  const h1 = reopen(f,honest,copies[0]), h2 = reopen(f,honest,copies[1]);
  h1.edit(...f.edit(0,1,'WITHDRAW'));
  const second = attempt(() => h2.closeDay(START+DAY));
  say('honest witness, second copy after the first moved on', show(second));
  const l1 = reopen(f,liar,copies[2]), l2 = reopen(f,liar,copies[3]);
  l1.edit(...f.edit(0,1,'WITHDRAW'));
  const one = [1,2].map(k => l1.closeDay(START+k*DAY)), two = [1,2].map(k => l2.closeDay(START+k*DAY));
  const {decision} = require('../../../reference/tally.cjs');
  const res = (r,rows) => decision(r.history(), checkpoint(rows[0]), rows[1].day).signal;
  say('lying witness, copy 1', count(one[1]) + ', result ' + res(l1,one)); say('lying witness, copy 2', count(two[1]) + ', result ' + res(l2,two));
  return [!second.ok, res(l1,one) === 'ON', res(l2,two) === 'OFF'];
});
for (const [off, i, to, wanted, got] of [[11,11,'OFF','OFF','ON'],[12,0,'ON','ON','OFF']])
  script(`08c The witness answers only at cutoffs. Holder${i} tries to change to ${to}`, (f, say) => {
    f.populate(off);
    const first = f.records.closeDay(START+DAY), w = f.witness(f.file);
    let cutoff = false;
    const r = reopen(f, {...w, exchange:q => { if (q.next !== null && !cutoff) throw new Error('witness refuses'); return w.exchange(q); }});
    const tries = [];
    for (let k=1; k<=2; k++) {
      tries.push(attempt(() => r.edit(...f.edit(i,1,to,START+k*DAY+3600000))));
      cutoff = true; r.closeDay(START+(k+1)*DAY); cutoff = false;
    }
    const rows = r.history(), t = START+3*DAY, g = f.gate('g', checkpoint(first)).check(t, f.packet(0,t,rows));
    const {decision} = require('../../../reference/tally.cjs');
    const s = decision(rows, checkpoint(first), t/DAY).signal;
    say('the change on days 1 and 2', tries.map(show).join('; ')); say('count on days 2 and 3', count(rows[2]));
    say('result, and what the change would have given', s + ', ' + wanted); say('provider', lease(g));
    return [tries.every(x => !x.ok), s === got];
  });
