// Disposable trial only. Keep witness files out of the client backup directory.
// Unit tests call the same handler directly. Recovery trials use a separate
// process with an explicit, narrow request over stdin and no network.
'use strict';
const {spawnSync} = require('node:child_process');
const {readFileSync} = require('node:fs');
const {respond, WitnessMismatch} = require('../../reference/witness.cjs');

function connection({file, stream, publicKey}, separate = false) {
  function exchange(request) {
    if (!separate) return respond(file,request);
    const child = spawnSync(process.execPath,[__filename], {
      input:JSON.stringify({file,request}), encoding:'utf8', timeout:10000, maxBuffer:8192
    });
    if (child.status === 2) throw new WitnessMismatch();
    if (child.error || child.status !== 0) throw new Error('witness unavailable or disagrees');
    return JSON.parse(child.stdout);
  }
  return {stream, publicKey, exchange};
}

if (require.main === module) {
  const {file,request} = JSON.parse(readFileSync(0,'utf8'));
  try {
    process.stdout.write(JSON.stringify(respond(file,request)));
  } catch (error) {
    process.exitCode = error instanceof WitnessMismatch ? 2 : 1; // Never forward private storage errors into a client log.
  }
}
module.exports = {connection};
