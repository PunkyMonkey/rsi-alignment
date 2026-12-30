// Claim (c). The mandate is tested at 00:00 UTC of the audited day only.
'use strict';
const {reproduce, attempt} = require('./run.cjs');
const {START} = require('../../../../tests/support/fixtures.cjs');
const {DAY, trust} = require('../../../../reference/proofs.cjs');
const {auditDay} = require('../../../../reference/coverage.cjs');
reproduce('an auditor whose mandate ended at 00:00:00.001 signs for the whole day', f => {
  const day = START / DAY, report = f.report(day), proofs = f.certify(report);
  const run = patch => attempt(() => auditDay(report, proofs, ['north','south'],
    trust(f.roster.map(e => e.id === 'auditor0' ? {...e, ...patch} : e)), day).independent);
  const late = run({until:START + 1}), ended = run({until:START}), begins = run({from:START + 1});
  console.log('ends 1 ms after midnight:', late);
  console.log('ends at midnight:', ended, '| begins 1 ms after midnight:', begins);
  return late === 'ok true' && /inactive mandate/.test(ended) && /inactive mandate/.test(begins);
});
