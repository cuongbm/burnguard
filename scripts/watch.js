'use strict';

const { runResume, defaultSleep } = require('./resume');
const { loadConfig } = require('./lib/config');

// `resume` does one detect -> wait -> resume cycle then returns; `watch` is
// that plus an outer poll loop, so a session can survive several usage-
// window resets in a row unattended. Exits when `shouldStop()` flips true
// (wired to SIGINT/SIGTERM by the caller -- see scripts/cli.js).
async function runWatch(options = {}) {
  const {
    intervalSeconds,
    sleepFn = defaultSleep,
    log = () => {},
    cwd = process.cwd(),
    shouldStop = () => false
  } = options;

  const config = loadConfig(cwd);
  const intervalMs = (intervalSeconds || config.watchIntervalSeconds) * 1000;

  while (!shouldStop()) {
    await runResume(Object.assign({}, options, { log }));
    if (shouldStop()) break;
    log(`burnguard: watch idle, next check in ${intervalMs / 1000}s...`);
    await sleepFn(intervalMs);
  }
}

module.exports = { runWatch };
