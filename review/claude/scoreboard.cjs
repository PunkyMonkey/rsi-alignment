// One command that runs the review's checks against a checkout and prints
// where each finding stands. It reports. It does not pass or fail anything.
//
//   node review/claude/scoreboard.cjs            this checkout
//   node review/claude/scoreboard.cjs <tree>     the three checks that take a
//                                                checkout run against <tree>,
//                                                for example a checkout of PR 5
//
// Takes about six minutes. Needs Node.js 24 and python3. Synthetic data only.
// The Chrome check, the full mutation run and the PR 5 scripts are not run
// here. See README.md in this folder.
'use strict';
const {spawnSync} = require('node:child_process');
const {join, resolve} = require('node:path');
const here = __dirname;
const root = join(here, '../..');
const tree = process.argv[2] ? resolve(process.argv[2]) : root;
const node = process.execPath;

const count = (text, pattern) => (text.match(pattern) ?? []).length;
const last = text => text.trim().split('\n').filter(line => !/ExperimentalWarning|--trace-warnings/.test(line)).at(-1) ?? '';
const tests = text => {
  const number = key => Number((text.match(new RegExp('^ℹ ' + key + ' (\\d+)', 'm')) ?? [0, 0])[1]);
  return number('pass') + ' of ' + number('tests') + ' tests pass' + (number('todo') ? ', ' + number('todo') + ' open' : '');
};

const checks = [
  ['Eight failures from the first review', node, [join(here, 'run.cjs')],
    out => count(out, /^REPRODUCED/gm) + ' of 8 still reproduce'],
  ['A request delivered late', node, [join(here, 'adapter/repro-late-proposal.cjs'), '--contract', tree],
    out => count(out, /contract met/g) + ' of 3 cases keep working'],
  ['A cutoff far in the future', node, [join(here, 'pr5/07-far-future-cutoff.cjs'), '--contract', tree],
    out => /CONTRACT MET/.test(out) ? 'work continues at the actual time' : 'one wrong clock value is final'],
  ['Two revocations in one outage', node, [join(here, 'pr5/06d-two-revocations.cjs'), tree],
    out => /cutoff\s+: accepted/.test(out) ? 'the count is published with the second member in it' : 'the cutoff is refused'],
  ['Activation-lock guard', node, ['--test', join(root, 'tests/activation-lock.test.cjs')], tests],
  ['Extra provider contract checks', node, ['--test', join(root, 'tests/provider-contract-extra.test.cjs')], tests],
  ['Independent provider adapter', node, ['--test', join(root, 'tests/independent-adapter.test.cjs')], tests],
  ['Documents against code', node, [join(here, 'spec-conformance/run.cjs')],
    out => count(out, /^DIFFERS/gm) + ' scripts show a difference, ' + count(out, /^AGREES/gm) + ' agree'],
  ['What each party can do alone', node, [join(here, 'actor-powers/run.cjs')],
    out => count(out, /^SHOWN/gm) + ' behaviours shown, ' + count(out, /^NOT SHOWN/gm) + ' not shown'],
  ['Signing, trust and private storage', node, [join(here, 'crypto-privacy/repro/run.cjs')],
    out => count(out, /^REPRODUCED/gm) + ' scripts reproduce, ' + count(out, /^NOT REPRODUCED/gm) + ' do not'],
  ['Pull requests 6 to 11', node, [join(here, 'post-merge/repro/run.cjs')],
    out => count(out, /^REPRODUCED/gm) + ' scripts reproduce, ' + count(out, /^NOT REPRODUCED/gm) + ' do not'],
  ['Registry against a model, 10 sequences', node, [join(here, 'fuzz/registry-model.cjs'), '1', '10', '60'], last],
  ['Python port, portable examples', 'python3', ['-B', join(here, 'port/test_vectors.py')],
    out => /\nOK\s*$/.test(out) ? (out.match(/Ran \d+ tests/) ?? ['tests'])[0].replace('Ran ', '') + ' pass' : 'failed'],
  ['Unavailable-day proposal', node, ['--test', join(here, 'proposals/daily-v2.test.cjs')], tests],
  ['Withdrawal at midnight: lost reply and pending', node, [join(here, 'midnight/check.cjs'), tree], last]
];

const rows = [];
for (const [name, command, args, read] of checks) {
  process.stderr.write('running: ' + name + '\n');
  const done = spawnSync(command, args, {cwd:root, encoding:'utf8', timeout:420000,
    env:{...process.env, RSI_TREE:tree}, maxBuffer:64 * 1024 * 1024});
  const out = (done.stdout ?? '') + (done.stderr ?? '');
  let result;
  try { result = done.error ? 'did not run: ' + done.error.message : read(out); }
  catch (error) { result = 'could not read the output: ' + error.message; }
  rows.push([name, result]);
}

console.log('Checked against ' + tree + ' with Node.js ' + process.versions.node + '\n');
console.log('| Check | State |');
console.log('|---|---|');
for (const [name, result] of rows) console.log('| ' + name + ' | ' + result + ' |');
