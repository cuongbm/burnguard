'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const CLI = path.join(__dirname, '..', 'scripts', 'cli.js');
const HOOK = path.join(__dirname, '..', 'scripts', 'track-subagent-start.js');

function freshEnv() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'burnguard-cli-'));
  return Object.assign({}, process.env, { CLAUDE_PLUGIN_DATA: dir });
}

function runHook(env, input) {
  execFileSync('node', [HOOK], { input: JSON.stringify(input), env });
}

function runCli(env, args) {
  return execFileSync('node', [CLI, ...args], { env }).toString();
}

test('status reports no sessions on a clean data dir', () => {
  const env = freshEnv();
  const out = runCli(env, ['status']);
  assert.match(out, /no tracked sessions/);
});

test('status lists a tracked session with its spawn count', () => {
  const env = freshEnv();
  runHook(env, { session_id: 'sess-x', agent_type: 'Explore', agent_id: 'a1' });
  const out = runCli(env, ['status']);
  assert.match(out, /sess-x/);
  assert.match(out, /spawned=1/);
});

test('reset --latest clears the most recently active session', () => {
  const env = freshEnv();
  runHook(env, { session_id: 'sess-y', agent_type: 'Explore', agent_id: 'a1' });
  runHook(env, { session_id: 'sess-y', agent_type: 'Explore', agent_id: 'a2' });

  runCli(env, ['reset', '--latest']);
  const out = runCli(env, ['status']);
  assert.match(out, /spawned=0/);
});

test('reset with an explicit session id only resets that session', () => {
  const env = freshEnv();
  runHook(env, { session_id: 'keep-me', agent_type: 'Explore', agent_id: 'a1' });
  runHook(env, { session_id: 'reset-me', agent_type: 'Explore', agent_id: 'a1' });

  runCli(env, ['reset', 'reset-me']);
  const out = runCli(env, ['status']);
  assert.match(out, /keep-me {2}spawned=1/);
  assert.match(out, /reset-me {2}spawned=0/);
});
