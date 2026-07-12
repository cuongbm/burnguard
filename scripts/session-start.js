'use strict';

const { readStdinJson, emit } = require('./lib/hookio');
const { loadConfig } = require('./lib/config');
const { pruneStale } = require('./lib/state');

async function main() {
  const input = await readStdinJson();
  const config = loadConfig(input.cwd);
  try {
    pruneStale(config.windowResetHours * 4);
  } catch {
    // housekeeping only, never block session start on a GC failure
  }
  return emit({});
}

main();
