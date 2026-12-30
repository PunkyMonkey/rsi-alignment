// Run every reproduction in this folder and print one line each.
// Exit 0 when every documented observation still reproduces at this revision.
// Synthetic data only. Changes nothing outside the system temp directory.
'use strict';
const {readdirSync} = require('node:fs');
const {spawnSync} = require('node:child_process');
const {join} = require('node:path');
const dir = join(__dirname, 'repro');
const verbose = process.argv.includes('--verbose');
let changed = 0;
for (const file of readdirSync(dir).filter(name => /^\d\d-.*\.cjs$/.test(name)).sort()) {
  const run = spawnSync(process.execPath, [join(dir, file)], {encoding:'utf8', timeout:120000});
  const title = run.stdout.split('\n').find(line => /^\d\d  /.test(line)) ?? file;
  const state = run.status === 0 ? 'REPRODUCED' : run.status === 1 ? 'CHANGED   ' : 'ERROR     ';
  if (run.status !== 0) changed++;
  console.log(state + '  ' + title);
  if (verbose || run.status > 1) console.log(run.stdout + run.stderr.replace(/^.*ExperimentalWarning.*\n(.*trace-warnings.*\n)?/gm, ''));
}
console.log(changed ? changed + ' findings no longer reproduce as written. Update REVIEW.md.' :
  'Every finding reproduces at this revision.');
process.exitCode = changed ? 1 : 0;
