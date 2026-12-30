// Claim (e). Reads the witness key and uses it to confirm an old client copy
// while the genuine witness still remembers the newer version.
'use strict';
const {createPrivateKey} = require('node:crypto');
const {copyFileSync, statSync} = require('node:fs');
const {DatabaseSync} = require('node:sqlite');
const {reproduce, attempt} = require('./run.cjs');
const {START} = require('../../../../tests/support/fixtures.cjs');
const {DAY, signAs} = require('../../../../reference/proofs.cjs');
const {registry} = require('../../../../reference/registry.cjs');
reproduce('the witness key is stored unencrypted and can confirm rolled-back state', f => {
  f.populate(11);
  const files = ['', '.checkpoint.sqlite', '.redo.sqlite'].map(s => f.file + s);
  files.forEach(p => copyFileSync(p, p + '.old'));
  f.records.edit(...f.edit(0, 1, 'WITHDRAW'));
  files.forEach(p => copyFileSync(p + '.old', p));
  const honest = attempt(() => f.records.history());
  const {file, stream, publicKey} = f.witnessConfig(f.file);
  const db = new DatabaseSync(file, {readOnly:true});
  const privateKey = createPrivateKey({key:Buffer.from(db.prepare('SELECT secret FROM identity').get().secret), format:'der', type:'pkcs8'});
  db.close();
  const exchange = r => signAs({id:'witness', privateKey}, 'state-witness-v1',
    [r.stream, r.nonce, r.generation, r.tip, r.next === null ? 'check' : 'advance', r.next ?? r.tip]);
  const forged = registry(f.file, f.authority, f.secret, undefined, {stream, publicKey, exchange});
  try {
    const row = forged.closeDay(START + DAY);
    console.log('witness file mode', (statSync(file).mode & 0o777).toString(8), '| read without a passphrase:', privateKey.asymmetricKeyType);
    console.log('old copy, genuine witness:', honest);
    console.log('old copy, forged confirmations: off', row.off, 'of', row.cast, '(correct: 10 of 19)');
    return /witness mismatch/.test(honest) && row.off === 11;
  } finally { forged.close(); }
});
