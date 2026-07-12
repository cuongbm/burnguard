#!/usr/bin/env node
'use strict';

const { listSessions, loadState, saveState } = require('./lib/state');

function fmtAgo(iso) {
  const ms = Date.now() - new Date(iso).getTime();
  const mins = Math.round(ms / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  return `${hours}h ago`;
}

function cmdStatus() {
  const sessions = listSessions();
  if (sessions.length === 0) {
    console.log('burnguard: no tracked sessions yet.');
    return;
  }
  console.log('burnguard: tracked sessions (most recent first)\n');
  for (const s of sessions.slice(0, 10)) {
    console.log(
      `  ${s.session_id}  spawned=${s.subagentCount}  allowOnce=${!!s.allowOnce}  lastActivity=${fmtAgo(s.lastActivity)}`
    );
  }
}

function latestSession() {
  const sessions = listSessions();
  return sessions[0] || null;
}

function cmdReset(arg) {
  const target = arg && arg !== '--latest' ? arg : latestSession()?.session_id;
  if (!target) {
    console.log('burnguard: no session to reset.');
    return;
  }
  const state = loadState(target);
  state.subagentCount = 0;
  state.history = [];
  saveState(target, state);
  console.log(`burnguard: reset spawn count for session ${target}.`);
}

function cmdAllowOnce(arg) {
  const target = arg && arg !== '--latest' ? arg : latestSession()?.session_id;
  if (!target) {
    console.log('burnguard: no session to grant an override to.');
    return;
  }
  const state = loadState(target);
  state.allowOnce = true;
  saveState(target, state);
  console.log(`burnguard: one-time override granted for session ${target}. Your next matching prompt will bypass the block.`);
}

function main() {
  const [cmd, arg] = process.argv.slice(2);
  switch (cmd) {
    case 'status':
      return cmdStatus();
    case 'reset':
      return cmdReset(arg);
    case 'allow-once':
      return cmdAllowOnce(arg);
    default:
      console.log('Usage: burnguard <status|reset|allow-once> [session_id|--latest]');
  }
}

main();
