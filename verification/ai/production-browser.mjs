import assert from 'node:assert/strict';
import { lstat, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { installPrivateFailureHandler } from './production-test-errors.mjs';
import { probeProductionSession } from './production-session-probe.mjs';

installPrivateFailureHandler('production-browser');

assert.equal(process.env.BA_PRODUCTION_TESTS, '1');
const origin = 'https://notes.hexaops.ir';
const state = '/home/null/.local/state/betteraffine/production-test-account';
const accountFile = join(state, 'account.json');
const sessionFile = join(state, 'session.json');
for (const path of [accountFile, sessionFile]) {
  const metadata = await lstat(path);
  assert(metadata.isFile() && !metadata.isSymbolicLink());
  assert.equal(metadata.uid, process.getuid());
  assert.equal(metadata.mode & 0o777, 0o600);
}
const account = JSON.parse(await readFile(accountFile, 'utf8'));
assert.equal(account.origin, origin);
assert.match(account.email, /^betteraffine-qa-[a-f0-9]{16}@example\.invalid$/);
const output = resolve(
  process.env.BA_AI_OUTPUT_DIR ??
    join(import.meta.dirname, 'production-browser')
);
await mkdir(output, { recursive: false });
const { chromium, webkit, devices, request } = createRequire(
  '/dev/shm/ba-ai/affine/package.json'
)('playwright');
const client = await request.newContext({
  baseURL: origin,
  storageState: sessionFile,
  timeout: 30000,
});
try {
  console.log(
    JSON.stringify({ operation: 'production-discovery', phase: 'session' })
  );
  const identity = await client.get('/api/auth/session', { maxRedirects: 0 });
  assert.equal(identity.status(), 200);
  assert.equal((await identity.json()).user?.id, account.id);
  console.log(
    JSON.stringify({ operation: 'production-discovery', phase: 'capabilities' })
  );
  const capability = await client.get('/api/copilot/plugins/capabilities', {
    maxRedirects: 0,
  });
  const contentType = capability.headers()['content-type'] ?? '';
  const body = await capability.text();
  const htmlFallback =
    contentType.includes('text/html') && body.includes('<!DOCTYPE html>');
  const capabilityBody = contentType.includes('application/json')
    ? JSON.parse(body)
    : null;
  const pluginGenerationAvailable =
    capability.status() === 200 && capabilityBody?.generation === 1;
  console.log(
    JSON.stringify({ operation: 'production-discovery', phase: 'routes' })
  );
  const routeResponse = await client.post('/graphql', {
    maxRedirects: 0,
    data: {
      operationName: 'ProductionQaReadOnlyRoutes',
      query:
        'query ProductionQaReadOnlyRoutes { currentUser { id copilot { routeOptions(promptName: "Chat With AFFiNE AI") { routeId defaultTargetId choices { id displayName minimumTier available } } } } }',
    },
  });
  const routes = await routeResponse.json();
  if (routes.data?.currentUser)
    assert.equal(routes.data.currentUser.id, account.id);
  const discovery = {
    origin,
    userId: account.id,
    capabilityPath: '/api/copilot/plugins/capabilities',
    capabilityStatus: capability.status(),
    capabilityContentType: contentType,
    htmlFallback,
    pluginGenerationAvailable,
    routeQueryStatus: routeResponse.status(),
    routeErrors: routes.errors?.map(error => ({
      code: error.extensions?.code,
    })),
    routeOptions: routes.data?.currentUser?.copilot?.routeOptions ?? null,
    modelInvoked: false,
  };
  console.log(JSON.stringify(discovery));
  await writeFile(
    join(output, 'discovery.json'),
    JSON.stringify(discovery, null, 2) + '\n'
  );
} finally {
  await client.dispose();
}

const engines = process.argv.includes('--chromium-only')
  ? [chromium]
  : process.argv.includes('--webkit-only')
    ? [webkit]
    : [chromium, webkit];
const platforms = process.argv.includes('--mobile-only')
  ? [true]
  : process.argv.includes('--desktop-only')
    ? [false]
    : [false, true];
for (const engine of engines) {
  const browser = await engine.launch();
  try {
    for (const mobile of platforms) {
      const platform = mobile ? 'mobile' : 'desktop';
      const context = await browser.newContext({
        ...(mobile
          ? devices[engine === webkit ? 'iPhone 14' : 'Pixel 5']
          : { viewport: { width: 1440, height: 940 } }),
        storageState: sessionFile,
      });
      const page = await context.newPage();
      page.setDefaultTimeout(45000);
      const errors = [];
      const requests = [];
      const failures = [];
      const sessionRequests = [];
      const sessionStarted = new WeakMap();
      const started = performance.now();
      const elapsed = () => Math.round(performance.now() - started);
      page.on('response', response => {
        const url = new URL(response.url());
        if (url.pathname !== '/api/auth/session') return;
        sessionRequests.push({
          event: 'response',
          elapsed: elapsed(),
          origin: url.origin,
          status: response.status(),
        });
      });
      page.on('requestfinished', request => {
        if (!sessionStarted.has(request)) return;
        sessionRequests.push({
          event: 'finished',
          elapsed: elapsed(),
          duration: elapsed() - sessionStarted.get(request),
        });
      });
      page.on('pageerror', () => errors.push('PageError'));
      page.on('requestfailed', request => {
        failures.push({
          origin: new URL(request.url()).origin,
          path: new URL(request.url()).pathname,
          error: request.failure()?.errorText,
        });
        if (sessionStarted.has(request)) {
          sessionRequests.push({
            event: 'failed',
            elapsed: elapsed(),
            duration: elapsed() - sessionStarted.get(request),
            error: request.failure()?.errorText,
          });
        }
      });
      page.on('request', request => {
        const url = new URL(request.url());
        if (url.pathname === '/api/auth/session') {
          sessionStarted.set(request, elapsed());
          sessionRequests.push({
            event: 'request',
            elapsed: elapsed(),
            origin: url.origin,
            method: request.method(),
          });
        }
        if (
          url.origin === origin &&
          (url.pathname === '/graphql' || url.pathname.startsWith('/api/'))
        ) {
          requests.push({ path: url.pathname, method: request.method() });
        }
      });
      try {
        await page.addInitScript(() =>
          localStorage.setItem('app_config', '{"onBoarding":false}')
        );
        const response = await page.goto(origin, {
          waitUntil: 'domcontentloaded',
        });
        assert.equal(response.status(), 200);
        if (mobile) await page.getByTestId('settings-button').waitFor();
        else await page.getByTestId('sidebar-user-avatar').waitFor();
        const dismiss = page
          .locator('[data-testid="open-in-app-card"][data-hidden="false"]')
          .getByRole('button', { name: 'Dismiss', exact: true });
        if (await dismiss.isVisible()) await dismiss.click();
        const sessionResponse = await context.request.get(
          origin + '/api/auth/session',
          { maxRedirects: 0 }
        );
        assert.equal(sessionResponse.status(), 200);
        assert.equal((await sessionResponse.json()).user?.id, account.id);
        const current = await page.evaluate(() => ({
          version: document.querySelector('#app')?.getAttribute('data-version'),
          workspaceFlavour:
            window.currentWorkspace?.flavour ??
            localStorage.getItem('last_workspace_flavour'),
          workspaceIdentitySource: window.currentWorkspace
            ? 'runtime-debug-hook'
            : 'persisted-navigation-state',
          pathname: location.pathname,
        }));
        assert.equal(current.version, '5e28713b7');
        assert.equal(current.workspaceFlavour, 'local');
        await page.screenshot({
          path: join(output, `${engine.name()}-${platform}.png`),
          animations: 'disabled',
        });
        assert.deepEqual(errors, []);
        console.log(
          JSON.stringify({
            engine: engine.name(),
            browserVersion: browser.version(),
            platform,
            ...current,
            authenticatedTestAccount: true,
            freshBrowserProfile: true,
            syntheticApiResponses: false,
            cloudDocumentWrites: false,
            modelInvoked: false,
            apiRequests: requests.length,
            pageErrors: errors.length,
          })
        );
      } catch (error) {
        if (process.env.BA_PRODUCTION_AUTH_DIAGNOSTIC === '1') {
          const probes = await Promise.all([
            ...(process.env.BA_PRODUCTION_ORIGIN_DIAGNOSTIC === '1'
              ? [context.storageState().then(session => probeProductionSession(session, account.id))]
              : []),
            context.request
              .get(origin + '/api/auth/session', {
                maxRedirects: 0,
                timeout: 10000,
              })
              .then(async response => ({
                transport: 'context-request',
                status: response.status(),
                accountMatches: (await response.json()).user?.id === account.id,
              }))
              .catch(() => ({ transport: 'context-request', failed: true })),
            page
              .evaluate(async expectedId => {
                try {
                  const response = await fetch('/api/auth/session', {
                    cache: 'no-store',
                    signal: AbortSignal.timeout(10000),
                  });
                  return {
                    transport: 'page-fetch',
                    status: response.status,
                    accountMatches: (await response.json()).user?.id === expectedId,
                    serviceWorkerControlled: !!navigator.serviceWorker?.controller,
                  };
                } catch {
                  return {
                    transport: 'page-fetch',
                    failed: true,
                    serviceWorkerControlled: !!navigator.serviceWorker?.controller,
                  };
                }
              }, account.id)
              .catch(() => ({ transport: 'page-fetch', failed: true })),
          ]);
          console.log(JSON.stringify({ operation: 'production-auth-diagnostic', engine: engine.name(), platform, probes: probes.flat() }));
        }
        console.log(
          JSON.stringify({
            engine: engine.name(),
            platform,
            failed: true,
            errorType: error.name,
            pageErrors: errors,
            requestFailures: failures,
            authSessionTimeline: sessionRequests,
            version: await page.locator('#app').getAttribute('data-version'),
            pathname: new URL(page.url()).pathname,
            visibleText: (await page.locator('body').innerText()).slice(
              0,
              2000
            ),
          })
        );
        await page
          .screenshot({
            path: join(output, `${engine.name()}-${platform}-failure.png`),
            animations: 'disabled',
            timeout: 10000,
          })
          .catch(() => {});
        throw error;
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
}
