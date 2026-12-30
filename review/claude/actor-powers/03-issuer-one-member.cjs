// What one issuer can do to one of its members, and what the member can try.
'use strict';
const {script, attempt, show, START, DAY, credentialFor, editFor, revokeFor, extra, count} = require('./run.cjs');
script('03 One issuer against one member', (f, say) => {
  f.populate(11);
  const r = f.records, h = f.holders[0], t = START+1000;
  r.revoke(...revokeFor(f,0,t));
  const tries = {
    'change to ON': attempt(() => r.edit(...editFor(h,2,'ON',t))),
    'withdraw': attempt(() => r.edit(...editFor(h,2,'WITHDRAW',t))),
    'withdrawal status': attempt(() => r.withdrawalStatus(...f.status(0,1,t))),
    'same issuer, next serial': attempt(() => r.enroll(...credentialFor(h,f.issuers[0],t,2,START+91*DAY-2000*0-DAY))),
    'other issuer, same tag and key': attempt(() => r.enroll(...credentialFor(h,f.issuers[1],t))),
    'other issuer, new tag, same key': attempt(() => r.enroll(...credentialFor({...h,id:'renamed'},f.issuers[1],t)))
  };
  for (const [k,v] of Object.entries(tries)) say('revoked member, ' + k, show(v));
  const anew = attempt(() => r.enroll(...credentialFor(extra('newtag'),f.issuers[1],t)));
  say('other issuer, new tag and new key', show(anew));
  say('public totals after', count(r.closeDay(START+DAY)));
  return [...Object.values(tries).map(x => !x.ok), anew.ok];
});
script('03b The issuer refuses to renew', (f, say) => {
  const r = f.records, h = f.holders[0], end = START+2*DAY;
  r.enroll(...credentialFor(h,f.issuers[0],START,1,end));
  r.edit(...editFor(h,0,'OFF'));
  r.closeDay(START+DAY);
  const other = attempt(() => r.enroll(...credentialFor(h,f.issuers[1],START+DAY,2)));
  say('another issuer renews before the lapse', show(other));
  const before = r.history()[0], after = r.closeDay(end);
  say('last count before the lapse', count(before)); say('count at the lapse', count(after));
  const wd = attempt(() => r.edit(...editFor(h,1,'WITHDRAW',end)));
  const late = attempt(() => r.enroll(...credentialFor(h,f.issuers[1],end,2)));
  say('member withdraws after the lapse', show(wd)); say('another issuer after the lapse', show(late));
  return [!other.ok, before.off === 1, after.eligible === 0, !wd.ok, !late.ok];
});
script('03c An issuer enrolls a person\'s tag first, with a key it holds', (f, say) => {
  // holder1 has not enrolled yet and would normally use issuer1.
  const r = f.records, thief = {...extra('x'), id:'holder1'};
  const taken = attempt(() => r.enroll(...credentialFor(thief,f.issuers[5])));
  const vote = attempt(() => r.edit(...editFor(thief,0,'ON')));
  const real = attempt(() => r.enroll(...f.credential(1)));
  const own = attempt(() => r.edit(...editFor(f.holders[1],1,'OFF')));
  const rev = attempt(() => r.revoke(...revokeFor(f,1,START)));
  say('issuer5 enrolls tag holder1', show(taken) + '; chooses ON, revision ' + show(vote));
  say('the person enrolls through issuer1', show(real)); say('the person edits with their own key', show(own));
  say('issuer1 revokes the entry', show(rev));
  return [taken.ok, vote.ok, !real.ok, !own.ok, !rev.ok];
});
