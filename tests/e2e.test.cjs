'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const {join} = require('node:path');

test('the end-to-end command runs the synthetic loop and exits cleanly', () => {
  const run = spawnSync(process.execPath, [join(__dirname, '..', 'e2e.cjs')],
    {encoding: 'utf8', timeout: 120000});
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /Global activation LOCKED/);
  assert.match(run.stdout, /covered stopped   protected ran/);
  assert.match(run.stdout, /Withdrawal   one choice removed/);
  assert.match(run.stdout, /^PASS   choices, count, lease, stop, withdrawal$/m);
});
