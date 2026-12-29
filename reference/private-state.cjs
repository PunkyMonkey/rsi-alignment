// Confidentiality for the local SQLite preference field only. Identifiers,
// issuer, validity, revision and access patterns remain visible to the host.
'use strict';
const assert = require('node:assert/strict');
const {createCipheriv, createDecipheriv, createHmac, randomBytes} = require('node:crypto');

function privateState(key) {
  assert(Buffer.isBuffer(key) && key.length === 32, 'trial storage key required');
  const localKey = Buffer.from(key);
  const id = createHmac('sha256', localKey).update('rsi/trial/storage-key-id/v1').digest('hex');
  const aad = row => Buffer.from(JSON.stringify(['rsi/trial/choice/v1', row.tag, row.holder,
    row.issuer, row.serial, row.validUntil, row.revoked, row.revision]));
  // Fixed length, including for unset and withdrawn choices. The idempotency
  // digest belongs inside the encrypted field because it depends on the choice.
  const values = [null,'ON','OFF'];
  function seal(row, choice = null, lastEdit = '0'.repeat(64)) {
    assert(values.includes(choice) && /^[0-9a-f]{64}$/.test(lastEdit));
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', localKey, iv, {authTagLength:16});
    cipher.setAAD(aad(row));
    const data = cipher.update(String(values.indexOf(choice)) + lastEdit, 'ascii');
    return Buffer.concat([iv, data, cipher.final(), cipher.getAuthTag()]);
  }
  function open(row) {
    const bytes = Buffer.from(row.sealed);
    assert.equal(bytes.length, 12 + 65 + 16, 'invalid sealed record');
    const decipher = createDecipheriv('aes-256-gcm', localKey, bytes.subarray(0,12), {authTagLength:16});
    decipher.setAAD(aad(row));
    decipher.setAuthTag(bytes.subarray(-16));
    const data = Buffer.concat([decipher.update(bytes.subarray(12,-16)), decipher.final()]).toString('ascii');
    assert(/^[012][0-9a-f]{64}$/.test(data), 'invalid private state');
    return {choice: values[Number(data[0])], lastEdit:data.slice(1)};
  }
  // A pending retry can match a new validity window for the same intent.
  // This local equality test never substitutes for verifying a fresh request.
  function retryId(kind, fields) {
    return createHmac('sha256',localKey)
      .update(JSON.stringify(['rsi/trial/retry/v1',kind,...fields])).digest('hex');
  }
  return {id, seal, open, retryId, clear: () => localKey.fill(0)};
}
module.exports = {privateState};
