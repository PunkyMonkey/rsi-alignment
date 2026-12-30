// ARCHITECTURE_SPEC.md:93 says every detail view names the evaluator's signed verdict and links to the summary.
'use strict';
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const page = readFileSync(join(__dirname, '../../../demo/index.html'), 'utf8');
const between = (from, to) => { const i = page.indexOf(from); return page.slice(i, page.indexOf(to, i)); };
const parts = {
  'drawer markup': between('id="drawer"', '<script id="protocol-model">'),
  'sample records': between('var items = [', '];'),
  'drawer rendering': between('function renderDetail()', 'function closeDrawer(')
};
let found = false;
for (const [name, text] of Object.entries(parts)) {
  if (text.length < 100) throw new Error('could not locate ' + name);
  const words = text.match(/evaluator|verdict|signed|summary/gi) ?? [];
  const links = [...text.matchAll(/href\s*=\s*"([^"]+)"/g)].map(m => m[1]);
  found ||= words.length > 0;
  console.log(`  ${name}: evaluator or verdict wording ${words.length}, links ${links.join(', ') || 'none'}`);
}
console.log((found ? 'AGREES' : 'DIFFERS') + '   source search over all three demo detail styles');
