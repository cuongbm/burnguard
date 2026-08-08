'use strict';

const fs = require('fs');
const path = require('path');

const DEFAULTS = {
  // Inject a soft nudge (additionalContext) once the session has already
  // spawned this many subagents -- applies both to the pre-spawn gate and
  // the per-prompt heads-up.
  nudgeThreshold: 3,
  // Hard-deny the next subagent spawn once the session has already spawned
  // this many.
  blockThreshold: 5,
  // Prompt sent via `claude -p` when `burnguard resume`/`watch` revives a
  // locked-out session.
  resumePrompt: 'continue',
  // Poll interval (seconds) `burnguard watch` waits between resume cycles.
  watchIntervalSeconds: 300
};

function loadConfig(cwd) {
  let overrides = {};
  if (cwd) {
    const file = path.join(cwd, '.burnguard.json');
    if (fs.existsSync(file)) {
      try {
        overrides = JSON.parse(fs.readFileSync(file, 'utf8'));
      } catch {
        overrides = {};
      }
    }
  }
  return Object.assign({}, DEFAULTS, overrides);
}

module.exports = { DEFAULTS, loadConfig };
