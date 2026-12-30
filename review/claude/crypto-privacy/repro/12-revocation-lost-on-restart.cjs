// Claim (d). Revocation lives in a Set inside one trust() instance. An unknown id is accepted silently.
'use strict';
const {reproduce, attempt} = require('./run.cjs');
const {START} = require('../../../../tests/support/fixtures.cjs');
const {trust} = require('../../../../reference/proofs.cjs');
reproduce('a revoked seat returns when trust is rebuilt from the same roster', f => {
  const active = t => attempt(() => { t.active('council', 'council0', START); return 'active'; });
  const typo = attempt(() => { f.authority.revoke('counci10'); return 'no error'; });
  const afterTypo = active(f.authority);
  f.authority.revoke('council0');
  const revoked = active(f.authority), restarted = active(trust(f.roster));
  console.log('revoke of a misspelt id:', typo, '| council0 then:', afterTypo);
  console.log('after revoke:', revoked, '| new trust from same roster:', restarted);
  return typo === 'ok "no error"' && afterTypo.startsWith('ok') && /untrusted role/.test(revoked) && restarted.startsWith('ok');
});
