'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const page = fs.readFileSync(path.join(__dirname, '../demo/index.html'), 'utf8');

test('the demo keeps one main landmark and names industry sections as headings', () => {
  assert.equal([...page.matchAll(/<main[\s>]/g)].length, 1);
  assert.match(page, /<div id="view-public" role="tabpanel"/);
  assert.match(page, /<div id="view-industry" role="tabpanel"/);
  for (const title of [
    '24-hour lease simulator',
    'What would pause?',
    'Proposed ways to participate',
    'Fictional release record',
    'Open Questions'
  ]) {
    assert.match(page, new RegExp('<h2 class="label">' + title.replace('?', '\\?') + '</h2>'));
  }
});

test('the preference switch name starts with the visible label', () => {
  assert.match(page, /<strong>Your preference<\/strong>/);
  assert.match(page, /aria-label="Your preference: support continued AI rollout"/);
});

test('forced colors, reduced motion and select contrast rules are present', () => {
  assert.match(page, /@media \(forced-colors: active\)/);
  assert.match(page, /\.toggle::before \{ border: 2px solid ButtonText;/);
  assert.match(page, /@media \(prefers-reduced-motion: reduce\) \{ \*, \*::before, \*::after/);
  assert.match(page, /border: 1px solid #6e6e73/);
  assert.match(page, /aria-selected="true"\] \{[^}]*text-decoration: underline/);
});

test('lease status text includes the hours left', () => {
  assert.match(page, /hoursLeft \+ "The lease expires at the next check/);
  assert.match(page, /hoursLeft \+ "Renewal requires fresh evidence every 6 hours\."/);
  assert.match(page, /hoursLeft \+ reasons\[check\]/);
});

test('repeated Enter is ignored on buttons, links and summaries', () => {
  assert.match(page, /event\.key !== "Enter" \|\| !event\.repeat/);
  assert.match(page, /event\.target\.closest\("button, a, summary"\)/);
});
