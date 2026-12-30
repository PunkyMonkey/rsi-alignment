// VERIFICATION.md:125-134 gives a four-field renewal request and calls it an allowlist.
'use strict';
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {leaseFields} = require('../../../reference/provider.cjs');
const doc = readFileSync(join(__dirname, '../../../docs/VERIFICATION.md'), 'utf8');
const sample = JSON.parse(doc.match(/```json\n([\s\S]*?)```/)[1]);
const result = {day: 1, tip: '0'.repeat(64), signal: 'ON'};
const attempt = scope => { try { leaseFields(scope, result, 0); return 'accepted'; } catch (e) { return 'refused: ' + e.message; } };
const four = attempt(sample), five = attempt({...sample, lab: 'lab0'});
console.log('  documented fields (' + Object.keys(sample).join(', ') + '): ' + four);
console.log('  the same plus lab: ' + five);
console.log((four === 'accepted' ? 'AGREES' : 'DIFFERS') + '   the reference provider scope needs five fields');
