// Four simulated record keepers on one host. No real identities or outbound calls.
'use strict';
const assert = require('node:assert/strict');
const {generateKeyPairSync} = require('node:crypto');
const {join} = require('node:path');
const {fixture, START} = require('../tests/support/fixtures.cjs');
const {DAY, digest, signAs} = require('../reference/proofs.cjs');
const {KIND, disputeReports} = require('../reference/disputes.cjs');

const monday = START/DAY + 3; // 4 January 2027 at 00:00 UTC
function example() {
  const f = fixture();
  const keepers = Array.from({length:4},(_,i)=>({id:'keeper'+i,...generateKeyPairSync('ed25519')}));
  const roster = keepers.map(({id,publicKey})=>({id,publicKey}));
  const path = join(f.dir,'reports.sqlite');
  const witness = f.witness(path);
  const reports = disputeReports(path,witness,roster,monday);
  function packets(day, rows, ids = [0,1,2]) {
    const root = digest(rows);
    return ids.map(i=>({day, root, rows,
      proof:signAs(keepers[i],KIND,[witness.stream,day,root])}));
  }
  return {reports, roster, path, witness, packets, cleanup:f.cleanup};
}

function snapshot(off = 12) {
  return Array.from({length:100},(_,i)=>[
    'member'+String(i).padStart(3,'0'), 'issuer'+i%6, START, START+90*DAY, null,
    i < 20 ? [[START,i<off ? 'OFF' : 'ON']] : []
  ]);
}

function drill() {
  const {reports,packets,cleanup} = example();
  const tuesday = monday+1, wednesday = monday+2, thursday = monday+3;
  try {
    reports.advance(monday*DAY,packets(monday,snapshot()));
    const rows = snapshot();
    for (const row of rows.slice(8,12)) row[5].push([tuesday*DAY-1,'ON']);
    const late = packets(tuesday,rows);
    reports.advance(tuesday*DAY,late.slice(0,2));
    const restored = structuredClone(rows);
    for (const row of restored.slice(8,12)) row[5].push([wednesday*DAY-1,'OFF']);
    const wed = reports.advance(wednesday*DAY,packets(wednesday,restored));
    assert.deepEqual(wed.entries.map(e=>e.status),['verified','unverifiable','verified']);
    assert.equal(wed.pause,false);
    const thu = reports.advance(thursday*DAY,packets(thursday,restored));
    assert.equal(thu.pause,true);
    const corrected = reports.advance(thursday*DAY+1,late.slice(2));
    assert.deepEqual(corrected.entries.slice(0,4),thu.entries);
    assert.equal(corrected.entries[4].replaces,wed.entries[1].tip);
    assert.equal(corrected.pause,true);
    for (const row of corrected.entries) {
      const label = ['Monday','Tuesday','Wednesday','Thursday'][row.day-monday];
      const count = row.totals ? row.totals.off+' of '+row.totals.cast+' OFF' : 'unverifiable';
      console.log(label, row.replaces ? 'correction' : 'report', count);
    }
    console.log('PASS   Wednesday and Thursday established a pause. Global activation LOCKED.');
  } finally { reports.close(); cleanup(); }
}
if (require.main === module) drill();
module.exports = {example, snapshot, monday};
