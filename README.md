# burnguard

A Claude Code plugin that stops multi-agent commands from quietly burning
through your 5-hour usage window, and keeps a running count of how many
subagents a session has actually spawned.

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

## What it deliberately does not do

- **It does not auto-resume your session when the usage window resets.**
  That's a different, already well-solved problem — pair burnguard with
  [claude-auto-resume](https://github.com/terryso/claude-auto-resume) or
  similar if you want that.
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
  "blockThreshold": 5
}
```

| Field | Default | Meaning |
|---|---|---|
| `nudgeThreshold` | 3 | Inject a soft warning once this many subagents have spawned this session |
| `blockThreshold` | 5 | Deny the next subagent spawn once this many have already happened this session |

## Commands

Run these directly (Claude can run them via the Bash tool too):

```
burnguard status              # list tracked sessions and their spawn counts
burnguard reset [session_id]  # clear a session's count (defaults to the most recent)
burnguard allow-once [id]     # bypass the next block for one prompt
```

## How it works

burnguard is a set of small Node scripts wired up as Claude Code hooks
(`hooks/hooks.json`) — no external dependencies, no build step, no network
calls, no telemetry. State lives in `CLAUDE_PLUGIN_DATA` as one small JSON
file per session.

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

21 tests, `node:test`, no dependencies. The gate itself (`guard-agent-spawn.js`)
has also been verified against a real, live Claude Code session — allow,
nudge, deny, and the one-time override all confirmed end-to-end, not just
unit-tested in isolation.

## License

MIT
