import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = fileURLToPath(new URL('..', import.meta.url));
const bash = process.env.BASH || process.env.PATH.split(delimiter)
  .map(dir => join(dir, process.platform === 'win32' ? 'bash.exe' : 'bash'))
  .find(existsSync);

function runStart(graphifyAvailable) {
  assert.ok(bash, 'Bash is required to test the startup script');
  const bin = mkdtempSync(join(tmpdir(), 'flight-start-test-'));
  try {
    const npx = join(bin, 'npx');
    writeFileSync(npx, '#!/bin/bash\nprintf "vite-arg: <%s>\\n" "$@"\n');
    chmodSync(npx, 0o755);

    const setup = `
      dirname() { printf '.\\n'; }
      nvm() { :; }
      node() { printf 'v24.0.0\\n'; }
      sed() { printf '24\\n'; }
      ${graphifyAvailable ? 'graphify() { :; }' : ''}
      source ./start.sh --host 127.0.0.1
    `;
    const result = spawnSync(bash, ['-c', setup], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, PATH: bin, NVM_DIR: join(bin, 'no-nvm') },
    });
    if (result.error) throw result.error;
    return result;
  } finally {
    rmSync(bin, { recursive: true, force: true });
  }
}

test('missing Graphify stops startup with installation guidance', () => {
  const result = runStart(false);
  assert.notEqual(result.status, 0);
  assert.match(result.stdout + result.stderr, /graphify/i);
  assert.match(result.stdout + result.stderr, /telep/i);
  assert.doesNotMatch(result.stdout, /vite-arg:/);
});

test('available Graphify preserves startup and arguments', () => {
  const result = runStart(true);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /vite-arg: <vite>/);
  assert.match(result.stdout, /vite-arg: <--host>/);
  assert.match(result.stdout, /vite-arg: <127\.0\.0\.1>/);
});
