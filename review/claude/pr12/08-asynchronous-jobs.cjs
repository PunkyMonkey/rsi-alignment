// Claim: dispatch() accepts a job that returns a promise without waiting for it. A
// protected job that fails later is not reported and does not stop covered work.
// The pull request says the worker is synchronous. The code does not reject such a job.
'use strict';
const {dispatch, verdict} = require('./lib.cjs');
const unhandled = [];
process.on('unhandledRejection', e => unhandled.push(e.message));
const events = [];
let threw = false;
try {
  dispatch([0, 1].map(n => ({
    async protected() { await null; events.push('protected' + n + ' fails'); throw new Error('protected' + n); },
    covered() { events.push('covered' + n + ' starts'); }
  })), () => ({allowed: true, expires: 10}), () => 0);
} catch { threw = true; }
events.push('dispatch ' + (threw ? 'threw' : 'returned normally'));
let started = false;
dispatch([{protected() {}, covered() { started = true; }}], async () => ({allowed: true, expires: 10}), () => 0);
setImmediate(() => {
  console.log(JSON.stringify(events), 'unhandled:', JSON.stringify(unhandled));
  console.log('asynchronous provider check starts covered work:', started);
  verdict(!threw && unhandled.length === 2 && events[0] === 'covered0 starts');
});
