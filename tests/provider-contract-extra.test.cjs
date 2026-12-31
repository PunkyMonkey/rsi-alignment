// Extra provider contract checks, run against every provider in this tree.
// Synthetic data only. See review/claude/adapter/CONTRACT-EXTRA.md.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {provider: reference} = require('../reference/provider.cjs');
const {providerContractExtra} = require('../review/claude/adapter/contract-extra.cjs');

providerContractExtra('SQLite reference', reference);
// A second provider, written from the contract alone, is proposed separately.
// When its file is present it gets the same checks.
const second = path.join(__dirname, '../review/claude/adapter/provider.cjs');
if (fs.existsSync(second)) providerContractExtra('Independent file adapter', require(second).provider);
