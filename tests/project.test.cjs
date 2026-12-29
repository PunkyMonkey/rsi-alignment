'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {existsSync, readFileSync, readdirSync} = require('node:fs');
const {resolve,dirname,join} = require('node:path');
const root = join(__dirname,'..');
const read = path => readFileSync(path,'utf8');

test('review notes, technical guides and README point to local files and section headings', () => {
  const pages = ['README.md','AGENTS.md','REVIEW.md','CONTRIBUTING.md','INDUSTRY.md',
    '.github/PULL_REQUEST_TEMPLATE.md','.github/ISSUE_TEMPLATE/industry-trial.md',
    ...readdirSync(join(root,'docs')).filter(p => p.endsWith('.md')).map(p => 'docs/'+p)];
  for (const page of pages) {
    const file = join(root, page);
    for (const [,url] of read(file).matchAll(/\]\(([^)]+)\)/g)) {
      if (url.startsWith('https://')) continue;
      const [relative, fragment] = url.split('#');
      const path = relative ? resolve(dirname(file),relative) : file;
      assert(existsSync(path), page + ' has an invalid link to ' + url);
      if (fragment) {
        const headings = [...read(path).matchAll(/^#+ (.+)$/gm)].map(([,s]) =>
          s.toLowerCase().replace(/[^a-z0-9_ -]/g,'').replaceAll(' ','-'));
        assert(headings.includes(fragment), page + ' has a missing heading at ' + url);
      }
    }
    for (const [,sample] of read(file).matchAll(/```json\n([\s\S]*?)```/g)) JSON.parse(sample);
  }
});

test('the standalone interface has consistent control and accessibility references', () => {
  const page = read(join(root,'demo/index.html'));
  const ids = [...page.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const [,target] of page.matchAll(/aria-(?:labelledby|controls|describedby)="([^"]+)"/g)) {
    for (const id of target.split(' ')) assert(ids.includes(id), id);
  }
  for (const [,id] of page.matchAll(/\$\("([^"]+)"\)/g)) assert(ids.includes(id), id);
  for (const [,url] of page.matchAll(/href="(\.\.\/[^"]+)"/g)) {
    assert(existsSync(resolve(root,'demo',url)),url);
  }
});
