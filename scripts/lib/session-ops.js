'use strict';

const { listSessions, loadState, saveState } = require('./state');

// Shared by cli.js (`reset`/`--latest`) and resume.js/watch.js so the
// resume path reuses the exact same logic rather than reimplementing it
// (specs/auto-resume.md, "Resetting burnguard state on resume").

function latestSession() {
  const sessions = listSessions();
  return sessions[0] || null;
}

function resetSession(sessionId) {
  const state = loadState(sessionId);
  state.subagentCount = 0;
  state.history = [];
  saveState(sessionId, state);
  return state;
}

module.exports = { latestSession, resetSession };
