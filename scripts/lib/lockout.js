'use strict';

// Format confirmed by inspecting claude-auto-resume, which parses the same
// message out of `claude`'s own stdout/stderr -- see specs/auto-resume.md.
const LOCKOUT_RE = /Claude AI usage limit reached\|(\d+)/;

function parseLockout(text) {
  if (!text) return null;
  const match = LOCKOUT_RE.exec(text);
  if (!match) return null;
  const seconds = Number(match[1]);
  if (!Number.isFinite(seconds)) return null;
  return { resetAt: new Date(seconds * 1000) };
}

function msUntil(resetAt, now = new Date()) {
  const ms = resetAt.getTime() - now.getTime();
  return ms > 0 ? ms : 0;
}

module.exports = { parseLockout, msUntil };
