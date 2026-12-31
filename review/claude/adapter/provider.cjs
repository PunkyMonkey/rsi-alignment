// Independent provider adapter for the 24-hour lease trial. Plain files, no
// SQLite. Written from INDUSTRY.md (trial adapter v2) and docs/VERIFICATION.md
// to find out what the contract leaves unsaid. See README.md in this folder.
//
// It authorizes one fixed local test task and nothing else. Synthetic data
// only. It changes no voting rule, lease rule or activation check.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {randomBytes} = require('node:crypto');
const {dirname} = require('node:path');
const {DAY, STEP, natural, token, digest, exact} = require('../../../reference/proofs.cjs');
const {connect, WitnessMismatch} = require('../../../reference/witness.cjs');

const FORMAT = 'independent-file-adapter-v1';
const GENESIS = '0'.repeat(64);
const hex = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
const PHASES = ['new','issued','off','expired','fault'];
// The contract names the signers but not the signed message. These purpose
// labels and the field order below are taken from the reference provider.
const PURPOSE = {quorum:'trial-window', lab:'release', provider:'enrolled',
  evaluator:'pass-no-hold', auditor:'inspection-pass'};
const SCOPE = ['provider','lab','release','capacity','revision'];
const CANDIDATES = 32; // Unconfirmed proposals kept for recovery.

// ---- Evidence. Daily records as described in docs/VERIFICATION.md. ---------

const COLUMNS = ['day','eligible','cast','off','largest','previous','tip'];
const fingerprint = r => digest(['daily-v1', r.day, r.eligible, r.cast, r.off, r.largest, r.previous]);

// Replay the complete public history with exact integers. It must start at
// the first record, contain the stored checkpoint and end today.
function readHistory(rows, anchor, today) {
  assert(Array.isArray(rows) && rows.length >= 2, 'history needs two daily records');
  let previous = GENESIS, day = null, pinned = false, qualified = false, paused = false;
  for (const r of rows) {
    assert(exact(r, COLUMNS), 'daily record fields');
    for (const k of COLUMNS.slice(0, 5)) assert(natural(r[k]), 'daily record number');
    assert(r.day >= 1 && (day === null || r.day === day + 1), 'daily records must be consecutive');
    assert(r.previous === previous && r.tip === fingerprint(r), 'daily record link');
    const [eligible, cast, off, largest] = [r.eligible, r.cast, r.off, r.largest].map(BigInt);
    assert(off <= cast && cast <= eligible && eligible * 100n <= BigInt(Number.MAX_SAFE_INTEGER), 'daily counts');
    // No issuer above 20% of eligible credentials. An empty pool has no result.
    assert(largest > 0n && largest <= eligible && largest * 5n <= eligible, 'issuer share');
    // Participation strictly above 15%, OFF at least 60% of active choices.
    const qualifies = cast * 100n > eligible * 15n && off * 100n >= cast * 60n;
    paused ||= qualified && qualifies; // Two in a row. A pause never lifts here.
    qualified = qualifies;
    pinned ||= r.day === anchor.day && r.tip === anchor.tip;
    [previous, day] = [r.tip, r.day];
  }
  assert(pinned, 'history does not contain the stored checkpoint');
  assert(day === today, 'history does not end today');
  return {day, tip:previous, signal:paused ? 'OFF' : 'ON'};
}

// Eight distinct council seats sign the scope, the six-hour slot, the day, the
// history tip and the result. ON also needs the enrolled lab and provider, an
// evaluator and an auditor over the same fields.
function authorize(enrolled, scope, anchor, packet, trust, now) {
  assert(packet !== null && typeof packet === 'object' && !Array.isArray(packet), 'evidence');
  const result = readHistory(packet.history, anchor, Math.floor(now / DAY));
  const slot = Math.floor(now / STEP) * STEP;
  const fields = [...scope, slot, slot + STEP, result.day, result.tip, result.signal];
  trust.quorum(PURPOSE.quorum, fields, packet.quorum, now);
  if (result.signal === 'ON') {
    assert(exact(packet, ['history','quorum','lab','provider','evaluator','auditor']), 'renewal evidence fields');
    assert.equal(trust.check('lab', PURPOSE.lab, fields, packet.lab, now), enrolled.lab);
    assert.equal(trust.check('provider', PURPOSE.provider, fields, packet.provider, now), enrolled.provider);
    trust.check('evaluator', PURPOSE.evaluator, fields, packet.evaluator, now);
    trust.check('auditor', PURPOSE.auditor, fields, packet.auditor, now);
  }
  return result;
}

// ---- Lease rules, from the timing table and the portable examples. ---------

// signal is ON or OFF only after the evidence verified, otherwise null.
function advance(lease, now, signal) {
  let {phase, seen, expires, lastSlot} = lease;
  let event = 'withheld';
  if (phase === 'fault' || now < seen) phase = 'fault';            // Observed rollback is final.
  else if (phase !== 'new' && now >= expires) phase = 'expired';   // No revival at or after expiry.
  else if (phase === 'off' || signal === 'OFF') phase = 'off';     // A confirmed OFF outlives a later ON.
  else if (signal === 'ON') {
    const slot = Math.floor(now / STEP) * STEP;
    if (slot > lastSlot) {
      [lastSlot, expires, phase, event] = [slot, slot + DAY, 'issued', 'renewed'];
    } else event = 'already-applied';                              // Same slot never slides the deadline.
  }
  const allowed = (phase === 'issued' || phase === 'off') && now < expires;
  return {phase, seen:Math.max(seen, now), expires, lastSlot, event, allowed};
}

function validLease(lease) {
  if (!exact(lease, ['scope','day','tip','seen','expires','lastSlot','phase'])) return false;
  const {scope, day, tip, seen, expires, lastSlot, phase} = lease;
  if (!hex(scope) || !natural(day) || !hex(tip) || !natural(seen) || !natural(expires) ||
      !PHASES.includes(phase)) return false;
  const never = lastSlot === -1 && expires === 0;
  const slotted = natural(lastSlot) && lastSlot % STEP === 0 && lastSlot <= seen && expires === lastSlot + DAY;
  return (never || slotted) && (phase !== 'new' || never) &&
    (phase !== 'issued' || (slotted && seen < expires)) && (phase !== 'expired' || seen >= expires);
}

// ---- Storage. One state file, one list of unconfirmed proposals. -----------

function syncDirectory(file) {
  let fd;
  try { fd = fs.openSync(dirname(file), 'r'); fs.fsyncSync(fd); }
  catch { /* Not every platform can sync a directory. */ }
  finally { if (fd !== undefined) fs.closeSync(fd); }
}

function write(file, value, flags) {
  const fd = fs.openSync(file, flags, 0o600);
  try { fs.writeSync(fd, JSON.stringify(value)); fs.fsyncSync(fd); }
  finally { fs.closeSync(fd); }
}

// Replace a file as one step, so a crash leaves the old or the new content.
// Each process writes its own temporary path.
function replace(file, value) {
  const tmp = file + '.' + process.pid + '.' + randomBytes(8).toString('hex') + '.tmp';
  try {
    write(tmp, value, 'wx');
    fs.renameSync(tmp, file);
    syncDirectory(file);
  } finally {
    try { fs.unlinkSync(tmp); } catch { /* Renamed away, or never created. */ }
  }
}

function provider(path, enrollment, trust, initialCheckpoint, witness) {
  const confirm = connect(witness); // Refuses a missing or malformed witness.
  const {stream, publicKey} = witness;
  assert(typeof path === 'string' && path, 'state path');
  assert(exact(enrollment, SCOPE), 'enrollment');
  const scope = SCOPE.map(k => enrollment[k]);
  assert(scope.every(token), 'invalid scope');
  const enrolled = {lab:enrollment.lab, provider:enrollment.provider};
  const scopeId = digest(scope);
  const files = {state:path, intent:path + '.intent', lock:path + '.lock', takeover:path + '.lock.takeover'};
  let closed = false;

  // The witness remembers one generation and one fingerprint for this stream.
  // The fingerprint covers every stored field, the stream and the pinned key.
  const tipOf = (generation, l) => digest([FORMAT, stream, publicKey, generation,
    l.scope, l.day, l.tip, l.seen, l.expires, l.lastSlot, l.phase]);
  const version = (generation, lease) => ({generation, lease, tip:tipOf(generation, lease)});

  function parse(file) {
    const text = fs.readFileSync(file, 'utf8'); // Missing state is reported as such.
    try { return JSON.parse(text); }
    catch { throw new Error('damaged provider state'); }
  }

  function committed() {
    const stored = parse(files.state);
    assert(exact(stored, ['format','generation','lease']) && stored.format === FORMAT &&
      natural(stored.generation) && stored.generation > 0 && validLease(stored.lease), 'damaged provider state');
    assert(stored.lease.scope === scopeId, 'wrong enrollment');
    return version(stored.generation, stored.lease);
  }

  // Proposals written before the witness was asked. Only successors of the
  // committed version matter. Anything older was fenced by a later generation.
  // The intent file keeps the latest observed time beside the unconfirmed
  // proposals, so clearing the list does not forget that time.
  function intentState() {
    const stored = parse(files.intent);
    if (Array.isArray(stored)) {
      assert(stored.length <= CANDIDATES, 'damaged provider intent');
      return {observed: stored.reduce((latest, entry) => Math.max(latest, entry?.observed ?? 0), 0),
        proposals: stored};
    }
    assert(exact(stored, ['observed','proposals']) && natural(stored.observed) &&
      Array.isArray(stored.proposals) && stored.proposals.length <= CANDIDATES, 'damaged provider intent');
    return stored;
  }

  function proposals(base, list) {
    return list.map(entry => {
      assert(exact(entry, ['generation','base','observed','lease']) && natural(entry.generation) &&
        hex(entry.base) && natural(entry.observed) && validLease(entry.lease), 'damaged provider intent');
      return {...version(entry.generation, entry.lease), base:entry.base, observed:entry.observed};
    }).filter(entry => entry.base === base.tip && entry.generation === base.generation + 1);
  }
  const store = (observed, list) => replace(files.intent, {observed, proposals: list.map(
    ({generation, base, observed: seen, lease}) => ({generation, base, observed: seen, lease}))});
  const commit = ({generation, lease}) => replace(files.state, {format:FORMAT, generation, lease});

  // Only a version mismatch permits asking about another candidate. Offline
  // witnesses, bad signatures and transport errors stop the check.
  function current(candidate) {
    try { confirm({generation:candidate.generation, tip:candidate.tip}, null); return true; }
    catch (error) {
      if (error instanceof WitnessMismatch) return false;
      throw error;
    }
  }

  // Establish the latest accepted version with a fresh signed reply. Finish a
  // proposal only when the witness confirms exactly that version.
  function recover(now) {
    let base = committed();
    const intent = intentState();
    let pending = proposals(base, intent.proposals);
    // Keep the latest observed time across unconfirmed checks, including ones
    // that are no longer candidates after an earlier proposal is accepted.
    let observed = intent.observed;
    for (const entry of intent.proposals) {
      assert(natural(entry?.observed), 'damaged provider intent');
      observed = Math.max(observed, entry.observed);
    }
    if (!current(base)) {
      const accepted = pending.find(current);
      if (!accepted) throw new WitnessMismatch();
      commit(accepted);
      store(observed, []);
      [base, pending] = [version(accepted.generation, accepted.lease), []];
    } else if (observed !== intent.observed || Array.isArray(parse(files.intent))) {
      store(observed, intent.proposals);
    }
    // An unaccepted check still fixes the clock. It grants nothing else.
    // This holds for every proposal the witness may still accept, also one
    // whose own clock was behind the committed lease. The reference does the same.
    for (const entry of pending) assert(now >= entry.observed, 'clock before interrupted check');
    // The latest observed time covers checks that are no longer candidates.
    // A time already recorded in the committed lease is left to the lease
    // rules, which treat a backward clock as a fault.
    if (observed > base.lease.seen) assert(now >= observed, 'clock before interrupted check');
    return {base, pending, observed};
  }

  // Publish the owner id only after it is fully written.
  function publishAt(path) {
    const tmp = path + '.' + process.pid + '.' + randomBytes(8).toString('hex');
    write(tmp, process.pid, 'wx');
    try {
      fs.linkSync(tmp, path);
      syncDirectory(path);
      return true;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      return false;
    } finally {
      try { fs.unlinkSync(tmp); } catch { /* The temporary name is already gone. */ }
    }
  }
  const publishLock = () => publishAt(files.lock);

  const busy = path => new Error('provider state is busy: ' + path);
  const stoppedTakeover = () => new Error('provider takeover lock is stopped: ' + files.takeover +
    '. Confirm no process is using the state, then delete that file.');
  const pause = () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);

  function readOwner(path) {
    const text = fs.readFileSync(path, 'utf8');
    return {text, owner: Number(text)};
  }

  function ownerAlive(owner) {
    if (!Number.isSafeInteger(owner) || owner <= 0) return null;
    try { process.kill(owner, 0); return true; }
    catch (probe) { return probe.code === 'EPERM'; }
  }

  // Delete a lock only when it still names this process.
  function releaseOwned(path) {
    try {
      if (readOwner(path).owner === process.pid) fs.unlinkSync(path);
    } catch { /* The lock is gone, or it no longer names this process. */ }
  }

  // A stopped takeover lock is left in place. It is not reclaimed automatically.
  function acquireTakeover() {
    for (let attempt = 0; ; attempt++) {
      if (publishAt(files.takeover)) return true;
      let seen;
      try { seen = readOwner(files.takeover); }
      catch {
        if (attempt >= 500) throw busy(files.takeover);
        pause();
        continue;
      }
      if (seen.owner === process.pid) throw busy(files.takeover);
      const alive = ownerAlive(seen.owner);
      if (seen.text.trim() !== '' && alive === false) throw stoppedTakeover();
      if (attempt >= 500) throw busy(files.takeover);
      pause();
    }
  }

  // Take over a stopped main lock only while this process holds the takeover lock.
  // A live main lock is left untouched.
  function takeOverStoppedLock() {
    if (!acquireTakeover()) return false;
    let held = false;
    try {
      let seen;
      try { seen = readOwner(files.lock); } catch { return false; }
      if (seen.text.trim() === '' || ownerAlive(seen.owner) !== false) return false;
      let again;
      try { again = readOwner(files.lock); } catch { return false; }
      if (again.owner !== seen.owner || ownerAlive(again.owner) !== false) return false;
      try {
        if (readOwner(files.lock).owner === seen.owner && ownerAlive(seen.owner) === false)
          fs.unlinkSync(files.lock);
      } catch { return false; }
      held = publishLock();
      return held;
    } finally {
      releaseOwned(files.takeover);
    }
  }

  // One writer at a time. A lock left by a process that died is taken over.
  // An empty lock is not treated as abandoned. A live lock is never removed.
  function exclusive(action) {
    for (let attempt = 0; ; attempt++) {
      if (publishLock()) break;
      let text;
      try { text = fs.readFileSync(files.lock, 'utf8'); }
      catch {
        if (attempt >= 500) throw busy(files.lock);
        pause();
        continue;
      }
      if (text.trim() === '') {
        if (attempt >= 500) throw busy(files.lock);
        pause();
        continue;
      }
      const owner = Number(text);
      if (owner === process.pid) throw busy(files.lock);
      const alive = ownerAlive(owner);
      if (alive === null) {
        if (attempt >= 500) throw busy(files.lock);
        pause();
        continue;
      }
      if (!alive) {
        if (takeOverStoppedLock()) break;
        if (attempt >= 500) throw busy(files.lock);
        pause();
        continue;
      }
      if (attempt >= 500) throw busy(files.lock);
      pause();
    }
    try { return action(); }
    finally { releaseOwned(files.lock); }
  }

  if (initialCheckpoint !== undefined) {
    assert(initialCheckpoint && natural(initialCheckpoint.day) && hex(initialCheckpoint.tip), 'initial anchor');
    const first = version(1, {scope:scopeId, day:initialCheckpoint.day, tip:initialCheckpoint.tip,
      seen:0, expires:0, lastSlot:-1, phase:'new'});
    // Exclusive creation. A new trial starts without permission.
    write(files.state, {format:FORMAT, generation:1, lease:first.lease}, 'wx');
    write(files.intent, {observed: 0, proposals: []}, 'wx');
    syncDirectory(files.state);
    confirm(null, first.tip); // The stream must be unused.
  } else {
    for (const file of [files.state, files.intent]) assert(fs.statSync(file).isFile(), 'missing state');
    committed(); // Refuse another enrollment or damaged state before any check.
  }

  function check(now, packet) {
    assert(!closed, 'provider closed');
    assert(natural(now) && natural(now + DAY), 'invalid time');
    return exclusive(() => {
      const {base, pending, observed} = recover(now);
      const lease = base.lease;
      let verdict = null;
      // Evidence can only matter before a first lease or during a live one.
      if (packet && now >= lease.seen && (lease.phase === 'new' || (lease.phase === 'issued' && now < lease.expires))) {
        try { verdict = authorize(enrolled, scope, {day:lease.day, tip:lease.tip}, packet, trust, now); }
        catch (error) {
          // Evidence that does not verify is the same as no evidence.
          if (!(error instanceof assert.AssertionError || error instanceof TypeError || error instanceof RangeError)) throw error;
        }
      }
      const {event, allowed, ...next} = advance(lease, now, verdict?.signal ?? null);
      const proposal = version(base.generation + 1, {scope:lease.scope,
        day:verdict?.day ?? lease.day, tip:verdict?.tip ?? lease.tip, ...next});
      // Persist the intent, let the witness accept it, then commit locally.
      const latest = Math.max(observed, now);
      store(latest, [...pending, {...proposal, base:base.tip, observed:now}].slice(-CANDIDATES));
      confirm(base, proposal.tip);
      commit(proposal);
      store(latest, []);
      return {allowed, expires:next.expires, state:next.phase, event};
    });
  }

  return {check, close() { closed = true; }};
}

module.exports = {provider};
