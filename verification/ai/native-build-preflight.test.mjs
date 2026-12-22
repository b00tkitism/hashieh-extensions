import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';

test('a native candidate build without official community input stops before SSH or upload', async context => {
  const directory = await mkdtemp(join(tmpdir(), 'ba-native-preflight-test-'));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const marker = join(directory, 'network-used');
  for (const command of ['ssh', 'scp']) {
    await writeFile(join(directory, command), '#!/bin/sh\nprintf attempted > "$BA_PREFLIGHT_NETWORK_MARKER"\nexit 90\n', { mode: 0o700 });
  }
  const environment = { ...process.env, PATH: `${directory}:${dirname(process.execPath)}:${process.env.PATH}`,
    BA_PREFLIGHT_NETWORK_MARKER: marker };
  delete environment.BA_NATIVE_COMMUNITY_KEY_FILE;
  delete environment.BA_NATIVE_COMMERCIAL_KEY_FILE;
  const result = spawnSync('bash', [resolve(import.meta.dirname, 'build-native.sh'),
    '/dev/shm/ba-ai/affine', 'root@192.168.186.149'], { env: environment, encoding: 'utf8', timeout: 10000 });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 1);
  assert(result.stderr.includes('community-key-input-missing'));
  await assert.rejects(readFile(marker), { code: 'ENOENT' });
});
