'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');

function dataDir() {
  const dir = process.env.CLAUDE_PLUGIN_DATA || path.join(os.homedir(), '.burnguard');
  const sessionsDir = path.join(dir, 'sessions');
  fs.mkdirSync(sessionsDir, { recursive: true });
  return sessionsDir;
}

function sessionFile(sessionId) {
  const safeId = String(sessionId || 'unknown').replace(/[^a-zA-Z0-9._-]/g, '_');
  return path.join(dataDir(), `${safeId}.json`);
}

function defaultState(sessionId) {
  return {
    session_id: sessionId,
    subagentCount: 0,
    allowOnce: false,
    lastActivity: new Date().toISOString(),
    history: []
  };
}

function loadState(sessionId) {
  const file = sessionFile(sessionId);
  if (!fs.existsSync(file)) {
    return defaultState(sessionId);
  }
  try {
    const raw = fs.readFileSync(file, 'utf8');
    const parsed = JSON.parse(raw);
    return Object.assign(defaultState(sessionId), parsed);
  } catch {
    return defaultState(sessionId);
  }
}

function saveState(sessionId, state) {
  state.lastActivity = new Date().toISOString();
  const file = sessionFile(sessionId);
  fs.writeFileSync(file, JSON.stringify(state, null, 2));
  return state;
}

function listSessions() {
  const dir = dataDir();
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => {
      try {
        const raw = fs.readFileSync(path.join(dir, f), 'utf8');
        return JSON.parse(raw);
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .sort((a, b) => new Date(b.lastActivity) - new Date(a.lastActivity));
}

function pruneStale(maxAgeHours) {
  const dir = dataDir();
  const cutoff = Date.now() - maxAgeHours * 60 * 60 * 1000;
  for (const f of fs.readdirSync(dir)) {
    const full = path.join(dir, f);
    try {
      const raw = JSON.parse(fs.readFileSync(full, 'utf8'));
      if (new Date(raw.lastActivity).getTime() < cutoff) {
        fs.unlinkSync(full);
      }
    } catch {
      // ignore unreadable files
    }
  }
}

module.exports = { loadState, saveState, listSessions, pruneStale, defaultState, dataDir, sessionFile };
