'use strict';

const { readStdinJson, emit } = require('./lib/hookio');
const { loadState, saveState } = require('./lib/state');
const { loadConfig } = require('./lib/config');

// This is the real gate. PreToolUse fires once per subagent-spawn attempt
// (tool_name "Agent"), before the spawn happens, and a "deny" decision
// genuinely prevents it -- verified against a live Claude Code session.
// SubagentStart/Stop (see track-subagent-*.js) cannot block anything; they
// only fire for bookkeeping after a spawn is already underway.
// Verified tool_name is "Agent" in Claude Code 2.1.207. Also accept "Task"
// defensively -- other versions/harnesses have used that name for the same
// subagent-spawning tool, and matching the wrong name here means the guard
// silently does nothing.
const SPAWN_TOOL_NAMES = new Set(['Agent', 'Task']);

async function main() {
  const input = await readStdinJson();
  const sessionId = input.session_id;
  if (!sessionId || !SPAWN_TOOL_NAMES.has(input.tool_name)) return emit({});

  const config = loadConfig(input.cwd);
  const state = loadState(sessionId);

  if (state.allowOnce) {
    state.allowOnce = false;
    saveState(sessionId, state);
    return emit({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'allow',
        additionalContext: 'burnguard: one-time override consumed for this spawn.'
      }
    });
  }

  if (state.subagentCount >= config.blockThreshold) {
    return emit({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason:
          `burnguard: this session has already spawned ${state.subagentCount} subagents this window ` +
          `(block threshold is ${config.blockThreshold}). Run \`burnguard allow-once\` via Bash to allow ` +
          `one more, or \`burnguard reset\` if this count is stale.`
      }
    });
  }

  if (state.subagentCount >= config.nudgeThreshold) {
    return emit({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        additionalContext: `burnguard: this will be subagent #${state.subagentCount + 1} this session (nudge threshold ${config.nudgeThreshold}, block threshold ${config.blockThreshold}). Consider consolidating remaining work instead of spawning more.`
      }
    });
  }

  return emit({});
}

main();
