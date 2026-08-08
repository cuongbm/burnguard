'use strict';

const { parseLockout, msUntil } = require('./lib/lockout');
const { loadConfig } = require('./lib/config');
const { resetSession, latestSession } = require('./lib/session-ops');
const { spawnExecutable } = require('./lib/resolve-bin');

// Not a hook -- see CLAUDE.md and specs/auto-resume.md for why this is a
// long-lived CLI supervisor instead. `runResume` takes injectable
// runClaude/sleepFn so the orchestration is unit-testable without shelling
// out to a real `claude` binary or actually waiting.

function defaultRunClaude(args) {
  const result = spawnExecutable('claude', args, { encoding: 'utf8' });
  if (result.error) {
    // Never let a spawn failure (e.g. `claude` not on PATH) masquerade as
    // "no lockout detected" -- that reads as "nothing to do" when the real
    // problem is burnguard couldn't check at all.
    throw new Error(`burnguard: couldn't run 'claude' (${result.error.code || result.error.message}). Is it installed and on PATH?`);
  }
  return { stdout: result.stdout || '', stderr: result.stderr || '', status: result.status };
}

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// `claude -p "check"` is a real prompt -- it consumes usage like any other
// -p invocation. That's the only way to surface the lockout message; see
// specs/auto-resume.md's "Open questions" for the exact flags, confirmed
// against `claude --help` (2.1.211) rather than guessed.
function probeLockout(runClaude) {
  const result = runClaude(['-p', 'check', '--output-format', 'json']);
  return parseLockout(`${result.stdout}\n${result.stderr}`);
}

async function waitForReset(resetAt, { sleepFn = defaultSleep, onTick, tickMs = 60000 } = {}) {
  let remaining = msUntil(resetAt);
  while (remaining > 0) {
    if (onTick) onTick(remaining);
    await sleepFn(Math.min(remaining, tickMs));
    remaining = msUntil(resetAt);
  }
}

async function runResume(options = {}) {
  const {
    sessionId: explicitSessionId,
    prompt,
    allowDangerous = false,
    runClaude = defaultRunClaude,
    sleepFn = defaultSleep,
    log = () => {},
    cwd = process.cwd()
  } = options;

  const config = loadConfig(cwd);
  const resumePrompt = prompt || config.resumePrompt;
  const sessionId = explicitSessionId || latestSession()?.session_id;

  if (!sessionId) {
    log('burnguard: no tracked session to resume.');
    return { resumed: false, reason: 'no-session' };
  }

  const lockout = probeLockout(runClaude);
  if (!lockout) {
    log('burnguard: no usage-limit lockout detected; nothing to resume.');
    return { resumed: false, reason: 'no-lockout' };
  }

  log(`burnguard: usage limit reached, resets at ${lockout.resetAt.toISOString()}. Waiting...`);
  await waitForReset(lockout.resetAt, {
    sleepFn,
    onTick: (remaining) => log(`burnguard: waiting for reset, ~${Math.ceil(remaining / 60000)}m remaining...`)
  });

  // Re-probe after the wait in case of clock skew or an early wake -- don't
  // trust the first timestamp blindly once we're past it.
  const recheck = probeLockout(runClaude);
  if (recheck) {
    log(`burnguard: still locked out after waiting, resets at ${recheck.resetAt.toISOString()}. Waiting again...`);
    await waitForReset(recheck.resetAt, { sleepFn });
  }

  const args = ['--resume', sessionId, '-p', resumePrompt, '--output-format', 'json'];
  if (allowDangerous) args.push('--dangerously-skip-permissions');

  log(`burnguard: resuming session ${sessionId}...`);
  const result = runClaude(args);

  resetSession(sessionId);
  log(`burnguard: session ${sessionId} resumed, spawn count reset.`);

  return { resumed: true, sessionId, result };
}

module.exports = { runResume, probeLockout, waitForReset, defaultRunClaude, defaultSleep };
