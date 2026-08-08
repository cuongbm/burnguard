# Spec: auto-resume

Status: implemented
Reverses the "does not do" clause in README.md ("It does not auto-resume your
session when the usage window resets") — see Work items for the doc updates
that land alongside this feature.

## Problem

When the Anthropic usage window is exhausted, the `claude` CLI refuses to
continue and prints a usage-limit message with a reset timestamp. Today the
user has to notice this, wait, and manually re-invoke `claude -c` once the
window resets. burnguard already tracks subagent spawn counts to keep
sessions from *reaching* that wall — this spec adds the other half: getting
a session going again automatically once the wall is hit anyway.

## Two different "limits" — do not conflate them

burnguard's existing gate (`guard-agent-spawn.js`) blocks on an **internal
counter** (subagent spawns this session vs. `blockThreshold`). That is a
preventive heuristic burnguard invented; Anthropic's servers know nothing
about it.

Auto-resume keys off a **different, real signal**: the `claude` CLI's own
usage-limit response, of the form:

```
Claude AI usage limit reached|<unix-timestamp>
```

(This is the message `claude-auto-resume` parses; format confirmed by
inspecting that project.) A session can hit burnguard's block long before
it hits the real usage limit, and can hit the real usage limit in a session
burnguard never blocked (e.g. one long single-agent conversation). Auto-resume
must trigger on the real message, not on burnguard's counter. The two systems
compose (see "Resetting burnguard state on resume" below) but stay causally
independent.

## Why this cannot be a hook

Every other burnguard feature is a `PreToolUse`/`SubagentStart`/etc. hook:
transient, invoked once per event, must return in milliseconds, must never
hang (see CLAUDE.md's non-negotiable constraints). Auto-resume's job is
fundamentally incompatible with that shape:

- The wait is potentially hours long (until the usage window resets).
- Once the real usage limit is hit, the session that would host the hook is
  already dead — there is no live process left inside which a hook could
  reschedule anything.

So auto-resume has to be a **new artifact class for this plugin**: a
long-lived, user-invoked supervisor process that outlives any single Claude
Code session, started explicitly by the user (or by an OS scheduler the user
sets up), not by a hook. It does not violate the "hooks must never hang"
rule because it is not a hook — it's a CLI subcommand, same tier as
`burnguard status`/`reset`, just longer-running.

## Goals

- `burnguard resume [session_id]` — check whether `claude` currently reports
  a usage-limit lockout; if so, wait until reset, then re-invoke `claude` to
  continue that session.
- `burnguard watch [session_id]` — same, but stays running and repeats:
  useful for "start this before you go to sleep, let it keep the session
  alive across multiple resets."
- Both are plain Node, no shelling out to bash/PowerShell scripts, so they
  work identically on the user's Windows box and on Linux/macOS — consistent
  with burnguard's existing zero-dependency, cross-platform posture.
- burnguard's own spawn counter is reset on a successful resume, so the
  revived session doesn't immediately re-trip the `blockThreshold` gate from
  stale pre-lockout history.

## Non-goals (v1)

- No GUI, no notification integrations (desktop notify, Slack, etc.).
- No automatic installation of an OS-level scheduled task/cron/launchd job.
  `burnguard watch` documents how to wrap it in `nohup`/`systemd`/Windows
  Task Scheduler yourself; burnguard doesn't manage the OS scheduler.
- No support for resuming multiple distinct sessions concurrently from one
  `watch` invocation — one supervisor process per session.
- No change to burnguard's existing hooks or block/nudge thresholds; this is
  additive.

## The `--dangerously-skip-permissions` tension

`claude-auto-resume` always resumes via
`claude --dangerously-skip-permissions -c -p "<prompt>"` — it has to, since
nothing is present to click "allow" on an unattended resume. That flag is in
direct tension with burnguard's careful, nothing-happens-without-a-real-gate
ethos, and it must not be inherited silently.

Decision: **off by default.** `burnguard resume`/`watch` resume with normal
permission prompting unless the user passes `--allow-dangerous` explicitly,
which maps 1:1 to `--dangerously-skip-permissions` on the underlying `claude`
invocation. Without that flag, an unattended resume that hits a permission
prompt will simply sit there waiting for input like any other `claude -p`
run would — which is the honest behavior, not a silent failure. The CLI help
text and README must state plainly what `--allow-dangerous` does before the
user opts in, mirroring the SECURITY WARNING section in `claude-auto-resume`'s
own README.

## Design

### Detecting the lockout

Run `claude -p "check" --output-format json` (or plain `-p "check"` if the
JSON flag isn't reliable across versions — confirm during implementation)
non-interactively and inspect stdout/stderr for the
`Claude AI usage limit reached|<timestamp>` pattern. Parse `<timestamp>` as
unix seconds → reset `Date`.

If no lockout message appears, `resume` exits immediately (nothing to do);
`watch` polls again on its interval.

### Waiting

Plain `setTimeout` chain to the reset time (no busy-polling), with a
periodic (e.g. every 60s) stdout countdown line so a user watching the
terminal has feedback. No dependency on a cron-like library — this is one
`setTimeout`, matching the zero-dependency constraint.

### Resuming

Once past the reset timestamp, re-check via the same probe (clock skew /
early wake safety), then invoke:

```
claude -c --session-id <id> -p "<resumePrompt>" [--dangerously-skip-permissions]
```

- `<id>`: explicit `session_id` argument if given, else burnguard's existing
  `--latest` heuristic (`scripts/cli.js`) against its own tracked sessions —
  reuse that code path rather than reimplementing "most recently active."
- `<resumePrompt>`: defaults to `"continue"`, overridable via
  `.burnguard.json`'s new `resumePrompt` field or a `--prompt` flag, mirroring
  `claude-auto-resume`'s `-p`/`-c` options.

### Resetting burnguard state on resume

After a successful resume invocation, call the existing `reset` logic
(`scripts/cli.js`'s reset path) against that session's state file so the
revived session starts with `subagentCount: 0` / `allowOnce: false` instead
of carrying over whatever count triggered the original slowdown. This is the
one place the two "limits" intentionally touch.

### `watch` vs `resume`

`resume` does at most one detect → wait → resume cycle then exits.
`watch` loops: after a successful resume, it goes back to polling (on a
configurable interval, default e.g. 5 min) for the *next* lockout on that
same session, so a long unattended task can survive several window resets
in a row. `watch` is `resume` plus an outer loop plus SIGINT/SIGTERM
handling to exit cleanly.

### Process lifetime

Both commands are meant to be left running in a terminal, `nohup`'d, or
wrapped by the OS's own supervisor (systemd unit / Task Scheduler / a
detached `Start-Process` on Windows) — burnguard documents this in the
README rather than automating it (see Non-goals).

## New CLI surface

```
burnguard resume [session_id] [--prompt "<text>"] [--allow-dangerous]
burnguard watch  [session_id] [--prompt "<text>"] [--allow-dangerous] [--interval <seconds>]
```

## Config additions (`.burnguard.json`)

| Field | Default | Meaning |
|---|---|---|
| `resumePrompt` | `"continue"` | Prompt sent to `claude -c -p` on resume |
| `watchIntervalSeconds` | `300` | Poll interval for `watch` between resume cycles |

`blockThreshold`/`nudgeThreshold` are unchanged and unrelated.

## Testing

- Unit test the lockout-message parser against known-good and malformed
  sample strings (including no-match) — pure function, no process spawning
  needed in the test.
- Unit test timestamp → wait-duration math, including "timestamp already in
  the past" (resume immediately, no negative `setTimeout`).
- Unit test that a successful resume path calls the existing reset logic
  with the right session id (mock the `claude` invocation, assert the reset
  call happened).
- The actual `claude -p "check"` probe and the resume invocation itself are
  not unit-testable (they shell out to the real CLI and depend on real
  account state) — cover them with a manual smoke test analogous to the one
  in CLAUDE.md: force a fake lockout message via a stubbed `claude` on PATH,
  confirm `resume` waits the right amount and then re-invokes correctly.
  This is implemented as a re-runnable harness, not a copy-paste recipe: run
  `npm run smoke:resume` (`demo/smoke-test/`). It shadows the real `claude`
  with a stub (`demo/smoke-test/claude` / `claude.cmd`) that reports a
  lockout on the first probe and clears on the second, then asserts the CLI
  output and post-resume session state.
  **Building this harness is what caught a real bug**: `defaultRunClaude`
  used `spawnSync('claude', args)` with no `shell` option. On Windows that
  silently fails (`EINVAL`) for any `claude` installed as an npm `.cmd`
  shim — a real .exe (this dev machine's install) masked it. The failure
  was swallowed into empty stdout, which `parseLockout` reads as "no
  lockout" — i.e. `burnguard resume` would silently no-op during a real
  lockout on exactly the installs most likely to need it. Fixed via
  `scripts/lib/resolve-bin.js`: resolve the real PATHEXT-qualified path,
  and if it's `.cmd`/`.bat`, invoke through `cmd.exe /c <path> <args>`
  (args as a real array, not `shell: true`) so Node's own per-argument
  Windows quoting applies instead of a second round of cmd.exe shell
  parsing — avoids reopening command-injection risk via a crafted
  `resumePrompt` (e.g. from a malicious `.burnguard.json`) while still
  fixing the EINVAL. `defaultRunClaude` also now throws on a spawn error
  instead of swallowing it, so a broken `claude` install fails loudly
  instead of reporting "nothing to resume."

## Work items

1. `scripts/lib/lockout.js` — parse probe output, compute wait duration.
2. `scripts/resume.js` — `resume` command implementation.
3. `scripts/watch.js` (or a flag on the same script) — `watch` loop.
4. Wire both into `scripts/cli.js` / `bin/burnguard`.
5. Config: extend `scripts/lib/config.js` defaults with `resumePrompt`,
   `watchIntervalSeconds`.
6. Tests per "Testing" above.
7. Update `README.md`: remove/rewrite the "does not auto-resume" bullet
   under "What it deliberately does not do," add a "Resume" usage section
   with the `--allow-dangerous` warning.
8. Update `CLAUDE.md`: note the new artifact class (long-lived CLI
   supervisor, not a hook) so future agents don't try to force this into
   the hook lifecycle.

## Open questions

- Exact `claude -p "check"` invocation/flags to reliably surface the lockout
  message across CLI versions without side effects — needs to be confirmed
  against a real `claude` binary during implementation (same "verify against
  a live session, not docs" discipline CLAUDE.md already requires for hooks).

  **Partially confirmed, and worse than assumed.** While building the
  smoke-test harness above, a PATH-shadowing mistake caused a probe to hit
  the *real* `claude` binary instead of the stub. The prompt `"check"` was
  not a side-effect-free no-op: the real `claude` interpreted it as a
  genuine task, read files in the repo, attempted several `Bash` tool calls
  (`npm test`, etc. — all blocked by normal permission prompting, so nothing
  destructive happened), and returned a real multi-tool-call result at real
  API cost (~$0.22 in that one accidental run). The comment in
  `resume.js` already warned "`claude -p 'check'` is a real prompt -- it
  consumes usage like any other -p invocation," but this confirms the risk
  is bigger than token cost alone: an unconstrained natural-language probe
  prompt can trigger substantive, permission-gated *agentic behavior*, not
  just a status check. **Still open**: whether a more inert probe (e.g. a
  prompt engineered to be unambiguously a no-op, or a flag that suppresses
  tool use for the probe call specifically) would surface the same lockout
  message more safely. Needs testing against a real lockout before v1 ships
  this as the default probe.
