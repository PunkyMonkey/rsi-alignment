// What the surviving mutants would permit. Independent review tooling.
//
// For a mutant that survived review/claude/mutants.cjs, run one concrete input
// against the code as committed and against a temporary copy with that single
// change. "Committed: refused, mutant: accepted" shows two things: the shipped
// code does enforce the property, and no existing check would notice if it
// stopped. Synthetic data only. The working tree is never modified.
//
//   node review/claude/mutants-survivors.cjs
'use strict';
const {spawnSync} = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

// Child mode: load the modules of one tree and run one probe.
if (process.argv[2] === '--probe') {
  const [, , , tree, id] = process.argv;
  const from = name => require(path.join(tree, name));
  const {generateKeyPairSync} = require('node:crypto');
  const {fixture, START, checkpoint} = from('tests/support/fixtures.cjs');
  const {DAY, STEP, keyId, signAs, trust} = from('reference/proofs.cjs');
  const {decision, fingerprint, GENESIS} = from('reference/tally.cjs');
  const {provider, leaseFields} = from('reference/provider.cjs');
  const record = (day, off, largest, previous) => {
    const row = {day, eligible:100, cast:20, off, largest, previous};
    row.tip = fingerprint(row);
    return row;
  };
  // Days 1 and 2 qualify, so the full history has a confirmed pause.
  const a = record(1,12,20,GENESIS), b = record(2,12,20,a.tip), c = record(3,0,20,b.tip), d = record(4,0,20,c.tip);
  const key = (id, role) => ({id, role, ...generateKeyPairSync('ed25519'), from:0, until:Date.UTC(2050,0,1), human:role === 'council'});

  // Another trusted lab or provider signs the exact fields of someone else's enrollment.
  function foreignSigner(role) {
    const f = fixture();
    let gate;
    try {
      const team = (r, n) => Array.from({length:n}, (_, i) => key(r + i, r));
      const council = team('council',12), labs = team('lab',2), providers = team('provider',2);
      const evaluator = key('eval','evaluator'), auditor = key('auditor0','auditor');
      const {loadKeyRevocations} = from('reference/registry.cjs');
      const authority = trust([...council, ...labs, ...providers, evaluator, auditor].map(({privateKey, ...e}) => e), f.witnessConfig(f.file));
      authority.remember(loadKeyRevocations(f.file, f.witness(f.file)));
      const now = START + 2 * DAY, today = now / DAY;
      const one = record(today - 1, 0, 20, GENESIS), two = record(today, 0, 20, one.tip);
      const scope = {provider:'provider0', lab:'lab0', capacity:'highest', release:'demo', revision:'v1'};
      const fields = leaseFields(scope, decision([one,two], checkpoint(one), today), Math.floor(now / STEP) * STEP);
      const file = path.join(f.dir, 'foreign.sqlite');
      gate = provider(file, scope, authority, checkpoint(one), f.witness(file));
      const result = gate.check(now, {history:[one,two],
        quorum:council.slice(0,8).map(k => signAs(k, 'trial-window', fields)),
        lab:signAs(labs[role === 'lab' ? 1 : 0], 'release', fields),
        provider:signAs(providers[role === 'provider' ? 1 : 0], 'enrolled', fields),
        evaluator:signAs(evaluator, 'pass-no-hold', fields), auditor:signAs(auditor, 'inspection-pass', fields)});
      if (!result.allowed) throw new Error('renewal withheld');
      return 'lease issued on the signature of ' + role + '1 for the enrollment of ' + role + '0';
    } finally { try { gate?.close(); } finally { f.cleanup(); } }
  }

  function withRegistry(run) {
    const f = fixture();
    try { return run(f, f.records); } finally { f.cleanup(); }
  }

  const probes = {
    'p-issuer-cap-25': () => 'result ' + decision([record(1,0,25,GENESIS), record(2,0,25,record(1,0,25,GENESIS).tip)],
      {day:1, tip:record(1,0,25,GENESIS).tip}, 2).signal + ' with one issuer holding 25 of 100 credentials',
    't-chain': () => 'result ' + decision([c,d], {day:3, tip:c.tip}, 4).signal +
      ' from days 3 and 4 alone (the full history gives ' + decision([a,b,c,d], {day:3, tip:c.tip}, 4).signal + ')',
    't-today': () => {
      const quiet = record(1,0,20,GENESIS), first = record(2,12,20,quiet.tip);
      return 'result ' + decision([quiet,first], {day:2, tip:first.tip}, 3).signal +
        ' on day 3 from a history that ends on day 2 with a first qualifying count';
    },
    's-mandate-start': () => {
      const issuer = key('issuer0','issuer');
      const {privateKey, ...entry} = issuer;
      const f = fixture();
      try {
        const {loadKeyRevocations} = from('reference/registry.cjs');
        const mandate = trust([{...entry, from:START + DAY}], f.witnessConfig(f.file));
        mandate.remember(loadKeyRevocations(f.file, f.witness(f.file)));
        mandate.check('issuer', 'revoke', ['holder0',1], signAs(issuer, 'revoke', ['holder0',1]), START);
      } finally { f.cleanup(); }
      return 'signature accepted one day before the mandate starts';
    },
    'v-lab': () => foreignSigner('lab'),
    'v-provider': () => foreignSigner('provider'),
    'r-window': () => withRegistry((f, r) => {
      r.enroll(...f.credential(0));
      const fields = ['holder0', 0, 'OFF', START, START + 10 * DAY];
      return 'revision ' + r.edit(fields, signAs(f.holders[0], 'edit', fields), START + 1000) + ' from an edit signed to stay valid for 10 days';
    }),
    'r-issuer-edit': () => withRegistry((f, r) => {
      r.enroll(...f.credential(0));
      f.authority.revoke('issuer0');
      return 'revision ' + r.edit(...f.edit(0, 0, 'OFF', START + 1000)) + ' for a member whose issuer is no longer trusted';
    }),
    'r-holder-key': () => withRegistry((f, r) => {
      r.enroll(...f.credential(0));
      r.edit(...f.edit(0, 0, 'OFF'));
      const other = generateKeyPairSync('ed25519');
      const fields = ['holder0', keyId(other.publicKey), 2, START + 1000, START + 1000 + 90 * DAY];
      const issuer = signAs(f.issuers[0], 'credential', fields);
      r.enroll(fields, issuer, signAs({id:'holder0', privateKey:other.privateKey}, 'accept', [issuer.id, ...fields]), START + 1000);
      const row = r.closeDay(START + DAY);
      return 'renewal accepted without the enrolled key, earlier choice still counted (' + row.off + ' of ' + row.cast + ' OFF)';
    })
  };
  try { console.log('accepted: ' + probes[id]()); }
  catch (error) { console.log('refused: ' + String(error.message).split('\n')[0]); }
  return;
}

const {mutants, prepare, copyTree, root, node, env} = require('./mutants.cjs');
const reasoned = {
  'v-off-guard': 'no probe: the lease rules themselves refuse renewal in the off, expired and fault states',
  'd-recovery-state': 'no probe: needs a patch that applies cleanly yet yields different rows',
  'j-evidence': 'no probe: the witness comparison rejects the same damaged entries'
};
const probed = ['p-issuer-cap-25','t-chain','t-today','s-mandate-start','v-lab','v-provider','r-window','r-issuer-edit','r-holder-key'];
const probe = (tree, id) => spawnSync(node, [__filename, '--probe', tree, id], {env, encoding:'utf8', timeout:120000})
  .stdout.trim().split('\n').at(-1) || 'probe failed';

let unexpected = 0;
for (const id of probed) {
  const mutant = mutants.find(m => m.id === id);
  const dir = copyTree();
  try {
    fs.writeFileSync(path.join(dir, mutant.file), prepare(mutant).text);
    const committed = probe(root, id), changed = probe(dir, id);
    const expected = committed.startsWith('refused') && changed.startsWith('accepted');
    if (!expected) unexpected++;
    console.log(id + '   ' + mutant.note);
    console.log('    committed   ' + committed);
    console.log('    mutant      ' + changed + (expected ? '' : '   UNEXPECTED'));
  } finally { fs.rmSync(dir, {recursive:true, force:true}); }
}
for (const [id, why] of Object.entries(reasoned)) console.log(id + '   ' + why);
console.log(unexpected ? unexpected + ' probes did not behave as documented' :
  'All ' + probed.length + ' probes: refused as committed, accepted with the single change');
process.exitCode = unexpected ? 1 : 0;
