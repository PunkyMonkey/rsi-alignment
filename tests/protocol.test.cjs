// Exercise the exact model shipped inside the offline demo, using only Node built-ins.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const page = fs.readFileSync(path.join(root, 'demo/index.html'), 'utf8');
const [, source] = page.match(/<script id="protocol-model">([\s\S]*?)<\/script>/);
const { protocol: p, examples: ex, demoStorage } = vm.runInNewContext(source + '\n;({protocol,examples,demoStorage})');
const gate = { computeReady: true, verificationReady: true };
const tally = (day, off = 12, cast = 20) => ({ day, cast, off, eligible: 100 });
const step = (lease, signal, scenario = 'valid') => {
  const { request, evidence } = ex.renewal(signal, scenario, lease.hours + 6);
  return p.advance(lease, ex.scope, request, evidence);
};

const now = Date.UTC(2027, 0, 1, 10);
const day = 86400000;
function edit(r, action, at = now, sample = 'valid') {
  const { context, proof } = ex.presentation(gate, r.revision, action, at, sample);
  return p.editPreference(r, context, proof);
}
const verified = () => edit(p.blank(), 'VERIFY').record;
const choose = choice => edit(verified(), choice).record;

test('both activation gates are required for enrollment, editing and counting', () => {
  const r = choose('ON');
  for (const coverage of [null, {}, {computeReady:true}, {verificationReady:true},
      {...gate,computeReady:1}, {...gate,verificationReady:false}]) {
    for (const action of ['VERIFY','OFF']) {
      const { context, proof } = ex.presentation(coverage,r.revision,action,now);
      assert.equal(p.editPreference(r,context,proof).error,'locked');
    }
    assert.equal(p.outcome(coverage,[tally(1),tally(2)]),'LOCKED');
    assert.equal(p.choiceAt(coverage,r,now),null);
    assert.equal(p.preview(coverage,r,now).length,0);
  }
});

test('no implicit ON or OFF, including after successful verification', () => {
  assert.equal(p.blank().choice,null);
  assert.equal(edit(p.blank(),'ON').error,'expired');
  const r = verified();
  assert.equal(p.choiceAt(gate,r,now),null);
  assert.equal(edit(r,'DEFAULT').error,'invalid');
  assert.equal(p.preview(gate,r,now)[0].cast,19);
});

test('expired, revoked, duplicate and uncertain proofs cannot authorize an edit', () => {
  const original = choose('OFF');
  for (const scenario of ['expired','revoked','unknown','duplicate','other']) {
    for (const action of ['VERIFY','ON','WITHDRAW']) {
      assert.ok(edit(original,action,now,scenario).error);
    }
  }
  assert.equal(original.choice,'OFF');
});

test('reject stale challenges, changes to the intended action and excess fields', () => {
  const r = verified();
  const {context,proof} = ex.presentation(gate,r.revision,'OFF',now);
  assert.equal(p.checkProof(context,proof),'ready');
  for (const bad of [null, {}, {...proof, personName:'synthetic'}, {...proof, audience:'other'},
      {...proof, issued:now+1}, {...proof, until:now}, {...proof, status:'unavailable'},
      {...proof, challenge:'wrong'}, {...proof, signatureValid:'true'}, {...proof, present:false},
      {...proof, action:'ON'}, {...proof, revision:5}, {...proof, issuerTrusted:false}]) {
    assert.ok(p.editPreference(r,context,bad).error);
  }
  assert.equal(p.editPreference(r,{...context,now:proof.until},proof).error,'stale');
});

test('one explicit choice carries across many days without extending verification', () => {
  const r = choose('OFF');
  for (let d=0; d<90; d++) {
    assert.equal(p.choiceAt(gate,r,now+d*day),'OFF');
  }
  const future = p.preview(gate,r,now+45*day);
  assert.equal(p.outcome(gate,future),'OFF');
  assert.equal(r.until,now+90*day);
  assert.equal(p.choiceAt(gate,r,r.until),null);
});

test('changing a setting replaces its contribution, withdrawal removes it', () => {
  let r = verified();
  for (let i=0; i<100; i++) {
    const action = ['OFF','ON','WITHDRAW'][i%3];
    r = edit(r,action,now+i).record;
    const [a,b] = p.preview(gate,r,now+i);
    for (const snapshot of [a,b]) {
      assert.equal(snapshot.off,action==='OFF'?12:11);
      assert.equal(snapshot.cast,action==='WITHDRAW'?19:20);
      assert.equal(snapshot.eligible,100);
    }
    assert.equal(r.until,now+90*day);
  }
});

test('withdrawal rejects old edits and leaves an earlier snapshot intact', () => {
  const original = verified();
  const {context,proof} = ex.presentation(gate,original.revision,'OFF',now);
  const r = p.editPreference(original,context,proof).record;
  const [closed] = p.preview(gate,r,now);
  assert.equal(p.editPreference(r,context,proof).error,'conflict');
  const withdrawn = edit(r,'WITHDRAW',now+day).record;
  assert.equal(p.editPreference(withdrawn,context,proof).error,'conflict');
  const [next] = p.preview(gate,withdrawn,now+day);
  assert.equal(closed.off,12);
  assert.equal(next.off,11);
  assert.equal(next.cast,19);
  assert.equal(p.outcome(gate,[closed,next]),'ON');
  assert.equal(edit(withdrawn,'VERIFY',now+2*day).record.choice,null);
});

test('expiry between snapshots excludes stale consent, with no silent revival', () => {
  const r = choose('OFF');
  const [first,second] = p.preview(gate,r,r.until-day);
  assert.equal(first.off,12);
  assert.equal(second.off,11);
  assert.equal(edit(r,'ON',r.until).error,'expired');
  assert.equal(edit(r,'VERIFY',r.until).record.choice,null);
  assert.equal(edit(r,'VERIFY',r.until-1).record.choice,'OFF');
  assert.equal(p.choiceAt(gate,r,now-1),null);
});

function mockStore() {
  const values = new Map();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key,value) => values.set(key,value),
    removeItem: key => values.delete(key)
  };
}

test('reload restores only the sample choice and dates, separately from alerts', () => {
  const local = mockStore();
  const a = demoStorage(()=>local);
  a.savePreference(choose('ON'));
  a.saveAlerts(true);
  const b = demoStorage(()=>local);
  const saved = b.preference();
  assert.equal(saved.choice,'ON');
  assert.deepEqual(Object.keys(saved).sort(),['choice','revision','until','verifiedAt']);
  b.savePreference(edit(saved,'WITHDRAW').record);
  assert.equal(a.preference().choice,null);
  assert.equal(a.alerts(),true);
  a.saveAlerts(false);
  assert.equal(b.preference().choice,null);
  b.clear();
  assert.equal(a.preference().revision,0);
  assert.equal(a.alerts(),false);
});

test('corrupt or unsupported local records cannot create consent', () => {
  const local = mockStore();
  const store = demoStorage(()=>local);
  const r = choose('ON');
  for (const value of ['invalid','null','{}',...[
    {...r,proof:'private'}, {...r,choice:true}, {...r,until:r.until+1},
    {...r,revision:-1}, {...r,verifiedAt:r.until}
  ].map(x=>JSON.stringify(x))]) {
    local.setItem(store.preferenceKey,value);
    assert.equal(store.preference().choice,null);
  }
  assert.throws(()=>store.savePreference({...r,issuer:'private'}),/Invalid/);
});

test('unavailable storage gives a visible warning and still permits withdrawal', () => {
  const store = demoStorage(()=>{throw Error('disabled')});
  const r = choose('OFF');
  store.savePreference(r);
  assert.equal(store.preference().choice,'OFF');
  store.savePreference(edit(r,'WITHDRAW').record);
  assert.equal(store.preference().choice,null);
  assert.match(store.warning(),/only in this tab/);
});

test('two consecutive snapshots, inclusive 60% OFF and strictly above 15% participation', () => {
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
  assert.doesNotMatch(page,/<script[^>]+src=|\bfetch\(|\bXMLHttpRequest\b|\bsessionStorage\b/);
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

const assess = ({ reports, today, checks }) => p.assessRamp(reports, today, checks);

test('each sample reaches only the proposed milestone, never activation', () => {
  for (const [sample, expected] of Object.entries({
    start: 'locked', pilot: 'pilot', majority: 'rehearsal', tier: 'rehearsal',
    holdout: 'rehearsal', access: 'rehearsal', review: 'review', invalid: 'locked'
  })) {
    const result = assess(ex.rampSample(sample));
    assert.equal(result.stage, expected);
    assert.equal(p.active(result), false);
    assert.throws(() => p.newLease(result), /Invalid initial signal/);
    assert.equal(p.outcome(result, [tally(1), tally(2)]), 'LOCKED');
  }
});

test('neither elapsed time nor high percentages replace stage prerequisites', () => {
  for (const [flag, expected] of [['seed', 'locked'], ['pilot', 'locked'], ['jurisdictions', 'pilot']]) {
    const sample = ex.rampSample('review');
    delete sample.checks[flag];
    assert.equal(assess(sample).stage, expected);
  }
  const sample = ex.rampSample('pilot');
  sample.reports.at(-1).overall = 19.999;
  assert.equal(assess(sample).stage, 'locked');
  sample.reports.at(-1).overall = 20;
  assert.equal(assess(sample).stage, 'pilot');
  sample.today++;
  assert.equal(assess(sample).stage, 'locked');
});

test('180 consecutive daily reports must sustain 60%, without filling gaps', () => {
  for (const interrupt of [
    rows => rows.shift(), rows => { delete rows[0]; },
    rows => { rows[88].day++; }, rows => { rows[88].independent = false; },
    rows => { rows[0].overall = 59.999; }
  ]) {
    const sample = ex.rampSample('majority');
    interrupt(sample.reports);
    assert.equal(assess(sample).stage, 'pilot');
  }
  const sample = ex.rampSample('review');
  sample.reports.unshift({day: 0, independent: false});
  assert.equal(assess(sample).stage, 'review');
});

test('a single below-target day, missing route or unknown access group blocks review', () => {
  for (const patch of [
    {overall: 94.999}, {highest: 94.999}, {worldwide: 98.999}, {weakest: 94.999},
    {allRoutes: false}, {allRoutes: 1}, {weakest: undefined}, {highest: NaN},
    {weakest: 100, worldwide: 99}, {worldwide: 101}, {highest: '95'}
  ]) {
    const sample = ex.rampSample('review');
    Object.assign(sample.reports[0], patch);
    assert.equal(assess(sample).stage, 'rehearsal');
  }
});

test('unknown or invalid latest audits cannot claim coverage', () => {
  for (const patch of [
    {overall: 100.1}, {overall: '95'}, {overall: -1}, {overall: NaN},
    {independent: 'true'}, {independent: false}, {day: 179}, {day: 181}
  ]) {
    const sample = ex.rampSample('review');
    Object.assign(sample.reports.at(-1), patch);
    assert.equal(assess(sample).stage, 'locked');
  }
});

test('uncertainty in the total reduces credit and coverage never rounds up', () => {
  assert.equal(p.coverageFloor(95, 100), 95);
  assert.equal(p.coverageFloor(95, 110), 86.36);
  assert.equal(p.coverageFloor(94999, 100000), 94.99);
  assert.equal(p.coverageFloor(0, 100), 0);
  for (const bounds of [[0, 0], [101, 100], [-1, 100], [95, null], [95, Infinity], [95, '100']]) {
    assert.equal(p.coverageFloor(...bounds), null);
  }
});

test('lost activation evidence prevents renewal without inventing an OFF vote', () => {
  const interrupted = step(p.newLease(), 'ON', 'activation');
  assert.equal(interrupted.result, 'locked');
  assert.equal(interrupted.remaining, 18);
  assert.equal(step(interrupted, 'ON').remaining, 24);
  let lease = interrupted;
  for (let i = 0; i < 3; i++) lease = step(lease, 'ON', 'activation');
  assert.equal(lease.result, 'expired');
  assert.equal(step(lease, 'ON').remaining, 0);
});
