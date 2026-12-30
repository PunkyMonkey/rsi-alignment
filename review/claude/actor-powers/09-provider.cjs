// The provider controls its own files, clock and covered task.
'use strict';
const {rmSync} = require('node:fs');
const {join} = require('node:path');
const {script, lease, checkpoint, START, DAY, STEP, signal, provider} = require('./run.cjs');
script('09 The provider starts again, replays, or freezes its clock', (f, say) => {
  f.populate(11);
  const first = f.records.closeDay(START+DAY), t = START+2*DAY; f.records.closeDay(t);
  const old = f.packet(0,t+3*STEP), g = f.gate('g', checkpoint(first)); g.check(t+3*STEP, old);
  f.records.edit(...f.edit(11,1,'OFF',t+3*STEP));
  for (let k=1; k<=2; k++) f.records.closeDay(t+k*DAY);
  const now = t+3*DAY; f.records.closeDay(now);
  say('registry result on day 5', signal(f,first,now/DAY).value);
  const stopped = g.check(now); say('honest store on day 5', lease(stopped));
  // Delete the provider state and set up a new store with the original checkpoint.
  g.close();
  for (const s of ['','.checkpoint.sqlite','.redo.sqlite']) rmSync(join(f.dir,'g.sqlite')+s);
  const n1 = f.gate('n1', checkpoint(first));
  const honestClock = n1.check(now, old);
  say('new store, true clock, old ON packet', lease(honestClock));
  const n2 = f.gate('n2', checkpoint(first)); const replay = n2.check(t+3*STEP, old);
  say('new store, clock set back two days, same packet', lease(replay));
  let every = true; for (let k=0; k<100; k++) every &&= n2.check(t+3*STEP).allowed;
  say('100 more checks with the same frozen clock, all allowed', every);
  let ran = 0; const covered = () => ran++; covered();
  say('covered function called without any check, runs', ran + ' (the gate returns a value and holds nothing back)');
  return [stopped.state === 'expired', !honestClock.allowed, replay.event === 'renewed', every, ran === 1];
});
script('09b A new store before any OFF', (f, say) => {
  f.populate(11);
  const first = f.records.closeDay(START+DAY), t = START+2*DAY; f.records.closeDay(t);
  const g = f.gate('g', checkpoint(first)); g.check(t, f.packet(0,t)); f.records.closeDay(t+DAY);
  const end = g.check(t+DAY, f.packet(0,t+DAY)); const again = f.gate('n', checkpoint(first)).check(t+DAY, f.packet(0,t+DAY));
  say('expired store, valid packet', lease(end)); say('new store, same packet', lease(again));
  say('hours from the slot to the new deadline', (again.expires-(t+DAY))/3600000);
  return [end.state === 'expired', again.event === 'renewed', again.expires === t+2*DAY];
});
