// Claim: check_queue.py accepts a trace typed by hand, and it accepts a trace from a
// worker whose new deadline check was removed. The altered worker exists only in a
// temporary copy, which is deleted.
'use strict';
const {spawnSync} = require('node:child_process');
const {cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const {root, DAY, verdict} = require('./lib.cjs');
const check = input => spawnSync('python3', ['-B', join(root, 'audit/check_queue.py')], {input, encoding: 'utf8'});
const row = (runMs, reopened, coveredRan) => ({queuedMs: 0, runMs, expiresMs: DAY, reopened, coveredRan, protectedRan: true});
const typed = check(JSON.stringify([row(0, false, true), row(DAY - 1, false, true), row(DAY, false, false), row(DAY + 1, true, false)]));
const real = check(spawnSync(process.execPath, [join(root, 'scripts/queue.cjs'), '--json'], {encoding: 'utf8'}).stdout);
const copy = mkdtempSync(join(tmpdir(), 'pr12-trace-'));
let weak;
try {
  for (const d of ['core', 'reference', 'scripts', 'tests']) cpSync(join(root, d), join(copy, d), {recursive: true});
  const file = join(copy, 'scripts/queue.cjs'), old = readFileSync(file, 'utf8');
  const next = old.replace('if (start < expires) jobs.covered();', 'jobs.covered();');
  if (next === old) throw new Error('line to change not found');
  writeFileSync(file, next);
  weak = check(spawnSync(process.execPath, [file, '--json'], {encoding: 'utf8'}).stdout);
} finally { rmSync(copy, {recursive: true, force: true}); }
const show = r => `exit ${r.status} ${(r.stdout + r.stderr).trim()}`;
console.log('real worker:             ', show(real));
console.log('typed by hand:           ', show(typed));
console.log('deadline check removed:  ', show(weak));
verdict(typed.status === 0 && weak.status === 0);
