'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { resolveWindowsExecutable } = require('../scripts/lib/resolve-bin');

function fixtureDir(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'burnguard-resolve-bin-'));
  for (const f of files) fs.writeFileSync(path.join(dir, f), '');
  return dir;
}

test('resolveWindowsExecutable finds a .cmd shim that a plain spawnSync would miss', () => {
  const dir = fixtureDir(['claude.cmd']);
  const result = resolveWindowsExecutable('claude', { pathDirs: [dir], pathExt: ['.com', '.exe', '.bat', '.cmd'] });
  assert.equal(result, path.join(dir, 'claude.cmd'));
});

test('resolveWindowsExecutable prefers .exe over .cmd when both exist, matching PATHEXT order', () => {
  const dir = fixtureDir(['claude.cmd', 'claude.exe']);
  const result = resolveWindowsExecutable('claude', { pathDirs: [dir], pathExt: ['.com', '.exe', '.bat', '.cmd'] });
  assert.equal(result, path.join(dir, 'claude.exe'));
});

test('resolveWindowsExecutable searches later PATH directories in order', () => {
  const empty = fixtureDir([]);
  const withShim = fixtureDir(['claude.cmd']);
  const result = resolveWindowsExecutable('claude', { pathDirs: [empty, withShim], pathExt: ['.exe', '.cmd'] });
  assert.equal(result, path.join(withShim, 'claude.cmd'));
});

test('resolveWindowsExecutable falls back to the bare command when nothing matches', () => {
  const empty = fixtureDir([]);
  const result = resolveWindowsExecutable('claude', { pathDirs: [empty], pathExt: ['.EXE', '.CMD'] });
  assert.equal(result, 'claude');
});

test('resolveWindowsExecutable passes through an already-qualified path unchanged', () => {
  const result = resolveWindowsExecutable('C:\\tools\\claude.cmd', { pathDirs: ['C:\\somewhere-else'], pathExt: ['.EXE'] });
  assert.equal(result, 'C:\\tools\\claude.cmd');
});
