// Portable test discovery, including on systems without shell glob expansion.
'use strict';
if (Number(process.versions.node.split('.')[0]) < 24) {
  console.error(`Found Node.js ${process.version}. Use Node.js 24 or newer and rerun node scripts/verify.cjs.`);
  process.exit(1);
}

const {readdirSync} = require('node:fs');
const {spawnSync} = require('node:child_process');
const {join} = require('node:path');
const root = join(__dirname,'..');
const files = readdirSync(join(root, 'tests')).filter(name => name.endsWith('.test.cjs')).sort();
if (!files.length) throw new Error('No test suites found');
const result = spawnSync(process.execPath, ['--test', ...files.map(f => join('tests',f))],
  {cwd:root, stdio:'inherit'});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
