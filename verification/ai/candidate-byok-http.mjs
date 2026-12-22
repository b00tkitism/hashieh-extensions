import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, symlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { candidates, privateRoot, withNativeAIFixture } from './native-ai-fixture.mjs';
import { installPrivateFailureHandler } from './production-test-errors.mjs';
import { checkCandidateByokBrowser, openCandidateFrontend } from './candidate-byok-browser.mjs';

installPrivateFailureHandler('candidate-byok-http');
process.umask(0o077);
assert.equal(process.env.BA_LIVE_AI_TESTS, '1');
const candidate = candidates.original;
const require = createRequire(join(candidate.root, 'package.json'));
const { PrismaClient } = require('@prisma/client');
const { hash } = require('@node-rs/argon2');
const { request } = require('playwright');
const native = require(candidate.binary);
const beforeBudget = await readFile(join(privateRoot, 'deepseek-budget.json'));
const report = values => console.log(JSON.stringify(values));

async function availablePort() {
  const reservation = createServer();
  await new Promise((resolve, reject) => {
    reservation.once('error', reject);
    reservation.listen(0, '127.0.0.1', resolve);
  });
  const port = reservation.address().port;
  await new Promise((resolve, reject) => reservation.close(error => error ? reject(error) : resolve()));
  return port;
}

function safeErrors(body) {
  return (body.errors ?? []).map(error => {
    const code = error.extensions?.code;
    const name = error.extensions?.name;
    return {
      code: typeof code === 'string' && /^[a-zA-Z0-9_]+$/.test(code) ? code : null,
      name: typeof name === 'string' && /^[a-zA-Z0-9_]+$/.test(name) ? name : null,
    };
  });
}

let phase = 'fixture';
try {
  await withNativeAIFixture({ normal: true, report }, async fixture => {
    const staticPath = join(fixture.directory, 'static');
    const mobilePath = join(candidate.root, 'packages/frontend/apps/mobile/dist');
    await mkdir(staticPath);
    for (const name of await readdir(mobilePath)) {
      assert.notEqual(name, 'mobile');
      await symlink(join(mobilePath, name), join(staticPath, name));
    }
    await symlink(mobilePath, join(staticPath, 'mobile'));
    const config = JSON.parse(await readFile(fixture.configPath, 'utf8'));
    const port = await availablePort();
    config.server = { listenAddr: '127.0.0.1', port, externalUrl: 'https://candidate-affine-qa.invalid' };
    await writeFile(fixture.configPath, JSON.stringify(config), { mode: 0o600 });
    Object.assign(process.env, fixture.environment);
    delete process.env.AFFINE_COPILOT_BYOK_KEYRING;
    const handle = new native.ServerConfigHandle(fixture.configPath);
    const runtime = new native.BackendRuntime(handle);
    const storage = new native.StorageRuntime(handle);
    const database = new PrismaClient({ log: [], errorFormat: 'minimal' });
    let child;
    let client;
    let frontend;
    let childClosed;
    const origin = `http://127.0.0.1:${port}`;
    try {
      phase = 'native-predeploy';
      await runtime.start();
      await storage.start();
      await runtime.runMigrations();
      await storage.runMigrations();
      await runtime.activateWorkspaceLifecycleV1();
      await storage.stop();
      await runtime.stop();
      phase = 'regular-owned-qa';
      const password = randomBytes(32).toString('base64url');
      const user = await database.user.create({ data: {
        name: 'Candidate AI QA', email: `candidate-ai-${randomUUID()}@example.invalid`,
        password: await hash(password), registered: true,
      } });
      const workspace = await database.workspace.create({ data: {
        name: 'Candidate AI QA', enableDocEmbedding: false,
        accessPolicy: { create: { visibility: 'private' } },
        members: { create: { userId: user.id, role: 'owner', state: 'active' } },
      } });
      assert.equal(await database.entitlement.count(), 0);
      assert.equal(await database.userFeature.count(), 0);
      if (process.env.BA_CANDIDATE_BROWSER === '1') {
        frontend = await openCandidateFrontend(origin);
        config.server.externalUrl = frontend.origin;
        await writeFile(fixture.configPath, JSON.stringify(config), { mode: 0o600 });
      }
      phase = 'normal-http-server';
      child = spawn(process.execPath, [
        '--import', join(candidate.root, 'tools/cli/register.js'),
        resolve(import.meta.dirname, 'candidate-server-worker.mjs'),
      ], {
        cwd: fixture.directory,
        env: {
          ...fixture.environment, NODE_ENV: 'production', AFFINE_ENV: 'production',
          SERVER_FLAVOR: 'allinone', AFFINE_SERVER_ROLE: 'allinone', HOME: fixture.directory,
          BA_CANDIDATE_ROOT: candidate.root, BA_CANDIDATE_CONFIG: fixture.configPath,
          BA_CANDIDATE_NATIVE_SHA256: candidate.digest,
        },
        stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
      });
      let diagnostics = '';
      const retain = chunk => { diagnostics = (diagnostics + chunk.toString()).slice(-262144); };
      const startupErrors = () => {
        let sanitized = diagnostics.replace(/\u001b\[[0-9;]*m/g, '');
        for (const secret of [fixture.databaseUrl, new URL(fixture.databaseUrl).password, password, config.crypto.privateKey]) {
          if (secret) sanitized = sanitized.replaceAll(secret, '[private]');
        }
        return sanitized.split('\n').filter(line => /ERROR|Error:|error:/.test(line)).slice(-4).map(line => line.slice(0, 400));
      };
      child.stdout.on('data', retain);
      child.stderr.on('data', retain);
      childClosed = new Promise(resolve => child.once('close', resolve));
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Candidate startup timed out')), 120000);
        const finish = error => {
          clearTimeout(timer);
          if (error) reject(error);
          else resolve();
        };
        child.once('error', () => finish(new Error('Candidate process could not start')));
        child.once('exit', code => {
          report({ phase: 'server-exit', code, startupErrors: startupErrors(), diagnosticCodes: [
            'ERR_MODULE_NOT_FOUND', 'MODULE_NOT_FOUND', 'P1001', 'EADDRINUSE',
            'UnknownDependenciesException', 'CannotDetermineOutputTypeError',
          ].filter(code => diagnostics.includes(code)), detailsSuppressed: true });
          finish(new Error('Candidate process exited'));
        });
        child.on('message', message => {
          if (message?.phase !== 'normal-server-start' && message?.phase !== 'worker-initialize') return;
          report(message);
          if (message.failed) finish(new Error('Candidate server initialization failed'));
          if (message.ready) finish();
        });
      });
      client = await request.newContext({ baseURL: origin, timeout: 15000 });
      phase = 'password-sign-in';
      const signedIn = await client.post('/api/auth/sign-in', {
        data: { email: user.email, password }, maxRedirects: 0,
      });
      const identity = await signedIn.json();
      report({ phase, status: signedIn.status(), accountMatches: identity.id === user.id });
      assert.equal(signedIn.status(), 200);
      assert.equal(identity.id, user.id);
      const session = await client.get('/api/auth/session', { maxRedirects: 0 });
      assert.equal((await session.json()).user?.id, user.id);
      phase = 'authenticated-byok-settings';
      const response = await client.post('/graphql', {
        maxRedirects: 0,
        data: {
          operationName: 'CandidateByokSettings',
          query: 'query CandidateByokSettings($id: String!) { currentUser { id } workspace(id: $id) { id byokSettings { entitled serverEntitled localEntitled policy { enabled allowedProviders customEndpointMode } profiles { profileId } } } }',
          variables: { id: workspace.id },
        },
      });
      const body = await response.json();
      report({ phase, status: response.status(), accountMatches: body.data?.currentUser?.id === user.id,
        settings: body.data?.workspace?.byokSettings ?? null, errors: safeErrors(body),
        normalPasswordAuthentication: true, authorizationOverrides: false, providerKeyRead: false,
        modelInvoked: false, productionChanged: false });
      assert.equal(response.status(), 200);
      assert.equal(body.errors, undefined);
      assert.equal(body.data.currentUser.id, user.id);
      assert.equal(body.data.workspace.id, workspace.id);
      if (frontend) {
        phase = 'browser-byok';
        await checkCandidateByokBrowser({ origin: frontend.origin, user, password, workspaceId: workspace.id, report });
      }
      assert.equal(await database.entitlement.count(), 0);
      assert.equal(await database.userFeature.count(), 0);
      assert.deepEqual(await readFile(join(privateRoot, 'deepseek-budget.json')), beforeBudget);
      report({ phase: 'normal-http-qualification', completed: true, noAdminOrEntitlementGrants: true, budgetUnchanged: true });
    } finally {
      if (client) await client.dispose();
      if (frontend) await frontend.close();
      if (child && child.exitCode === null && child.signalCode === null) {
        child.kill('SIGTERM');
        const stopped = await Promise.race([childClosed.then(() => true), delay(10000).then(() => false)]);
        if (!stopped) {
          child.kill('SIGKILL');
          await childClosed;
        }
      }
      await storage.stop();
      await runtime.stop();
      await database.$disconnect();
    }
  });
} catch (error) {
  report({ phase, failed: true, errorType: ['Error', 'AssertionError', 'TypeError'].includes(error?.name) ? error.name : 'Error', detailsSuppressed: true });
  process.exitCode = 1;
}
