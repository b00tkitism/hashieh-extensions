import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { lstat, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

import { candidates, checkedStatus, command, definition, privateRoot, readCredential, reserveRequest, verifyBinary, withNativeAIFixture } from './native-ai-fixture.mjs';

const operation = process.argv.find(argument => argument.startsWith('--worker='))?.split('=')[1];
let phase = 'preflight';
const report = values => console.log(JSON.stringify({ phase, ...values }));

async function worker() {
  assert(['before', 'after'].includes(operation));
  assert.equal(process.env.BA_LIVE_AI_TESTS, '1');
  const directory = resolve(process.argv.at(-1));
  assert(directory.startsWith(privateRoot + '/native-'));
  const metadata = await lstat(directory);
  assert(metadata.isDirectory() && !metadata.isSymbolicLink());
  assert.equal(metadata.mode & 0o777, 0o700);
  assert.equal(metadata.uid, process.getuid());
  const ownership = JSON.parse(await readFile(join(directory, 'ownership.json'), 'utf8'));
  assert.equal(ownership.project, 'betteraffine-native-ai-qa');
  assert.equal(ownership.normal, true);
  assert.equal(process.env.SERVER_FLAVOR, 'front');
  const candidate = candidates[operation === 'before' ? 'original' : 'upgraded'];
  await verifyBinary(candidate);
  const require = createRequire(join(candidate.root, 'package.json'));
  const native = require(candidate.binary);
  const { PrismaClient } = require('@prisma/client');
  const database = new PrismaClient({ log: [], errorFormat: 'minimal' });
  const runtime = new native.BackendRuntime(new native.ServerConfigHandle(join(directory, 'config.json')));
  const statePath = join(directory, 'persisted-state.json');
  try {
    phase = `${operation}:native-start`;
    await runtime.start();
    await runtime.runMigrations();
    const health = await runtime.health();
    const embedding = await runtime.embeddingHealth();
    assert(health.started && health.databaseConnected);
    assert.equal(embedding.enabled, true);
    assert.equal(embedding.workerRunning, false);
    report({ passed: true, normalRuntime: true, actualNativeBinary: true, pid: process.pid });
    let state;
    if (operation === 'before') {
      phase = 'create-owned-workspace';
      await runtime.activateWorkspaceLifecycleV1();
      const user = await database.user.create({ data: { name: 'Native upgrade QA', email: `native-upgrade-${randomUUID()}@example.invalid` } });
      const workspace = await database.workspace.create({ data: {
        name: 'Native upgrade QA', enableDocEmbedding: false,
        accessPolicy: { create: { visibility: 'private' } },
        members: { create: { userId: user.id, role: 'owner', state: 'active' } },
      } });
      const credential = await readCredential();
      const profiles = [];
      for (const dialect of ['chat_completions', 'responses']) {
        phase = `create-profile:${dialect}`;
        const profile = await runtime.createByokProfile({
          workspaceId: workspace.id, provider: 'openai', name: `DeepSeek QA ${dialect}`,
          credential, definition: definition(dialect), enabled: true, actorUserId: user.id,
        });
        assert(!JSON.stringify(profile).includes(credential));
        profiles.push({ dialect, profileId: profile.profileId });
      }
      state = { workspaceId: workspace.id, userId: user.id, profiles, beforePid: process.pid };
    } else {
      state = JSON.parse(await readFile(statePath, 'utf8'));
      assert.notEqual(process.pid, state.beforePid);
      phase = 'verify-persisted-profile-state';
      const profiles = await runtime.listByokProfiles(state.workspaceId);
      assert.deepEqual(profiles, state.publicProfiles);
      const rows = await database.aiWorkspaceByokConfig.findMany({ where: { workspaceId: state.workspaceId }, orderBy: { sortOrder: 'asc' } });
      assert.deepEqual(rows.map(row => ({ id: row.id, credentialGeneration: row.credentialGeneration, ciphertextSha256: createHash('sha256').update(row.encryptedApiKey).digest('hex') })), state.storedProfiles);
      report({ passed: true, separateProcess: true, profilesAndValidationPreserved: true, storedCredentialBytesUnchanged: true, suppliedProviderKeyAgain: false });
    }
    for (const profile of state.profiles) {
      for (const check of operation === 'before' ? ['chat'] : ['chat', 'tool_calling', 'structured']) {
        phase = `${operation}:${profile.dialect}:${check}`;
        const budget = reserveRequest();
        const result = await runtime.probeByokProfile({ workspaceId: state.workspaceId, profileId: profile.profileId, checks: [{ modelId: 'deepseek-flash', operation: check }] });
        const status = checkedStatus(result);
        report({ ...status, liveProvider: true, storedCredential: true, maxOutputTokens: 1024, reservedUpperBoundUSD: budget.reservedCents / 100 });
        assert(status.passed, 'Stored-profile probe failed');
      }
    }
    if (operation === 'before') {
      state.publicProfiles = await runtime.listByokProfiles(state.workspaceId);
      const rows = await database.aiWorkspaceByokConfig.findMany({ where: { workspaceId: state.workspaceId }, orderBy: { sortOrder: 'asc' } });
      state.storedProfiles = rows.map(row => ({ id: row.id, credentialGeneration: row.credentialGeneration, ciphertextSha256: createHash('sha256').update(row.encryptedApiKey).digest('hex') }));
      await writeFile(statePath, JSON.stringify(state), { mode: 0o600 });
    }
  } finally {
    await runtime.stop();
    await database.$disconnect();
  }
}

try {
  if (operation) {
    await worker();
  } else {
    await verifyBinary(candidates.upgraded);
    await withNativeAIFixture({ normal: true, report }, async fixture => {
      const runWorker = stage => {
        let output;
        let failure;
        try {
          output = command(process.execPath, [import.meta.filename, `--worker=${stage}`, fixture.directory], { env: fixture.environment, timeout: 240000 });
        } catch (error) {
          output = typeof error.stdout === 'string' ? error.stdout : '';
          failure = error;
        }
        for (const line of output.split('\n')) {
          if (!line.trim()) continue;
          const entry = JSON.parse(line);
          assert(entry && typeof entry.phase === 'string');
          console.log(JSON.stringify(entry));
        }
        if (failure) throw failure;
      };
      phase = 'original-process';
      runWorker('before');
      phase = 'in-place-upgrade';
      assert.equal(fixture.migrate(candidates.upgraded), 1);
      phase = 'upgraded-process';
      runWorker('after');
      phase = 'complete';
      report({ passed: true, actualInPlaceDatabaseUpgrade: true, originalProcessExitedBeforeUpgrade: true, storedProviderKeyRecovered: true, signedInApplicationQualified: false, productionChanged: false });
    });
  }
} catch (error) {
  const code = typeof error?.code === 'string' && /^[A-Z_\d]+$/.test(error.code) ? error.code : 'PROBE_FAILURE';
  report({ passed: false, code, detailsSuppressed: true });
  process.exitCode = 1;
}
