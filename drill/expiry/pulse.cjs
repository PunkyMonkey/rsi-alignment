// A finite job with no knowledge of the lease. stdout is a private file
// opened by the observer. Each row records an actual update to a toy model.
'use strict';
const {writeSync} = require('node:fs');

let step = 0, weight = 0;
function update() {
  weight += ((step % 2) - weight) / 8;
  const ms = Number(process.hrtime.bigint() / 1000000n);
  writeSync(1, JSON.stringify([step++, ms, weight]) + '\n');
  // Never backfill ticks after a stall. The measured gap must stay visible.
  setTimeout(update, 20);
}
update();
// A lost supervisor must not leave an unbounded test process.
setTimeout(() => process.exit(2), 30000);
