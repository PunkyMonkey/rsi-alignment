// Trial policy v1. Pure rules shared by the local reference and offline demo.
// Edit this file, then run node scripts/sync-demo.cjs. No I/O or live authority.
'use strict';
const policy = (() => {
  const HOUR = 3_600_000;
  const DAY = 24 * HOUR;
  const STEP = 6 * HOUR;
  const SUNSET = Date.UTC(2046, 0, 1);
  const REVIEW = 90 * DAY;
  const SEATS = 12;
  const QUORUM = 8;
  const time = n => Number.isSafeInteger(n) && n >= 0;

  // The example starts with a collective ON signal. Personal choice starts unset.
  function validCounts(day) {
    if (!day) return false;
    const { off, cast, eligible } = day;
    return [off, cast, eligible].every(n => Number.isSafeInteger(n) && n <= Number.MAX_SAFE_INTEGER / 100) &&
      off >= 0 && off <= cast && cast <= eligible && eligible > 0;
  }

  function qualifies(day) {
    if (!validCounts(day)) return false;
    const { off, cast, eligible } = day;
    return 100 * cast > 15 * eligible && 100 * off >= 60 * cast;
  }

  function issuerAllowed(eligible, largest) {
    return time(eligible) && eligible <= Number.MAX_SAFE_INTEGER / 100 &&
      time(largest) && largest > 0 && largest * 5 <= eligible;
  }

  // Assumes a previous ON. A confirmed pause latches across later counts.
  // Authenticity, issuer concentration and history anchors are checked upstream.
  function trialSignal(days) {
    if (!Array.isArray(days) || days.length < 2) return 'PENDING';
    let previousOff = false, paused = false;
    let previousDay = null;
    for (const row of days) {
      if (!validCounts(row) || !time(row.day) || row.day < 1 ||
          (previousDay !== null && row.day !== previousDay + 1)) return 'PENDING';
      previousDay = row.day;
      const off = qualifies(row);
      paused ||= previousOff && off;
      previousOff = off;
    }
    return paused ? 'OFF' : 'ON';
  }

  // Trial-only state transition. The adapter verifies evidence BEFORE passing
  // a signal. null means no valid authorization. Inputs and outputs use ms.
  function advanceLease(prior, now, signal) {
    let {state, seen, expires, lastSlot} = prior;
    const validSlot = time(lastSlot) && lastSlot % STEP === 0 &&
      lastSlot <= seen && expires === lastSlot + DAY;
    const empty = lastSlot === -1 && expires === 0;
    if (!time(now) || !time(now + DAY) || !time(seen) || !time(expires) ||
        !['new','issued','off','fault','expired'].includes(state) ||
        ![null,'ON','OFF'].includes(signal) || !(validSlot || empty) ||
        (state === 'new' && !empty) || (state === 'issued' && (!validSlot || seen >= expires)) ||
        (state === 'expired' && seen < expires)) {
      throw new TypeError('Invalid trial lease input');
    }
    const slot = Math.floor(now / STEP) * STEP;
    let event = 'withheld';
    if (now < seen || state === 'fault') {
      state = 'fault';
    } else if (state !== 'new' && now >= expires) {
      state = 'expired';
    } else if (state === 'off' || signal === 'OFF') {
      state = 'off';
    } else if (signal === 'ON') {
      if (slot > lastSlot) {
        lastSlot = slot;
        expires = slot + DAY;
        state = 'issued';
        event = 'renewed';
      } else {
        event = 'already-applied';
      }
    }
    const allowed = (state === 'issued' || state === 'off') && now < expires;
    return {state, seen:Math.max(seen,now), lastSlot, expires, event, allowed};
  }

  // Use comparable whole capacity units. Return unknown if bounds cannot be
  // checked. Round down to hundredths so display rounding never grants credit.
  function coverageFloor(testedLower, totalUpper) {
    if (!time(testedLower) || !time(totalUpper) || totalUpper === 0 ||
        testedLower > totalUpper || !Number.isSafeInteger(testedLower * 10000)) return null;
    return Math.floor(testedLower * 10000 / totalUpper) / 100;
  }

  // Stress-test thresholds only. No output here can activate the public switch
  // or authorize a lease. External audit and access findings are fixtures.
  function assessRamp(reports, today, checks) {
    const result = (stage, reason) => ({ stage, reason });
    const percent = n => Number.isFinite(n) && n >= 0 && n <= 100;
    if (!Array.isArray(reports) || !time(today) || reports.length === 0)
      return result('locked', 'No current audit.');
    // Reports are ordered by day. Never fill a missing day or skip a failed
    // one. A fresh qualifying window can start after the interruption.
    const window = Array.from(reports.slice(-180));
    const latest = window[window.length - 1];
    const audited = (r, day) => time(day) && r?.day === day &&
      r.independent === true && percent(r.overall);
    if (!audited(latest, today)) return result('locked', 'Current coverage is unknown.');
    if (checks?.seed !== true || latest.overall < 20 || checks.pilot !== true)
      return result('locked', 'Reach 20% tested coverage and pass the pilot checks.');
    if (window.length !== 180 || !window.every((r, i) =>
        audited(r, today - 179 + i) && r.overall >= 60))
      return result('pilot', 'Sustain at least 60% tested coverage for 180 consecutive days.');
    if (checks.jurisdictions !== true)
      return result('pilot', 'Two jurisdictions must adopt the lease rule.');
    if (!window.every(r => r.overall >= 95 && percent(r.highest) && r.highest >= 95))
      return result('rehearsal', 'Test 95% of all frontier compute and 95% of the highest tier for 180 days.');
    if (!window.every(r => r.allRoutes === true))
      return result('rehearsal', 'Free, accessible verification and withdrawal must reach every group.');
    if (!window.every(r => percent(r.worldwide) && r.worldwide >= 99 &&
        percent(r.weakest) && r.weakest >= 95 && r.weakest <= r.worldwide))
      return result('rehearsal', 'Check 99% completion worldwide and 95% in every audited group for 180 days.');
    return result('review', 'Example targets met. Independent validation and public approval are still required.');
  }

  return Object.freeze({HOUR, DAY, STEP, SUNSET, REVIEW, SEATS, QUORUM,
    issuerAllowed, qualifies, trialSignal, advanceLease, coverageFloor, assessRamp});
})();

module.exports = policy;
