// The 2046 cap applies only where the roster entry says human:true. Nothing
// ties the flag to the role, so the roster author can lift the cap for a seat.
'use strict';
const {reproduce, attempt} = require('./run.cjs');
const {SUNSET, signAs, trust} = require('../../../../reference/proofs.cjs');
reproduce('council seats marked human:false still form a quorum after the sunset', f => {
  const run = human => attempt(() => {
    const t = trust(f.roster.map(e => e.role === 'council' ? {...e, human} : e));
    t.quorum('trial-window', ['x'], f.council.slice(0,8).map(k => signAs(k, 'trial-window', ['x'])), SUNSET);
    return 'quorum';
  });
  const yes = run(true), no = run(false);
  console.log('human:true at 2046-01-01:', yes, '| human:false:', no);
  return /inactive mandate/.test(yes) && no === 'ok "quorum"';
});
