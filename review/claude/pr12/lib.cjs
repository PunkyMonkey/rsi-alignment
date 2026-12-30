// Shared helpers. Synthetic data only. Loads the worker from this tree.
'use strict';
const {join} = require('node:path');
// RSI_TREE names the checkout under test. Without it the scripts use the code beside them.
const root = process.env.RSI_TREE ? require('node:path').resolve(process.env.RSI_TREE) : join(__dirname, '../../..');
const {DAY} = require(join(root, 'core/policy.cjs'));
const {provider} = require(join(root, 'reference/provider.cjs'));
const {fixture, START, checkpoint} = require(join(root, 'tests/support/fixtures.cjs'));
const {dispatch} = require(join(root, 'scripts/queue.cjs'));
// Open the real reference provider with one lease issued at `start`.
function withLease(use) {
  const f = fixture();
  let gate;
  try {
    f.populate();
    const start = START + 2 * DAY;
    const anchor = checkpoint(f.records.closeDay(START + DAY));
    f.records.closeDay(start);
    const path = join(f.dir, 'pr12.sqlite');
    gate = provider(path, f.scope(), f.authority, anchor, f.witness(path));
    return use(gate, gate.check(start, f.packet(0, start)).expires);
  } finally { try { gate?.close(); } finally { f.cleanup(); } }
}
const verdict = yes => console.log(yes ? 'REPRODUCED' : 'NOT REPRODUCED');
module.exports = {root, DAY, dispatch, withLease, verdict};
