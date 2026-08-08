#!/usr/bin/env node
'use strict';

// Re-runnable smoke test for `burnguard resume`, per specs/auto-resume.md's
// "Testing" section. Unlike test/resume.test.js (which calls runResume()
// in-process with an injected runClaude), this spawns the real CLI entry
// point (scripts/cli.js) as a child process and lets it shell out for real
// via spawnSync('claude', ...) -- the actual code path Claude Code drives --
// against a stub `claude` on PATH (./claude / ./claude.cmd) instead of a
// real account. That covers cli-args parsing, the PATH-based `claude`
// resolution, and the wait/re-check/resume/reset sequence end-to-end.
//
// What this does NOT cover: whether `claude -p "check" --output-format
// json`'s real output actually matches the lockout message format assumed
// here. That assumption (specs/auto-resume.md "Open questions") can only be
// confirmed against a live `claude` binary, by hand, during an actual
// lockout -- there is no way to automate discovering that.

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const repoRoot = path.join(__dirname, '..', '..');
const stubDir = __dirname;

function fail(msg) {
  console.error(`FAIL: ${msg}`);
  process.exitCode = 1;
}

function main() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'burnguard-smoke-data-'));
  const counterFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'burnguard-smoke-ctr-')), 'calls');
  const sessionId = `smoke-${crypto.randomUUID()}`;

  // Pre-seed a nonzero spawn count so a successful reset is actually
  // observable, not just "already zero".
  const { saveState, loadState } = require(path.join(repoRoot, 'scripts', 'lib', 'state'));
  process.env.CLAUDE_PLUGIN_DATA = dataDir;
  const seeded = loadState(sessionId);
  seeded.subagentCount = 4;
  saveState(sessionId, seeded);

  const env = Object.assign({}, process.env, {
    CLAUDE_PLUGIN_DATA: dataDir,
    BURNGUARD_SMOKE_COUNTER: counterFile,
    BURNGUARD_SMOKE_LOCKOUT_SECONDS: '8',
    PATH: [stubDir, process.env.PATH].join(path.delimiter),
    Path: [stubDir, process.env.Path || process.env.PATH].join(path.delimiter) // Windows env var casing
  });

  console.log(`burnguard smoke test: resuming ${sessionId} against a stubbed claude...`);
  const result = spawnSync(
    process.execPath,
    [path.join(repoRoot, 'scripts', 'cli.js'), 'resume', sessionId],
    { cwd: repoRoot, env, encoding: 'utf8', timeout: 60000 }
  );

  const output = `${result.stdout || ''}${result.stderr || ''}`;
  console.log('--- CLI output ---');
  console.log(output.trim());
  console.log('------------------');

  if (result.error) fail(`CLI process errored: ${result.error.message}`);
  if (result.status !== 0) fail(`CLI exited with status ${result.status}`);
  if (!/usage limit reached/i.test(output)) fail('expected output to report the detected lockout');
  if (!/resuming session/i.test(output)) fail('expected output to report resuming the session');
  if (!/spawn count reset/i.test(output)) fail('expected output to report the spawn count reset');

  let calls = 0;
  try {
    calls = parseInt(fs.readFileSync(counterFile, 'utf8'), 10);
  } catch {
    fail('stub claude counter file was never written -- claude was never invoked');
  }
  if (calls !== 3) fail(`expected exactly 3 stub claude invocations (probe, recheck, resume), got ${calls}`);

  const finalState = loadState(sessionId);
  if (finalState.subagentCount !== 0) fail(`expected subagentCount reset to 0, got ${finalState.subagentCount}`);

  if (process.exitCode === 1) {
    console.error('\nburnguard smoke test: FAILED');
  } else {
    console.log('\nburnguard smoke test: PASSED');
  }
}

main();
