// Exercise the exact model shipped inside the offline demo, using only Node built-ins.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const page = fs.readFileSync(path.join(root, 'demo/index.html'), 'utf8');
const [, source] = page.match(/<script id="protocol-model">([\s\S]*?)<\/script>/);
const { protocol: p, examples: ex } = vm.runInNewContext(source + '\n;({protocol,examples})');
const gate = { computeReady: true, verificationReady: true };
const voter = (scenario = 'valid', day = 1) => ex.voter(gate, day, scenario);
const tally = (day, off = 12, cast = 20) => ({ day, cast, off, eligible: 100 });
const step = (lease, signal, scenario = 'valid') => {
  const { request, evidence } = ex.renewal(signal, scenario, lease.hours + 6);
  return p.advance(lease, ex.scope, request, evidence);
};

test('both activation checks must pass explicitly', () => {
  for (const coverage of [null, {}, {computeReady:true}, {verificationReady:true},
      {...gate,computeReady:1}, {...gate,verificationReady:false}]) {
    const {box,context,proof} = voter();
    assert.equal(p.outcome(coverage,[tally(1),tally(2)]),'LOCKED');
    assert.equal(box.cast({...context,coverage},proof,'OFF'),'locked');
    assert.equal(box.totals().cast,0);
  }
});

test('expired, revoked, untrusted or ambiguous credentials cannot vote', () => {
  for (const scenario of ['expired','revoked','unknown','other']) {
    const {box,context,proof} = voter(scenario);
    assert.notEqual(box.cast(context,proof,'OFF'),'counted');
    assert.equal(box.totals().cast,0);
  }
});

test('verify again at ballot acceptance, rejecting stale context and excess data', () => {
  const {box,context,proof} = voter();
  assert.equal(p.checkProof(context,proof),'ready');
  for (const bad of [null, {}, {...proof, personName:'synthetic'}, {...proof, audience:'other'},
      {...proof, issued:11}, {...proof, until:10}, {...proof, status:'unavailable'},
      {...proof, challenge:'wrong'}, {...proof, signatureValid:'true'}, {...proof, present:false},
      {...proof, tag:''}, {...proof, period:2}, {...proof, issuerTrusted:false}]) {
    assert.notEqual(box.cast(context,bad,'ON'),'counted');
  }
  assert.equal(box.cast({...context,now:proof.until},proof,'ON'),'stale');
  assert.equal(box.cast(context,proof,'UNKNOWN'),'invalid');
  assert.equal(box.totals().cast,0);
  assert.equal(box.cast(context,proof,'OFF'),'counted');
});

test('a spent voting tag or challenge cannot count twice, including a retry', () => {
  const {box,context,proof} = voter();
  assert.equal(box.cast(context,proof,'OFF'),'counted');
  assert.equal(box.cast(context,proof,'ON'),'duplicate');
  assert.equal(box.cast(context,{...proof,tag:'new-tag'},'ON'),'stale');
  assert.equal(box.cast({...context,challenge:'new'},{...proof,challenge:'new'},'ON'),'duplicate');
  assert.equal(box.totals().cast,1);
  assert.equal(box.totals().off,1);
  assert.deepEqual(Object.keys(box.totals()).sort(),['cast','off']);
  const next = voter('valid',2);
  assert.equal(next.box.cast(context,proof,'ON'),'invalid');
  assert.equal(next.box.cast(next.context,next.proof,'ON'),'counted');
  const repeated = voter('duplicate');
  assert.equal(repeated.box.cast(repeated.context,repeated.proof,'OFF'),'duplicate');
  assert.equal(repeated.box.totals().off,0);
});

test('two consecutive days, inclusive 60% OFF and strictly above 15% turnout', () => {
  assert.equal(p.outcome(gate,[tally(1),tally(2)]),'OFF');
  assert.equal(p.outcome(gate,[tally(1),tally(2,11)]),'ON');
  assert.equal(p.outcome(gate,[tally(1),tally(2,15,15)]),'ON');
  assert.equal(p.outcome(gate,[tally(1),tally(2,10,16)]),'OFF');
  for (const days of [[],[tally(1)],[tally(1),tally(1)],[tally(1),tally(3)],
      [tally(1),tally(2,21)],[tally(1),tally(2,-1)],[tally(1),tally(2,11.5)],null]) {
    assert.equal(p.outcome(gate,days),'PENDING');
  }
});

test('every possible tally in a 100-person electorate obeys the two boundaries', () => {
  for (let cast = 0; cast <= 100; cast++) {
    for (let off = 0; off <= cast; off++) {
      assert.equal(p.qualifies(tally(1,off,cast)),cast >= 16 && off >= Math.ceil(3 * cast / 5));
    }
  }
});

test('a request must match every enrollment field and contain no other data', () => {
  const {request,evidence} = ex.renewal('ON','valid',6);
  for (const key of Object.keys(request)) {
    const wrong = {...request,[key]:'different'};
    assert.equal(p.renewalCheck(ex.scope,wrong,evidence,6),'record');
    assert.equal(p.renewalCheck(ex.scope,request,{...evidence,scope:wrong},6),'scope');
    delete wrong[key];
    assert.equal(p.renewalCheck(ex.scope,wrong,evidence,6),'record');
  }
  assert.equal(p.renewalCheck(ex.scope,{...request,privateField:'synthetic'},evidence,6),'record');
  assert.equal(p.renewalCheck(ex.scope,request,{...evidence,privateField:1},6),'scope');
});

test('a missing check, failed inspection, stale signal or hold withholds renewal', () => {
  const {request,evidence} = ex.renewal('ON','valid',6);
  const check = ev => p.renewalCheck(ex.scope,request,ev,6);
  for (const key of Object.keys(evidence)) {
    const partial = {...evidence};
    delete partial[key];
    assert.notEqual(check(partial),'eligible');
  }
  for (const patch of [{lab:false},{authority:false},{provider:1},{activated:false},
      {start:7},{end:6},{end:13},{signal:'UNKNOWN'},{safetyHold:true},{audit:'FAILED'}]) {
    assert.notEqual(check({...evidence,...patch}),'eligible');
  }
  for (const mode of ['incomplete','mismatch','verdict','expired','audit','hold','other']) {
    assert.equal(step(p.newLease(),'ON',mode).remaining,18);
  }
  assert.equal(check(evidence),'eligible');
  assert.equal(p.renewalCheck(ex.scope,request,evidence,12),'stale');
});

test('fresh ON renews before expiry, never at or after it', () => {
  let lease = step(p.newLease(),'MISSING');
  assert.equal(lease.remaining,18);
  assert.equal(step(lease,'ON').remaining,24);
  lease = step(step(lease,'MISSING'),'MISSING');
  assert.equal(lease.remaining,6);
  lease = step(lease,'ON');
  assert.equal(lease.remaining,0);
  assert.equal(step(lease,'ON'),lease);
  assert.throws(()=>step({hours:0,remaining:25},'ON'),/Invalid/);
});

test('confirmed OFF remains in force despite subsequent ON or missing evidence', () => {
  for (const start of [p.newLease('OFF'),step(p.newLease(),'OFF')]) {
    let lease = start;
    while (lease.hours < 24) {
      lease = step(lease,'ON');
      assert.equal(lease.remaining,24 - lease.hours);
    }
    assert.equal(lease.result,'expired');
  }
});

test('elapsed hours never reset when an active lease renews', () => {
  let lease = p.newLease();
  for (let i = 1; i <= 5; i++) {
    lease = step(lease,'ON');
    assert.equal(lease.hours,6*i);
    assert.equal(lease.remaining,24);
  }
});

test('amendment renewal needs prior ratification and a finite successor', () => {
  const rule = {expires:10, fallbackAvailable:true};
  const next = {...rule, ratifiedAt:9, successorExpires:20};
  assert.equal(p.ruleAt(9,rule),'trial');
  assert.equal(p.ruleAt(10,rule),'fallback');
  assert.equal(p.ruleAt(10,{...rule,fallbackAvailable:false}),'paused');
  assert.equal(p.ruleAt(10,next),'renewed');
  assert.equal(p.ruleAt(20,next),'fallback');
  assert.equal(p.ruleAt(10,{...next,ratifiedAt:10}),'fallback');
  assert.equal(p.ruleAt(10,{...next,successorExpires:Infinity}),'fallback');
});

test('early handover ends manual access, deadline cannot be extended', () => {
  const end = Date.parse('2046-01-01T00:00:00Z');
  assert.equal(p.cutoff,end);
  assert.equal(p.taskAt(end-1,{ends:end+100}),'manual');
  assert.equal(p.taskAt(end,{ends:end+100}),'paused');
  assert.equal(p.taskAt(5,{ends:5}),'paused');
  assert.equal(p.taskAt(4,{ends:5,validatedAt:4}),'automated');
  assert.equal(p.taskAt(end,{ends:end,validatedAt:end-10}),'automated');
  assert.equal(p.taskAt(end,{ends:end,validatedAt:end+1}),'paused');
});

test('standalone demo carries the exact founding clause and no external scripts', () => {
  const readme = fs.readFileSync(path.join(root,'README.md'),'utf8');
  const clause = readme.split('\n').filter(l=>l.startsWith('> ')).map(t=>t.slice(2).replaceAll('**',''));
  const embedded = [...page.match(/<blockquote>([\s\S]*?)<\/blockquote>/)[1]
    .matchAll(/<p>(.*?)<\/p>/g)].map(m=>m[1].replace(/<\/?strong>/g,''));
  assert.equal(clause.length,4);
  assert.deepEqual(embedded,clause);
  assert.doesNotMatch(page,/<script[^>]+src=|\bfetch\(|\blocalStorage\b|\bsessionStorage\b/);
});

test('timing example in the verification guide matches the simulator', () => {
  let lease = p.newLease();
  for (const [signal, check, expected] of [
    ['ON','valid',24],['ON','verdict',18],['OFF','valid',12],
    ['ON','valid',6],['ON','valid',0]
  ]) {
    lease = step(lease,signal,check);
    assert.equal(lease.remaining,expected);
  }
});

test('activation, stale evidence and approval checks apply at every renewal', () => {
  const { request, evidence } = ex.renewal('ON','valid',6);
  const lease = p.advance(p.newLease(),ex.scope,request,evidence);
  assert.equal(lease.remaining,24);
  assert.equal(p.advance(lease,ex.scope,request,evidence).remaining,18);
  for (const flag of ['activated','lab','provider','authority']) {
    const revoked = {...evidence,start:12,end:18,[flag]:false};
    assert.equal(p.advance(lease,ex.scope,request,revoked).remaining,18);
  }
  assert.throws(()=>p.advance({...lease,result:'expired'},ex.scope,request,evidence),/Invalid/);
});

test('neither a rule extension nor early validation extends operator access', () => {
  const end=p.cutoff;
  for (const ratifiedAt of [null,end-1]) {
    const rule={expires:end, fallbackAvailable:true, ratifiedAt, successorExpires:end+100};
    assert.equal(p.ruleAt(end,rule),ratifiedAt ? 'renewed':'fallback');
    for (const validatedAt of [null,end-1]) {
      const mandate={ends:end+100,validatedAt};
      assert.equal(p.taskAt(end,mandate),validatedAt ? 'automated':'paused');
    }
  }
});
