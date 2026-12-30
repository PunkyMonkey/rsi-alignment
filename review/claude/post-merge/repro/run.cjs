// Runs every NN-name script here. Use Node.js 24: PATH=/tmp/n24/node_modules/.bin:$PATH
'use strict';
const {readdirSync} = require('node:fs');
const {spawnSync} = require('node:child_process');
const {join} = require('node:path');
let failed = 0;
for (const name of readdirSync(__dirname).filter(n => /^\d\d-.*\.(cjs|py)$/.test(n)).sort()) {
  const [cmd, args] = name.endsWith('.py') ? ['python3', ['-B']] : [process.execPath, []];
  const r = spawnSync(cmd, [...args, join(__dirname, name)], {encoding: 'utf8', timeout: 300000, env: {...process.env, NODE: process.execPath}});
  console.log('== ' + name + '  exit ' + r.status + '\n' + r.stdout + r.stderr);
  if (r.status !== 0) failed++;
}
console.log(failed ? failed + ' script(s) did not reproduce' : 'All scripts reproduced');
process.exitCode = failed ? 1 : 0;
