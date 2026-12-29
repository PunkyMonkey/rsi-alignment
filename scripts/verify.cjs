// Portable test discovery, including on systems without shell glob expansion.
'use strict';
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
