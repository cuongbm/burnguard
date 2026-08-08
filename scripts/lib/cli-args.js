'use strict';

// Shared by `resume` and `watch` (scripts/cli.js) so both accept the same
// [session_id] [--prompt <text>] [--allow-dangerous] surface; `watch` alone
// also reads --interval.
function parseResumeArgs(argv) {
  const result = { allowDangerous: false };
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--prompt') {
      result.prompt = argv[++i];
    } else if (a === '--allow-dangerous') {
      result.allowDangerous = true;
    } else if (a === '--interval') {
      result.intervalSeconds = Number(argv[++i]);
    } else if (!a.startsWith('--')) {
      positional.push(a);
    }
  }
  if (positional[0]) result.sessionId = positional[0];
  return result;
}

module.exports = { parseResumeArgs };
