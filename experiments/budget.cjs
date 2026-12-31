// Private experiment for bounded cooperative operations only. All values are
// integer milliseconds. Capture the two clocks BEFORE calling the provider.
// A stop is sticky for this job. Neither a new packet nor a reboot is handled
// here. A new job must go back to the persistent provider.
'use strict';
const {DAY} = require('../core/policy.cjs');
const valid = x => Number.isSafeInteger(x) && x >= 0;

function jobBudget(permission, start) {
  const end = permission?.expires;
  const first = start?.utc, origin = start?.elapsed;
  let previous = first, reserved = origin, closed = true, remaining = 0;
  if (permission?.allowed === true && ['issued','off'].includes(permission.state) &&
      valid(first) && valid(origin) && valid(end) && first < end && end - first <= DAY) {
    remaining = end - first;
    closed = false;
  }
  return function reserve(sample, bound) {
    if (closed) return false;
    // Fail closed, including missing or throwing samples. A synchronous
    // caller must stop on false or exception. Never replay an old permit.
    closed = true;
    const utc = sample?.utc, elapsed = sample?.elapsed;
    if (!valid(bound) || bound === 0 || !valid(utc) || !valid(elapsed) ||
        utc < previous || elapsed < reserved || !valid(elapsed + bound)) return false;
    // Use whichever of UTC and independently measured elapsed time
    // leaves less time. [start, end) allows a step to finish at expiry.
    // Carry forward the tightest previous constraint. If UTC jumps ahead
    // then freezes, the final millisecond cannot be spent twice.
    remaining = Math.min(end - utc, remaining - (elapsed - reserved));
    if (bound > remaining) return false;
    remaining -= bound;
    previous = utc;
    reserved = elapsed + bound;
    closed = false;
    return true;
  };
}
module.exports = {jobBudget};
