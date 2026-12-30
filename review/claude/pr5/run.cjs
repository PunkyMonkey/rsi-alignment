// Runs every check in this folder. Use Node.js 24.
'use strict';
const {spawnSync} = require('node:child_process');
const {readdirSync} = require('node:fs');
const {join} = require('node:path');
let failed = 0;
for (const name of readdirSync(__dirname).filter(n => /^\d\d.*\.cjs$/.test(n)).sort()) {
  console.log('== ' + name);
  const done = spawnSync(process.execPath, [join(__dirname, name)], {stdio:'inherit', timeout:300000});
  if (done.status !== 0) { failed++; console.log('did not run to the end, exit ' + done.status); }
}
process.exitCode = failed ? 1 : 0;
