// Extra provider contract checks, run against every provider in this tree.
// Synthetic data only. See review/claude/adapter/CONTRACT-EXTRA.md.
'use strict';
const {provider: reference} = require('../reference/provider.cjs');
const {provider: adapter} = require('../review/claude/adapter/provider.cjs');
const {providerContractExtra} = require('../review/claude/adapter/contract-extra.cjs');

providerContractExtra('SQLite reference', reference);
providerContractExtra('Independent file adapter', adapter);
