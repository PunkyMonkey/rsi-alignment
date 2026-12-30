// A credential and an edit signed once are accepted by two separate registries.
'use strict';
const {join} = require('node:path');
const {reproduce, attempt} = require('./run.cjs');
const {randomBytes} = require('node:crypto');
const {START} = require('../../../../tests/support/fixtures.cjs');
const {registry} = require('../../../../reference/registry.cjs');
reproduce('the same signed credential and edit work in a second registry', f => {
  const path = join(f.dir, 'second.sqlite'), key = randomBytes(32);
  const second = registry(path, f.authority, key, START, f.witness(path));
  try {
    const credential = f.credential(0), edit = f.edit(0, 0, 'OFF');
    const seen = [f.records, second].map(r => [attempt(() => r.enroll(...credential)), attempt(() => r.edit(...edit))]);
    console.log('first registry: ', seen[0].join(', '));
    console.log('second registry:', seen[1].join(', '));
    return seen.every(s => s[0] === 'ok 0' && s[1] === 'ok 1');
  } finally { second.close(); }
});
