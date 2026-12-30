// The registry operator supplies only a wrong time. Files and keys are untouched.
'use strict';
const {script, attempt, show, count, lease, checkpoint, START, DAY, STEP, signal, invent, OFFDAY, decision} = require('./run.cjs');
script('10a Two cutoffs closed in one moment confirm a pause', (f, say) => {
  f.populate(11);
  const r = f.records, first = r.closeDay(START+DAY), t = START+DAY+1000;
  r.edit(...f.edit(11,1,'OFF',t));               // 12 of 20 for one hour only
  r.closeDay(START+2*DAY); r.closeDay(START+3*DAY);
  const late = attempt(() => r.edit(...f.edit(11,2,'ON',t+3600000)));
  say('member returns to ON an hour later, true time', show(late));
  const s = signal(f,first,(START+3*DAY)/DAY);
  say('days 2 and 3', r.history().slice(1).map(count).join(' | ')); say('result for day 3', show(s));
  return [!late.ok, s.value === 'OFF'];
});
script('10b Cutoffs closed ahead keep an ON result while members change', (f, say) => {
  f.populate(11);
  const r = f.records, first = r.closeDay(START+DAY), t = START+DAY+1000;
  for (let k=2; k<=5; k++) r.closeDay(START+k*DAY);
  const edits = [11,12,13,14].map(i => attempt(() => r.edit(...f.edit(i,1,'OFF',t))));
  say('four members change to OFF on day 1, true time', edits.map(show).join('; '));
  const d3 = START+3*DAY, g = f.gate('g', checkpoint(first));
  const all = attempt(() => f.packet(0,d3)); say('council signs the whole record on day 3', all.ok ? 'accepted' : show(all));
  const cut = f.packet(0,d3, r.history().filter(x => x.day <= d3/DAY));
  const res = g.check(d3, cut); say('council signs the record up to day 3', lease(res));
  return [edits.every(e => !e.ok), !all.ok, res.event === 'renewed'];
});
script('10c The clock jumps ahead by more than one credential term', (f, say) => {
  f.populate(11);
  const r = f.records, first = r.closeDay(START+DAY);
  for (let k=2; k<=95; k++) r.closeDay(START+k*DAY);
  const last = r.history().at(-1), s = signal(f,first,last.day);
  say('days closed in one go', r.history().length + ', last day has ' + last.eligible + ' eligible'); say('decision on the last day', show(s));
  const real = START+DAY+STEP;
  const e = attempt(() => r.edit(...f.edit(0,1,'WITHDRAW',real))), n = attempt(() => r.enroll(...f.credential(0,undefined,2,real)));
  const c = attempt(() => r.closeDay(START+2*DAY));
  say('true time: withdrawal, renewal, cutoff', [e,n,c].map(show).join('; '));
  const later = START+95*DAY+1000;
  for (let i=0; i<100; i++) r.enroll(...f.credential(i,undefined,2,later));
  const next = r.closeDay(START+96*DAY), s2 = signal(f,first,next.day);
  say('true day 96, everyone renewed', next.eligible + ' eligible, decision ' + show(s2));
  return [last.eligible === 0, !s.ok, !e.ok, !n.ok, !c.ok, !s2.ok];
});
script('10d The clock stands still', (f, say) => {
  f.populate(11);
  const r = f.records, first = r.closeDay(START+DAY), t = START+2*DAY; r.closeDay(t);
  const g = f.gate('g', checkpoint(first)); g.check(t, f.packet(0,t));
  const frozen = t+1000, true1 = t+DAY+STEP, fields = f.edit(0,1,'WITHDRAW',true1);
  const e = attempt(() => r.edit(fields[0], fields[1], frozen)); say('withdrawal signed at the true time', show(e));
  const p = attempt(() => f.packet(0,true1)); say('packet for the next day', show(p));
  say('totals published', r.history().length);
  const x = g.check(t+DAY); say('provider with a true clock at 24 hours', lease(x));
  const h = f.gate('h', checkpoint(first)); h.check(t, f.packet(0,t));
  let ok = true; for (let k=0; k<50; k++) ok &&= h.check(frozen).allowed;
  say('provider that takes the same frozen clock, 50 checks, all allowed', ok);
  const b = f.gate('b', checkpoint(first)); b.check(t, f.packet(0,t));
  const back = b.check(t-1), after = b.check(t+STEP, f.packet(0,t+STEP));
  say('provider clock one millisecond back, then a valid packet', lease(back) + '; ' + lease(after));
  return [!e.ok, !p.ok, x.state === 'expired', ok, back.state === 'fault', !after.allowed];
});
