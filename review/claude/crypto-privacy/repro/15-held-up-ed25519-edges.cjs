// Checks that HOLD UP. REPRODUCED means every malformed value was refused.
// A hand-built signature that must pass shows the arithmetic here is right.
'use strict';
const c = require('node:crypto');
const {reproduce, attempt} = require('./run.cjs');
const {keyId, decodeHolder, checkSignature, signAs} = require('../../../../reference/proofs.cjs');
const P = (1n<<255n) - 19n, L = (1n<<252n) + 27742317777372353535851937790883648493n;
const le = n => Buffer.from(n.toString(16).padStart(64,'0'),'hex').reverse();
const num = b => BigInt('0x' + Buffer.from(b).reverse().toString('hex'));
const head = Buffer.from('302a300506032b6570032100','hex');
const load = raw => c.createPublicKey({format:'der', type:'spki', key:Buffer.concat([head, raw])});
const sha = (...x) => c.createHash('sha512').update(Buffer.concat(x)).digest();
function parts({publicKey, privateKey}) {
  const h = sha(Buffer.from(privateKey.export({format:'jwk'}).d,'base64url')).subarray(0,32);
  h[0] &= 248; h[31] &= 127; h[31] |= 64;
  return {scalar:num(h) % L, raw:Buffer.from(publicKey.export({format:'jwk'}).x,'base64url')};
}
reproduce('altered signatures, extra key bytes and low-order keys are refused', f => {
  const m = Buffer.from('message'), pair = f.holders[0], a = parts(pair), r = parts(f.holders[1]);
  const k = num(sha(r.raw, a.raw, m)) % L;
  const control = c.verify(null, m, pair.publicKey, Buffer.concat([r.raw, le((r.scalar + k*a.scalar) % L)]));
  console.log('control, hand-built valid signature:', control);
  const s = c.sign(null, m, pair.privateKey);
  const plusL = c.verify(null, m, pair.publicKey, Buffer.concat([s.subarray(0,32), le(num(s.subarray(32)) + L)]));
  console.log('S + L accepted:', plusL);
  const low = {'1':le(1n), 'p+1':le(P+1n), '1 with sign bit':le(1n | 1n<<255n), 'p-1':le(P-1n), '0':le(0n), 'p':le(P),
    'order 8 a':Buffer.from('c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac037a','hex'),
    'order 8 b':Buffer.from('26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc05','hex')};
  // If A were usable, R = r*B with S = r verifies whenever k*A is neutral: always, 1/2, 1/4 or 1/8 of messages.
  const fixed = Buffer.concat([r.raw, le(r.scalar)]);
  let hits = 0;
  for (const raw of Object.values(low)) for (let i = 0; i < 256; i++) if (c.verify(null, Buffer.from('m' + i), load(raw), fixed)) hits++;
  console.log('low-order keys:', Object.keys(low).length, 'encodings load, accepted signatures', hits, 'of', 256*Object.keys(low).length);
  const der = Buffer.concat([head, a.raw]);
  const trailing = attempt(() => { decodeHolder(Buffer.concat([der, Buffer.alloc(1)]).toString('base64url')); });
  console.log('key with a trailing byte:', trailing);
  const proof = signAs(pair, 'edit', ['x']);
  const forms = [proof.signature + '=', proof.signature + 'A', proof.signature.slice(0,-1) +
    String.fromCharCode(proof.signature.charCodeAt(85) + 1)].map(signature =>
    attempt(() => checkSignature(pair.publicKey, 'edit', ['x'], {id:pair.id, signature})));
  console.log('other text forms of one signature:', forms.join(' | '));
  const x = c.generateKeyPairSync('x25519').publicKey;
  const other = attempt(() => keyId(x)); console.log('X25519 key:', other);
  return control && !plusL && hits === 0 && trailing.startsWith('rejected') && forms.every(v => v.startsWith('rejected')) && other.startsWith('rejected');
});
