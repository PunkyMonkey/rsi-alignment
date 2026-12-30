// The only two unequal field values found that serialize to the same signed bytes.
'use strict';
const {reproduce, attempt} = require('./run.cjs');
const {START} = require('../../../../tests/support/fixtures.cjs');
const {signAs, checkSignature} = require('../../../../reference/proofs.cjs');
reproduce('0 and -0 are both accepted as fields and give the same signed bytes', f => {
  const h = f.holders[0];
  const same = signAs(h, 'edit', [h.id, 0]).signature === signAs(h, 'edit', [h.id, -0]).signature;
  const strings = signAs(h, 'edit', [h.id, 0]).signature === signAs(h, 'edit', [h.id, '0']).signature;
  // The registry treats them as equal too, so no second meaning arises.
  f.records.enroll(...f.credential(0));
  const [fields, proof, now] = f.edit(0, 0, 'OFF');
  const used = attempt(() => f.records.edit([fields[0], -0, ...fields.slice(2)], proof, now));
  const refused = [1.5, NaN, null, true, ['a'], {}, 'a b', 'a"', 'a\n', '\u0430', 2**53].map(x =>
    attempt(() => checkSignature(h.publicKey, 'edit', [h.id, x], proof))).every(s => s === 'rejected: field');
  console.log('0 and -0 same signature:', same, '| 0 and "0" same signature:', strings);
  console.log('edit with revision -0:', used, '| eleven other unusual values refused:', refused);
  return same && !strings && used === 'ok 1' && refused;
});
