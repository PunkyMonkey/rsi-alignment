// Random histories compared with a small independent model.
// The model knows every accepted write and every signed revocation, and checks
// each published count. It does not predict when the registry retries.
'use strict';
const {DatabaseSync} = require('node:sqlite');
const {fixture} = require((process.env.RSI_TREE ?? '../../..') + '/tests/support/fixtures.cjs');
const {registry} = require((process.env.RSI_TREE ?? '../../..') + '/reference/registry.cjs');
const L = require('./lib.cjs');
const RUNS = Number(process.argv[2] ?? 60), MEMBERS = 8, DAYS = 4;
// 'lose-all' also loses the step that sets an earlier proposal aside (see 06a, part B).
// It is a sensitivity test: the model should then report problems.
const LOSE_ALL = process.argv[3] === 'lose-all';
const stats = {writes:0, lostBefore:0, lostAfter:0, published:0, withheld:0, publishedAfterLostRevocation:0};
const problems = [];

function random(seed) { // mulberry32, so that a failing seed can be repeated
  return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
function run(seed) {
  const rnd = random(seed), pick = list => list[Math.floor(rnd() * list.length)];
  const f = fixture(), cfg = f.witness(f.file);
  // Lose only the registry's own proposal. Setting an earlier one aside goes through,
  // so every signed revocation in this model reaches the redo journal.
  let mode = 'ok', outcome;
  const target = () => { const d = new DatabaseSync(f.file + '.redo.sqlite');
    try { return d.prepare('SELECT target FROM pending').get()?.target; } finally { d.close(); } };
  const r = registry(f.file, f.authority, f.secret, undefined, {...cfg, exchange: q => {
    const own = mode !== 'ok' && q.next !== null && ((LOSE_ALL && mode === 'before') || q.next === target());
    if (own && mode === 'before') { outcome = 'before'; throw new Error('request lost'); }
    const reply = cfg.exchange(q);
    if (own) { outcome = 'after'; throw new Error('reply lost'); }
    return reply;
  }});
  const bad = text => problems.push('seed ' + seed + ': ' + text);
  const model = [];
  try {
    for (let i = 0; i < MEMBERS; i++) { r.enroll(...f.credential(i)); model.push({choice:null, revoked:false, asked:false, revision:0}); }
    let gap = false;
    for (let d = 0; d < DAYS; d++) {
      const start = L.START + d * L.DAY;
      const steps = 3 + Math.floor(rnd() * 8);
      for (let s = 0; s < steps; s++) {
        const i = Math.floor(rnd() * MEMBERS), m = model[i], now = start + (s + 1) * 1000;
        const what = pick(['ON','OFF','OFF','WITHDRAW','WITHDRAW','REVOKE']);
        // A withdrawal may leave the member's real revision ahead of the model's.
        m.revision = L.member(f, i).revision;
        mode = pick(['ok','ok','before','after']); outcome = undefined;
        const res = L.attempt(() => what === 'REVOKE' ? r.revoke(...L.revocation(f, i, now)) : r.edit(...f.edit(i, m.revision, what, now)));
        mode = 'ok';
        const accepted = res.ok || outcome === 'after';
        stats.writes++; if (outcome === 'before') stats.lostBefore++; if (outcome === 'after') stats.lostAfter++;
        if (what === 'REVOKE') {
          if (accepted) m.revoked = true;
          else if (outcome === 'before') m.asked = true;
        } else if (accepted) {
          if (what !== 'WITHDRAW' && (m.revoked || m.asked)) bad(`member ${i} chose ${what} after a signed revocation`);
          m.choice = what === 'WITHDRAW' ? null : what;
        }
      }
      const cutoff = start + L.DAY;
      mode = pick(['ok','ok','before','after']); outcome = undefined;
      let res = L.attempt(() => r.closeDay(cutoff));
      const lost = outcome; mode = 'ok';
      if (lost === 'before') res = L.attempt(() => r.closeDay(cutoff));
      if (lost === 'after') { const again = L.attempt(() => r.closeDay(cutoff));
        if (again.code === 'ERR_CUTOFF_WITHHELD') res = again;
        else { const row = r.history().at(-1); res = {ok:row?.day === cutoff / L.DAY, value:row, error:'missing row'}; } }
      const live = model.filter(m => !m.revoked && !m.asked);
      const want = {eligible:live.length, cast:live.filter(m => m.choice).length, off:live.filter(m => m.choice === 'OFF').length};
      if (res.ok) {
        stats.published++;
        if (model.some(m => m.asked && !m.revoked)) stats.publishedAfterLostRevocation++;
        const got = {eligible:res.value.eligible, cast:res.value.cast, off:res.value.off};
        if (JSON.stringify(got) !== JSON.stringify(want)) bad(`day ${d + 1} published ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
        if (gap) bad(`day ${d + 1} was published after a gap`);
      } else if (res.code === 'ERR_CUTOFF_WITHHELD') {
        stats.withheld++;
        if (!gap && !model.some(m => m.asked)) bad(`day ${d + 1} withheld without a reason`);
        gap = true;
      } else bad(`day ${d + 1} failed: ${res.error}`);
    }
  } finally { r.close(); f.cleanup(); }
}
for (let seed = 1; seed <= RUNS; seed++) run(seed);
L.log('histories', RUNS); L.log('totals', stats); L.log('problems', problems.length ? problems.slice(0, 10) : 'none');
console.log((problems.length ? 'REFUTED' : 'CONFIRMED') + ' no published count disagreed with the model, within the modelled interruptions');
