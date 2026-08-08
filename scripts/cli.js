#!/usr/bin/env node
'use strict';

const { listSessions, loadState, saveState } = require('./lib/state');
const { latestSession, resetSession } = require('./lib/session-ops');
const { parseResumeArgs } = require('./lib/cli-args');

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

function cmdReset(arg) {
  const target = arg && arg !== '--latest' ? arg : latestSession()?.session_id;
  if (!target) {
    console.log('burnguard: no session to reset.');
    return;
  }
  resetSession(target);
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

async function cmdResume(argv) {
  const { runResume } = require('./resume');
  const args = parseResumeArgs(argv);
  await runResume(Object.assign({ log: console.log }, args));
}

async function cmdWatch(argv) {
  const { runWatch } = require('./watch');
  const args = parseResumeArgs(argv);
  let stopping = false;
  const stop = (signal) => {
    console.log(`\nburnguard: watch stopping (${signal})...`);
    stopping = true;
  };
  process.on('SIGINT', () => stop('SIGINT'));
  process.on('SIGTERM', () => stop('SIGTERM'));
  await runWatch(Object.assign({ log: console.log, shouldStop: () => stopping }, args));
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  switch (cmd) {
    case 'status':
      return cmdStatus();
    case 'reset':
      return cmdReset(rest[0]);
    case 'allow-once':
      return cmdAllowOnce(rest[0]);
    case 'resume':
      return cmdResume(rest);
    case 'watch':
      return cmdWatch(rest);
    default:
      console.log('Usage: burnguard <status|reset|allow-once|resume|watch> [args]');
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(`burnguard: ${err.message}`);
    process.exitCode = 1;
  });
}

module.exports = { resetSession, latestSession };
