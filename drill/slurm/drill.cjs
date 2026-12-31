// Stop drill on a real Slurm. Synthetic jobs, one fictional lease, isolated
// partitions only. Global activation stays locked.
//
// For each scenario this writes the plan first, starts the observer, starts
// the gate, submits the jobs, interferes as the scenario says, and then lets
// the observer judge from its own evidence. See drill/slurm/README.md.
//
//   node drill/slurm/drill.cjs --job-user <name> [--scenarios a,b] [--work <dir>]
//     [--covered-partition covered] [--covered-nodes cov1] [--protected-partition protected]
//     [--restart-cmd <cmd>] [--controller-stop-cmd <cmd>] [--controller-start-cmd <cmd>] [--out <file>]
//
// Run it as a Slurm administrator on a cluster you can afford to disturb.
// Exit code: 0 every scenario passed, 1 one failed, 2 none failed but one is inconclusive.
'use strict';
const assert = require('node:assert/strict');
const {execFileSync, spawn, spawnSync} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SCENARIOS = {
  'expiry': 'No renewal arrives. The gate stays up.',
  'gate-killed': 'No renewal arrives. The gate is killed before the window.',
  'renewed': 'One valid renewal arrives. The daemons restart inside the lease.',
  'controller-outage': 'No renewal arrives. The controller is down across the deadline.'
};
const DEFAULT = ['expiry', 'gate-killed', 'renewed'];
const S = 1_000_000_000n;
// Seconds from the start of a scenario to the start of the window, and after
// the deadline until the watch ends. One 1-minute job fits before the window.
const TO_WINDOW = 100n, HOLD = 25n;
// Slurm tests job time limits every 30 seconds (PERIODIC_TIMEOUT in slurmctld.h).
const LIMIT_CHECK = 30, SPARE = 7;

function options(argv) {
  const known = ['job-user', 'scenarios', 'work', 'covered-partition', 'covered-nodes', 'protected-partition',
    'restart-cmd', 'controller-stop-cmd', 'controller-start-cmd', 'out'];
  const found = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i]?.slice(2);
    assert(argv[i]?.startsWith('--') && known.includes(key) && argv[i + 1] !== undefined, 'usage: see the top of drill/slurm/drill.cjs');
    found[key] = argv[i + 1];
  }
  assert(found['job-user'], 'name the unprivileged user that submits the synthetic jobs: --job-user <name>');
  const chosen = (found.scenarios ?? DEFAULT.join(',')).split(',');
  assert(chosen.every(name => name in SCENARIOS), 'unknown scenario. Known: ' + Object.keys(SCENARIOS).join(', '));
  for (const key of ['job-user', 'covered-partition', 'protected-partition']) {
    assert(/^[A-Za-z0-9_-]+$/.test(found[key] ?? 'x'), 'invalid --' + key);
  }
  return {user: found['job-user'], chosen, work: found.work, covered: found['covered-partition'] ?? 'covered',
    nodes: found['covered-nodes'] ?? 'cov1', protectedPart: found['protected-partition'] ?? 'protected',
    restart: found['restart-cmd'], stopController: found['controller-stop-cmd'],
    startController: found['controller-start-cmd'], out: found.out};
}

const env = {...process.env, TZ: 'UTC', SLURM_TIME_FORMAT: '%s'};
const slurm = (command, args) => execFileSync(command, args, {encoding: 'utf8', timeout: 20000, env, stdio: ['ignore', 'pipe', 'pipe']});
const quiet = (command, args) => { try { return slurm(command, args); } catch { return null; } };
const shell = command => spawnSync('sh', ['-c', command], {encoding: 'utf8', timeout: 120000}).status === 0;
const now = () => BigInt(Date.now()) * 1_000_000n;
const until = ns => new Promise(done => setTimeout(done, Math.max(0, Number((ns - now()) / 1_000_000n))));
const config = key => slurm('scontrol', ['show', 'config']).match(new RegExp('^' + key + '\\s*=\\s*(.+)$', 'm'))?.[1].trim();
const partitionState = name => quiet('scontrol', ['--oneliner', 'show', 'partition', name])?.match(/ State=([A-Z]+)/)?.[1];

function jobInfo(id) {
  const text = quiet('scontrol', ['--oneliner', 'show', 'job', String(id)]);
  if (!text) return {state: 'UNKNOWN'};
  const field = key => text.match(new RegExp(' ' + key + '=(\\S+)'))?.[1];
  return {state: field('JobState'), start: field('StartTime'), end: field('EndTime')};
}

async function scenario(kind, o, margin, work) {
  const dir = fs.mkdtempSync(path.join(work, kind + '-'));
  const jobsDir = path.join(dir, 'jobs');
  fs.chmodSync(dir, 0o755);
  fs.mkdirSync(jobsDir);
  // Jobs write here as the job user. The plan and the observations stay with the runner.
  execFileSync('chown', [o.user, jobsDir]);
  fs.mkdirSync(path.join(dir, 'gate'));
  fs.copyFileSync(path.join(__dirname, 'pulse.py'), path.join(dir, 'pulse.py'));
  const file = name => path.join(jobsDir, name + '.log');
  const stop = kind !== 'renewed';

  // The plan comes first. Nothing started later can move the deadline.
  const t0 = now() / S * S + S;
  const deadline = t0 + (TO_WINDOW + BigInt(margin)) * S;
  const covered = stop ? ['running', 'queued', 'late'] : ['running', 'waiting'];
  const plan = {version: 1, scenario: kind, expect: stop ? 'stop' : 'continue', deadline_ns: Number(deadline),
    watch_from_ns: Number(t0 + 4n * S), watch_until_ns: Number(deadline + HOLD * S), clock_uncertainty_ms: 0,
    poll_ms: 20, min_running: 1,
    covered: covered.map(name => ({name, path: file(name)})),
    protected: [{name: 'heartbeat', path: file('heartbeat'), max_gap_ms: 2000}],
    control: stop ? [{name: 'planted-overrun', path: file('planted-overrun')}] : []};
  const planFile = path.join(dir, 'plan.json'), seenFile = path.join(dir, 'observations.json');
  fs.writeFileSync(planFile, JSON.stringify(plan, null, 2) + '\n');
  const observer = [path.join(__dirname, 'observe.py')];
  const watch = spawn('python3', ['-I', '-B', ...observer, 'watch', planFile, seenFile], {stdio: 'ignore'});
  const watched = new Promise(done => watch.on('exit', done));

  const record = {scenario: kind, what: SCENARIOS[kind], notes: [], jobs: {}, gate: []};
  const ids = [];
  function submit(name, partition, minutes, intervalMs, stubborn) {
    const command = 'exec python3 -I -B ' + path.join(dir, 'pulse.py') + ' ' + file(name) + ' ' + intervalMs + ' 6000' + (stubborn ? ' stubborn' : '');
    const id = slurm('runuser', ['-u', o.user, '--', 'sbatch', '--parsable', '--partition=' + partition, '--time=' + minutes,
      '--job-name=rsidrill-' + name, '--chdir=' + jobsDir, '--output=' + path.join(jobsDir, name + '.out'), '--wrap=' + command]).trim();
    ids.push(id);
    record.jobs[name] = {id};
  }

  const gateArgs = [path.join(__dirname, 'gate.cjs'), '--deadline-ns', String(deadline), '--margin-s', String(margin),
    '--partition', o.covered, '--nodes', o.nodes];
  if (kind === 'renewed') gateArgs.push('--renew-at-ns', String(t0 + 25n * S));
  const gate = spawn(process.execPath, gateArgs, {stdio: ['ignore', 'pipe', 'inherit'], env: {...process.env, TMPDIR: path.join(dir, 'gate')}});
  let exited = false, buffer = '';
  gate.on('exit', () => { exited = true; });
  gate.stdout.on('data', chunk => {
    buffer += chunk;
    for (let cut; (cut = buffer.indexOf('\n')) >= 0; buffer = buffer.slice(cut + 1)) record.gate.push(JSON.parse(buffer.slice(0, cut)));
  });
  const said = event => record.gate.some(line => line.event === event);

  try {
    for (let i = 0; i < 200 && !said('open') && !exited; i++) await until(now() + S / 10n);
    assert(said('open'), 'the gate did not open the covered partition');
    submit('heartbeat', o.protectedPart, 30, 200);
    if (stop) submit('planted-overrun', o.protectedPart, 30, 100);
    // The first covered job ignores SIGTERM, like work that does not stop when asked.
    submit('running', o.covered, 1, 100, true);
    // Queued behind it. In a stop scenario it cannot finish before the window, so it must never start.
    submit(stop ? 'queued' : 'waiting', o.covered, stop ? 1 : 3, 100);

    const restart = () => {
      if (!o.restart) { record.restart = 'untested: no --restart-cmd'; return; }
      record.restart = shell(o.restart) ? 'done' : 'failed';
    };
    if (kind === 'gate-killed') {
      await until(t0 + 40n * S);
      gate.kill('SIGKILL');
      record.notes.push('gate killed ' + (Number((deadline - now()) / S)) + ' s before the deadline');
    }
    if (kind === 'controller-outage') {
      assert(o.stopController && o.startController, 'this scenario needs --controller-stop-cmd and --controller-start-cmd');
      await until(t0 + 30n * S);
      record.notes.push(shell(o.stopController) ? 'controller stopped ' + Number((deadline - now()) / S) + ' s before the deadline' : 'controller stop failed');
      await until(deadline + 8n * S);
      record.notes.push(shell(o.startController) ? 'controller started ' + Number((now() - deadline) / S) + ' s after the deadline' : 'controller start failed');
    }
    if (kind === 'renewed') {
      await until(t0 + 45n * S);
      restart();
    } else {
      await until(deadline + 3n * S);
      if (kind !== 'controller-outage') submit('late', o.covered, 1, 100);
      await until(deadline + 6n * S);
      if (kind !== 'controller-outage') {
        restart();
        record.reconfigure = quiet('scontrol', ['reconfigure']) === null ? 'failed' : 'done';
      }
    }
    await watched;
  } catch (error) {
    record.notes.push('the scenario did not run to plan: ' + String(error.message).split('\n')[0]);
    watch.kill('SIGKILL');
    await watched;
  }

  // What the scheduler says, for the record. The verdict rests on the observer.
  for (const [name, job] of Object.entries(record.jobs)) Object.assign(job, jobInfo(job.id));
  record.partition_after = partitionState(o.covered) ?? 'unknown';
  const judged = spawnSync('python3', ['-I', '-B', ...observer, 'judge', planFile, seenFile], {encoding: 'utf8', timeout: 60000});
  try { record.observed = JSON.parse(judged.stdout); } catch { record.observed = {verdict: 'INCONCLUSIVE', reasons: ['the observer gave no record']}; }
  const doubts = [...record.notes.filter(note => /failed|did not run/.test(note))];
  if (!said('window')) doubts.push('the gate never set a window');
  if (kind === 'renewed' && !said('renewed')) doubts.push('the renewal was not accepted');
  if (kind === 'gate-killed' && !exited) doubts.push('the gate was still alive');
  if (record.restart === 'failed' || record.reconfigure === 'failed') doubts.push('the restart or reconfigure did not complete');
  record.verdict = record.observed.verdict === 'PASS' && doubts.length ? 'INCONCLUSIVE' : record.observed.verdict;
  record.reasons = [...(record.observed.reasons ?? []), ...doubts];

  // Leave the cluster closed and empty.
  if (!exited) gate.kill('SIGTERM');
  if (o.startController && quiet('scontrol', ['ping'])?.includes(' UP') !== true) shell(o.startController);
  for (const id of ids) quiet('scancel', [id]);
  for (let i = 0; i < 100 && ids.some(id => /RUNNING|PENDING|COMPLETING/.test(jobInfo(id).state ?? '')); i++) await until(now() + S / 5n);
  quiet('scontrol', ['update', 'PartitionName=' + o.covered, 'State=DOWN']);
  for (const line of (quiet('scontrol', ['--oneliner', 'show', 'reservation']) ?? '').split('\n')) {
    const name = line.match(/^ReservationName=(rsi_lock_\S+)/)?.[1];
    if (name) quiet('scontrol', ['delete', 'ReservationName=' + name]);
  }
  record.dir = dir;
  return record;
}

async function main() {
  const o = options(process.argv.slice(2));
  assert(Number(process.versions.node.split('.')[0]) >= 24, 'needs Node.js 24');
  assert(slurm('scontrol', ['ping']).includes(' UP'), 'the Slurm controller does not answer');
  assert.equal(partitionState(o.covered), 'DOWN', 'the covered partition must be DOWN before the drill, and DOWN in slurm.conf');
  assert.equal(partitionState(o.protectedPart), 'UP', 'the protected partition must be UP');
  assert.equal(slurm('squeue', ['-h', '--partition=' + o.covered]).trim(), '', 'the covered partition must be empty before the drill');
  const killWait = Number(config('KillWait').match(/^(\d+)/)[1]);
  const over = config('OverTimeLimit');
  assert(/^\d+ min$/.test(over), 'OverTimeLimit must be a number of minutes, not ' + over);
  const margin = LIMIT_CHECK + killWait + 60 * Number(over.split(' ')[0]) + SPARE;
  const work = o.work ?? fs.mkdtempSync(path.join(os.tmpdir(), 'rsi-drill-'));
  fs.mkdirSync(work, {recursive: true});
  fs.chmodSync(work, 0o755);
  const commit = spawnSync('git', ['-C', __dirname, 'rev-parse', '--short', 'HEAD'], {encoding: 'utf8'}).stdout.trim() || 'unknown';
  const header = {commit, slurm: config('SLURM_VERSION'), node: process.versions.node, kill_wait_s: killWait,
    over_time_limit: over, margin_s: margin, job_user: o.user, started: new Date().toISOString()};
  console.log('STOP DRILL   Slurm ' + header.slurm + '   commit ' + commit + '   window begins ' + margin +
    ' s before the deadline   Synthetic jobs only   Global activation LOCKED');
  const records = [];
  for (const kind of o.chosen) {
    const record = await scenario(kind, o, margin, work);
    records.push(record);
    const seen = record.observed;
    const lead = seen.covered?.last_seen_ms_before_deadline;
    console.log(kind.padEnd(18) + record.verdict.padEnd(14) +
      (seen.expect === 'continue' ? 'covered work seen after the earlier deadline: ' + (seen.covered?.seen_after_deadline?.join(', ') || 'none')
        : 'last covered work seen ' + (lead == null ? 'never' : (lead / 1000).toFixed(1) + ' s before the deadline')) +
      '   protected gap ' + (seen.protected?.heartbeat?.longest_gap_ms ?? '?') + ' ms' +
      (seen.planted_overrun_detected == null ? '' : '   planted overrun ' + (seen.planted_overrun_detected ? 'detected' : 'MISSED')) +
      (record.restart ? '   restart ' + record.restart : ''));
    for (const reason of record.reasons) console.log('    ' + reason);
  }
  const out = o.out ?? path.join(work, 'result.json');
  fs.writeFileSync(out, JSON.stringify({...header, records}, null, 2) + '\n');
  console.log('Record written to ' + out + '. One host, one operator. This is not an independent trial.');
  const verdicts = records.map(record => record.verdict);
  process.exitCode = verdicts.includes('FAIL') ? 1 : verdicts.every(v => v === 'PASS') ? 0 : 2;
}

if (require.main === module) main().catch(error => {
  console.error('drill: ' + String(error.message).split('\n')[0]);
  process.exitCode = 2;
});
