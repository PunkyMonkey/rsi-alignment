// Runs every reproduction in this folder. Also exports the small helpers they share.
// Synthetic fixtures only. Nothing here changes repository code.
'use strict';
const {spawnSync} = require('node:child_process');
const {readdirSync} = require('node:fs');
const {join} = require('node:path');

// The body returns true only when the described behaviour was observed.
function reproduce(title, body) {
  const {fixture} = require('../../../../tests/support/fixtures.cjs');
  const f = fixture();
  let seen = false;
  try { seen = body(f) === true; }
  catch (error) { console.log('unexpected error:', error.stack); }
  finally { f.cleanup(); }
  console.log((seen ? 'REPRODUCED: ' : 'NOT REPRODUCED: ') + title);
  process.exitCode = seen ? 0 : 1;
}
// Returns 'ok <value>' or the first line of the error.
function attempt(f) {
  try { return 'ok ' + JSON.stringify(f()); }
  catch (error) { return 'rejected: ' + error.message.split('\n')[0]; }
}
// A second client whose witness is unreachable once `allowed` writes have passed.
function interrupted(f, allowed) {
  const {registry} = require('../../../../reference/registry.cjs');
  const link = f.witness(f.file);
  return registry(f.file, f.authority, f.secret, undefined, {...link, exchange(request) {
    if (request.next !== null && allowed-- <= 0) throw new Error('synthetic witness outage');
    return link.exchange(request);
  }});
}
module.exports = {reproduce, attempt, interrupted};

if (require.main === module) {
  let failed = 0;
  for (const name of readdirSync(__dirname).filter(n => /^\d\d-.*\.cjs$/.test(n)).sort()) {
    console.log('== ' + name);
    const child = spawnSync(process.execPath, [join(__dirname, name)], {encoding:'utf8', timeout:120000});
    process.stdout.write(child.stdout + child.stderr);
    if (child.status !== 0) failed++;
  }
  console.log(failed ? failed + ' script(s) did not reproduce' : 'all scripts reproduced');
  process.exitCode = failed ? 1 : 0;
}
