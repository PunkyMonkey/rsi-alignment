// Mutation test of the repository's own checks. Independent review tooling.
//
// For each mutant: copy the tracked files into a fresh temporary directory,
// make ONE textual change that removes or weakens one safety check, and run the
// repository's checks there. A mutant is KILLED by the first check that fails
// twice in a row and SURVIVED when every check still passes. A survivor means
// no existing check pins that behaviour. It does not by itself mean a bug.
//
// No source file in the working tree is modified. Every change happens in a
// copy under the system temporary directory, which is removed afterwards. A
// full run rewrites review/claude/mutants-result.txt with its table.
//
//   node review/claude/mutants.cjs            run every mutant
//   node review/claude/mutants.cjs --list     list mutants and validate them
//   node review/claude/mutants.cjs --only a,b run selected mutants
'use strict';
const {execFileSync, spawnSync} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const major = Number(process.versions.node.split('.')[0]);
if (major < 24) {
  console.error('Needs Node.js 24 (found ' + process.versions.node + ').');
  process.exit(2);
}
const root = path.resolve(__dirname, '..', '..');
const node = process.execPath;
const env = {...process.env, PATH: path.dirname(node) + path.delimiter + process.env.PATH};

const P = 'core/policy.cjs', T = 'reference/tally.cjs', S = 'reference/proofs.cjs';
const V = 'reference/provider.cjs', R = 'reference/registry.cjs', D = 'reference/database.cjs';
const J = 'reference/redo.cjs', W = 'reference/witness.cjs', X = 'reference/private-state.cjs';
const C = 'reference/coverage.cjs';

// id, file, find (must occur exactly once), replace, note
const mutants = [
  // Voting and lease rules. Mutated in a copy only. The shipped rules are untouched.
  ['p-part-ge', P, '100 * cast > 15 * eligible', '100 * cast >= 15 * eligible',
    'participation floor: exactly 15% now qualifies'],
  ['p-off-gt', P, '100 * off >= 60 * cast', '100 * off > 60 * cast',
    'OFF share: exactly 60% no longer qualifies'],
  ['p-consecutive', P, '(previousDay !== null && row.day !== previousDay + 1)', 'false',
    'a skipped day no longer makes the history PENDING'],
  ['p-latch-single', P, 'paused ||= previousOff && off;', 'paused ||= off;',
    'one qualifying count is enough to pause'],
  ['p-latch-unlatch', P, 'paused ||= previousOff && off;', 'paused = previousOff && off;',
    'a confirmed pause no longer latches'],
  ['p-issuer-cap-25', P, 'largest * 5 <= eligible', 'largest * 4 <= eligible',
    'issuer cap raised from 20% to 25%'],
  ['p-slot', P, 'if (slot > lastSlot) {', 'if (slot >= lastSlot) {',
    'the same six-hour slot can renew again'],
  ['p-expired', P, "} else if (state !== 'new' && now >= expires) {", "} else if (state !== 'new' && now > expires) {",
    'a signal arriving exactly at expiry can still renew'],
  ['p-rollback', P, "if (now < seen || state === 'fault') {", "if (state === 'fault') {",
    'a clock moving backward is no longer a fault'],
  ['p-off-latch', P, "} else if (state === 'off' || signal === 'OFF') {", "} else if (signal === 'OFF') {",
    'a later ON can renew after a confirmed OFF'],
  ['p-coverage-round', P, 'return Math.floor(testedLower * 10000 / totalUpper) / 100;',
    'return Math.round(testedLower * 10000 / totalUpper) / 100;',
    'coverage rounds to nearest instead of down'],
  ['p-ramp-95', P, 'r.overall >= 95 && percent(r.highest) && r.highest >= 95',
    'r.overall >= 95 && percent(r.highest) && r.highest >= 94',
    'highest-tier target lowered from 95 to 94'],
  ['p-ramp-window', P, 'audited(r, today - 179 + i) && r.overall >= 60))', 'r?.overall >= 60))',
    '180-day window no longer needs each day audited and in order'],

  ['t-issuer-cap', T, "assert(issuerAllowed(eligible, largest), 'issuer concentration or empty pool');", 'void 0;',
    'issuer concentration never blocks a decision'],
  ['t-pin', T, "assert(pinned, 'missing checkpoint');", 'void 0;',
    'history need not contain the retained checkpoint'],
  ['t-chain', T, 'r.day === day++ && r.previous === previous && r.tip === fingerprint(r)',
    'r.day === day++ && r.tip === fingerprint(r)',
    'the link to the previous record (and to genesis) is not checked'],
  ['t-today', T, "assert(rows.at(-1).day === today && rows.length >= 2, 'incomplete history');",
    "assert(rows.length >= 2, 'incomplete history');",
    'a history that ends before today can decide today'],

  ['s-quorum-size', S, 'proofs.length >= QUORUM && proofs.length <= SEATS',
    'proofs.length >= QUORUM - 1 && proofs.length <= SEATS', 'seven council seats are enough'],
  ['s-dup-signer', S, "assert.equal(ids.size, proofs.length, 'duplicate signer');", 'void 0;',
    'one seat may sign several times'],
  ['s-revoked', S, "assert(entry && entry.role === role && !revoked.has(id), 'untrusted role');",
    "assert(entry && entry.role === role, 'untrusted role');", 'a revoked seat can still sign'],
  ['s-role', S, "assert(entry && entry.role === role && !revoked.has(id), 'untrusted role');",
    "assert(entry && !revoked.has(id), 'untrusted role');", 'any trusted key may act in any role'],
  ['s-mandate-end', S, 'entry.from <= now && now < entry.until', 'entry.from <= now',
    'a mandate never ends'],
  ['s-mandate-start', S, 'entry.from <= now && now < entry.until', 'now < entry.until',
    'a mandate is valid before it starts'],
  ['s-sunset', S, 'until: human ? Math.min(until, SUNSET) : until', 'until',
    'human seats are not capped at the 2045 sunset'],
  ['s-purpose', S, 'JSON.stringify([DOMAIN, kind, id, fields])', 'JSON.stringify([DOMAIN, id, fields])',
    'a signature is no longer bound to its purpose'],

  ['v-lab', V, "assert.equal(trust.check('lab','release',fields,packet.lab,now), enrollment.lab);",
    "trust.check('lab','release',fields,packet.lab,now);", 'any trusted lab may sign for the enrolled lab'],
  ['v-provider', V, "assert.equal(trust.check('provider','enrolled',fields,packet.provider,now), enrollment.provider);",
    "trust.check('provider','enrolled',fields,packet.provider,now);",
    'any trusted provider may sign for the enrolled provider'],
  ['v-evaluator', V, "trust.check('evaluator','pass-no-hold',fields,packet.evaluator,now);", 'void 0;',
    'the evaluator signature is not checked'],
  ['v-auditor', V, "trust.check('auditor','inspection-pass',fields,packet.auditor,now);", 'void 0;',
    'the auditor signature is not checked'],
  ['v-scope', V, "assert(row && row.scope === scope && scope === digest(scopeOf(enrollment)), 'wrong enrollment');",
    "assert(row, 'wrong enrollment');", 'stored lease state is not bound to the enrollment'],
  ['v-off-guard', V, "if (packet && now >= row.seen && (row.state === 'new' || (row.state === 'issued' && now < row.expires))) {",
    'if (packet && now >= row.seen) {', 'packets are evaluated in the off and expired states too'],
  ['v-off-read', V, "(row.state === 'issued' && now < row.expires)", "((row.state === 'issued' || row.state === 'off') && now < row.expires)",
    'packets are still read after a confirmed OFF'],
  ['v-expiry-read', V, "(row.state === 'issued' && now < row.expires)", "(row.state === 'issued' && now <= row.expires)",
    'a packet is still read at the expiry instant'],

  ['r-window', R, " && until - from <= 60000, 'edit window');", ", 'edit window');",
    'a signed edit may be valid for longer than 60 seconds'],
  ['r-expired-edit', R, "assert(row && !row.revoked && row.validUntil > now, 'inactive credential');",
    "assert(row && !row.revoked, 'inactive credential');", 'a lapsed credential can still edit'],
  ['r-issuer-edit', R, "trust.active('issuer', row.issuer, now);\n      checkSignature(decodeHolder(row.holder), 'edit'",
    "checkSignature(decodeHolder(row.holder), 'edit'", 'members of an inactive issuer can still edit'],
  ['r-issuer-close', R, "requireIssuer(row.issuer);\n        const n = (seen.get(row.issuer) ?? 0) + 1;",
    'const n = (seen.get(row.issuer) ?? 0) + 1;', 'members of an inactive issuer are counted'],
  ['r-stale', R, "assert(revision === row.revision, 'stale revision');", 'void 0;',
    'an edit signed for an older revision is applied'],
  ['r-conflict', R, "assert(!conflict || action === 'WITHDRAW','pending consent requires signed retry');", 'void 0;',
    'a conflicting choice can overwrite a held edit'],
  ['r-lapse', R, 'old.validUntil > now ? choice : null', 'choice',
    'a lapsed choice returns on renewal'],
  ['r-cutoff', R, 'row.validUntil <= cutoff', 'row.validUntil < cutoff',
    'a credential ending exactly at the cutoff is counted by the row scan'],
  ['r-serial', R, "row.issuer === issuer && row.serial === serial, 'unknown or stale credential'",
    "row.issuer === issuer, 'unknown or stale credential'", 'a revocation for another serial is accepted'],
  ['r-90d', R, " && until - issued <= REVIEW, 'credential');", ", 'credential');",
    'a credential may last longer than 90 days'],
  ['r-holder-key', R, 'old.issuer === source && old.holder === key &&', 'old.issuer === source &&',
    'a renewal may name a different holder key'],

  ['d-checkpoint', D, "assert(prior.tip === expected.tip, 'state checkpoint mismatch');", 'void 0;',
    'local state need not match its checkpoint'],
  ['d-recovery-state', D, "assert(fingerprint() === state, 'recovery state mismatch');", 'void 0;',
    'a recovered patch need not reproduce the witnessed state'],
  ['d-observed', D, "assert(guard.observed >= pending.observed, 'clock before interrupted check');", 'void 0;',
    'an earlier clock is accepted after an interrupted check'],
  ['d-hold-confirm', D, 'else confirm(next,null);', 'else void 0;',
    'a recovered hold is committed without witness confirmation'],
  ['j-evidence', J, "assert(next.tip === row.target, 'recovery evidence damaged');", 'void 0;',
    'a journal entry need not match its recorded target'],

  ['w-mismatch', W, 'if (!old || old.generation !== generation || old.tip !== tip) throw new WitnessMismatch();',
    'if (!old) throw new WitnessMismatch();', 'the witness confirms any version of a known stream'],
  ['w-signature', W, 'checkSignature(key, KIND, tuple, proof);', 'void 0;',
    'the client does not verify the witness signature'],
  ['w-nonce', W, "nonce:randomBytes(32).toString('hex')", "nonce:'0'.repeat(64)",
    'witness requests reuse one nonce'],

  ['x-aad', X, 'row.issuer, row.serial, row.validUntil, row.revoked, row.revision]));',
    'row.issuer, row.serial, row.validUntil, row.revoked]));', 'a sealed choice is not bound to its revision'],

  ['c-fresh', C, 'day - inspected < 30', 'day - inspected <= 30', 'an inspection 30 days old still counts'],
  ['c-dup-auditor', C, "assert.notEqual(first, second, 'duplicate auditor');", 'void 0;',
    'one auditor may sign twice'],
  ['c-dup-capacity', C, "assert(token(id) && !ids.has(id), 'duplicate or invalid capacity');",
    "assert(token(id), 'duplicate or invalid capacity');", 'a capacity unit may be listed twice'],
  ['c-denominator', C, "assert(listed <= totalUpper && topListed <= highestUpper, 'impossible inventory');", 'void 0;',
    'listed capacity may exceed the stated upper bound']
].map(([id, file, find, replace, note]) => ({id, file, find, replace, note}));

const occurrences = (text, find) => text.split(find).length - 1;
const tracked = execFileSync('git', ['ls-files'], {cwd:root, encoding:'utf8'}).split('\n')
  // The review notes stay out of the copy, except the adapter that two tests load.
  .filter(name => name && (!name.startsWith('review/') || name.startsWith('review/claude/adapter/')));

function copyTree() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rsi-mutant-'));
  for (const name of tracked) {
    fs.mkdirSync(path.join(dir, path.dirname(name)), {recursive:true});
    fs.copyFileSync(path.join(root, name), path.join(dir, name));
  }
  return dir;
}

// Ordered list of the repository's checks. Tests are re-sorted by measured time.
function checks(dir) {
  const tests = fs.readdirSync(path.join(dir, 'tests')).filter(n => n.endsWith('.test.cjs')).sort()
    .map(n => ({name:'tests/' + n, cmd:node, args:['--test', 'tests/' + n]}));
  const scripts = ['rehearse','recovery','interruption','midnight']
    .map(n => ({name:'scripts/' + n + '.cjs', cmd:node, args:['scripts/' + n + '.cjs']}));
  return {tests, rest:[...scripts, {name:'audit/test_recount.py', cmd:'python3', args:['-B','audit/test_recount.py']}]};
}

function runCheck(dir, check) {
  const started = Date.now();
  const result = spawnSync(check.cmd, check.args, {cwd:dir, env, encoding:'utf8', timeout:300000,
    maxBuffer:64 * 1024 * 1024});
  const output = (result.stdout ?? '') + '\n' + (result.stderr ?? '');
  const ok = result.status === 0 && !result.error;
  let reason = '';
  if (!ok) {
    const failing = output.match(/^\s*✖ (.+?) \(\d[\d.]*ms\)/m) ?? output.match(/^not ok \d+ - (.+)$/m);
    const message = output.match(/^\s*(?:AssertionError[^\n]*|[A-Za-z]*Error[^\n]*)$/m) ??
      output.match(/^(FAIL|ERROR): [^\n]+$/m);
    reason = result.error ? String(result.error.message) :
      [failing?.[1], message?.[0].trim()].filter(Boolean).join(' | ').slice(0, 200) || 'exit ' + result.status;
  }
  return {ok, ms:Date.now() - started, reason};
}

function prepare(mutant) {
  const text = fs.readFileSync(path.join(root, mutant.file), 'utf8');
  const count = occurrences(text, mutant.find);
  if (count !== 1) return {invalid:'find text occurs ' + count + ' times'};
  if (mutant.find === mutant.replace) return {invalid:'no change'};
  return {text:text.replace(mutant.find, () => mutant.replace)};
}

function runMutant(mutant, order) {
  const prepared = prepare(mutant);
  if (prepared.invalid) return {result:'INVALID', by:prepared.invalid, ms:0};
  const dir = copyTree();
  const started = Date.now();
  try {
    fs.writeFileSync(path.join(dir, mutant.file), prepared.text);
    const syntax = spawnSync(node, ['--check', mutant.file], {cwd:dir, encoding:'utf8'});
    if (syntax.status !== 0) return {result:'INVALID', by:'syntax error after the change', ms:Date.now() - started};
    if (mutant.file === P) {
      // Keep the generated demo copy in step, otherwise one test kills every policy mutant.
      const sync = spawnSync(node, ['scripts/sync-demo.cjs'], {cwd:dir, encoding:'utf8'});
      if (sync.status !== 0) return {result:'INVALID', by:'sync-demo failed', ms:Date.now() - started};
    }
    for (const check of order) {
      let outcome = runCheck(dir, check);
      // A check counts as a kill only if it fails twice. Guards against timing noise.
      if (!outcome.ok) {
        const again = runCheck(dir, check);
        if (!again.ok) return {result:'KILLED', by:check.name, reason:again.reason || outcome.reason, ms:Date.now() - started};
      }
    }
    return {result:'SURVIVED', by:'', ms:Date.now() - started};
  } finally {
    fs.rmSync(dir, {recursive:true, force:true});
  }
}

function baseline() {
  const dir = copyTree();
  try {
    const {tests, rest} = checks(dir);
    const timed = [];
    for (const check of [...tests, ...rest]) {
      let outcome = runCheck(dir, check);
      if (!outcome.ok) outcome = runCheck(dir, check);
      if (!outcome.ok) throw new Error('unmutated copy fails ' + check.name + ': ' + outcome.reason);
      timed.push({...check, ms:outcome.ms});
    }
    const isTest = c => c.name.startsWith('tests/');
    return [...timed.filter(isTest).sort((a, b) => a.ms - b.ms), ...timed.filter(c => !isTest(c))];
  } finally {
    fs.rmSync(dir, {recursive:true, force:true});
  }
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--list')) {
    for (const m of mutants) {
      const state = prepare(m).invalid ?? 'ok';
      console.log(m.id.padEnd(18) + m.file.padEnd(30) + state.padEnd(8) + m.note);
    }
    console.log(mutants.length + ' mutants');
    return;
  }
  const only = args.includes('--only') ? new Set(args[args.indexOf('--only') + 1].split(',')) : null;
  const unknown = only ? [...only].filter(id => !mutants.some(m => m.id === id)) : [];
  if (unknown.length) throw new Error('unknown mutant: ' + unknown.join(', '));
  const selected = mutants.filter(m => !only || only.has(m.id));
  const head = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {cwd:root, encoding:'utf8'}).trim();
  const lines = [];
  const say = line => { console.log(line); lines.push(line); };
  const started = Date.now();
  say('MUTATION RUN   commit ' + head + '   Node ' + process.versions.node + '   ' + selected.length + ' mutants');
  const order = baseline();
  say('BASELINE   unmutated copy passes all ' + order.length + ' checks in ' +
    Math.round(order.reduce((n, c) => n + c.ms, 0) / 1000) + ' s');
  say('ORDER   ' + order.map(c => c.name.replace(/^tests\/|\.test\.cjs$|^scripts\/|^audit\//g, '') +
    ' ' + (c.ms / 1000).toFixed(1) + 's').join(', '));
  say('');
  say('id'.padEnd(18) + 'file'.padEnd(30) + 'result'.padEnd(10) + 'killed by / note');
  const tally = {KILLED:0, SURVIVED:0, INVALID:0};
  const survivors = [];
  for (const mutant of selected) {
    const outcome = runMutant(mutant, order);
    tally[outcome.result]++;
    if (outcome.result === 'SURVIVED') survivors.push(mutant);
    say(mutant.id.padEnd(18) + mutant.file.padEnd(30) + outcome.result.padEnd(10) +
      (outcome.result === 'KILLED' ? outcome.by + (outcome.reason ? '  [' + outcome.reason + ']' : '') : outcome.by) +
      '   (' + mutant.note + ', ' + Math.round(outcome.ms / 1000) + ' s)');
  }
  say('');
  say('SUMMARY   ' + selected.length + ' mutants   ' + tally.KILLED + ' killed   ' + tally.SURVIVED +
    ' survived   ' + tally.INVALID + ' invalid   ' + Math.round((Date.now() - started) / 1000) + ' s');
  for (const m of survivors) say('SURVIVED   ' + m.id + '   ' + m.file + '   ' + m.note);
  if (!only) fs.writeFileSync(path.join(__dirname, 'mutants-result.txt'), lines.join('\n') + '\n');
}

if (require.main === module) main();
module.exports = {mutants, prepare, copyTree, root, node, env};
