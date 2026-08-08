# burnguard

A Claude Code plugin that stops multi-agent commands from quietly burning
through your 5-hour usage window, and keeps a running count of how many
subagents a session has actually spawned.

![burnguard demo: nudge, block, allow-once, and reset against the real hook scripts](demo/burnguard-demo.gif)

*The gif above pipes fixture events straight into the real
`guard-agent-spawn.js`/`track-subagent-start.js` scripts — same code path
Claude Code drives, not a mockup. Regenerate it with
`vhs demo/burnguard-demo.tape` (see `demo/`).*

## The problem

Some skills and slash commands fan out into a handful of subagents per
invocation. Run one of those a couple of times in a session and you can burn
through most of a Pro/Max usage window before you realize what happened —
there's no warning beforehand, and by the time you notice you're already
locked out.

## What burnguard does

- **Denies** the next subagent spawn once a session has already spawned too
  many, via a real `PreToolUse` gate on the tool that spawns subagents —
  verified end-to-end against a live session, not just wired up and hoped
  for. This catches fan-out regardless of whether it was triggered by a
  slash command or by Claude deciding on its own to delegate.
- **Nudges** Claude with extra context once a lower, configurable threshold
  is crossed, so it self-moderates before you hit the hard cap.
- **Tracks** every subagent spawned in a session and persists the count for
  the life of the session.
- Ships `burnguard status` / `reset` / `allow-once` so you (or Claude, via
  the Bash tool) can check the count, clear it, or grant a one-time
  override without digging through session files.
- **Resumes** a session once the real Anthropic usage window resets, via
  `burnguard resume` / `watch` — see "Resume" below. This is a different,
  causally independent signal from the spawn-count gate above: it keys off
  the `claude` CLI's own usage-limit message, not burnguard's internal
  counter.

## What it deliberately does not do

- **It does not gate on which command you typed.** Early versions of this
  plugin tried to pattern-match "heavy" commands like `/code-review ultra`
  at the prompt level and block them by name. That doesn't work — Claude
  Code resolves and executes recognized slash commands before any hook
  gets to see them, so `UserPromptSubmit` never even fires for them. The
  gate that actually works is per-spawn, not per-command: it doesn't care
  what triggered the spawn, only whether the session's spawn count is
  already too high.

## Install

```
/plugin marketplace add cuongbm/burnguard
/plugin install burnguard@burnguard
```

Or for local development:

```
claude --plugin-dir ./burnguard
```

## Configuration

Drop a `.burnguard.json` in your project root to override the defaults:

```json
{
  "nudgeThreshold": 3,
  "blockThreshold": 5,
  "resumePrompt": "continue",
  "watchIntervalSeconds": 300
}
```

| Field | Default | Meaning |
|---|---|---|
| `nudgeThreshold` | 3 | Inject a soft warning once this many subagents have spawned this session |
| `blockThreshold` | 5 | Deny the next subagent spawn once this many have already happened this session |
| `resumePrompt` | `"continue"` | Prompt sent to `claude -p` when a locked-out session is resumed |
| `watchIntervalSeconds` | 300 | Poll interval `burnguard watch` waits between resume cycles |

## Commands

Run these directly (Claude can run them via the Bash tool too):

```
burnguard status              # list tracked sessions and their spawn counts
burnguard reset [session_id]  # clear a session's count (defaults to the most recent)
burnguard allow-once [id]     # bypass the next block for one prompt
burnguard resume [session_id] [--prompt "<text>"] [--allow-dangerous]
burnguard watch  [session_id] [--prompt "<text>"] [--allow-dangerous] [--interval <seconds>]
```

## Resume

`burnguard resume` checks whether `claude` is currently reporting the real
Anthropic usage-limit lockout (`Claude AI usage limit reached|<timestamp>`),
waits until the window resets if so, then re-invokes `claude --resume` to
continue that session. `burnguard watch` does the same but loops, so it can
carry a long unattended task across several resets — start it before you go
to sleep and leave it running in a terminal, under `nohup`, or wrapped by
your OS's own scheduler (systemd unit, Task Scheduler, a detached
`Start-Process` on Windows). burnguard doesn't install or manage that
scheduler for you.

This is a different signal from the spawn-count gate above: it's keyed off
Anthropic's own usage-limit response, not burnguard's internal counter. A
successful resume does reset that counter, though, so the revived session
doesn't immediately re-trip `blockThreshold` from stale pre-lockout history.

**`--allow-dangerous` warning:** an unattended resume has nothing to click
"allow" on, so `--allow-dangerous` maps 1:1 to `claude`'s
`--dangerously-skip-permissions` — every tool call in the resumed session
runs without a permission prompt. It is **off by default**; without it, a
resume that hits a permission prompt will simply sit there waiting for
input, same as any other `claude -p` run. Only pass it if you understand
and accept what unattended, unprompted tool execution means for that
session.

## How it works

burnguard is mostly small Node scripts wired up as Claude Code hooks
(`hooks/hooks.json`) — no external dependencies, no build step, no network
calls, no telemetry. State lives in `CLAUDE_PLUGIN_DATA` as one small JSON
file per session. `resume`/`watch` are the one exception: long-lived CLI
supervisors, not hooks (see CLAUDE.md for why).

| Hook | Role |
|---|---|
| `PreToolUse` (`Agent\|Task`) | The actual gate — allows, nudges, or denies each spawn attempt |
| `UserPromptSubmit` | Informational only — heads-up before Claude even starts a turn |
| `SubagentStart` / `SubagentStop` | Bookkeeping for `status`; cannot block |
| `SessionStart` | Garbage-collects state from old sessions |

## Testing

```
npm test
```

40 tests, `node:test`, no dependencies. The gate itself (`guard-agent-spawn.js`)
has also been verified against a real, live Claude Code session — allow,
nudge, deny, and the one-time override all confirmed end-to-end, not just
unit-tested in isolation. `resume`/`watch`'s lockout-message parsing and
wait/reset logic are unit-tested with a stubbed `claude`; the CLI-level
wiring (arg parsing, PATH resolution, the full detect → wait → resume →
reset sequence) has a re-runnable smoke test too:

```
npm run smoke:resume
```

It shadows `claude` on PATH with a stub that fakes the lockout message, so
it costs nothing real and needs no live account state — see `demo/smoke-test/`
and specs/auto-resume.md's "Testing" section. The one thing that still
needs an actual manual check against a live `claude` binary during a real
lockout is whether its probe/resume output format still matches what
`lockout.js` expects (see that spec's "Open questions").

## License

MIT
