'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { loadConfig, DEFAULTS } = require('../scripts/lib/config');

test('loadConfig returns defaults when no project override exists', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'burnguard-cfg-'));
  const config = loadConfig(dir);
  assert.equal(config.nudgeThreshold, DEFAULTS.nudgeThreshold);
  assert.equal(config.blockThreshold, DEFAULTS.blockThreshold);
});

test('loadConfig merges a project-level .burnguard.json override', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'burnguard-cfg-'));
  fs.writeFileSync(path.join(dir, '.burnguard.json'), JSON.stringify({ blockThreshold: 2 }));
  const config = loadConfig(dir);
  assert.equal(config.blockThreshold, 2);
  assert.equal(config.nudgeThreshold, DEFAULTS.nudgeThreshold);
});

test('loadConfig falls back to defaults if the override file is invalid JSON', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'burnguard-cfg-'));
  fs.writeFileSync(path.join(dir, '.burnguard.json'), '{ not valid json');
  const config = loadConfig(dir);
  assert.deepEqual(config, DEFAULTS);
});
