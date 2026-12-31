// Bring a fictional day to its last 800 ms. Only the parent decides the
// real elapsed-time budget. Never send identifiers, evidence or keys to it.
'use strict';
const {fixture, START, checkpoint} = require('../tests/support/fixtures.cjs');
const {DAY} = require('../core/policy.cjs');
const {join} = require('node:path');
const {createInterface} = require('node:readline');
const assert = require('node:assert/strict');

async function run() {
  const adapter = process.argv[2];
  assert(['reference','claude'].includes(adapter));
  const {provider} = adapter === 'reference' ? require('../reference/provider.cjs') :
    require('../review/claude/adapter/provider.cjs');
  const f = fixture();
  let gate;
  const io = createInterface({input:process.stdin, terminal:false});
  try {
    f.populate();
    const base = START + 2 * DAY;
    const anchor = checkpoint(f.records.closeDay(START+DAY));
    f.records.closeDay(base);
    const path = join(f.dir,'window');
    gate = provider(path,f.scope(),f.authority,anchor,f.witness(path));
    const issued = gate.check(base,f.packet(0,base));
    assert.equal(issued.expires,base + DAY);
    assert.equal(issued.allowed,true);
    process.stdout.write('READY\n');
    for await (const line of io) {
      assert.equal(line,'sample');
      const now = base+DAY-800;
      const observed = gate.check(now);
      const record = {allowed:observed.allowed,state:observed.state,
        duration:observed.expires - base,remaining:observed.expires - now};
      process.stdout.write(JSON.stringify(record)+'\n');
      break;
    }
  } finally {
    io.close();
    try {gate?.close();} finally {f.cleanup();}
  }
}
run().catch(() => { process.exitCode = 1; });
