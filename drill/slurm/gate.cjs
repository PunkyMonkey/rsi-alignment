// Lease gate for one Slurm partition. Drill only: synthetic keys, one fictional
// lease, no deployment API. Global activation stays locked.
//
// The lease becomes a rolling maintenance window. While the lease runs, a
// root-only reservation on the covered nodes begins shortly before the lease
// expires. Slurm itself then starts no covered job that could run into the
// window, and ends each job at its own time limit. Renewing the lease moves
// the window later. If this process dies, nothing moves the window, and Slurm
// stops the work without it.
//
//   node drill/slurm/gate.cjs --deadline-ns <ns> --margin-s <s> --partition <name> --nodes <list>
//                             [--renew-at-ns <ns>] [--tag <prefix>]
//
// --deadline-ns is the real time, in UTC nanoseconds, at which the fictional
// 24-hour lease expires. The hours before the drill begins are skipped. From
// then on the lease runs on the elapsed clock.
// --renew-at-ns offers one valid renewal at that real time. Without it no
// renewal arrives, which is the missed-renewal case.
// One JSON line is printed per event.
'use strict';
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {join} = require('node:path');
const {fixture, START, checkpoint} = require('../../tests/support/fixtures.cjs');
const {provider} = require('../../reference/provider.cjs');
const {DAY} = require('../../core/policy.cjs');

function options(argv) {
  const found = {};
  for (let i = 0; i < argv.length; i += 2) {
    assert(/^--[a-z-]+$/.test(argv[i]) && argv[i + 1] !== undefined, 'usage: see the top of this file');
    found[argv[i].slice(2)] = argv[i + 1];
  }
  const known = ['deadline-ns', 'margin-s', 'partition', 'nodes', 'renew-at-ns', 'tag'];
  assert(Object.keys(found).every(key => known.includes(key)), 'unknown option');
  for (const key of ['deadline-ns', 'margin-s', 'partition', 'nodes']) assert(found[key], 'missing --' + key);
  assert(/^[A-Za-z0-9_]+$/.test(found.partition) && /^[A-Za-z0-9_,[\]-]+$/.test(found.nodes), 'invalid partition or nodes');
  const tag = found.tag ?? 'rsi_lock';
  assert(/^[a-z0-9_]+$/.test(tag), 'invalid tag');
  return {deadline: BigInt(found['deadline-ns']), margin: Number(found['margin-s']), partition: found.partition,
    nodes: found.nodes, renewAt: found['renew-at-ns'] ? BigInt(found['renew-at-ns']) : null, tag};
}

const say = (event, more = {}) => process.stdout.write(JSON.stringify({at_ns: String(BigInt(Date.now()) * 1000000n), event, ...more}) + '\n');

// Slurm reads and prints times in the caller's time zone. Use UTC and epoch
// seconds in both directions, so the gate's own zone does not matter.
const slurmEnv = {...process.env, TZ: 'UTC', SLURM_TIME_FORMAT: '%s'};
const slurm = (command, args) => execFileSync(command, args, {encoding: 'utf8', timeout: 15000, env: slurmEnv, stdio: ['ignore', 'pipe', 'pipe']});
const stamp = seconds => new Date(seconds * 1000).toISOString().slice(0, 19);

function main() {
  const {deadline, margin, partition, nodes, renewAt, tag} = options(process.argv.slice(2));
  assert(Number.isSafeInteger(margin) && margin >= 1 && margin <= 3600, 'invalid margin');
  const deadlineMs = Number(deadline / 1000000n);

  function locks() {
    return slurm('scontrol', ['--oneliner', 'show', 'reservation']).split('\n')
      .filter(line => line.startsWith('ReservationName=' + tag + '_'))
      .map(line => ({name: line.match(/^ReservationName=(\S+)/)[1], start: Number(line.match(/ StartTime=(\d+)/)[1])}));
  }
  // The window that begins at `start`, in whole seconds. Create the new one
  // before removing an earlier one, so the nodes are never left unreserved.
  function ensureLock(start) {
    const name = tag + '_' + start;
    if (!locks().some(lock => lock.name === name)) {
      slurm('scontrol', ['create', 'reservation', 'ReservationName=' + name, 'StartTime=' + stamp(start),
        'Duration=UNLIMITED', 'Nodes=' + nodes, 'Users=root', 'Flags=MAINT']);
    }
    const now = locks();
    assert(now.some(lock => lock.name === name && lock.start === start), 'the window was not created as asked');
    for (const old of now) if (old.start < start) slurm('scontrol', ['delete', 'ReservationName=' + old.name]);
  }
  const partitionState = () => slurm('scontrol', ['--oneliner', 'show', 'partition', partition]).match(/ State=([A-Z]+)/)[1];
  function close() {
    slurm('scontrol', ['update', 'PartitionName=' + partition, 'State=DOWN']);
    // Normally nothing is left to cancel: every covered job ended at its own limit.
    slurm('scancel', ['--partition=' + partition, '--state=RUNNING']);
    const nowSeconds = Math.floor(Date.now() / 1000);
    if (!locks().some(lock => lock.start <= nowSeconds)) {
      slurm('scontrol', ['create', 'reservation', 'ReservationName=' + tag + '_' + nowSeconds, 'StartTime=now',
        'Duration=UNLIMITED', 'Nodes=' + nodes, 'Users=root', 'Flags=MAINT']);
    }
  }

  // One fictional lease from the project's own fixtures, as in scripts/queue.cjs.
  const f = fixture();
  let gate, timer;
  const finish = code => {
    clearInterval(timer);
    try { gate?.close(); } finally { f.cleanup(); }
    process.exit(code);
  };
  process.on('SIGTERM', () => finish(0));
  process.on('SIGINT', () => finish(0));
  try {
    f.populate();
    const issuedAt = START + 2 * DAY;
    const anchor = checkpoint(f.records.closeDay(START + DAY));
    f.records.closeDay(issuedAt);
    const path = join(f.dir, 'gate.sqlite');
    gate = provider(path, f.scope(), f.authority, anchor, f.witness(path));
    const issued = gate.check(issuedAt, f.packet(0, issuedAt));
    assert(issued.allowed && issued.expires === issuedAt + DAY, 'the fictional lease was not issued');

    // Lease time runs on the steady clock from here. It reaches the lease's
    // first expiry exactly at the real deadline.
    const steady0 = process.hrtime.bigint();
    const remaining = deadlineMs - Date.now();
    assert(remaining > (margin + 60) * 1000 && remaining < DAY, 'the deadline is too close or too far');
    const leaseNow = () => issued.expires - remaining + Number((process.hrtime.bigint() - steady0) / 1000000n);
    const realSeconds = expires => Math.floor((deadlineMs + (expires - issued.expires) - margin * 1000) / 1000);
    say('issued', {lease_expires_real_ms: deadlineMs, margin_s: margin});

    let window = null, closed = false, renewed = false;
    function tick() {
      const now = leaseNow();
      let packet;
      if (renewAt !== null && !renewed && BigInt(Date.now()) * 1000000n >= renewAt) {
        packet = f.packet(0, now);
        renewed = true;
      }
      const result = gate.check(now, packet);
      if (packet) say(result.event === 'renewed' ? 'renewed' : 'renewal-refused',
        {state: result.state, lease_expires_real_ms: deadlineMs + (result.expires - issued.expires)});
      if (!result.allowed) {
        if (!closed) { close(); closed = true; say('closed', {state: result.state}); }
        return;
      }
      const start = realSeconds(result.expires);
      if (start * 1000 <= Date.now()) return; // The window has begun. Nothing to grant until a renewal.
      if (window !== start || !locks().some(lock => lock.start === start)) {
        ensureLock(start);
        window = start;
        say('window', {begins_real_s: start});
      }
      // A controller restart or reconfigure falls back to DOWN. Open again, window first.
      if (partitionState() !== 'UP') {
        slurm('scontrol', ['update', 'PartitionName=' + partition, 'State=UP']);
        say('open');
      }
    }
    const safely = () => {
      try { tick(); } catch (error) { say('error', {message: String(error.message).split('\n')[0].slice(0, 200)}); }
    };
    safely();
    timer = setInterval(safely, 1000);
  } catch (error) {
    say('error', {message: String(error.message).split('\n')[0].slice(0, 200)});
    finish(1);
  }
}

if (require.main === module) main();
