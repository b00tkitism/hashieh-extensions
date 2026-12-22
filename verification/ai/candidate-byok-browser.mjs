import assert from 'node:assert/strict';
import { createReadStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

import { definition, readCredential } from './native-ai-fixture.mjs';

const root = '/dev/shm/ba-ai/affine';
const require = createRequire(join(root, 'package.json'));
const serveStatic = require('serve-static');
const httpProxy = require('http-proxy');
const { chromium } = require('playwright');

export async function openCandidateFrontend(backend) {
  const target = new URL(backend);
  assert.equal(target.hostname, '127.0.0.1');
  assert.equal(target.protocol, 'http:');
  const dist = join(root, 'packages/frontend/apps/web/dist');
  const assets = serveStatic(dist, { index: false });
  const proxy = httpProxy.createProxyServer({ target: backend, ws: true, xfwd: true });
  const sockets = new Set();
  proxy.on('error', (_error, _request, response) => {
    if (response && typeof response.writeHead === 'function') {
      if (!response.headersSent) response.writeHead(502);
      response.end();
    } else response?.destroy();
  });
  const server = createServer((request, response) => {
    const pathname = new URL(request.url, 'http://localhost').pathname;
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
  });
  server.on('connection', socket => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
  });
  server.on('upgrade', (request, socket, head) => proxy.ws(request, socket, head));
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return {
    origin: `http://localhost:${server.address().port}`,
    async close() {
      proxy.close();
      for (const socket of sockets) socket.destroy();
      await new Promise(resolve => server.close(resolve));
    },
  };
}

export async function checkCandidateByokBrowser({ origin, user, password, workspaceId, report }) {
  assert.equal(new URL(origin).hostname, 'localhost');
  const output = resolve(process.env.BA_AI_OUTPUT_DIR);
  await mkdir(output, { recursive: false });
  const browser = await chromium.launch();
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
    assert.equal(await page.locator('#app').getAttribute('data-version'), 'aiwork044');
    phase = 'browser-open-sign-in';
    await page.getByTestId('sidebar-user-avatar').click();
    phase = 'browser-enter-email';
    await page.getByPlaceholder('Enter your email address').fill(user.email);
    await page.getByTestId('continue-login-button').click();
    phase = 'browser-enter-password';
    await page.getByTestId('password-input').fill(password);
    const signedIn = page.waitForResponse(response => new URL(response.url()).pathname === '/api/auth/sign-in');
    await page.getByTestId('sign-in-button').click();
    const response = await signedIn;
    phase = 'browser-password-sign-in';
    assert.equal(response.status(), 200);
    assert.equal((await response.json()).id, user.id);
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
    if (process.env.BA_CANDIDATE_CREDENTIAL_CHECK === '1') {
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
      mockedApiResponses: false, authorizationOverrides: false, modelInvoked: false,
      providerKeyRead: !!credential,
      liveAiAndPluginExecutionCompleted: false });
    return observed;
  } catch (error) {
    let diagnostic = String(error?.message ?? 'Browser check failed').replace(/\u001b\[[0-9;]*m/g, '');
    for (const secret of [password, user.email, user.id, credential]) {
      if (secret) diagnostic = diagnostic.replaceAll(secret, '[private]');
    }
    await page.screenshot({ path: join(output, 'chromium-failure.png'), animations: 'disabled', timeout: 10000 }).catch(() => {});
    report({ phase, failed: true, errorType: error?.name === 'TimeoutError' ? 'TimeoutError' : 'Error',
      diagnostic: diagnostic.split('\n').slice(0, 7).join('\n').slice(0, 1000),
      pageErrors: errors.length, pathname: new URL(page.url()).pathname, detailsSuppressed: true });
    throw error;
  } finally {
    await context.close();
    await browser.close();
  }
}
