import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { stageNativeBuildInputs } from './native-build-inputs.mjs';

async function fixture(context) {
  const root = await mkdtemp(join(tmpdir(), 'ba-native-input-test-'));
  context.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'stage'), { mode: 0o700 });
  const path = join(root, 'input');
  await writeFile(path, 'public-material-fixture\n', { mode: 0o600 });
  return { root, path, stage: join(root, 'stage') };
}

test('missing community input fails before creating staged files', async context => {
  const { stage } = await fixture(context);
  await assert.rejects(stageNativeBuildInputs(stage, {}), /community-key-input-missing/);
  assert.deepEqual(await readdir(stage), []);
});

test('public inputs stage privately without returning their values', async context => {
  const { path, stage } = await fixture(context);
  const result = await stageNativeBuildInputs(stage, { BA_NATIVE_COMMUNITY_KEY_FILE: path, BA_NATIVE_COMMERCIAL_KEY_FILE: path });
  assert.deepEqual(result, { communityInputStaged: true, commercialInputStaged: true });
  for (const name of ['community-public-key', 'commercial-public-key']) {
    assert.equal(await readFile(join(stage, name), 'utf8'), 'public-material-fixture');
    assert.equal((await stat(join(stage, name))).mode & 0o777, 0o600);
  }
});

test('commercial material is optional and existing staged inputs cannot be overwritten', async context => {
  const { path, stage } = await fixture(context);
  assert.equal((await stageNativeBuildInputs(stage, { BA_NATIVE_COMMUNITY_KEY_FILE: path })).commercialInputStaged, false);
  await assert.rejects(stageNativeBuildInputs(stage, { BA_NATIVE_COMMUNITY_KEY_FILE: path }));
  assert.deepEqual(await readdir(stage), ['community-public-key']);
});

test('symlink, directory and publicly readable inputs are rejected', async context => {
  const { path, root, stage } = await fixture(context);
  const link = join(root, 'link');
  await symlink(path, link);
  for (const candidate of [link, root]) {
    await assert.rejects(stageNativeBuildInputs(stage, { BA_NATIVE_COMMUNITY_KEY_FILE: candidate }), /community-key-input-invalid/);
  }
  await chmod(path, 0o644);
  await assert.rejects(stageNativeBuildInputs(stage, { BA_NATIVE_COMMUNITY_KEY_FILE: path }), /community-key-input-invalid/);
  assert.deepEqual(await readdir(stage), []);
});

test('empty, oversized, invalid UTF-8 and NUL-containing files fail without exposing contents', async context => {
  const { path, stage } = await fixture(context);
  for (const contents of [' \n', 'x'.repeat(65537), Buffer.from([255]), 'private-marker\0']) {
    await writeFile(path, contents, { mode: 0o600 });
    await assert.rejects(stageNativeBuildInputs(stage, { BA_NATIVE_COMMUNITY_KEY_FILE: path }), error => {
      assert.equal(error.message, 'community-key-input-invalid');
      return true;
    });
  }
  assert.deepEqual(await readdir(stage), []);
});

test('all inputs are validated before staging either key', async context => {
  const { path, root, stage } = await fixture(context);
  await assert.rejects(stageNativeBuildInputs(stage, {
    BA_NATIVE_COMMUNITY_KEY_FILE: path, BA_NATIVE_COMMERCIAL_KEY_FILE: join(root, 'missing'),
  }), /commercial-key-input-invalid/);
  assert.deepEqual(await readdir(stage), []);
});

test('staging requires an owned private directory', async context => {
  const { path, stage } = await fixture(context);
  await chmod(stage, 0o755);
  await assert.rejects(stageNativeBuildInputs(stage, { BA_NATIVE_COMMUNITY_KEY_FILE: path }), /build-input-directory-invalid/);
});
