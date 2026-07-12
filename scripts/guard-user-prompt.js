'use strict';

const { readStdinJson, emit } = require('./lib/hookio');
const { loadState } = require('./lib/state');
const { loadConfig } = require('./lib/config');

// This hook is informational only. The real gate is guard-agent-spawn.js
// (PreToolUse on the Agent tool) -- UserPromptSubmit does not fire for
// slash-command dispatch (verified: "/simplify" never reaches this hook),
// so it cannot reliably intercept the thing the user actually types. What
// it CAN do is warn proactively, before Claude even starts the turn, if
// the session is already carrying a large subagent count.
async function main() {
  const input = await readStdinJson();
  const sessionId = input.session_id;
  if (!sessionId) return emit({});

  const config = loadConfig(input.cwd);
  const state = loadState(sessionId);

  if (state.subagentCount >= config.nudgeThreshold) {
    return emit({
      hookSpecificOutput: {
        hookEventName: 'UserPromptSubmit',
        additionalContext: `burnguard: heads up, this session has already spawned ${state.subagentCount} subagents this window (block threshold ${config.blockThreshold}). Be conservative with further multi-agent work unless it's necessary.`
      }
    });
  }

  return emit({});
}

main();
