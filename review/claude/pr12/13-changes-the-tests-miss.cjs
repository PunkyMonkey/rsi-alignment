// Claim: some single-line changes that make dispatch() wrong pass its tests.
// Each change is made in a temporary copy of the tree, which is deleted.
// Add --full to run the whole suite on the changes that the two worker suites miss.
'use strict';
const {spawnSync} = require('node:child_process');
const {cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const {root, verdict} = require('./lib.cjs');
const changes = [
  ['covered work may start exactly at expiry', 'if (start < expires) jobs.covered();', 'if (start <= expires) jobs.covered();'],
  ['no deadline check before the start', 'if (start < expires) jobs.covered();', 'jobs.covered();'],
  ['reuse the first clock reading', 'const start = now();', 'const start = checkedAt;'],
  ['accept any truthy permission', 'if (result.allowed === true) {', 'if (result.allowed) {'],
  ['use the job label, not the clock', 'const result = check(checkedAt);', 'const result = check(jobs.runMs);'],
  ['keep doing covered work after an error', 'if (errors.length) continue;', ''],
  ['stop at the pair after an error', 'if (errors.length) continue;', 'if (errors.length) break;'],
  ['run each protected job twice', 'jobs.protected();', 'jobs.protected(); jobs.protected();'],
  ['take pairs from the back', 'queue.shift();', 'queue.pop();'],
  ['keep only the last error', 'errors.push(error);', 'errors[0] = error;'],
  ['report errors in reverse', 'errors.push(error);', 'errors.unshift(error);'],
  ['report only the first of several errors', "throw new AggregateError(errors, 'Queue dispatch failed');", 'throw errors[0];'],
  ['wrap a single error', 'if (errors.length === 1) throw errors[0];', ''],
  ['accept a clock that steps back in a pair', ' && start >= checkedAt', ''],
  ['accept a deadline that is not an integer', "assert(Number.isSafeInteger(expires), 'invalid lease deadline');", ''],
  ['accept an invalid first clock reading', "assert(Number.isSafeInteger(checkedAt) && checkedAt >= 0, 'invalid dispatch time');", ''],
  ['default clock always reads zero', 'now = Date.now', 'now = () => 0']
];
const copy = mkdtempSync(join(tmpdir(), 'pr12-changes-'));
let missed = 0;
try {
  cpSync(root, copy, {recursive: true, filter: p => !/(^|\/)(\.git|node_modules|review)$/.test(p.slice(root.length))});
  const file = join(copy, 'scripts/queue.cjs'), original = readFileSync(file, 'utf8');
  const all = readdirSync(join(copy, 'tests')).filter(n => n.endsWith('.test.cjs')).map(n => join('tests', n));
  const run = files => {
    const r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...files], {cwd: copy, encoding: 'utf8'});
    return {pass: r.status === 0, failed: (r.stdout.match(/^# fail (\d+)/m) ?? [])[1]};
  };
  const focused = ['tests/queue.test.cjs', 'tests/lease-timing.test.cjs'];
  if (!run(focused).pass) throw new Error('control failed: the unchanged worker must pass');
  for (const [name, from, to] of changes) {
    if (original.split(from).length !== 2) throw new Error('expected one match: ' + from);
    writeFileSync(file, original.replace(from, () => to));
    const r = run(focused);
    if (r.pass) missed++;
    let line = (r.pass ? 'MISSED' : 'caught').padEnd(8) + `${r.failed} failed  ${name}`;
    if (r.pass && process.argv.includes('--full')) { const f = run(all); line += `  | full suite: ${f.failed} failed`; }
    console.log(line);
  }
} finally { rmSync(copy, {recursive: true, force: true}); }
console.log(`${changes.length} changes, ${missed} missed`);
verdict(missed > 0);
