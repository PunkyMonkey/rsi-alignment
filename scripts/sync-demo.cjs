// Preserve one offline HTML file without maintaining a second policy by hand.
'use strict';
const assert = require('node:assert/strict');
const {readFileSync, writeFileSync} = require('node:fs');
const {join} = require('node:path');
const root = join(__dirname,'..');
const path = join(root,'demo/index.html');

function render() {
  const html = readFileSync(path,'utf8');
  const policy = readFileSync(join(root,'core/policy.cjs'),'utf8').trimEnd();
  const suffix = 'module.exports = policy;';
  const start = '// BEGIN GENERATED POLICY';
  const end = '// END GENERATED POLICY';
  assert(policy.endsWith(suffix) && !/<\/script/i.test(policy), 'unexpected policy format');
  assert(html.split(start).length === 2 && html.split(end).length === 2 &&
    html.indexOf(start) < html.indexOf(end), 'missing or ambiguous markers');
  return html.slice(0,html.indexOf(start)+start.length) + '\n' +
    policy.slice(0,-suffix.length).trimEnd() + '\n' + html.slice(html.indexOf(end));
}

if (require.main === module) writeFileSync(path, render());
module.exports = {render};
