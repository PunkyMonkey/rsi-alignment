// Run every comparison. Exit 0 means that all of them ran to the end.
'use strict';
const {readdirSync} = require('node:fs');
const {spawnSync} = require('node:child_process');
const {join} = require('node:path');
let failed = 0;
for (const name of readdirSync(__dirname).filter(n => /^\d\d-.*\.cjs$/.test(n)).sort()) {
  console.log('== ' + name);
  if (spawnSync(process.execPath, [join(__dirname, name)], {stdio: 'inherit'}).status !== 0) { failed++; console.log('DID NOT FINISH'); }
}
process.exitCode = failed ? 1 : 0;
