import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const driver = join(__dirname, '..', 'fixtures', 'tui-pty.py');
const isUnix = process.platform === 'linux' || process.platform === 'darwin';

describe('TUI sidebar e2e', { skip: !isUnix }, () => {
  it('boots the fixture stack and drives the sidebar, logs, and keys', { timeout: 180_000 }, () => {
    const r = spawnSync('python3', [driver], {
      cwd: join(__dirname, '..', '..'),
      encoding: 'utf8',
      timeout: 170_000,
      env: { ...process.env, NODE_NO_WARNINGS: '1', PYTHONUNBUFFERED: '1' },
    });
    assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
    assert.match(r.stdout, /tui sidebar e2e ok/);
  });
});
