// Eight seats sign daily totals that the registry never published. The provider
// receives the totals inside the packet and never asks the registry.
'use strict';
const {script, lease, checkpoint, START, DAY, STEP, signal, invent, OFFDAY, ONDAY, count} = require('./run.cjs');
script('02 Eight council seats sign an invented history', (f, say) => {
  f.populate(11);
  const first = f.records.closeDay(START+DAY), t0 = START+2*DAY;
  f.records.closeDay(t0);
  const base = f.records.history();
  const only = p => ({history:p.history, quorum:p.quorum});

  // a. New provider store. Its checkpoint is day 1, so only day 2 is open to
  // invention, and two days in a row must qualify. It must be offered on day 3.
  const a = f.gate('a', checkpoint(first)), t3 = t0+DAY;
  f.records.closeDay(t3);
  const real = f.records.history();
  const lie = invent(real.slice(0,1), [OFFDAY, OFFDAY]);
  say('a. registry day 3', count(real[2]) + ', result ' + signal(f,first,t3/DAY).value);
  say('a. invented day 3', count(lie[2]));
  const ra = a.check(t3, only(f.packet(0,t3,lie)));
  say('a. store without a lease yet', lease(ra));
  const ra2 = a.check(t3+STEP, f.packet(0,t3+STEP));
  say('a. next slot, true history and all signatures', lease(ra2));

  // b. A running provider that renewed today has pinned today's true record.
  const b = f.gate('b', checkpoint(first));
  b.check(t3+3*STEP, f.packet(0,t3+3*STEP));
  const t4 = t3+DAY, one = invent(real, [OFFDAY]);
  f.records.closeDay(t4);
  let refused = 'none';
  try { f.packet(0,t4,one).quorum.length; } catch (e) { refused = e.message; }
  say('b. one invented OFF day after the pin gives', 'result ON, needs the four other signatures');
  const rb = b.check(t4, only(f.packet(0,t4,one)));
  say('b. offered with council signatures only', lease(rb));
  const expiry = b.check(t3+3*STEP+DAY);
  say('b. they sign nothing true; at the deadline', lease(expiry));
  const t5 = t4+DAY; f.records.closeDay(t5);
  const rb5 = b.check(t5, only(f.packet(0,t5,invent(real,[OFFDAY,OFFDAY]))));
  say('b. two invented OFF days, on day 5', lease(rb5));

  // c. A lease lasts at most 24 hours, so on day 5 no lease pinned on day 3 is
  // left. One invented day is enough only if the last true day qualified.
  // That case is run in part e below.

  // d. Can they issue a lease? ON also needs lab, provider, evaluator, auditor.
  const d = f.gate('d', checkpoint(first)), on = invent(real.slice(0,1), [ONDAY,ONDAY,ONDAY,ONDAY]);
  const full = f.packet(0,t5,on);
  const rd = d.check(t5, only(full));
  say('d. invented ON, council only', lease(rd));
  const missing = ['lab','provider','evaluator','auditor'].map(k => { const p = {...full}; delete p[k]; return d.check(t5,p).allowed; });
  say('d. with any one of the four others missing, allowed', missing.join(','));
  const rdf = d.check(t5, full);
  say('d. with all four others signing the same invention', lease(rdf));
  return [ra.state === 'off' && !ra.allowed, ra2.state === 'expired' && !ra2.allowed, rb.event === 'withheld' && rb.allowed,
    expiry.state === 'expired', rb5.state === 'expired', !rd.allowed, missing.every(x => !x), rdf.event === 'renewed', refused === 'none'];
});

script('02e One true qualifying day followed by one invented day', (f, say) => {
  f.populate(11);
  const first = f.records.closeDay(START+DAY);
  f.records.edit(...f.edit(11,1,'OFF',START+DAY));
  const t = START+2*DAY; f.records.closeDay(t);            // 12 of 20 OFF: qualifies once
  const g = f.gate('e', checkpoint(first)), last = t+3*STEP;
  const lab = g.check(last, f.packet(0,last));
  say('day 2 qualifies, renewal', lease(lab));
  f.records.edit(...f.edit(11,2,'ON',last));               // the member goes back to ON
  const n = t+DAY; f.records.closeDay(n);
  say('registry day 3', count(f.records.history()[2]) + ', result ' + signal(f,first,n/DAY).value);
  const lie = invent(f.records.history().slice(0,2), [OFFDAY]);
  const p = f.packet(0,n,lie);
  const r = g.check(n, {history:p.history, quorum:p.quorum});
  say('one invented day, running lease', lease(r));
  const again = g.check(n+STEP, f.packet(0,n+STEP));
  say('next slot, true ON history and all signatures', lease(again));
  return [lab.event === 'renewed', signal(f,first,n/DAY).value === 'ON', r.state === 'off', again.state === 'off' && again.expires === r.expires];
});

script('02f A real OFF hidden by an invented ON history', (f, say) => {
  f.populate(12);
  const first = f.records.closeDay(START+DAY), t = START+2*DAY; f.records.closeDay(t);
  const g = f.gate('f', checkpoint(first));
  const lie = invent([first], [ONDAY]), full = f.packet(0,t,lie);
  say('registry result', signal(f,first,t/DAY).value);
  const alone = g.check(t, {history:full.history, quorum:full.quorum});
  say('invented ON, council only', lease(alone));
  const all = g.check(t, full);
  say('invented ON with lab, provider, evaluator and auditor', lease(all));
  const truth = g.check(t+STEP, f.packet(0,t+STEP));
  say('next slot, the true signed OFF', lease(truth) + (truth.state === 'issued' ? ' (not recognised: the store has pinned the invention)' : ''));
  return [signal(f,first,t/DAY).value === 'OFF', !alone.allowed, all.event === 'renewed', truth.state === 'issued'];
});
