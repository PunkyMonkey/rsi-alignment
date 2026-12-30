// Exercise the shipped page with native WebDriver keys. Requires Chrome and
// a matching chromedriver on PATH. ChromeDriver creates a fresh temporary profile.
'use strict';
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {join} = require('node:path');
const {createInterface} = require('node:readline');
const {pathToFileURL} = require('node:url');

async function start(driver) {
  let timer;
  try {
    return await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('ChromeDriver startup timed out')), 10000);
      driver.once('error', reject);
      driver.once('exit', code => reject(new Error('ChromeDriver exited with ' + code)));
      for (const input of [driver.stdout, driver.stderr]) {
        createInterface({input}).on('line', line => {
          const ready = line.match(/started successfully on port (\d+)/i);
          if (ready) resolve('http://127.0.0.1:' + ready[1]);
        });
      }
    });
  } finally {
    clearTimeout(timer);
  }
}

async function request(url, data) {
  const response = await fetch(url, {
    method: data ? 'POST' : 'DELETE', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(data), redirect: 'error', signal: AbortSignal.timeout(20000)
  });
  const {value} = await response.json();
  if (!response.ok) throw new Error(value.message);
  return value;
}

async function check(session) {
  const url = pathToFileURL(join(__dirname, '../demo/index.html')).href;
  await request(session + '/url', {url});
  const tab = '\uE004', enter = '\uE006', shift = '\uE008', right = '\uE014', left = '\uE012';
  const locked = 'Locked · Demo only', neutral = 'No preference', off = 'OFF · Pause rollout';

  const read = script => request(session + '/execute/sync', {
    script: 'const get = id => document.getElementById(id); ' + script, args: []
  });

  async function press(keys, focus, choice, alerts = false) {
    const down = [...keys].map(value => ({type: 'keyDown', value}));
    const up = [...keys].reverse().map(value => ({type: 'keyUp', value}));
    await request(session + '/actions', {
      actions: [{type: 'key', id: 'keyboard', actions: [...down, ...up]}]
    });
    const state = await read(`
      const active = document.activeElement;
      return [active.id || active.closest('details')?.id, get('sw-state').textContent,
        get('alerts').getAttribute('aria-checked'), get('alert-preview').hidden];
    `);
    assert.deepEqual(state, [focus, choice, String(alerts), !alerts]);
  }

  await press(tab, 'tab-public', locked);
  await press(right, 'tab-industry', locked);
  await press(left, 'tab-public', locked);
  await press(tab, 'verify-btn', locked);
  await press(enter, 'sw-state', neutral);
  await press(enter, 'sw-state', neutral);
  await press(tab, 'choose-on', neutral);
  await press(tab, 'choose-off', neutral);
  await press(enter, 'sw-state', off);
  await press(tab, 'sw', off);
  await press(tab, 'withdraw', off);
  await press(tab, 'alerts', off);
  await press(enter, 'alerts', off, true);
  await press(tab, 'collective', off, true);
  await press(enter, 'collective', off, true);
  await press(tab, 'try-lease', off, true);
  assert.deepEqual(await read("return get('sample-counts').innerText.split('\\n')"),
    ['Day 1 12 of 20 OFF (60%)', 'Day 2 12 of 20 OFF (60%)']);
  await press(enter, 'tab-industry', off, true);
  await press(tab, 'sim-advance', off, true);
  for (const hours of [18, 12, 6, 0]) {
    await press(enter, hours ? 'sim-advance' : 'lease-big', off, true);
    assert.deepEqual(await read("return [get('ring-txt').textContent, get('lease-big').textContent]"),
      [hours + 'h', hours ? 'Renewal withheld' : 'Rollout paused']);
  }
  await press(shift + tab, 'tab-industry', off, true);
  await press(left, 'tab-public', off, true);
  await press(tab, 'sw', off, true);
  await press(tab, 'withdraw', off, true);
  await press(tab, 'alerts', off, true);
  await press(shift + tab, 'withdraw', off, true);
  await press(enter, 'sw-state', neutral, true);
  await press(enter, 'sw-state', neutral, true);
  await request(session + '/refresh', {});
  assert.deepEqual(await read("return [get('sw-state').textContent, get('alerts').getAttribute('aria-checked')]"),
    [neutral, 'true']);
}

async function main() {
  const driver = spawn('chromedriver', ['--port=0']);
  try {
    const base = await start(driver);
    const args = ['--headless', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND'];
    const {sessionId, capabilities} = await request(base + '/session', {
      capabilities: {alwaysMatch: {browserName: 'chrome', 'goog:chromeOptions': {args}}}
    });
    const session = base + '/session/' + sessionId;
    try {
      await check(session);
      console.log('PASS   Chrome', capabilities.browserVersion, '  Keyboard navigation, lease expiry, withdrawal and reload');
    } finally {
      await request(session);
    }
  } finally {
    driver.kill();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
