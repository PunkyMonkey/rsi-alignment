// Runs every numbered script here in order. A nonzero exit means a script broke.
'use strict';
const {readdirSync} = require('node:fs');
const {spawnSync} = require('node:child_process');
const {join} = require('node:path');
let broken = 0;
for (const name of readdirSync(__dirname).filter(n => /^\d\d-.*\.cjs$/.test(n)).sort()) {
  console.log('\n== ' + name);
  const r = spawnSync(process.execPath, [join(__dirname, name)], {encoding: 'utf8'});
  process.stdout.write(r.stdout + r.stderr);
  if (r.status !== 0) { broken++; console.log('SCRIPT DID NOT FINISH, exit ' + r.status); }
}
console.log(`\n${broken} scripts did not finish`);
process.exitCode = broken ? 1 : 0;
