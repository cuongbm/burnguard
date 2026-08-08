'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { runResume } = require('../scripts/resume');
const { loadState, saveState } = require('../scripts/lib/state');

function freshDataDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'burnguard-resume-'));
  process.env.CLAUDE_PLUGIN_DATA = dir;
  return dir;
}

function pastLockoutMessage() {
  const seconds = Math.floor((Date.now() - 60000) / 1000);
  return `Claude AI usage limit reached|${seconds}`;
}

test('runResume reports no-session when nothing is tracked and no id is given', async () => {
  freshDataDir();
  const result = await runResume({ runClaude: () => ({ stdout: '', stderr: '' }) });
  assert.equal(result.resumed, false);
  assert.equal(result.reason, 'no-session');
});

test('runResume reports no-lockout when the probe finds nothing to resume', async () => {
  freshDataDir();
  const result = await runResume({
    sessionId: 'sess-a',
    runClaude: () => ({ stdout: 'all good', stderr: '' })
  });
  assert.equal(result.resumed, false);
  assert.equal(result.reason, 'no-lockout');
});

test('runResume waits out an already-past lockout, resumes, and resets session state', async () => {
  freshDataDir();
  const seeded = loadState('sess-b');
  seeded.subagentCount = 7;
  saveState('sess-b', seeded);

  const calls = [];
  let probeCalls = 0;
  const runClaude = (args) => {
    calls.push(args);
    if (args[0] === '--resume') return { stdout: '{"ok":true}', stderr: '' };
    probeCalls += 1;
    // First probe: lockout already past (no real wait needed). Recheck: clear.
    return probeCalls === 1
      ? { stdout: pastLockoutMessage(), stderr: '' }
      : { stdout: 'no lockout here', stderr: '' };
  };

  const result = await runResume({
    sessionId: 'sess-b',
    runClaude,
    sleepFn: async () => {
      throw new Error('should not sleep for a reset timestamp already in the past');
    }
  });

  assert.equal(result.resumed, true);
  assert.equal(result.sessionId, 'sess-b');
  assert.equal(loadState('sess-b').subagentCount, 0);

  const resumeCall = calls.find((c) => c[0] === '--resume');
  assert.ok(resumeCall.includes('sess-b'));
  assert.ok(!resumeCall.includes('--dangerously-skip-permissions'));
});

test('runResume passes --dangerously-skip-permissions only when allowDangerous is set', async () => {
  freshDataDir();
  const calls = [];
  let probeCalls = 0;
  const runClaude = (args) => {
    calls.push(args);
    if (args[0] === '--resume') return { stdout: '{}', stderr: '' };
    probeCalls += 1;
    return probeCalls === 1
      ? { stdout: pastLockoutMessage(), stderr: '' }
      : { stdout: 'clear', stderr: '' };
  };

  await runResume({ sessionId: 'sess-c', allowDangerous: true, runClaude, sleepFn: async () => {} });

  const resumeCall = calls.find((c) => c[0] === '--resume');
  assert.ok(resumeCall.includes('--dangerously-skip-permissions'));
});

test('runResume uses the resumePrompt override, not the config default', async () => {
  freshDataDir();
  const calls = [];
  let probeCalls = 0;
  const runClaude = (args) => {
    calls.push(args);
    if (args[0] === '--resume') return { stdout: '{}', stderr: '' };
    probeCalls += 1;
    return probeCalls === 1
      ? { stdout: pastLockoutMessage(), stderr: '' }
      : { stdout: 'clear', stderr: '' };
  };

  await runResume({ sessionId: 'sess-d', prompt: 'keep going', runClaude, sleepFn: async () => {} });

  const resumeCall = calls.find((c) => c[0] === '--resume');
  assert.ok(resumeCall.includes('keep going'));
});
