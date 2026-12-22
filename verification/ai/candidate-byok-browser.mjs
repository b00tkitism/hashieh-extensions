import assert from 'node:assert/strict';
import { createReadStream } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

import { definition, readCredential, reserveRequest } from './native-ai-fixture.mjs';
import { createCandidateTls } from './candidate-https.mjs';
import { checkCandidateChatRoundTrip } from './candidate-chat-roundtrip.mjs';
import { checkCandidateFlashcards } from './candidate-flashcards.mjs';
import { summarizeBrowserFailure } from './production-test-errors.mjs';

const root = '/dev/shm/ba-ai/affine';
const require = createRequire(join(root, 'package.json'));
const serveStatic = require('serve-static');
const httpProxy = require('http-proxy');
const { chromium } = require('playwright');

export async function openCandidateFrontend(backend, { directory, https = false } = {}) {
  const target = new URL(backend);
  assert.equal(target.hostname, '127.0.0.1');
  assert.equal(target.protocol, 'http:');
  const dist = join(root, 'packages/frontend/apps/web/dist');
  const assets = serveStatic(dist, { index: false });
  const catalogRoot = '/dev/shm/ba-ai/extensions/catalog';
  const catalog = serveStatic(catalogRoot, { index: false, fallthrough: false });
  if (https) {
    const entries = JSON.parse(await readFile(join(catalogRoot, 'index.json'), 'utf8'));
    assert(entries.some(entry => entry.id === 'ir.abnoos.block-index'));
    for (const entry of entries) {
      assert.match(entry.id, /^[a-z0-9.-]+$/);
      for (const [file, digest] of Object.entries(entry.files)) {
        assert(!file.startsWith('/') && !file.split('/').includes('..'));
        assert.equal(createHash('sha256').update(await readFile(join(catalogRoot, entry.id, file))).digest('hex'), digest);
      }
    }
  }
  const tls = https ? await createCandidateTls(directory) : undefined;
  const proxy = httpProxy.createProxyServer({ target: backend, ws: true, xfwd: true });
  const sockets = new Set();
  proxy.on('error', (_error, _request, response) => {
    if (response && typeof response.writeHead === 'function') {
      if (!response.headersSent) response.writeHead(502);
      response.end();
    } else response?.destroy();
  });
  const handler = (request, response) => {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    if (https && pathname.startsWith('/qa-plugins/')) {
      request.url = request.url.slice('/qa-plugins'.length);
      catalog(request, response, () => response.writeHead(404).end());
      return;
    }
    if (pathname === '/graphql' || pathname.startsWith('/api/') || pathname.startsWith('/socket.io')) {
      proxy.web(request, response);
      return;
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405).end();
      return;
    }
    assets(request, response, () => {
      response.setHeader('content-type', 'text/html; charset=utf-8');
      const stream = createReadStream(join(dist, 'index.html'));
      stream.on('error', () => response.destroy());
      stream.pipe(response);
    });
  };
  const server = tls ? createHttpsServer({ cert: tls.cert, key: tls.key }, handler) : createServer(handler);
  server.on('connection', socket => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
  });
  server.on('upgrade', (request, socket, head) => proxy.ws(request, socket, head));
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
  } catch (error) {
    proxy.close();
    await tls?.close();
    throw error;
  }
  return {
    origin: `${https ? 'https' : 'http'}://localhost:${server.address().port}`,
    browserArgs: tls?.browserArgs ?? [],
    async close() {
      proxy.close();
      for (const socket of sockets) socket.destroy();
      await new Promise(resolve => server.close(resolve));
      await tls?.close();
    },
  };
}

export async function checkCandidateByokBrowser({ origin, browserArgs = [], user, password, workspaceId, report, authorizeGenerations, captureDirectory }) {
  assert.equal(new URL(origin).hostname, 'localhost');
  const output = resolve(process.env.BA_AI_OUTPUT_DIR);
  await mkdir(output, { recursive: false });
  const liveProbe = process.env.BA_CANDIDATE_LIVE_PROBE === '1';
  assert(!(liveProbe && process.env.BA_CANDIDATE_CREDENTIAL_CHECK === '1'));
  const browser = await chromium.launch({ args: browserArgs });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  page.setDefaultTimeout(45000);
  let phase = 'browser-initialize';
  let credential;
  let activeWorkspaceId = workspaceId;
  const errors = [];
  page.on('pageerror', () => errors.push('PageError'));
  try {
    const syncPaused = page.getByRole('dialog').filter({ hasText: 'Workspace sync paused' });
    let quotaWarnings = 0;
    await page.addLocatorHandler(syncPaused, async () => {
      quotaWarnings += 1;
      if (quotaWarnings === 1) {
        await page.screenshot({ path: join(output, 'chromium-workspace-sync-paused.png'), animations: 'disabled' });
      }
      await syncPaused.getByRole('button', { name: 'Cancel', exact: true }).click();
      await syncPaused.waitFor({ state: 'hidden' });
      report({ phase: 'browser-sync-quota-warning', observed: true, count: quotaWarnings,
        dismissedThroughCancel: true, quotaOverrides: false });
    }, { times: 8 });
    await page.addInitScript(() => {
      localStorage.setItem('app_config', '{"onBoarding":false}');
    });
    await context.route(/^https?:/, route => {
      if (new URL(route.request().url()).origin === origin) return route.continue();
      return route.abort();
    });
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const expectedRevision = process.env.BA_CANDIDATE_CLIENT_REVISION ?? 'aiwork044';
    assert.match(expectedRevision, /^aiwork\d{3}$/);
    assert.equal(await page.locator('#app').getAttribute('data-version'), expectedRevision);
    phase = 'browser-open-sign-in';
    await page.getByTestId('sidebar-user-avatar').click();
    phase = 'browser-enter-email';
    await page.getByPlaceholder('Enter your email address').fill(user.email);
    await page.getByTestId('continue-login-button').click();
    phase = 'browser-enter-password';
    await page.getByTestId('password-input').fill(password);
    const signedIn = page.waitForResponse(response => new URL(response.url()).pathname === '/api/auth/sign-in')
      .then(response => response.status());
    await page.getByTestId('sign-in-button').click();
    phase = 'browser-password-sign-in';
    assert.equal(await signedIn, 200);
    await page.getByTestId('sign-in-button').waitFor({ state: 'detached' });
    report({ phase, passed: true, actualUserInputAndServerResponse: true });
    phase = 'browser-create-workspace';
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await page.getByTestId('app-sidebar').getByTestId('workspace-name').click();
      try {
        await page.getByTestId('new-workspace').click({ timeout: 10000 });
        break;
      } catch (error) {
        if (error?.name !== 'TimeoutError' || attempt === 2 || await page.getByTestId('new-workspace').isVisible()) throw error;
        report({ phase, retry: attempt + 1, workspaceMenuClosedBeforeClick: true });
      }
    }
    await page.getByTestId('create-workspace-input').fill('Browser BYOK QA');
    await page.getByTestId('server-selector-trigger').click();
    await page.getByTestId('server-selector-list').getByTestId('affine-cloud').click();
    const creation = page.waitForResponse(response =>
      new URL(response.url()).pathname === '/graphql' &&
      response.request().postData()?.includes('mutation createWorkspace')
    );
    await page.getByTestId('create-workspace-create-button').click();
    const created = await (await creation).json();
    assert.equal(created.errors, undefined);
    activeWorkspaceId = created.data.createWorkspace.id;
    assert.equal(typeof activeWorkspaceId, 'string');
    await page.getByTestId('create-workspace-create-button').waitFor({ state: 'detached' });
    report({ phase, passed: true, actualClientInitializedWorkspace: true });
    await syncPaused.or(page.getByTestId('slider-bar-workspace-setting-button')).filter({ visible: true }).first().waitFor();
    phase = 'browser-workspace-settings';
    await page.getByTestId('slider-bar-workspace-setting-button').click();
    await page.getByTestId('workspace-setting:integrations').click();
    await page.getByText('AI BYOK (Beta)', { exact: true }).filter({ visible: true }).first().click();
    const locked = page.getByTestId('workspace-byok-locked');
    const keys = page.getByTestId('workspace-byok-keys');
    await locked.or(keys).filter({ visible: true }).first().waitFor();
    const observed = await page.evaluate(async ({ expectedUserId, workspaceId }) => {
      const sessionResponse = await fetch('/api/auth/session');
      const session = await sessionResponse.json();
      const graphql = await fetch('/graphql', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          query: 'query BrowserByokSettings($id: String!) { workspace(id: $id) { quota { memberCount memberLimit storageQuota } byokSettings { entitled serverEntitled localEntitled policy { enabled customEndpointMode } } } }',
          variables: { id: workspaceId },
        }),
      });
      const body = await graphql.json();
      const capabilitiesResponse = await fetch('/api/copilot/plugins/capabilities');
      const capabilities = await capabilitiesResponse.json();
      return {
        accountMatches: session.user?.id === expectedUserId,
        settings: body.data?.workspace?.byokSettings ?? null,
        quota: body.data?.workspace?.quota ?? null,
        settingsQuerySucceeded: !body.errors,
        pluginCapabilitiesStatus: capabilitiesResponse.status,
        pluginGeneration: capabilities.generation ?? null,
      };
    }, { expectedUserId: user.id, workspaceId: activeWorkspaceId });
    assert(observed.accountMatches && observed.settingsQuerySucceeded);
    await page.screenshot({ path: join(output, 'chromium-byok-settings.png'), animations: 'disabled' });
    if (liveProbe) {
      phase = 'browser-live-provider-setup';
      assert.equal(observed.settings.entitled, true);
      assert.equal(observed.settings.serverEntitled, true);
      assert.equal(await locked.isVisible(), false);
      assert.equal(quotaWarnings, 0);
      credential = await readCredential();
      await page.getByRole('button', { name: 'Add key', exact: true }).click();
      const connect = page.getByRole('dialog').filter({ hasText: 'Connect AI provider' });
      await connect.getByLabel('API key', { exact: true }).fill(credential);
      await connect.getByText('Use a custom API-compatible endpoint', { exact: true }).click();
      assert.equal(await connect.getByRole('checkbox', { name: 'Use a custom API-compatible endpoint', exact: true }).isChecked(), true);
      await connect.getByPlaceholder('https://api.example.com/v1').fill('https://api.deepseek.com');
      await connect.locator('select').filter({ has: page.locator('option[value="chat_completions"]') }).selectOption('chat_completions');
      await connect.getByRole('button', { name: 'Add model', exact: true }).click();
      const model = page.getByRole('dialog').filter({ hasText: 'Add custom model' });
      await model.getByLabel('Model ID', { exact: true }).fill('deepseek-flash');
      await model.getByText('Actions', { exact: true }).click();
      assert.equal(await model.locator('input[name="byok-model-use-actions"]').isChecked(), true);
      await model.getByRole('button', { name: 'Add model', exact: true }).click();
      phase = 'browser-live-provider-probe';
      reserveRequest();
      const budget = reserveRequest();
      report({ phase, maximumOutputTokensPerCheck: 1024, checksReserved: 2, reservedCents: budget.reservedCents });
      const probeResponse = page.waitForResponse(response =>
        new URL(response.url()).pathname === '/graphql' &&
        response.request().postData()?.includes('mutation probeWorkspaceByokDraft'),
      { timeout: 60000 });
      await connect.getByRole('button', { name: 'Test connection', exact: true }).click();
      const probe = await (await probeResponse).json();
      const result = probe.data?.probeWorkspaceByokDraft;
      report({ phase, connection: result?.connection?.kind ?? null, errors: !!probe.errors,
        checks: result?.models?.flatMap(model => model.checks.map(check => ({
          operation: check.operation, status: check.status.kind, errorKind: check.status.errorKind ?? null,
        }))) ?? [], actualBrowserUi: true, actualProvider: true });
      assert.equal(probe.errors, undefined);
      assert.equal(result.connection.kind, 'verified');
      assert(result.models[0].checks.every(check => check.status.kind === 'verified'));
      phase = 'browser-live-provider-save';
      const savedResponse = page.waitForResponse(response =>
        new URL(response.url()).pathname === '/graphql' &&
        response.request().postData()?.includes('mutation createWorkspaceByokProfile'));
      await connect.getByRole('button', { name: 'Connect', exact: true }).click();
      const saved = await (await savedResponse).json();
      assert.equal(saved.errors, undefined);
      assert.equal(typeof saved.data?.createWorkspaceByokProfile?.profileId, 'string');
      await connect.waitFor({ state: 'hidden' });
      await page.screenshot({ path: join(output, 'chromium-byok-connected.png'), animations: 'disabled', mask: [page.locator('input[type="password"]')] });
      report({ phase, saved: true, normalEncryptedProfile: true, actualBrowserUi: true });
    } else if (process.env.BA_CANDIDATE_PROFILE_SETUP === '1') {
      phase = 'browser-provider-profile-api-setup';
      assert.equal(observed.settings.entitled, true);
      credential = await readCredential();
      const creation = await page.evaluate(async input => {
        const csrf = document.cookie.split('; ').find(cookie => cookie.startsWith('affine_csrf_token='))?.slice('affine_csrf_token='.length);
        const response = await fetch('/graphql', {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...(csrf ? { 'x-affine-csrf-token': csrf } : {}) },
          body: JSON.stringify({
            operationName: 'createWorkspaceByokProfile',
            query: 'mutation createWorkspaceByokProfile($input: CreateWorkspaceByokProfileInput!) { createWorkspaceByokProfile(input: $input) { profileId } }',
            variables: { input },
          }),
        });
        const body = await response.json();
        return { status: response.status, created: !!body.data?.createWorkspaceByokProfile?.profileId, errors: body.errors?.length ?? 0 };
      }, { workspaceId: activeWorkspaceId, provider: 'openai', name: 'DeepSeek route QA',
        description: null, credential, definition: definition('chat_completions'), enabled: true });
      assert.deepEqual(creation, { status: 200, created: true, errors: 0 });
      report({ phase, ...creation, authenticatedBrowserApi: true, connectionProbed: false, providerInvoked: false });
    } else if (process.env.BA_CANDIDATE_CREDENTIAL_CHECK === '1') {
      phase = 'browser-provider-profile-creation';
      assert.equal(observed.settings.entitled, false);
      credential = await readCredential();
      const creation = await page.evaluate(async input => {
        const csrf = document.cookie.split('; ').find(cookie => cookie.startsWith('affine_csrf_token='))?.slice('affine_csrf_token='.length);
        const response = await fetch('/graphql', {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...(csrf ? { 'x-affine-csrf-token': csrf } : {}) },
          body: JSON.stringify({
            operationName: 'createWorkspaceByokProfile',
            query: 'mutation createWorkspaceByokProfile($input: CreateWorkspaceByokProfileInput!) { createWorkspaceByokProfile(input: $input) { profileId } }',
            variables: { input },
          }),
        });
        const body = await response.json();
        return {
          status: response.status,
          profileCreated: !!body.data?.createWorkspaceByokProfile,
          errors: (body.errors ?? []).map(error => ({
            code: /^[a-zA-Z0-9_]+$/.test(error.extensions?.code ?? '') ? error.extensions.code : null,
            name: /^[a-zA-Z0-9_]+$/.test(error.extensions?.name ?? '') ? error.extensions.name : null,
            entitlementMessage: error.message === 'BYOK requires a Pro, Team, Believer, or AI entitlement.',
          })),
        };
      }, { workspaceId: activeWorkspaceId, provider: 'openai', name: 'DeepSeek QA',
        description: null, credential, definition: definition('chat_completions'), enabled: true });
      report({ phase, ...creation, existingProviderKeyUsed: true, authorizationOverrides: false });
      assert.equal(creation.profileCreated, false);
      assert(creation.errors.some(error => error.entitlementMessage));
    }
    report({ phase: 'browser-byok-access', ...observed, lockedPanelVisible: await locked.isVisible(),
      pageErrors: errors.length, actualCandidateClient: true, actualCandidateBackend: true,
      mockedApiResponses: false, authorizationOverrides: false, modelInvoked: liveProbe,
      providerKeyRead: !!credential,
      liveAiAndPluginExecutionCompleted: false });
    if (process.env.BA_CANDIDATE_PLUGIN_INSTALL === '1') {
      phase = 'browser-real-plugin-install';
      assert.equal(new URL(origin).protocol, 'https:');
      const settings = async () => {
        await page.getByTestId('settings-modal-trigger').first().click();
        await page.getByTestId('plugin-settings').first().click();
      };
      const confirm = async (control, expected) => {
        const dialog = page.waitForEvent('dialog').then(async dialog => {
          const valid = dialog.type() === 'confirm' && expected.every(text => dialog.message().includes(text));
          await (valid ? dialog.accept() : dialog.dismiss());
          assert(valid, 'Unexpected plugin consent text');
        });
        await Promise.all([dialog, control.click()]);
      };
      await page.keyboard.press('Escape');
      await settings();
      await page.getByRole('button', { name: 'Add plugin', exact: true }).click();
      const catalogUrl = `${origin}/qa-plugins/`;
      await page.getByLabel('HTTPS catalog URL').fill(catalogUrl);
      await Promise.all([
        page.waitForEvent('domcontentloaded'),
        confirm(page.getByRole('button', { name: 'Save and reload', exact: true }), [catalogUrl]),
      ]);
      await settings();
      await page.getByRole('button', { name: 'Add plugin', exact: true }).click();
      const flashcard = process.env.BA_CANDIDATE_FLASHCARD === '1';
      const pluginId = flashcard ? 'ir.abnoos.flashcards' : 'ir.abnoos.block-index';
      const plugin = page.locator(`article[data-plugin="${pluginId}"]`);
      await confirm(plugin.getByRole('button', { name: 'Install', exact: true }), [pluginId, flashcard ? 'ai.generate' : 'ai.tools']);
      await plugin.getByRole('button', { name: 'Disable', exact: true }).waitFor();
      assert.equal(await plugin.getAttribute('data-installed'), 'true');
      await page.screenshot({ path: join(output, 'chromium-plugin-installed.png'), animations: 'disabled' });
      report({ phase, installed: true, explicitUiConsent: true, pluginId,
        actualHttpsCatalog: true, mockedPlugin: false, modelToPluginRoundTripCompleted: false });
    }
    if (process.env.BA_CANDIDATE_LIVE_CHAT === '1') {
      phase = 'browser-live-ai-plugin-roundtrip';
      await checkCandidateChatRoundTrip({ page, output, report, authorizeGenerations, captureDirectory });
    }
    if (process.env.BA_CANDIDATE_FLASHCARD === '1') {
      phase = 'browser-flashcard-generation';
      await checkCandidateFlashcards({ page, output, report, authorizeGenerations, captureDirectory,
        live: process.env.BA_CANDIDATE_LIVE_PLUGIN === '1',
        denyGeneration: process.env.BA_CANDIDATE_PLUGIN_BUDGET_DENIAL === '1' });
    }
    assert.deepEqual(errors, []);
    report({ phase: 'browser-final-check', pageErrors: errors.length });
    return observed;
  } catch (error) {
    const diagnostic = summarizeBrowserFailure(error, [password, user.email, user.id, credential]);
    await page.screenshot({ path: join(output, 'chromium-failure.png'), animations: 'disabled', timeout: 10000, mask: [page.locator('input[type="password"]')] }).catch(() => {});
    report({ phase, failed: true, errorType: error?.name === 'TimeoutError' ? 'TimeoutError' : 'Error',
      diagnostic,
      pageErrors: errors.length, pathname: new URL(page.url()).pathname, detailsSuppressed: true });
    throw error;
  } finally {
    await context.close();
    await browser.close();
  }
}
