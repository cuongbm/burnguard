'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { parseLockout, msUntil } = require('../scripts/lib/lockout');

test('parseLockout extracts the reset timestamp from a well-formed message', () => {
  const seconds = 1770000000;
  const result = parseLockout(`Claude AI usage limit reached|${seconds}`);
  assert.ok(result);
  assert.equal(result.resetAt.getTime(), seconds * 1000);
});

test('parseLockout finds the message embedded in surrounding CLI output', () => {
  const seconds = 1800000000;
  const text = `some preamble\nClaude AI usage limit reached|${seconds}\ntrailing noise`;
  const result = parseLockout(text);
  assert.ok(result);
  assert.equal(result.resetAt.getTime(), seconds * 1000);
});

test('parseLockout returns null when there is no lockout message', () => {
  assert.equal(parseLockout('everything is fine'), null);
});

test('parseLockout returns null for a malformed timestamp', () => {
  assert.equal(parseLockout('Claude AI usage limit reached|not-a-number'), null);
  assert.equal(parseLockout('Claude AI usage limit reached|'), null);
});

test('parseLockout returns null for empty or missing input', () => {
  assert.equal(parseLockout(''), null);
  assert.equal(parseLockout(undefined), null);
});

test('msUntil returns a positive duration for a future reset', () => {
  const resetAt = new Date(Date.now() + 5000);
  const ms = msUntil(resetAt);
  assert.ok(ms > 0 && ms <= 5000);
});

test('msUntil returns 0 for a reset timestamp already in the past', () => {
  const resetAt = new Date(Date.now() - 5000);
  assert.equal(msUntil(resetAt), 0);
});
