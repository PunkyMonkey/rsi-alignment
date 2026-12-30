// Question: does any combination of failures in four pairs break the order, run a job
// twice, skip a protected job, lose an error or allow covered work after an error?
'use strict';
const {dispatch, verdict} = require('./lib.cjs');
const kinds = [];
for (const p of ['ok', 'throw']) for (const c of ['allow', 'deny', 'throw']) for (const v of ['ok', 'throw']) kinds.push({p, c, v});
let total = 0, broken = 0;
for (let code = 0; code < kinds.length ** 4; code++) {
  const plan = [0, 1, 2, 3].map(i => kinds[Math.floor(code / kinds.length ** i) % kinds.length]);
  const events = [], thrown = [], want = [], wantErrors = [];
  let current;
  const step = (name, fail) => { events.push(name); if (fail) { const e = new Error(name); thrown.push(e); throw e; } };
  const queue = plan.map((k, i) => ({protected() { current = i; step('p' + i, k.p === 'throw'); },
    covered() { step('v' + i, k.v === 'throw'); }}));
  let got = [];
  try {
    dispatch(queue, () => { step('c' + current, plan[current].c === 'throw'); return {allowed: plan[current].c === 'allow', expires: 9}; }, () => 0);
  } catch (e) { got = e instanceof AggregateError ? e.errors : [e]; }
  // Independent statement of the expected behaviour.
  for (const [i, k] of plan.entries()) {
    want.push('p' + i);
    if (k.p === 'throw') { wantErrors.push('p' + i); continue; }
    if (wantErrors.length) continue;
    want.push('c' + i);
    if (k.c === 'throw') wantErrors.push('c' + i);
    if (k.c === 'allow') { want.push('v' + i); if (k.v === 'throw') wantErrors.push('v' + i); }
  }
  total++;
  if (events.join() !== want.join() || got.map(e => e.message).join() !== wantErrors.join() ||
      got.some((e, i) => e !== thrown[i]) || queue.length) broken++;
}
console.log(`${total} combinations, ${broken} broken`);
verdict(broken > 0);
