#!/usr/bin/env node
'use strict';

// Fake `claude` binary for the resume/watch smoke test (demo/smoke-test/run.js).
// Not shipped with the plugin -- exists purely so `burnguard resume` can be
// exercised end-to-end without burning real usage or waiting for a real
// window reset. See specs/auto-resume.md's "Testing" section for why the
// real probe/resume invocation still needs a one-time manual check against
// the actual `claude` binary; this stub only covers burnguard's own
// orchestration logic (detect -> wait -> re-check -> resume -> reset).
//
// Call sequence resume.js actually makes:
//   1. probe:  claude -p "check" --output-format json      (before waiting)
//   2. probe:  claude -p "check" --output-format json      (after waiting, clock-skew re-check)
//   3. resume: claude --resume <id> -p "<prompt>" --output-format json

const fs = require('fs');

const counterFile = process.env.BURNGUARD_SMOKE_COUNTER;
const lockoutSeconds = Number(process.env.BURNGUARD_SMOKE_LOCKOUT_SECONDS || 12);

let n = 0;
try {
  n = parseInt(fs.readFileSync(counterFile, 'utf8'), 10) || 0;
} catch {
  // first call, no counter file yet
}
n += 1;
fs.writeFileSync(counterFile, String(n));

const args = process.argv.slice(2);

if (args.includes('--resume')) {
  console.log(JSON.stringify({ type: 'result', subtype: 'success', result: 'stub resume invoked', call: n, args }));
  process.exit(0);
}

// The two `-p "check"` probes: report locked out on the first call only, so
// the second (post-wait) probe simulates the window having reset.
if (n === 1) {
  const resetAt = Math.floor(Date.now() / 1000) + lockoutSeconds;
  console.log(`Claude AI usage limit reached|${resetAt}`);
  process.exit(1);
}

console.log(JSON.stringify({ type: 'result', subtype: 'success', result: 'ok, no lockout', call: n }));
process.exit(0);
