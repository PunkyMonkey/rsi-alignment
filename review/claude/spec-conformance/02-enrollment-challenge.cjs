// ARCHITECTURE_SPEC.md:141 asks for a fresh, action-bound challenge at enrollment and revalidation.
'use strict';
const {fixture, START} = require('../../../tests/support/fixtures.cjs');
const {DAY} = require('../../../reference/proofs.cjs');
const f = fixture();
try {
  // The holder signs enrollment and a later renewal on day 0. Both are submitted much later.
  const [fields, issuer, holder] = f.credential(0);
  const longer = f.credential(1, undefined, 1, START, START + 60 * DAY);
  const longerRenewal = f.credential(1, undefined, 2, START, START + 90 * DAY);
  for (let day = 1; day <= 50; day++) f.records.closeDay(START + day * DAY);
  const late = START + 50 * DAY;
  const outcome = [];
  for (const [label, request] of [['enrollment', [fields, issuer, holder]], ['other member', longer], ['its renewal', longerRenewal]]) {
    try { outcome.push(true); console.log('  ' + label + ' signed on day 0, submitted on day 50: accepted, revision ' + f.records.enroll(request[0], request[1], request[2], late)); }
    catch (e) { outcome[outcome.length - 1] = false; console.log('  ' + label + ' refused: ' + e.message); }
  }
  console.log((outcome.some(Boolean) ? 'DIFFERS' : 'AGREES') + '   ' + outcome.filter(Boolean).length +
    ' of 3 holder signatures aged 50 days accepted (an edit signature lasts 60 seconds)');
} finally { f.cleanup(); }
