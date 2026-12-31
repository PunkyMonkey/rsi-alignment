// The registry against a small model, on random sequences of enrollments,
// choices, withdrawals, renewals, revocations and cutoffs, with requests and
// replies lost along the way. This is a short run for the shared checklist.
// The full tool and its options: review/claude/fuzz/registry-model.cjs.
// RSI_MODEL_SEED changes the seed. Synthetic data only.
'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const {join} = require('node:path');

test('random registry histories with interruptions agree with the model at every step', () => {
  const seed = process.env.RSI_MODEL_SEED ?? '20261231';
  const run = spawnSync(process.execPath, [join(__dirname, '../review/claude/fuzz/registry-model.cjs'), seed, '24', '60'],
    {encoding: 'utf8', timeout: 240000});
  assert.equal(run.status, 0, (run.stdout + run.stderr).slice(-800));
  const found = run.stdout.match(/(\d+) sequences, (\d+) checked answers, (\d+) published days, (\d+) edits set aside, (\d+) mismatches/);
  assert(found, 'the model test printed no summary: ' + run.stdout.slice(-300));
  const [sequences, answers, days, aside, mismatches] = found.slice(1).map(Number);
  assert.equal(mismatches, 0);
  // The run means something only if it did real work.
  assert.equal(sequences, 24);
  assert(answers > 500 && days > 40 && aside > 10, run.stdout.trim());
});
