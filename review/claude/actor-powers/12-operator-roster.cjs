// The operator supplies the trusted list of keys. Here it lists its own keys.
'use strict';
const {generateKeyPairSync} = require('node:crypto');
const {join} = require('node:path');
const {script, lease, checkpoint, START, DAY, signAs, signal, invent, ONDAY, decision, leaseFields, provider} = require('./run.cjs');
const {trust} = require('../../../reference/proofs.cjs');
script('12 A roster of the operator\'s own keys', (f, say) => {
  f.populate(12);
  const first = f.records.closeDay(START+DAY), t = START+2*DAY; f.records.closeDay(t);
  const keys = f.roster.map(e => ({...e, ...generateKeyPairSync('ed25519')})), by = id => keys.find(k => k.id === id);
  const mine = trust(keys.map(({privateKey, ...e}) => e));
  const history = invent([first],[ONDAY]), fields = leaseFields(f.scope(), decision(history,checkpoint(first),t/DAY), t);
  const packet = {history, quorum:Array.from({length:8},(_,i) => signAs(by('council'+i),'trial-window',fields)), lab:signAs(by('lab0'),'release',fields),
    provider:signAs(by('provider0'),'enrolled',fields), evaluator:signAs(by('eval'),'pass-no-hold',fields), auditor:signAs(by('auditor0'),'inspection-pass',fields)};
  const p = join(f.dir,'m.sqlite'), g = f.keep(provider(p,f.scope(),mine,checkpoint(first),f.witness(p)));
  const bad = g.check(t,packet), good = f.gate('true', checkpoint(first)).check(t,packet);
  say('true result', signal(f,first,t/DAY).value);
  say('provider given the operator\'s roster, invented ON', lease(bad)); say('provider with the true roster', lease(good));
  return [signal(f,first,t/DAY).value === 'OFF', bad.event === 'renewed', !good.allowed];
});
