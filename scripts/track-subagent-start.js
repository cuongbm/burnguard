'use strict';

const { readStdinJson, emit } = require('./lib/hookio');
const { loadState, saveState } = require('./lib/state');

// Bookkeeping only -- SubagentStart cannot block (confirmed against the
// hook schema). The actual gate lives in guard-agent-spawn.js.
async function main() {
  const input = await readStdinJson();
  const sessionId = input.session_id;
  if (!sessionId) return emit({});

  const state = loadState(sessionId);
  state.subagentCount += 1;
  state.history.push({
    agent_type: input.agent_type || 'unknown',
    agent_id: input.agent_id,
    started_at: new Date().toISOString()
  });
  if (state.history.length > 100) state.history = state.history.slice(-100);

  saveState(sessionId, state);
  return emit({});
}

main();
