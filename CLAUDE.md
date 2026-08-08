# CLAUDE.md

Guidance for Claude Code (or any agent) working in this repository.

## What this is

A Claude Code plugin (`.claude-plugin/plugin.json` + `hooks/hooks.json`),
not a general npm package. It only makes sense in the context of Claude
Code's hook system — see https://code.claude.com/docs/en/hooks before
changing hook behavior.

## Non-negotiable constraints

- **Zero runtime dependencies.** Every script under `scripts/` must run on
  a bare `node` install (>=18) with no `npm install` step. This is load-bearing
  for a plugin — a broken `npm install` on someone's machine means the hooks
  silently no-op or crash on every prompt.
- **No network calls, no telemetry.** State is local JSON files under
  `CLAUDE_PLUGIN_DATA` only.
- **Hooks must never throw or hang.** A hook script that errors or exceeds
  its timeout degrades the user's Claude Code session, not just this plugin.
  Every hook script wraps its logic so a failure still exits and emits valid
  (possibly empty) JSON. `session-start.js`'s GC is explicitly wrapped in a
  try/catch for this reason.
- **The real gate is `PreToolUse` matching `Agent|Task`, not `UserPromptSubmit`.**
  This was verified end-to-end against a live Claude Code session (2.1.207),
  not just read from docs -- two things the docs get wrong or that changed
  since they were written:
  - `UserPromptSubmit`'s `prompt` field is documented as `user_prompt`.
    `guard-user-prompt.js` accepts either.
  - `UserPromptSubmit` **never fires for recognized slash-command dispatch**
    (`/simplify`, etc. are parsed and executed before any hook sees them).
    An earlier version of this plugin tried to gate on matching heavy
    command text at `UserPromptSubmit` and it silently never blocked
    anything real. Don't reintroduce that design.
  - `PreToolUse` **does** fire before every subagent spawn, with
    `tool_name: "Agent"`, and returning `permissionDecision: "deny"`
    **does** prevent the spawn -- confirmed by actually running it, not
    inferred from the schema doc. `SubagentStart`/`SubagentStop` fire too,
    but only for bookkeeping (they cannot block, per the schema).
  - If you touch this again, verify behavior changes against a real `claude
    -p ... --plugin-dir .` run (see "Manual smoke test" below) before
    trusting the published docs -- they've drifted from runtime behavior
    at least twice already in this project's history.

## Architecture

- `scripts/lib/state.js` — per-session state (`subagentCount`, `allowOnce`,
  `history`), one JSON file per session under `CLAUDE_PLUGIN_DATA/sessions/`.
  Session IDs are sanitized before touching the filesystem.
- `scripts/lib/config.js` — defaults + optional project-level
  `.burnguard.json` override (shallow merge).
- `scripts/lib/hookio.js` — stdin JSON in, stdout JSON out. Shared by every
  hook script.
- `scripts/guard-agent-spawn.js` — **the hard gate.** `PreToolUse` on
  `Agent|Task`. Allows/nudges/denies each spawn attempt based on the
  session's running count.
- `scripts/guard-user-prompt.js` — informational only. `UserPromptSubmit`,
  fires once per turn, injects a heads-up if the session is already over
  the nudge threshold. Cannot block (see above).
- `scripts/track-subagent-start.js` / `track-subagent-stop.js` — pure
  bookkeeping (`SubagentStart`/`SubagentStop`), increments the counter and
  records history. Cannot block.
- `scripts/session-start.js` — GC for stale session state files.
- `scripts/cli.js` / `bin/burnguard` — the only user/agent-facing surface
  for inspecting or resetting state, and the sole CLI entry point (`resume`/
  `watch` argument parsing and SIGINT/SIGTERM handling live here, not in
  `resume.js`/`watch.js`, so there's one place that owns argv). `--latest`
  is a heuristic (most recently active session) since hook input doesn't
  expose "the current session" to a standalone CLI invocation.
- `scripts/resume.js` / `scripts/watch.js` — **not hooks.** A different
  artifact class: long-lived, user-invoked CLI supervisors (`burnguard
  resume [session_id]` / `burnguard watch [session_id]`) that detect the
  `claude` CLI's real usage-limit lockout message, wait out the reset, and
  re-invoke `claude --resume <id>` to continue the session. They exist
  because the wait can be hours long and the session that would host a hook
  is already dead by the time the lockout happens — see
  `specs/auto-resume.md` for the full design and why this cannot be a hook.
  `scripts/lib/lockout.js` is the pure parser/wait-math (`Claude AI usage
  limit reached|<unix-timestamp>`); `scripts/lib/session-ops.js` holds
  `resetSession`/`latestSession`, shared with `cli.js`'s `reset`/`--latest`
  so the two don't drift. This is causally independent of
  `guard-agent-spawn.js`'s internal spawn-count gate — one keys off
  Anthropic's real usage-limit response, the other off burnguard's own
  counter; don't conflate them when touching either.
- `scripts/lib/resolve-bin.js` — Windows-only executable resolution used by
  `resume.js`. `spawnSync('claude', args)` with no `shell` option silently
  fails (`EINVAL`, swallowed) if `claude` resolves to an npm `.cmd`/`.bat`
  shim rather than a real `.exe` — found by actually testing against a
  `.cmd` stub, not by inspection (this dev machine's own `claude` is a
  native `.exe`, which hid the bug). Fix is two parts: resolve the real
  PATHEXT-qualified path by hand (Node/Windows spawn without `shell` doesn't
  search PATHEXT for bare names), then if it's `.cmd`/`.bat`, invoke via
  `cmd.exe /c <path> <args>` with args as a real array -- **not**
  `shell: true`, which would concatenate everything into one string that
  cmd.exe re-parses for shell metacharacters and reopen command-injection
  risk through a crafted `resumePrompt`. See specs/auto-resume.md's
  "Testing" section for the full story.

## Manual smoke test

There's no automated way to drive a real Claude Code session from this
repo's test suite, so hook-contract changes should be spot-checked by hand:

```bash
# from a scratch directory, not this repo
SID=$(node -e "console.log(require('crypto').randomUUID())")
node -e "require('fs').writeFileSync(process.env.CLAUDE_PLUGIN_DATA + '/sessions/' + process.argv[1] + '.json', JSON.stringify({session_id: process.argv[1], subagentCount: 5, allowOnce: false, lastActivity: new Date().toISOString(), history: []}))" "$SID"
claude -p "Use the general-purpose Agent tool to spawn a subagent that says hello." \
  --session-id "$SID" --plugin-dir /path/to/burnguard --dangerously-skip-permissions
# expect: the spawn is refused, citing the burnguard block reason
```

### Resume smoke test

`resume`/`watch` get a re-runnable version of the same idea instead of a
copy-paste recipe: `npm run smoke:resume` (`demo/smoke-test/`) shadows the
real `claude` on PATH with a stub that fakes the lockout message, then
asserts `burnguard resume`'s output and post-resume session state. See
specs/auto-resume.md's "Testing" section before touching `resume.js`'s
`claude` invocation — building this harness caught a real EINVAL bug
(above) and a real finding about `-p "check"`'s side effects; don't
reintroduce either by skipping straight to a "looks right" read of the code.

## Testing

`npm test` runs `node --test test/*.test.js` (built-in test runner, no
dependencies). Hook scripts are tested as real child processes (stdin in,
stdout JSON out) rather than by importing internals — that's the actual
contract Claude Code uses, so it's the contract worth testing. Each test
gets its own temp `CLAUDE_PLUGIN_DATA` dir to avoid cross-test state leaks.

When changing a hook's output shape, check it against the schema in
https://code.claude.com/docs/en/hooks first — the decision/hookSpecificOutput
shape differs per event type and is easy to get subtly wrong.

## Conventions

- CommonJS, not ESM or TypeScript — keeps this a zero-build plugin.
- No comments explaining *what* code does; only *why*, and only where the
  hook contract or a past wrong assumption makes it non-obvious (see the
  `SubagentStart` note above).
