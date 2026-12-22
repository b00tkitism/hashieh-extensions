import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.env.BA_CANDIDATE_ROOT;
const configPath = process.env.BA_CANDIDATE_CONFIG;
const expectedBinary = process.env.BA_CANDIDATE_NATIVE_SHA256;
let phase = 'worker-initialize';

try {
  assert.equal(process.env.BA_LIVE_AI_TESTS, '1');
  assert.equal(root, '/dev/shm/ba-ai/affine');
  assert(configPath?.startsWith('/home/null/.local/state/betteraffine/ai-tests/native-'));
  assert.equal(process.env.NODE_ENV, 'production');
  assert.equal(process.env.SERVER_FLAVOR, 'allinone');
  const require = createRequire(join(root, 'package.json'));
  require('reflect-metadata');
  const binary = join(root, 'packages/backend/native/server-native.x64.node');
  assert.equal(createHash('sha256').update(await readFile(binary)).digest('hex'), expectedBinary);
  const serverRoot = join(root, 'packages/backend/server/src');
  const { Env } = await import(pathToFileURL(join(serverRoot, 'env.ts')).href);
  globalThis.env = new Env(configPath);
  globalThis.env.projectRoot = dirname(configPath);
  assert.equal(globalThis.env.selfhosted, true);
  await import(pathToFileURL(join(serverRoot, 'prelude.ts')).href);
  phase = 'normal-server-start';
  process.send?.({ phase, pending: true });
  const { run } = await import(pathToFileURL(join(serverRoot, 'server.ts')).href);
  await run();
  process.send?.({ phase, ready: true, normalServerEntry: true });
} catch (error) {
  const code = typeof error?.code === 'string' && /^[A-Z_\d]+$/.test(error.code)
    ? error.code : 'SERVER_START_FAILED';
  const missingPackage = typeof error?.message === 'string'
    ? error.message.match(/Cannot find package '([@a-zA-Z0-9_./-]+)'/)?.[1]
    : undefined;
  process.send?.({ phase, failed: true, code, missingPackage });
  process.exitCode = 1;
}
