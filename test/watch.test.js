'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { runWatch } = require('../scripts/watch');

function freshDataDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'burnguard-watch-'));
  process.env.CLAUDE_PLUGIN_DATA = dir;
  return dir;
}

test('runWatch polls runResume until shouldStop flips true, sleeping between cycles', async () => {
  freshDataDir();
  let cycles = 0;
  let sleeps = 0;
  const shouldStop = () => cycles >= 2;

  await runWatch({
    sessionId: 'sess-w',
    intervalSeconds: 1,
    runClaude: () => {
      cycles += 1;
      return { stdout: 'no lockout', stderr: '' };
    },
    sleepFn: async () => {
      sleeps += 1;
    },
    shouldStop,
    log: () => {}
  });

  assert.equal(cycles, 2);
  assert.equal(sleeps, 1);
});

test('runWatch exits immediately without polling when shouldStop is already true', async () => {
  freshDataDir();
  let cycles = 0;
  await runWatch({
    sessionId: 'sess-w2',
    runClaude: () => {
      cycles += 1;
      return { stdout: '', stderr: '' };
    },
    sleepFn: async () => {},
    shouldStop: () => true,
    log: () => {}
  });
  assert.equal(cycles, 0);
});
