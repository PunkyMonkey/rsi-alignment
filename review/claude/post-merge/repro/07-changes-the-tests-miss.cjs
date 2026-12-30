// Claim: these small wrong changes, made on scratch copies, pass every test file
// that loads the changed function. The full suite was run separately (REVIEW.md).
'use strict';
const {join} = require('node:path');
const {cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync} = require('node:fs');
const {spawnSync} = require('node:child_process');
const root = join(__dirname, '../../../..');
const cases = [
  ['covered runs in any state except expired', 'scripts/queue.cjs', 'if (result.allowed === true)', "if (result.state !== 'expired')", 'dispatch'],
  ['queue trial never reopens the provider', 'scripts/queue.cjs', '        gate.close();\n        gate = undefined;\n        gate = open();\n', '', 'dispatch'],
  ['status request may last 120 s', 'reference/registry.cjs', 'until-from <= 60000', 'until-from <= 120000', 'withdrawalStatus'],
  ['status ignores a revoked issuer', 'reference/registry.cjs', "      trust.active('issuer',row.issuer,now);\n", '', 'withdrawalStatus']
];
mkdirSync('/tmp/pm-mutants', {recursive: true});
let ok = true;
for (const [name, file, from, to, uses] of cases) {
  const dir = mkdtempSync('/tmp/pm-mutants/miss-');
  try {
    cpSync(root, dir, {recursive: true, filter: s => !['.git', 'review'].includes(s.slice(root.length + 1))});
    const path = join(dir, file), text = readFileSync(path, 'utf8');
    if (text.split(from).length !== 2) throw new Error('source text not found once: ' + name);
    const files = readdirSync(join(dir, 'tests')).filter(f => f.endsWith('.test.cjs') && readFileSync(join(dir, 'tests', f), 'utf8').includes(uses));
    writeFileSync(path, text.replace(from, () => to));
    const {status} = spawnSync(process.execPath, ['--test', ...files.map(f => 'tests/' + f)], {cwd: dir, encoding: 'utf8'});
    console.log('tests exit', status, '|', name, '|', files.join(' '));
    ok &&= files.length > 0 && status === 0;
  } finally { rmSync(dir, {recursive: true, force: true}); }
}
console.log(ok ? 'REPRODUCED' : 'NOT REPRODUCED');
process.exitCode = ok ? 0 : 1;
