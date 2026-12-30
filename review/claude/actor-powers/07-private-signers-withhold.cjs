// The lab, provider, evaluator or auditor withholds its signature.
'use strict';
const {script, lease, checkpoint, START, DAY, STEP, signAs, decision, leaseFields} = require('./run.cjs');
script('07 One private signature is missing', (f, say) => {
  f.populate(11);
  const first = f.records.closeDay(START+DAY), t = START+2*DAY; f.records.closeDay(t);
  const ok = [];
  const without = (now,role,i=0) => { const p = f.packet(i,now); delete p[role]; return p; };
  for (const role of ['lab','provider','evaluator','auditor']) {
    const g = f.gate(role, checkpoint(first)); g.check(t, f.packet(0,t));
    const held = g.check(t+STEP, without(t+STEP,role));
    const back = g.check(t+2*STEP, f.packet(0,t+2*STEP));
    say(role + ' withholds one slot, then signs', lease(held) + '; then ' + back.event);
    ok.push(held.event === 'withheld', held.allowed, back.event === 'renewed');
  }
  // Another auditor in the roster can stand in. There is only one evaluator.
  const g = f.gate('second', checkpoint(first)), p = f.packet(0,t);
  const fields = leaseFields(f.scope(), decision(p.history,checkpoint(first),t/DAY), t);
  const swap = g.check(t, {...p, auditor:signAs(f.auditors[1],'inspection-pass',fields)});
  say('auditor0 withholds, auditor1 signs', lease(swap));
  const others = g.check(t+STEP, without(t+STEP,'lab'));
  const two = f.gate('labtwo', checkpoint(first), 1).check(t+STEP, f.packet(1,t+STEP));
  say('lab0 withholds: lease of lab0', others.event); say('lab0 withholds: lease of lab1', two.event);
  const long = f.gate('long', checkpoint(first)); long.check(t, f.packet(0,t));
  f.records.closeDay(t+DAY);
  long.check(t+DAY, without(t+DAY,'evaluator'));
  const after = long.check(t+DAY+STEP, f.packet(0,t+DAY+STEP));
  say('evaluator withholds until the deadline, then signs', lease(after));
  return [...ok, swap.event === 'renewed', others.event === 'withheld', two.event === 'renewed', after.state === 'expired'];
});
script('07b An OFF without any private signature', (f, say) => {
  f.populate(11);
  const first = f.records.closeDay(START+DAY), t = START+2*DAY; f.records.closeDay(t);
  const g = f.gate('g', checkpoint(first)); g.check(t, f.packet(0,t));
  f.records.edit(...f.edit(11,1,'OFF',t));
  f.records.closeDay(t+DAY); const u = t+DAY;
  // keep the lease alive on the first qualifying day
  const h = f.gate('h', checkpoint(first)); h.check(u+STEP, f.packet(0,u+STEP));
  f.records.closeDay(u+DAY);
  const p = f.packet(0,u+DAY), r = h.check(u+DAY, p);
  say('packet holds', Object.keys(p).join(', ')); say('provider', lease(r));
  return [Object.keys(p).join() === 'history,quorum', r.state === 'off'];
});
