// Five of twelve seats do not sign. Seven signatures remain, eight are needed.
'use strict';
const {script, lease, checkpoint, START, DAY, STEP, signal} = require('./run.cjs');
script('01 Five council seats withhold signatures', (f, say) => {
  f.populate(11);
  const first = f.records.closeDay(START+DAY), t0 = START+2*DAY;
  f.records.closeDay(t0);
  const short = f.gate('short', checkpoint(first)), long = f.gate('long', checkpoint(first));
  short.check(t0, f.packet(0,t0)); long.check(t0, f.packet(0,t0));
  const seven = now => { const p = f.packet(0,now); return {...p, quorum:p.quorum.slice(0,7)}; };
  let s, l;
  for (let k=1; k<=3; k++) { s = short.check(t0+k*STEP, seven(t0+k*STEP)); l = long.check(t0+k*STEP, seven(t0+k*STEP)); }
  say('after three withheld slots (18 hours)', lease(s));
  // The five sign again one second before the deadline, in the third slot.
  const back = short.check(t0+DAY-1000, f.packet(0,t0+DAY-1000));
  say('they sign again before the deadline', lease(back));
  f.records.closeDay(t0+DAY);
  l = long.check(t0+DAY, seven(t0+DAY));
  say('fourth slot also withheld (24 hours)', lease(l));
  const late = long.check(t0+DAY+STEP, f.packet(0,t0+DAY+STEP));
  say('all sign from 30 hours on, same provider store', lease(late));
  const fresh = f.gate('fresh', checkpoint(first)).check(t0+DAY+STEP, f.packet(0,t0+DAY+STEP));
  say('same packet, new provider store', lease(fresh));
  const sig = signal(f, first, (t0+DAY)/DAY);
  say('daily record meanwhile', f.records.history().length + ' days closed, result ' + sig.value);
  // An OFF that cannot reach eight signatures.
  const g = f.gate('off', checkpoint(first)), t = t0+DAY;
  g.check(t, f.packet(0,t));
  f.records.edit(...f.edit(11,1,'OFF',t));
  f.records.closeDay(t+DAY-0);
  g.check(t+DAY-0);
  const u = t+2*DAY; f.records.closeDay(u);
  const h = f.gate('off2', checkpoint(first));
  const p = f.packet(0,u);
  const noOff = h.check(u, {...p, quorum:p.quorum.slice(0,7)});
  say('real result is ' + signal(f,first,u/DAY).value + ', seven signatures', lease(noOff));
  return [s.allowed, back.event === 'renewed', l.state === 'expired', late.state === 'expired' && !late.allowed,
    fresh.event === 'renewed', sig.value === 'ON', signal(f,first,u/DAY).value === 'OFF', noOff.state === 'new' && !noOff.allowed];
});
