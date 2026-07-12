'use strict';

function readStdinJson() {
  return new Promise((resolve) => {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => (data += chunk));
    process.stdin.on('end', () => {
      if (!data.trim()) return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch {
        resolve({});
      }
    });
    // Hooks always receive JSON on stdin; if nothing is piped (e.g. manual
    // testing), fall back to an empty object after a short tick.
    if (process.stdin.isTTY) resolve({});
  });
}

function emit(output) {
  process.stdout.write(JSON.stringify(output));
}

module.exports = { readStdinJson, emit };
