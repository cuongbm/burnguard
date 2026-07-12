'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

function freshDataDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'burnguard-test-'));
  process.env.CLAUDE_PLUGIN_DATA = dir;
  delete require.cache[require.resolve('../scripts/lib/state')];
  return require('../scripts/lib/state');
}

test('loadState returns a fresh default state for an unknown session', () => {
  const state = freshDataDir();
  const s = state.loadState('session-a');
  assert.equal(s.subagentCount, 0);
  assert.equal(s.allowOnce, false);
  assert.deepEqual(s.history, []);
});

test('saveState then loadState round-trips', () => {
  const state = freshDataDir();
  const s = state.loadState('session-b');
  s.subagentCount = 4;
  state.saveState('session-b', s);

  const reloaded = state.loadState('session-b');
  assert.equal(reloaded.subagentCount, 4);
});

test('listSessions returns most recently active first', async () => {
  const state = freshDataDir();
  const a = state.loadState('older');
  state.saveState('older', a);
  await new Promise((r) => setTimeout(r, 10));
  const b = state.loadState('newer');
  state.saveState('newer', b);

  const sessions = state.listSessions();
  assert.equal(sessions[0].session_id, 'newer');
  assert.equal(sessions[1].session_id, 'older');
});

test('pruneStale removes sessions older than the cutoff', () => {
  const state = freshDataDir();
  const s = state.loadState('stale');
  s.lastActivity = new Date(Date.now() - 1000 * 60 * 60 * 999).toISOString();
  fs.writeFileSync(state.sessionFile('stale'), JSON.stringify(s));

  state.pruneStale(1);
  const sessions = state.listSessions();
  assert.equal(sessions.find((x) => x.session_id === 'stale'), undefined);
});

test('session ids cannot escape the sessions directory via path traversal', () => {
  const state = freshDataDir();
  const malicious = '../../etc/passwd';
  const s = state.loadState(malicious);
  state.saveState(malicious, s);

  const file = state.sessionFile(malicious);
  const expectedDir = path.resolve(state.dataDir());
  // The sanitizer strips path separators, so traversal segments become
  // inert literal characters in a filename rather than directory hops --
  // the resolved file must still live directly inside the sessions dir.
  assert.equal(path.resolve(path.dirname(file)), expectedDir);
  assert.ok(fs.existsSync(file));
});
