// Exercise the shipped page with native WebDriver keys. Requires Chrome and
// a matching chromedriver on PATH. ChromeDriver creates a fresh temporary profile.
'use strict';
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {createServer} = require('node:net');
const {join} = require('node:path');
const {createInterface} = require('node:readline');
const {pathToFileURL} = require('node:url');

// Ask the system for a free local port. Some ChromeDriver builds started with
// --port=0 report "port 0" instead of the port they bound.
function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const {port} = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function start(driver, port) {
  let timer;
  try {
    return await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('ChromeDriver startup timed out')), 10000);
      driver.once('error', reject);
      driver.once('exit', code => reject(new Error('ChromeDriver exited with ' + code)));
      for (const input of [driver.stdout, driver.stderr]) {
        createInterface({input}).on('line', line => {
          if (/started successfully on port/i.test(line)) resolve('http://127.0.0.1:' + port);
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
  const tab = '\uE004', enter = '\uE006', shift = '\uE008', left = '\uE012', right = '\uE014', arrowDown = '\uE015';
  const locked = 'Locked · Demo only', neutral = 'No preference';
  const on = 'ON · Continue rollout', off = 'OFF · Pause rollout';

  const read = script => request(session + '/execute/sync', {
    script: 'const get = id => document.getElementById(id); ' + script, args: []
  });

  async function send(keys) {
    const down = [...keys].map(value => ({type: 'keyDown', value}));
    const up = [...keys].reverse().map(value => ({type: 'keyUp', value}));
    await request(session + '/actions', {
      actions: [{type: 'key', id: 'keyboard', actions: [...down, ...up]}]
    });
  }

  async function press(keys, focus, choice, alerts = false) {
    await send(keys);
    const state = await read(`
      const active = document.activeElement;
      return [active.id || active.closest('details')?.id, get('sw-state').textContent,
        get('alerts').getAttribute('aria-checked'), get('alert-preview').hidden];
    `);
    assert.deepEqual(state, [focus, choice, String(alerts), !alerts]);
  }

  async function reload(choice) {
    assert.equal(await read("return get('storage-note').hidden"), true);
    await request(session + '/refresh', {});
    assert.deepEqual(await read(`
      return [get('sw-state').textContent, get('alerts').getAttribute('aria-checked'),
        get('alert-preview').hidden];
    `), [choice, 'true', false]);
  }

  await press(tab, 'tab-public', locked);
  await press(right, 'tab-industry', locked);
  await press(left, 'tab-public', locked);
  await press(tab, 'verify-btn', locked);
  await press(enter, 'sw-state', neutral);
  await press(enter, 'sw-state', neutral);
  await press(tab, 'choose-on', neutral);
  await press(enter, 'sw-state', on);
  for (const id of ['sw', 'withdraw', 'alerts']) await press(tab, id, on);
  await press(enter, 'alerts', on, true);
  await reload(on);
  for (const id of ['tab-public', 'sw', 'withdraw']) await press(tab, id, on, true);
  await press(enter, 'sw-state', neutral, true);

  for (const id of ['choose-on', 'choose-off', 'alerts', 'collective', 'ramp']) {
    await press(tab, id, neutral, true);
  }
  await press(enter, 'ramp', neutral, true);
  const results = new Set();
  assert.equal(await read("return get('ramp-case').options.length"), 7);
  for (let i = 0; i < 7; i++) {
    await press(i ? arrowDown : tab, 'ramp-case', neutral, true);
    const [index, result] = await read("return [get('ramp-case').selectedIndex, get('ramp-result').innerText]");
    assert.equal(index, i);
    assert.match(result, i === 6 ? /^Ready for review · Locked\n/ : / · Locked\n/);
    results.add(result);
  }
  assert.equal(results.size, 7, 'Each example should show its own result');

  for (const id of ['ramp', 'collective', 'alerts', 'choose-off']) {
    await press(shift + tab, id, neutral, true);
  }
  await press(enter, 'sw-state', off, true);
  for (const id of ['sw', 'withdraw', 'alerts']) await press(tab, id, off, true);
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
  for (const id of ['sw', 'withdraw', 'alerts']) await press(tab, id, off, true);
  await press(shift + tab, 'withdraw', off, true);
  await press(enter, 'sw-state', neutral, true);
  await press(enter, 'sw-state', neutral, true);
  await reload(neutral);

  // A direct link has no previous click. Closing should still return to its card.
  await request(session + '/url', {url: url + '?details=1&style=D'});
  async function expectFocus(selector, keys) {
    if (keys) await send(keys);
    assert.ok(await read(`return document.activeElement.matches(${JSON.stringify(selector)})`),
      'Expected focus on ' + selector);
  }
  const firstCard = '#bt-list > .bt:first-child', bulletin = '#drawer [data-style="A"]';
  await expectFocus('#d-title');
  assert.equal(await read(`return document.querySelector('[data-style="D"]').getAttribute('aria-pressed')`), 'true');
  await expectFocus(firstCard, '\uE00C'); // Escape
  await expectFocus('#d-title', enter);
  await expectFocus('#d-close', shift + tab);
  await expectFocus(bulletin, tab);
  await expectFocus('#d-close', shift + tab);
  await expectFocus(firstCard, enter);

  await expectFocus('#d-title', enter);
  await expectFocus(bulletin, tab);
  await expectFocus(bulletin, enter);
  await expectFocus('[data-style="B"]', tab);
  await expectFocus('[data-style="D"]', tab);
  await expectFocus('#d-body a[href="#official-rules"]', tab);
  await expectFocus('#official-rules[open] > summary', enter);
}

async function main() {
  // Chrome's sandbox does not start for root, and this check never switches it
  // off: the page must be shown with the protections a visitor's browser has.
  if (process.getuid?.() === 0) {
    throw new Error('Run this check as a user other than root. Chrome keeps its sandbox on, and the sandbox does not start for root.');
  }
  const port = await freePort();
  const driver = spawn('chromedriver', ['--port=' + port]);
  try {
    const base = await start(driver, port);
    const args = ['--headless', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND'];
    const {sessionId, capabilities} = await request(base + '/session', {
      capabilities: {alwaysMatch: {browserName: 'chrome', 'goog:chromeOptions': {args}}}
    });
    const session = base + '/session/' + sessionId;
    try {
      await check(session);
      console.log('PASS   Chrome', capabilities.browserVersion, '  Keyboard walkthrough, seven locked examples, lease expiry, withdrawal, reload and detail links');
    } finally {
      await request(session);
    }
  } finally {
    driver.kill();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
