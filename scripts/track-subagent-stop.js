'use strict';

const { readStdinJson, emit } = require('./lib/hookio');
const { loadState, saveState } = require('./lib/state');

async function main() {
  const input = await readStdinJson();
  const sessionId = input.session_id;
  if (!sessionId) return emit({});

  const state = loadState(sessionId);
  const entry = [...state.history].reverse().find((h) => h.agent_id === input.agent_id && !h.stopped_at);
  if (entry) entry.stopped_at = new Date().toISOString();
  saveState(sessionId, state);

  return emit({});
}

main();
