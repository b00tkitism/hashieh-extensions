import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, generateKeyPairSync, randomBytes } from 'node:crypto';
import { chmod, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

export const privateRoot = '/home/null/.local/state/betteraffine/ai-tests';
export const candidates = {
  original: {
    root: '/dev/shm/ba-ai/affine',
    binary: '/tmp/opencode/ba-ai-runtime-v1/server-native-ai-limits-20261222.node',
    digest: 'a343ec46d7d014af280decf4cdb8c0c5393bcbdb2f173a14df1ea31ffa1e851c',
  },
  upgraded: {
    root: '/dev/shm/ba-ai-upgrade.VGeBCx70/latest-source',
    binary: '/tmp/opencode/ba-ai-runtime-v1/server-native-ai-upstream-limits-20261222.node',
    digest: 'd1ef448c83910ae3598b1486eb59116aa1e0c88596b6b32501a66f13c985a4f1',
  },
};
const databaseImage = 'sha256:e6d8e5e37ceb25639628e11ca011b90ff6f2b7beb9c2698b2575f3b0038a4c30';
const redisImage = 'sha256:7f7d30b7fdd09467bac58198a1f166dd69789d348d4fe859cccb20e0cf287fbe';
const project = 'betteraffine-native-ai-qa';

export function command(program, args, options = {}) {
  return execFileSync(program, args, {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 180000,
    maxBuffer: 8 * 1024 * 1024, ...options,
  }).trim();
}

export function reserveRequest() {
  const state = JSON.parse(command('python3', [
    '-c',
    'import json, runpy, sys; print(json.dumps(runpy.run_path(sys.argv[1])["reserve_request"]()))',
    resolve(import.meta.dirname, 'deepseek-live.py'),
  ]));
  assert(state.reservedCents <= 500);
  return state;
}

export async function verifyBinary(candidate) {
  assert.equal(createHash('sha256').update(await readFile(candidate.binary)).digest('hex'), candidate.digest);
}

export async function readCredential() {
  const path = join(privateRoot, 'deepseek.key');
  const metadata = await stat(path);
  assert.equal(metadata.mode & 0o777, 0o600);
  assert.equal(metadata.uid, process.getuid());
  const credential = (await readFile(path, 'utf8')).trim();
  assert(credential.startsWith('sk-') && credential.length < 200);
  return credential;
}

export function definition(dialect) {
  assert(['chat_completions', 'responses'].includes(dialect));
  return {
    endpoint: { kind: 'openai_compatible', url: 'https://api.deepseek.com', dialect },
    models: [{
      modelId: 'deepseek-flash', enabled: true,
      capabilities: [
        { input: ['text'], output: ['text'], features: ['tool_calling'], attachmentKinds: [], attachmentSources: [] },
        { input: ['text'], output: ['structured'], features: [], attachmentKinds: [], attachmentSources: [] },
      ],
    }],
  };
}

export function checkedStatus(result) {
  const status = result.models[0]?.checks[0]?.status;
  assert(status && ['verified', 'failed', 'not_tested'].includes(status.kind));
  const errorKind = status.errorKind ?? null;
  assert(errorKind === null || /^[a-z_]+$/.test(errorKind));
  return { passed: status.kind === 'verified', kind: status.kind, errorKind };
}

export async function withNativeAIFixture({ candidate = candidates.original, normal = false, report }, run) {
  assert.equal(process.env.BA_LIVE_AI_TESTS, '1');
  await verifyBinary(candidate);
  assert.equal(command('docker', ['image', 'inspect', '--format', '{{.Id}}', databaseImage]), databaseImage);
  if (normal) assert.equal(command('docker', ['image', 'inspect', '--format', '{{.Id}}', redisImage]), redisImage);
  await mkdir(privateRoot, { recursive: true, mode: 0o700 });
  assert.equal((await stat(privateRoot)).mode & 0o777, 0o700);
  const directory = await mkdtemp(join(privateRoot, 'native-'));
  await chmod(directory, 0o700);
  const suffix = directory.split('/').at(-1).slice(7).toLowerCase();
  const database = `betteraffine-ai-native-${suffix}`;
  const containers = [];
  let fixtureStage = 'database-start';
  const configPath = join(directory, 'config.json');
  const environmentFile = join(directory, 'database.env');
  const password = randomBytes(24).toString('hex');
  const start = (name, image, port, args) => {
    containers.push(name);
    command('docker', ['run', '--detach', '--name', name,
      '--label', `project=${project}`, '--label', `stage=${directory}`,
      '--publish', `127.0.0.1::${port}`, ...args, image]);
  };
  const binding = (name, port) => {
    const address = command('docker', ['port', name, `${port}/tcp`]);
    assert.match(address, /^127\.0\.0\.1:\d+$/);
    return address;
  };
  try {
    await writeFile(environmentFile, `POSTGRES_USER=affine_qa\nPOSTGRES_DB=affine_qa\nPOSTGRES_PASSWORD=${password}\n`, { mode: 0o600 });
    await writeFile(join(directory, 'ownership.json'), JSON.stringify({ project, database, candidate, normal }) + '\n', { mode: 0o600 });
    start(database, databaseImage, 5432, ['--env-file', environmentFile, '--memory', '512m', '--cpus', '2', '--shm-size', '128m', '--tmpfs', '/var/lib/postgresql/data:rw,size=512m']);
    let ready = false;
    for (let attempt = 0; attempt < 30; attempt += 1) {
      try {
        command('docker', ['exec', database, 'pg_isready', '-U', 'affine_qa', '-d', 'affine_qa'], { timeout: 3000 });
        ready = true;
        break;
      } catch { await delay(500); }
    }
    assert(ready, 'Owned database did not start');
    let redis;
    if (normal) {
      fixtureStage = 'redis-start';
      const name = `betteraffine-ai-redis-${suffix}`;
      start(name, redisImage, 6379, ['--memory', '128m', '--cpus', '1', '--tmpfs', '/data:rw,size=64m']);
      const address = binding(name, 6379);
      redis = { host: '127.0.0.1', port: Number(address.split(':')[1]) };
      let redisReady = false;
      for (let attempt = 0; attempt < 30; attempt += 1) {
        try {
          redisReady = command('docker', ['exec', name, 'redis-cli', 'ping']) === 'PONG';
          if (redisReady) break;
        } catch {}
        await delay(500);
      }
      assert(redisReady, 'Owned Redis did not start');
    }
    const databaseUrl = `postgresql://affine_qa:${password}@${binding(database, 5432)}/affine_qa`;
    const environment = { ...process.env, DATABASE_URL: databaseUrl, SERVER_FLAVOR: normal ? 'front' : 'script', AFFINE_SERVER_ROLE: 'frontend', NODE_ENV: 'test', RUST_LOG: 'off' };
    delete environment.AFFINE_COPILOT_BYOK_KEYRING;
    const migrate = target => {
      fixtureStage = 'database-migrations';
      const output = command(join(target.root, 'node_modules/.bin/prisma'), ['migrate', 'deploy', '--schema', 'packages/backend/server/schema.prisma'], { cwd: target.root, env: environment });
      const appliedMigrations = (output.match(/Applying migration/g) ?? []).length;
      report({ phase: 'database-migrations', passed: true, appliedMigrations, isolatedDatabase: true });
      return appliedMigrations;
    };
    migrate(candidate);
    fixtureStage = 'write-runtime-config';
    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const storage = bucket => ({ provider: 'fs', bucket, config: { path: join(directory, 'storage') } });
    await writeFile(configPath, JSON.stringify({
      deployment: { type: 'selfhosted' }, db: { datasourceUrl: databaseUrl },
      crypto: { privateKey: privateKey.export({ format: 'pem', type: 'pkcs8' }).toString() },
      indexer: { enabled: false }, ...(redis ? { redis } : {}),
      storages: { 'blob.storage': storage('blobs'), 'avatar.storage': storage('avatars') },
      copilot: { enabled: true, storage: storage('copilot'), byok: { enabled: true, allowedProviders: ['openai'], allowCustomEndpoint: true, allowPrivateEndpoint: false } },
    }), { mode: 0o600 });
    fixtureStage = 'test-callback';
    return await run({ directory, configPath, databaseUrl, environment, migrate });
  } catch (error) {
    const output = `${error?.stdout ?? ''}\n${error?.stderr ?? ''}`;
    report({ phase: fixtureStage, passed: false,
      childExitStatus: typeof error?.status === 'number' ? error.status : null,
      diagnosticCodes: ['P1001', 'P3009', 'P3018', 'Connection refused', 'ETIMEDOUT'].filter(code => output.includes(code)),
      detailsSuppressed: true });
    throw error;
  } finally {
    for (const container of containers.reverse()) {
      try {
        if (!command('docker', ['ps', '-aq', '--filter', `name=^/${container}$`])) continue;
        assert.equal(command('docker', ['inspect', '--format', '{{index .Config.Labels "project"}}', container]), project);
        assert.equal(command('docker', ['inspect', '--format', '{{index .Config.Labels "stage"}}', container]), directory);
        command('docker', ['rm', '--force', container]);
        report({ phase: 'cleanup', ownedContainerRemoved: true });
      } catch {
        report({ phase: 'cleanup', ownedContainerCleanupFailed: true, container });
        process.exitCode = 1;
      }
    }
    await rm(environmentFile, { force: true });
    await rm(configPath, { force: true });
  }
}
