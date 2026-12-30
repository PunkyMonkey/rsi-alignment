// ARCHITECTURE_SPEC.md:191-194 shows a record submitted and expiring at 08:00 UTC, a full 24 hours apart.
'use strict';
const {advanceLease, HOUR} = require('../../../core/policy.cjs');
const now = Date.parse('2027-03-14T08:00:00Z');
const fresh = {state: 'new', seen: 0, lastSlot: -1, expires: 0};
const lease = advanceLease(fresh, now, 'ON');
const late = advanceLease(fresh, Date.parse('2027-03-14T11:59:59.999Z'), 'ON');
const actual = new Date(lease.expires).toISOString();
console.log('  documented expiry 2027-03-15T08:00:00.000Z, policy expiry ' + actual);
console.log('  first lease issued at 08:00 lasts ' + (lease.expires - now) / HOUR + ' h; issued 1 ms before 12:00 it lasts ' +
  ((late.expires - late.seen) / HOUR).toFixed(4) + ' h');
console.log((actual === '2027-03-15T08:00:00.000Z' ? 'AGREES' : 'DIFFERS') + '   leases end only at 00, 06, 12 or 18 UTC');
