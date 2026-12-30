// Someone who can read the database but has no key compares revision with serial
// and reads the daily total. Renewals raise both, edits raise only revision.
'use strict';
const {DatabaseSync} = require('node:sqlite');
const {reproduce} = require('./run.cjs');
const {START} = require('../../../../tests/support/fixtures.cjs');
const {DAY} = require('../../../../reference/proofs.cjs');
reproduce('row metadata shows who never chose, and a unanimous total shows the rest', f => {
  for (let i = 0; i < 10; i++) f.records.enroll(...f.credential(i));
  for (let i = 0; i < 4; i++) f.records.edit(...f.edit(i, 0, 'OFF'));
  f.records.closeDay(START + DAY);
  const db = new DatabaseSync(f.file, {readOnly:true});
  const members = db.prepare('SELECT tag,serial,revision FROM members WHERE revoked=0').all();
  const total = db.prepare('SELECT eligible,"cast",off FROM totals').get();
  db.close();
  const never = members.filter(m => m.revision === m.serial - 1).map(m => m.tag);
  const edited = members.filter(m => m.revision > m.serial - 1).map(m => m.tag);
  console.log('never chose:', never.join(' '));
  console.log('edited:', edited.join(' '), '| total', JSON.stringify({...total}));
  const allOff = edited.length === total.cast && total.off === total.cast;
  console.log('all edited members are OFF:', allOff);
  return allOff && never.length === 6 && edited.join() === 'holder0,holder1,holder2,holder3';
});
