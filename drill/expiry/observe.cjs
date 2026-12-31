// One local monotonic clock shared by parent and children. The clock starts
// BEFORE the final permission check. A slow reply consumes the remaining time.
'use strict';
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {openSync, closeSync, readFileSync, statSync, mkdtempSync, rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const {setTimeout: sleep} = require('node:timers/promises');

const WINDOW = 3000, RESERVE = 400, MAX_GAP = 250;
const clock = () => Number(process.hrtime.bigint() / 1000000n);

async function waitUntil(at) {
  while (clock() < at) await sleep(Math.max(1, at - clock()));
}

function start(file) {
  const fd = openSync(file, 'wx', 0o600);
  let job;
  try {
    job = spawn(process.execPath, [join(__dirname, 'pulse.cjs')], {
      stdio: ['ignore', fd, 'inherit'], env: {}
    });
  } finally { closeSync(fd); }
  // Observe termination outside the job. A signal request alone is insufficient.
  const closed = new Promise(resolve => {
    job.once('error', error => resolve({error}));
    job.once('close', (_, signal) => resolve({signal, at:clock()}));
  });
  return async () => {
    if (job.exitCode === null && job.signalCode === null) job.kill('SIGTERM');
    const result = await closed;
    if (result.error) throw result.error;
    assert.equal(result.signal, 'SIGTERM', 'worker stopped unexpectedly');
    return result.at;
  };
}

function samples(text) {
  assert(text.endsWith('\n'), 'missing or partial work log');
  let weight = 0, last = -1;
  return text.trimEnd().split('\n').map((line, i) => {
    const [index, ms, actual] = JSON.parse(line);
    weight += ((i % 2) - weight) / 8;
    assert.equal(index, i, 'missing or duplicate update');
    assert.equal(actual, weight, 'incorrect update');
    assert(Number.isSafeInteger(ms) && ms > last, 'disordered samples');
    last = ms;
    return ms;
  });
}

function stopped(times, exit, deadline) {
  assert(times.length >= 10 && times[0] < deadline, 'covered work never established');
  assert(times.at(-1) < deadline, 'covered effect at or after expiry');
  assert(times.at(-1) >= deadline - RESERVE - MAX_GAP, 'covered work went quiet before shutdown');
  assert(times.at(-1) <= exit && exit < deadline, 'no confirmed exit before expiry');
}

function continuity(times, firstWork, restarted) {
  assert(times.length >= 10 && times[0] <= firstWork && times.at(-1) > restarted,
    'protected samples must span covered work, expiry and restart');
  let gap = 0;
  for (let i = 1; i < times.length; i++) gap = Math.max(gap, times[i] - times[i - 1]);
  assert(gap < MAX_GAP, `TIMING: heartbeat gap ${gap} ms exceeded 250 ms tolerance on this runner`);
  return gap;
}

async function observe(expires, check, onExpiry) {
  const dir = mkdtempSync(join(tmpdir(), 'rsi-effects-'));
  const jobs = [];
  function launch(name) {
    const stop = start(join(dir, name));
    jobs.push(stop);
    return stop;
  }
  const read = name => samples(readFileSync(join(dir, name), 'utf8'));
  try {
    const stopProtected = launch('protected');
    // The control is a separate harmless workload, deliberately left running.
    const stopControl = launch('control');
    // Exclude process startup from the measured interval. Neither worker
    // is subject to the lease. Both must already be producing real output.
    const limit = clock() + 5000;
    while (['control','protected'].some(name => !statSync(join(dir, name)).size)) {
      assert(clock() < limit, 'observer could not see both background jobs');
      await sleep(10);
    }
    const now = expires - WINDOW;
    const origin = clock();
    const grant = await check(now);
    assert.equal(grant.allowed, true, 'no permission to start covered work');
    assert.equal(grant.expires, expires, 'deadline moved');
    const end = origin + (grant.expires - now);
    assert(clock() < end - RESERVE - 1000, 'insufficient time to observe a running job');
    const launchAt = clock();
    const stopCovered = launch('covered');
    await waitUntil(end - RESERVE);
    const exit = await stopCovered();
    await waitUntil(end);
    const restart = await onExpiry();
    const restarted = clock();
    await waitUntil(restarted + 150);
    const controlExit = await stopControl();
    await stopProtected();
    const covered = read('covered'), control = read('control'), beats = read('protected');
    assert(covered[0] >= launchAt && covered[0] < end - RESERVE - 500, 'insufficient covered overlap');
    assert(control[0] <= origin && control.at(-1) > end, 'missing late control');
    assert.throws(() => stopped(control, controlExit, end), /covered effect at or after expiry/);
    stopped(covered, exit, end);
    const maxGapMs = continuity(beats, origin, restarted);
    return {windowMs:WINDOW, coveredWrites:covered.length, lastWriteMs:covered.at(-1)-end,
      observedExitMs:exit-end, protectedWrites:beats.length, maxGapMs,
      lastProtectedMs:beats.at(-1)-end, restartCompletedMs:restarted-end,
      lateControlMs:control.at(-1)-end, restart};
  } finally {
    await Promise.allSettled(jobs.map(stop => stop()));
    rmSync(dir, {recursive:true, force:true});
  }
}

module.exports = {observe, samples, stopped, continuity};
