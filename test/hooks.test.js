'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const SCRIPTS = path.join(__dirname, '..', 'scripts');

function run(script, input, extraEnv) {
  const out = execFileSync('node', [path.join(SCRIPTS, script)], {
    input: JSON.stringify(input),
    env: Object.assign({}, process.env, extraEnv)
  });
  return JSON.parse(out.toString() || '{}');
}

function freshEnv() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'burnguard-hooks-'));
  return { CLAUDE_PLUGIN_DATA: dir };
}

function spawnAgent(sessionId, agentId, env) {
  // PreToolUse fires before the spawn; SubagentStart fires once it's
  // actually underway. Real Claude Code fires both, in that order, for
  // every allowed spawn -- mirror that here.
  const decision = run('guard-agent-spawn.js', { session_id: sessionId, tool_name: 'Agent' }, env);
  run('track-subagent-start.js', { session_id: sessionId, agent_type: 'general-purpose', agent_id: agentId }, env);
  return decision;
}

test('guard-agent-spawn ignores tool calls that are not Agent spawns', () => {
  const env = freshEnv();
  const out = run('guard-agent-spawn.js', { session_id: 's0', tool_name: 'Bash' }, env);
  assert.deepEqual(out, {});
});

test('guard-agent-spawn also recognizes "Task" as a spawn tool name', () => {
  const env = freshEnv();
  for (let i = 0; i < 5; i++) {
    run('guard-agent-spawn.js', { session_id: 'task-sess', tool_name: 'Task' }, env);
    run('track-subagent-start.js', { session_id: 'task-sess', agent_type: 'general-purpose', agent_id: `a${i}` }, env);
  }
  const out = run('guard-agent-spawn.js', { session_id: 'task-sess', tool_name: 'Task' }, env);
  assert.equal(out.hookSpecificOutput.permissionDecision, 'deny');
});

test('guard-agent-spawn allows spawns silently below the nudge threshold', () => {
  const env = freshEnv();
  const out = run('guard-agent-spawn.js', { session_id: 's1', tool_name: 'Agent' }, env);
  assert.deepEqual(out, {});
});

test('guard-agent-spawn nudges once the nudge threshold is reached, without denying', () => {
  const env = freshEnv();
  for (let i = 0; i < 3; i++) spawnAgent('s2', `a${i}`, env);
  const out = run('guard-agent-spawn.js', { session_id: 's2', tool_name: 'Agent' }, env);
  assert.equal(out.hookSpecificOutput.permissionDecision, undefined);
  assert.match(out.hookSpecificOutput.additionalContext, /subagent #4/);
});

test('guard-agent-spawn denies the spawn once the block threshold is reached', () => {
  const env = freshEnv();
  for (let i = 0; i < 5; i++) spawnAgent('s3', `a${i}`, env);
  const out = run('guard-agent-spawn.js', { session_id: 's3', tool_name: 'Agent' }, env);
  assert.equal(out.hookSpecificOutput.permissionDecision, 'deny');
  assert.match(out.hookSpecificOutput.permissionDecisionReason, /already spawned 5 subagents/);
});

test('allow-once bypasses exactly one denied spawn then re-arms the guard', () => {
  const env = freshEnv();
  for (let i = 0; i < 5; i++) spawnAgent('s4', `a${i}`, env);
  execFileSync('node', [path.join(SCRIPTS, 'cli.js'), 'allow-once', 's4'], { env: Object.assign({}, process.env, env) });

  const first = run('guard-agent-spawn.js', { session_id: 's4', tool_name: 'Agent' }, env);
  assert.equal(first.hookSpecificOutput.permissionDecision, 'allow');

  const second = run('guard-agent-spawn.js', { session_id: 's4', tool_name: 'Agent' }, env);
  assert.equal(second.hookSpecificOutput.permissionDecision, 'deny');
});

test('a custom project-level blockThreshold is honored', () => {
  const env = freshEnv();
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'burnguard-proj-'));
  fs.writeFileSync(path.join(cwd, '.burnguard.json'), JSON.stringify({ blockThreshold: 2, nudgeThreshold: 1 }));
  const envWithCwd = env;

  spawnAgent('s5', 'a0', envWithCwd);
  spawnAgent('s5', 'a1', envWithCwd);

  const out = run('guard-agent-spawn.js', { session_id: 's5', tool_name: 'Agent', cwd }, envWithCwd);
  assert.equal(out.hookSpecificOutput.permissionDecision, 'deny');
});

test('guard-user-prompt is silent until the session is already over the nudge threshold', () => {
  const env = freshEnv();
  const quiet = run('guard-user-prompt.js', { session_id: 's6', prompt: 'fix the bug in auth.ts' }, env);
  assert.deepEqual(quiet, {});

  for (let i = 0; i < 3; i++) spawnAgent('s6', `a${i}`, env);
  const loud = run('guard-user-prompt.js', { session_id: 's6', prompt: 'do more work' }, env);
  assert.match(loud.hookSpecificOutput.additionalContext, /already spawned 3 subagents/);
});

test('track-subagent-stop records the stop time without blocking', () => {
  const env = freshEnv();
  run('track-subagent-start.js', { session_id: 's7', agent_type: 'Explore', agent_id: 'a1' }, env);
  const out = run('track-subagent-stop.js', { session_id: 's7', agent_type: 'Explore', agent_id: 'a1' }, env);
  assert.deepEqual(out, {});
});
