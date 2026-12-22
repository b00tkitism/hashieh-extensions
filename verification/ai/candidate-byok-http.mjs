import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, symlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { candidates, command, privateRoot, withNativeAIFixture } from './native-ai-fixture.mjs';
import { candidateGenerationProfile } from './candidate-generation-guard.mjs';
import { installPrivateFailureHandler } from './production-test-errors.mjs';
import { checkCandidateByokBrowser, openCandidateFrontend } from './candidate-byok-browser.mjs';
import { waitForCandidateServer } from './candidate-server-startup.mjs';
import { checkCandidateRouteAvailability } from './candidate-route-availability.mjs';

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
const liveChat = process.env.BA_CANDIDATE_LIVE_CHAT === '1';
const livePlugin = process.env.BA_CANDIDATE_LIVE_PLUGIN === '1';
assert(!(liveChat && livePlugin));
const liveGeneration = liveChat || livePlugin;
const routeCheck = process.env.BA_CANDIDATE_ROUTE_CHECK === '1';
const guarded = liveGeneration || routeCheck;
const budgetDenial = process.env.BA_CANDIDATE_PLUGIN_BUDGET_DENIAL === '1';
if (budgetDenial) {
  assert(routeCheck && !liveGeneration && process.env.BA_CANDIDATE_LIVE_PROBE !== '1');
  assert.equal(process.env.BA_CANDIDATE_PROFILE_SETUP, '1');
}
const { limits: candidateGenerationLimits, reservation: candidateGenerationReservation } = candidateGenerationProfile(livePlugin ? 'plugin' : 'chat');
if (livePlugin) assert.equal(process.env.BA_CANDIDATE_FLASHCARD, '1');
if (liveGeneration) {
  assert.equal(process.env.BA_CANDIDATE_LIVE_PROBE, '1');
  assert.equal(process.env.BA_CANDIDATE_PLUGIN_INSTALL, '1');
}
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
    if (guarded) config.copilot.generationLimits = candidateGenerationLimits;
    await writeFile(fixture.configPath, JSON.stringify(config), { mode: 0o600 });
    Object.assign(process.env, fixture.environment);
    delete process.env.AFFINE_COPILOT_BYOK_KEYRING;
    const handle = new native.ServerConfigHandle(fixture.configPath);
    if (guarded) assert.deepEqual(JSON.parse(handle.nodeOwnedJson()).copilot?.generationLimits, candidateGenerationLimits);
    const runtime = new native.BackendRuntime(handle);
    const storage = new native.StorageRuntime(handle);
    const database = new PrismaClient({ log: [], errorFormat: 'minimal' });
    let child;
    let client;
    let frontend;
    let childClosed;
    let diagnostics = '';
    let generationsAuthorized = false;
    let generationEntries = 0;
    let generationDenials = 0;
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
        frontend = await openCandidateFrontend(origin, { directory: fixture.directory, https: process.env.BA_CANDIDATE_HTTPS === '1' });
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
      const retain = chunk => { diagnostics = (diagnostics + chunk.toString()).slice(-262144); };
      child.stdout.on('data', retain);
      child.stderr.on('data', retain);
      childClosed = new Promise(resolve => child.once('close', resolve));
      child.on('message', message => {
        if (message?.phase === 'candidate-generation-budget') {
          if (Number.isInteger(message.entries)) generationEntries = Math.max(generationEntries, message.entries);
          if (Number.isInteger(message.denials)) generationDenials = Math.max(generationDenials, message.denials);
          report(message);
        }
      });
      await waitForCandidateServer(child, { report });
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
      if (routeCheck) {
        phase = 'plugin-route-availability';
        await checkCandidateRouteAvailability({ client, workspaceId: workspace.id, request, origin, report });
        assert.equal(await database.aiUsageEvent.count(), 0);
      }
      if (frontend) {
        phase = 'browser-byok';
        await checkCandidateByokBrowser({ origin: frontend.origin, browserArgs: frontend.browserArgs, user, password, workspaceId: workspace.id, report, captureDirectory: fixture.directory,
          authorizeGenerations: async () => {
            assert(liveGeneration && !generationsAuthorized);
            const budget = JSON.parse(command('python3', ['-c',
              'import json,runpy,sys; print(json.dumps(runpy.run_path(sys.argv[1])["reserve_request"](int(sys.argv[2]),int(sys.argv[3]))))',
              resolve(import.meta.dirname, 'deepseek-live.py'), String(candidateGenerationReservation.cents), String(candidateGenerationReservation.providerRounds)]));
            assert(budget.reservedCents <= 500);
            await new Promise((resolve, reject) => {
              const timeout = setTimeout(() => reject(new Error('Budget authorization timed out')), 5000);
              const acknowledge = message => {
                if (message?.phase !== 'candidate-generation-budget' || !message.authorized) return;
                clearTimeout(timeout);
                child.off('message', acknowledge);
                resolve();
              };
              child.on('message', acknowledge);
              child.send({ type: 'authorize-candidate-generations' });
            });
            generationsAuthorized = true;
            report({ phase: 'candidate-generation-reservation', ...candidateGenerationReservation, totalReservedCents: budget.reservedCents });
          },
        });
        if (liveGeneration) {
          const usage = await database.aiUsageEvent.findMany({ where: { userId: user.id }, select: { model: true, providerSource: true, promptTokens: true, completionTokens: true } });
          assert(usage.length > 0);
          assert(usage.every(event => event.model === 'deepseek-flash' && event.providerSource === 'byok_server'));
          report({ phase: 'browser-live-provider-usage', events: usage.length, inputTokens: usage.reduce((total, event) => total + event.promptTokens, 0), outputTokens: usage.reduce((total, event) => total + event.completionTokens, 0), actualDatabaseUsage: true });
        }
        if (budgetDenial) {
          assert.equal(generationEntries, 0);
          assert(generationDenials > 0);
          assert.equal(await database.aiUsageEvent.count(), 0);
          report({ phase: 'browser-plugin-budget-enforcement', entries: generationEntries, denials: generationDenials, usageRows: 0 });
        }
      }
      assert.equal(await database.entitlement.count(), 0);
      assert.equal(await database.userFeature.count(), 0);
      const afterBudget = await readFile(join(privateRoot, 'deepseek-budget.json'));
      const liveProbe = process.env.BA_CANDIDATE_LIVE_PROBE === '1';
      if (liveProbe) {
        assert.equal(JSON.parse(afterBudget).reservedCents - JSON.parse(beforeBudget).reservedCents, 10 + (generationsAuthorized ? candidateGenerationReservation.cents : 0));
        assert(JSON.parse(afterBudget).reservedCents <= 500);
      } else {
        assert.deepEqual(afterBudget, beforeBudget);
      }
      report({ phase: 'normal-http-qualification', completed: true, noAdminOrEntitlementGrants: true, budgetUnchanged: !liveProbe,
        liveAiAndPluginExecutionCompleted: liveChat, livePluginGenerationCompleted: livePlugin });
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
      if (child) await writeFile(join(fixture.directory, 'server-output.log'), diagnostics, { mode: 0o600, flag: 'wx' });
      await storage.stop();
      await runtime.stop();
      await database.$disconnect();
    }
  });
} catch (error) {
  report({ phase, failed: true, code: /^CANDIDATE_[A-Z_]+$/.test(error?.code ?? '') ? error.code : null,
    errorType: ['Error', 'AssertionError', 'TypeError'].includes(error?.name) ? error.name : 'Error', detailsSuppressed: true });
  process.exitCode = 1;
}
