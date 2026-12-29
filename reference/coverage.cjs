'use strict';
const assert = require('node:assert/strict');
const {DAY, digest, exact, natural, token} = require('./proofs.cjs');

// Trial inventory tuples use stable capacity IDs, disjoint whole units and
// calendar days. Global and subgroup completion bounds are in basis points.
const count = n => natural(n) && n > 0 && Number.isSafeInteger(n * 10000);
const rate = n => natural(n) && n <= 10000;
const percent = (part, total) => Math.floor(part * 10000 / total) / 100;

function auditFields(report) {
  const {day, totalUpper, highestUpper, units, groups, globalBps} = report;
  return [day, totalUpper, highestUpper, digest(units), digest(groups), globalBps];
}

function auditDay(report, signatures, requiredGroups, trust, today) {
  assert(exact(report, ['day','totalUpper','highestUpper','units','groups','globalBps']), 'report');
  const {day, totalUpper, highestUpper, units, groups, globalBps} = report;
  assert(natural(today) && day === today && Number.isSafeInteger(day * DAY), 'stale report');
  assert(count(totalUpper) && count(highestUpper) && highestUpper <= totalUpper, 'denominators');
  assert(Array.isArray(units) && Array.isArray(groups) && rate(globalBps), 'inventory');
  assert(Array.isArray(requiredGroups) && requiredGroups.length && requiredGroups.every(token), 'groups');
  const pending = new Set(requiredGroups);
  assert.equal(pending.size, requiredGroups.length);
  const ids = new Set();
  let listed = 0, topListed = 0, tested = 0, topTested = 0;
  for (const unit of units) {
    assert(Array.isArray(unit) && unit.length === 5, 'unit shape');
    const [id, tier, quantity, status, inspected] = unit;
    assert(token(id) && !ids.has(id), 'duplicate or invalid capacity');
    ids.add(id);
    assert(['highest','other'].includes(tier) && count(quantity), 'capacity');
    assert(['tested','outside','exempt'].includes(status) && natural(inspected) && inspected <= day, 'inspection');
    listed += quantity;
    if (tier === 'highest') topListed += quantity;
    assert(listed <= totalUpper && topListed <= highestUpper, 'impossible inventory');
    // Thirty days is an exercise parameter for the proposed monthly inspection.
    if (status === 'tested' && day - inspected < 30) {
      tested += quantity;
      if (tier === 'highest') topTested += quantity;
    }
  }
  let weakest = 10000, allRoutes = true;
  for (const entry of groups) {
    assert(Array.isArray(entry) && entry.length === 3, 'group shape');
    const [id, bps, route] = entry;
    assert(pending.delete(id) && rate(bps) && ['available','excluded'].includes(route), 'group');
    weakest = Math.min(weakest, bps);
    allRoutes &&= route === 'available';
  }
  assert(pending.size === 0 && weakest <= globalBps, 'incomplete or inconsistent group audit');
  const fields = auditFields(report);
  assert(Array.isArray(signatures) && signatures.length === 2, 'two auditors required');
  const first = trust.check('auditor', 'inventory', fields, signatures[0], day * DAY);
  const second = trust.check('auditor', 'inventory', fields, signatures[1], day * DAY);
  assert.notEqual(first, second, 'duplicate auditor');
  return {day, independent: true, overall: percent(tested, totalUpper),
    highest: percent(topTested, highestUpper), allRoutes, worldwide: globalBps / 100, weakest: weakest / 100};
}

module.exports = {auditFields, auditDay};
