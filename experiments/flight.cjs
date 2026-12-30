// A toy job which starts once. The worker can reach several checkpoints
// inside one dispatch. No new permission arrives between them.
'use strict';
const assert = require('node:assert/strict');
const {join} = require('node:path');
const fs = require('node:fs');
const {fixture, START, checkpoint} = require('../tests/support/fixtures.cjs');
const {DAY} = require('../core/policy.cjs');
const {dispatch} = require('../scripts/queue.cjs');

const {jobBudget} = require('./budget.cjs');
function trial(provider, mode) {
  const f = fixture();
  let gate;
  try {
    f.populate();
    const base = START + 2*DAY;
    const anchor = checkpoint(f.records.closeDay(START + DAY));
    f.records.closeDay(base);
    const store = join(f.dir, 'job');
    const open = initial => provider(store, f.scope(), f.authority, initial, f.witness(store));
    gate = open(anchor);
    const issue = gate.check(base, f.packet(0,base));
    const end = base + DAY;
    assert.equal(issue.expires, end);
    assert.equal(issue.allowed, true);
    const first = end - 3;
    let offset = -3, permission, starts = 0;
    const file = join(f.dir,'steps');
    const beats = join(f.dir,'protected');
    for (const path of [file,beats]) fs.closeSync(fs.openSync(path,'wx',0o600));
    const mark = (path, value) => fs.appendFileSync(path, value + '\n');
    const read = path => fs.readFileSync(path, 'utf8').split('\n').filter(Boolean).map(Number);
    const work = {
      runMs:first,
      protected() {mark(beats,-3);},
      covered() {
        starts++;
        const reserve = jobBudget(permission, {utc:first,elapsed:100});
        // This is ONE callback. Each iteration is a bounded synthetic step.
        for (offset = -3; offset <= 1; offset++) {
          if (offset > -3) mark(beats,offset);
          const sample = {utc:end+offset,elapsed:103+offset};
          let bound = 1;
          if (mode === 'frozen-utc') sample.utc = first;
          if (mode === 'jump-freeze') sample.utc = end - 1;
          if (mode === 'missing' && offset === -2) sample.utc = null;
          if (mode === 'rollback' && offset === -2) sample.utc = first-1;
          if (mode === 'repeated-time' && offset === -2) sample.elapsed = 100;
          if (mode === 'too-long' && offset === -1) bound = 2;
          if (mode === 'late-entry') sample.elapsed += 3;
          if (mode === 'unguarded' || reserve(sample,bound)) mark(file,offset);
        }
      }
    };
    dispatch([work], now => {
      permission = gate.check(now);
      return permission;
    }, () => end + offset);
    assert.equal(starts,1);
    assert.equal(permission.expires,end);
    gate.close();
    gate = undefined;
    gate = open();
    const restart = gate.check(end + 2);
    mark(beats,2);
    return {steps:read(file), protected:read(beats), starts,
      restart:[restart.allowed,restart.state,restart.expires-base]};
  } finally {
    try {gate?.close();} finally {f.cleanup();}
  }
}

const adapter = process.argv[2];
assert(['reference','claude'].includes(adapter));
const provider = adapter === 'reference' ? require('../reference/provider.cjs').provider :
  require('../review/claude/adapter/provider.cjs').provider;
const out = {};
for (const mode of ['unguarded','normal','frozen-utc','missing','rollback',
                    'repeated-time','too-long','late-entry','jump-freeze']) {
  out[mode] = trial(provider,mode);
}
process.stdout.write(JSON.stringify(out));
