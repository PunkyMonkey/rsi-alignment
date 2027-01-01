// Synthetic reporting stream. Its records cannot be used as daily-v1 lease evidence.
'use strict';
const assert = require('node:assert/strict');
const {isDeepStrictEqual} = require('node:util');
const {DAY, issuerAllowed, qualifies} = require('../core/policy.cjs');
const {natural, token, digest, keyId, checkSignature} = require('./proofs.cjs');
const {openDatabase} = require('./database.cjs');

const KIND = 'cutoff-report-v2';
const queries = [
  'SELECT * FROM settings ORDER BY id',
  'SELECT * FROM receipts ORDER BY day, keeper, root',
  'SELECT * FROM counts ORDER BY day, root',
  'SELECT * FROM reports ORDER BY seq'
];

// One frozen credential per tag. The recorder supplies acceptance times, never
// the sender's request times. Equal-time edits are in acceptance order.
function scan(rows, cutoff) {
  const issuers = new Map();
  const count = {eligible:0, cast:0, off:0, largest:0};
  let last = '';
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 6) return;
    const [tag, issuer, from, until, revoked, edits] = row;
    if (!token(tag) || tag <= last || !token(issuer) || !natural(from) || !natural(until) ||
        until <= from || (revoked !== null && (!natural(revoked) || revoked < from)) ||
        !Array.isArray(edits)) return;
    last = tag;
    let choice = null, seen = from;
    for (const edit of edits) {
      if (!Array.isArray(edit) || edit.length !== 2) return;
      const [at, value] = edit;
      if (!natural(at) || at < seen || at >= until || (revoked !== null && at > revoked) ||
          ![null, 'ON', 'OFF'].includes(value)) return;
      if (at < cutoff) choice = value;
      seen = at;
    }
    if (from >= cutoff || until <= cutoff || (revoked !== null && revoked < cutoff)) continue;
    const n = (issuers.get(issuer) ?? 0) + 1;
    issuers.set(issuer,n);
    count.largest = Math.max(count.largest,n);
    count.eligible++;
    if (choice !== null) count.cast++;
    if (choice === 'OFF') count.off++;
  }
  return count;
}

// Independently select the eligible rows and their final accepted choices in SQL.
// No tags, edits or private choices are written to the reporting database.
function recount(db, rows, cutoff) {
  return {...db.prepare(`
    WITH eligible AS (
      SELECT json_extract(m.value,'$[1]') AS issuer,
        (SELECT json_extract(e.value,'$[1]') FROM json_each(m.value,'$[5]') e
         WHERE json_extract(e.value,'$[0]') < $cutoff
         ORDER BY e.key DESC LIMIT 1) AS choice
      FROM json_each($rows) m
      WHERE json_extract(m.value,'$[2]') < $cutoff AND json_extract(m.value,'$[3]') > $cutoff
        AND (json_extract(m.value,'$[4]') IS NULL OR json_extract(m.value,'$[4]') >= $cutoff)
    )
    SELECT COUNT(*) AS eligible, COUNT(choice) AS cast,
      COUNT(*) FILTER (WHERE choice='OFF') AS off,
      COALESCE((SELECT COUNT(*) FROM eligible GROUP BY issuer ORDER BY 1 DESC LIMIT 1),0) AS largest
    FROM eligible`).get({$rows:JSON.stringify(rows), $cutoff:cutoff})};
}

function disputeReports(path, witness, keepers, firstDay) {
  const {stream} = witness;
  const keys = new Map(keepers.map(k => [k.id,k.publicKey]));
  const roster = [...keys].map(([id,key]) => [id,keyId(key)]).sort();
  assert(keepers.length === 4 && keys.size === 4 && roster.every(([id]) => token(id)) &&
    new Set(roster.map(([,key]) => key)).size === 4, 'four distinct record keepers');
  const pin = digest([KIND,stream,roster]);
  const create = firstDay !== undefined;
  if (create) assert(natural(firstDay) && firstDay > 0 && natural(firstDay*DAY), 'first day');
  const state = openDatabase(path,create,queries,witness);
  const {db} = state;
  if (create) state.initialize(() => {
    db.exec(`
      CREATE TABLE settings (id INTEGER PRIMARY KEY, pin TEXT, firstDay INTEGER, seen INTEGER,
        paused INTEGER) STRICT;
      CREATE TABLE receipts (day INTEGER, keeper TEXT, root TEXT, signature TEXT,
        arrived INTEGER, PRIMARY KEY(day,keeper,root)) STRICT;
      CREATE TABLE counts (day INTEGER, root TEXT, result TEXT, PRIMARY KEY(day,root)) STRICT;
      CREATE TABLE reports (seq INTEGER PRIMARY KEY, entry TEXT) STRICT;
    `);
    db.prepare('INSERT INTO settings VALUES(1,?,?,?,0)').run(pin,firstDay,firstDay*DAY);
  });

  function settings() {
    const config = db.prepare('SELECT * FROM settings WHERE id=1').get();
    assert.equal(config.pin,pin,'different record keepers');
    return config;
  }

  function accept(packet, first, today, now) {
    const {day, root, proof, rows} = packet ?? {};
    const key = keys.get(proof?.id);
    if (!key || !natural(day) || day < first || day > today ||
        typeof root !== 'string' || !/^[a-f0-9]{64}$/.test(root)) return;
    try { checkSignature(key,KIND,[stream,day,root],proof); }
    catch (error) {
      if (error instanceof assert.AssertionError) return;
      throw error;
    }
    // Keep authenticated contradictions even when the corresponding rows
    // haven't arrived. Duplicate deliveries add no votes.
    db.prepare('INSERT OR IGNORE INTO receipts VALUES(?,?,?,?,?)')
      .run(day,proof.id,root,proof.signature,now);
    if (!Array.isArray(rows) || digest(rows) !== root ||
        db.prepare('SELECT 1 FROM counts WHERE day=? AND root=?').get(day,root)) return;
    const a = scan(rows,day*DAY);
    if (!a || !issuerAllowed(a.eligible,a.largest)) return;
    const b = recount(db,rows,day*DAY);
    if (isDeepStrictEqual(a,b))
      db.prepare('INSERT INTO counts VALUES(?,?,?)').run(day,root,JSON.stringify(a));
  }

  function verified(day) {
    const roots = db.prepare(`SELECT root, COUNT(*) AS votes FROM receipts
      WHERE day=? GROUP BY root`).all(day);
    if (roots.length !== 1 || roots[0].votes < 3) return null;
    const agreed = db.prepare('SELECT result FROM counts WHERE day=? AND root=?').get(day,roots[0].root);
    return agreed ? JSON.parse(agreed.result) : null;
  }

  function history() {
    return db.prepare('SELECT entry FROM reports ORDER BY seq').all().map(row=>JSON.parse(row.entry));
  }

  function advance(now, packets = []) {
    assert(natural(now) && Array.isArray(packets),'report time or receipts');
    return state.write(() => {
      const {firstDay:first, seen, paused} = settings();
      assert(now >= seen,'report clock rollback');
      const today = Math.floor(now/DAY);
      // Bound work and journal size on a bad clock reading. A trial caller
      // catching up a longer gap can advance in successive batches.
      assert(today-Math.floor(seen/DAY) <= 366,'report catch-up interval');
      const entries = history();
      const latest = new Map(entries.map(entry => [entry.day,entry]));
      function publish(day,status,totals) {
        const old = latest.get(day);
        if (old?.status === status) return;
        const entry = {day, status, at:now, replaces:old?.tip ?? null,
          previous:entries.at(-1)?.tip ?? digest([KIND,stream,first])};
        if (totals) entry.totals = totals;
        entry.tip = digest([KIND,entry]);
        db.prepare('INSERT INTO reports VALUES(?,?)').run(entries.length+1,JSON.stringify(entry));
        entries.push(entry);
        latest.set(day,entry);
      }

      // At the next midnight, seal the gap before processing late deliveries.
      // A later correction links to the gap even if the collector was offline.
      for (let day=Math.floor(seen/DAY); day<today; day++) {
        if (latest.get(day)?.status !== 'verified') publish(day,'unverifiable');
      }
      const touched = new Set();
      for (const packet of packets) {
        accept(packet,first,today,now);
        if (natural(packet?.day) && packet.day >= first && packet.day <= today) touched.add(packet.day);
      }
      // Decide once per day after seeing the whole batch, independent of arrival order.
      for (const day of [...touched].sort((a,b)=>a-b)) {
        const totals = verified(day);
        if (totals) publish(day,'verified',totals);
        else if (latest.get(day)?.status === 'verified')
          publish(day,day < today ? 'unverifiable' : 'disputed');
      }

      // Never pair across a gap. A later correction can establish a new pair,
      // but nothing in the reporting stream can undo an established pause.
      const off = day => qualifies(latest.get(day)?.totals);
      const pause = Boolean(paused) || [...latest.keys()].some(day=>off(day) && off(day-1));
      db.prepare('UPDATE settings SET seen=?, paused=? WHERE id=1').run(now,Number(pause));
      return {entries, pause};
    },{observed:now});
  }

  return {advance, read:() => state.read(() => ({pause:Boolean(settings().paused),entries:history()})),
    close:state.close};
}

module.exports = {KIND, disputeReports};
