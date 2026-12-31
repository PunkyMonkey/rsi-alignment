// Does the model test notice real defects? Each entry below is one change to
// a scratch copy of the tree. The copy lives in a temporary folder and is
// removed afterwards. Nothing in the repository is edited.
// The model test must report a mismatch for every one of them.
//
//   node review/claude/fuzz/registry-model-planted.cjs
'use strict';
const {cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync} = require('node:fs');
const {join} = require('node:path');
const {tmpdir} = require('node:os');
const {spawnSync} = require('node:child_process');
const root = join(__dirname, '../../..');

const planted = [
  ['a held choice no longer blocks a different choice', 'reference/registry.cjs',
    "assert(!conflict || action === 'WITHDRAW','pending consent requires signed retry');", ''],
  ['an accepted change is set aside instead of applied', 'reference/database.cjs',
    'if (matches(pending.next)) finish(pending);', 'if (matches(pending.next)) hold(prior,pending,false);'],
  ['a pending withdrawal is reported as unknown', 'reference/registry.cjs',
    "return (outstanding === scope+'.'+intent || held) ? 'pending' : 'unknown';", "return 'unknown';"],
  ['a repeated request is not recognised', 'reference/registry.cjs',
    'if (box.open(row).lastEdit === id) return row.revision; // lost acknowledgement', ''],
  ['an expired choice survives renewal', 'reference/registry.cjs',
    'old.validUntil > now ? choice : null', 'choice'],
  ['revoked members are still counted in the row scan', 'reference/registry.cjs',
    'if (row.revoked || row.validUntil <= cutoff) continue;', 'if (row.validUntil <= cutoff) continue;'],
  ['setting an edit aside skips the witness', 'reference/database.cjs',
    'if (propose) confirm(prior,next.tip);', 'if (propose) {}']
];

let missed = 0;
for (const [what, file, before, after] of planted) {
  const dir = mkdtempSync(join(tmpdir(), 'rsi-planted-'));
  try {
    for (const part of ['core', 'reference', 'tests', 'audit', 'scripts']) cpSync(join(root, part), join(dir, part), {recursive:true});
    const source = readFileSync(join(dir, file), 'utf8');
    if (source.split(before).length !== 2) {
      console.log('NOT APPLICABLE  ' + what + ' (' + file + ' differs at this revision)');
      continue;
    }
    writeFileSync(join(dir, file), source.replace(before, after));
    const run = spawnSync(process.execPath, [join(__dirname, 'registry-model.cjs'), '21', '30', '80', dir], {encoding:'utf8'});
    const noticed = run.status === 1 && run.stdout.includes('MISMATCH');
    if (!noticed) missed++;
    console.log((noticed ? 'NOTICED         ' : 'MISSED          ') + what);
  } finally { rmSync(dir, {recursive:true, force:true}); }
}
process.exitCode = missed ? 1 : 0;
