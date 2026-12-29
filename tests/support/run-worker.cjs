'use strict';
const {spawn} = require('node:child_process');
const {join} = require('node:path');

function runWorker(roster, task) {
  const publicKeys = roster.map(({id, role, publicKey, from, until, human}) =>
    ({id, role, publicKey: publicKey.export({type:'spki', format:'pem'}), from, until, human}));
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [join(__dirname, 'worker.cjs')], {timeout: 15000});
    let output = '', errors = '';
    child.stdout.on('data', data => { output += data; });
    child.stderr.on('data', data => { errors += data; });
    child.on('error', reject);
    child.stdin.on('error', reject);
    child.on('close', code => {
      if (code !== 0) {
        const failure = new Error(errors || 'test worker stopped');
        failure.exitCode = code;
        return reject(failure);
      }
      try { resolve(JSON.parse(output)); } catch (error) { reject(error); }
    });
    child.stdin.end(JSON.stringify({...task, roster: publicKeys}));
  });
}
module.exports = {runWorker};
