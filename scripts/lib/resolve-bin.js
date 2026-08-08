'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

// On Windows, spawnSync(command, args) without shell:true resolves a bare
// command name to a real executable (.exe/.com) but does NOT search
// PATHEXT the way cmd.exe does -- so a `claude` installed as an npm
// .cmd shim (the common case for a global npm install on Windows) fails to
// spawn at all (ENOENT). resume.js's defaultRunClaude swallowed that
// silently into empty stdout/stderr, which parseLockout then reads as "no
// lockout detected" -- a false negative on exactly the machines most likely
// to need auto-resume. Confirmed by testing against a real npm-style .cmd
// shim (this dev machine's own `claude` happens to be a native .exe, which
// is why the bug didn't show up until deliberately testing a .cmd stub).
function resolveWindowsExecutable(command, { pathDirs, pathExt } = {}) {
  if (path.isAbsolute(command) || /[\\/]/.test(command)) return command;

  const dirs = pathDirs || (process.env.PATH || process.env.Path || '').split(path.delimiter);
  const exts = pathExt || (process.env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';');

  for (const dir of dirs) {
    if (!dir) continue;
    for (const ext of exts) {
      const candidate = path.join(dir, command + ext);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return command; // let spawnSync produce its own ENOENT rather than hiding it differently
}

// POSIX's execvp (what Node uses under the hood) already searches PATH
// correctly for any executable bit regardless of extension -- no help needed.
function resolveExecutable(command, opts) {
  return process.platform === 'win32' ? resolveWindowsExecutable(command, opts) : command;
}

// Even once resolved, spawnSync(path, args) with shell:false throws EINVAL
// for a .cmd/.bat file directly -- Windows only lets those run through a
// command interpreter. Route through `cmd.exe /c <path> <args>` instead of
// shell:true: args stay a real array that Node quotes per-element with its
// own Windows argv encoding, rather than being concatenated into one string
// that cmd.exe re-parses for shell metacharacters (&, |, %, ^, ...) -- so a
// crafted resumePrompt (e.g. from a malicious .burnguard.json) can't break
// out into command injection the way it could with shell:true.
function spawnExecutable(command, args, options) {
  const resolved = resolveExecutable(command);
  const needsCmdWrapper = process.platform === 'win32' && /\.(cmd|bat)$/i.test(resolved);
  if (needsCmdWrapper) {
    return spawnSync('cmd.exe', ['/c', resolved, ...args], options);
  }
  return spawnSync(resolved, args, options);
}

module.exports = { resolveExecutable, resolveWindowsExecutable, spawnExecutable };
