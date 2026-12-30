// Claim: REVIEW.md says that another open tab should show a saved change. The
// page's "storage" listener does that, and tests/settings.test.cjs still
// passes when the listener is deleted. Works on a scratch copy only.
'use strict';
const {join} = require('node:path');
const {cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} = require('node:fs');
const {spawnSync} = require('node:child_process');
const root = join(__dirname, '../../../..');
mkdirSync('/tmp/pm-mutants', {recursive: true});
const dir = mkdtempSync('/tmp/pm-mutants/tabs-');
try {
  for (const part of ['core', 'demo', 'tests']) cpSync(join(root, part), join(dir, part), {recursive: true});
  const run = () => spawnSync(process.execPath, ['--test', 'tests/settings.test.cjs'], {cwd: dir, encoding: 'utf8'}).status;
  const before = run();
  const page = join(dir, 'demo/index.html');
  const html = readFileSync(page, 'utf8');
  const changed = html.replace(/  window\.addEventListener\("storage"[\s\S]*?\n  }\);\n/, '');
  writeFileSync(page, changed);
  const after = run();
  const mentions = readFileSync(join(root, 'scripts/check-demo.cjs'), 'utf8').match(/window\/new|newWindow|'\/window'/g);
  console.log('listener removed from the copy:', changed.length < html.length);
  console.log('settings tests, exit status with listener:', before, ' without:', after);
  console.log('second browser window opened by check-demo.cjs:', Boolean(mentions));
  const ok = changed.length < html.length && before === 0 && after === 0 && !mentions;
  console.log(ok ? 'REPRODUCED' : 'NOT REPRODUCED');
  process.exitCode = ok ? 0 : 1;
} finally { rmSync(dir, {recursive: true, force: true}); }
