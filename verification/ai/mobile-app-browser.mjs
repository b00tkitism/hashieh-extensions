import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join, resolve, sep } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { checkDraftRecovery } from './draft-recovery-workflow.mjs';
import { checkChatRouting, readGraphQLRequest } from './chat-routing-workflow.mjs';
import { checkChatStream, chatStreamResponse } from './chat-stream-workflow.mjs';
import { checkSourcePickers } from './source-picker-workflow.mjs';
import { checkSelectionOrigin } from './selection-origin-workflow.mjs';

const root = resolve(process.argv[2] ?? '/dev/shm/ba-ai/affine');
const output = process.env.BA_AI_OUTPUT_DIR ? resolve(process.env.BA_AI_OUTPUT_DIR) : join(import.meta.dirname, 'mobile-app-browser');
const dist = join(root, 'packages/frontend/apps/mobile/dist');
const { chromium, webkit, devices } = createRequire(join(root, 'package.json'))('playwright');
const site = 'https://mobile-app-fixture.invalid';
const expected = process.env.BA_AI_BUILD ?? 'aiwork012';
const orcaLog = process.env.BA_ORCA_LOG;
const engines = process.argv.includes('--chromium-only') ? [chromium] : process.argv.includes('--webkit-only') ? [webkit] : [chromium, webkit];
await mkdir(output, { recursive: true });

async function speechCheckpoint(label) {
  if (!orcaLog) return;
  await delay(750);
  console.log('Orca focus checkpoint:', label);
}

for (const engine of engines) {
  const browser = await engine.launch({
    headless: !process.argv.includes('--headed'),
    ...(process.env.BA_CHROMIUM_PATH && engine === chromium ? { executablePath: process.env.BA_CHROMIUM_PATH } : {}),
    ...(orcaLog ? { args: ['--force-renderer-accessibility'] } : {}),
  });
  const page = await browser.newPage(devices[engine === webkit ? 'iPhone 14' : 'Pixel 5']);
  page.setDefaultTimeout(45000);
  const errors = [];
  const diagnostics = [];
  const apiRequests = [];
  const historyRequests = [];
  let historyMode = 'unavailable';
  let historySessions = [];
  let pendingHistory;
  let streamMode;
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') diagnostics.push(message.text().slice(0, 350));
  });
  try {
    await page.addInitScript(() => {
      localStorage.setItem('app_config', '{"onBoarding":false}');
      localStorage.setItem('disableSharedWorker', 'true');
    });
    await page.route(/^https?:/, async route => {
      const { origin, pathname } = new URL(route.request().url());
      if (origin !== site) return route.abort();
      if (pathname === '/api/auth/session') return route.fulfill({ json: { user: null } });
      if (pathname.startsWith('/api/') || pathname === '/graphql') {
        apiRequests.push(pathname);
        const request = route.request();
        const payload = await readGraphQLRequest(request);
        if (streamMode && payload?.operationName === 'createCopilotMessage') {
          return route.fulfill({ json: { data: { createCopilotMessage: 'synthetic-stream-message' } } });
        }
        if (streamMode && /^\/api\/copilot\/chat\/[^/]+\/stream-object$/.test(pathname)) {
          return route.fulfill({ status: 200, contentType: 'text/event-stream', body: chatStreamResponse(streamMode) });
        }
        if (process.env.BA_AI_MESSAGE_ACK_FIXTURE === '1' && payload?.operationName === 'createCopilotMessage') {
          return route.fulfill({ json: { data: { createCopilotMessage: '' } } });
        }
        if (process.env.BA_AI_SEND_FIXTURE === '1' && payload?.operationName === 'createCopilotSessionWithHistory') {
          const options = payload.variables.options;
          return route.fulfill({ json: { data: { createCopilotSessionWithHistory: {
            sessionId: 'synthetic-selection-session',
            workspaceId: options.workspaceId,
            docId: options.docId,
            parentSessionId: null,
            promptName: options.promptName,
            action: null,
            pinned: false,
            title: null,
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
            messages: [],
          } } } });
        }
        if (['getCopilotSessions', 'getCopilotHistories'].includes(payload?.operationName)) {
          historyRequests.push(payload.operationName);
          if (historyMode === 'pending') {
            await pendingHistory.promise;
            return route.fulfill({ status: 404 }).catch(() => {});
          }
          if (historyMode === 'populated') {
            const { docId, options } = payload.variables;
            const sessions = historySessions.filter(session =>
              (!docId || session.docId === docId) &&
              (!options?.sessionId || session.sessionId === options.sessionId) &&
              (!options?.pinned || session.pinned)
            );
            return route.fulfill({ json: { data: { currentUser: { copilot: { chats: {
              edges: sessions.map(node => ({ node, cursor: node.sessionId })),
              pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null },
              totalCount: sessions.length,
            } } } } } });
          }
        }
        return route.fulfill({ status: 404 });
      }
      assert(!pathname.startsWith('/plugins/'));
      const file = resolve(dist, extname(pathname) ? '.' + pathname : 'index.html');
      if (!file.startsWith(dist + sep)) return route.abort();
      return route.fulfill({ path: file }).catch(() => route.fulfill({ status: 404 }));
    });
    await page.goto(site, { waitUntil: 'domcontentloaded' });
    const detail = page.getByTestId('detail-page-header-more-button');
    const recent = page.getByTestId('recent-docs');
    const collapsed = recent.locator('[role="switch"][data-collapsed="true"]');
    const welcome = recent.getByTestId('doc-card').filter({ hasText: 'Getting Started' }).first();
    await collapsed.or(welcome).or(detail).filter({ visible: true }).first().waitFor();
    if (await collapsed.isVisible()) await collapsed.click();
    await welcome.or(detail).filter({ visible: true }).first().waitFor();
    if (!(await detail.isVisible())) await welcome.getByTestId('doc-card-header').locator('h3').click();
    await detail.waitFor();
    await page.locator('editor-host affine-paragraph v-line').first().waitFor();
    assert.equal(await page.locator('#app').getAttribute('data-version'), expected);
    const contents = () => page.locator('editor-host').first().evaluate(editor => ({
      id: editor.store.id,
      workspaceId: editor.store.workspace.id,
      text: editor.store.getModelsByFlavour('affine:paragraph').map(model => [model.id, model.props.text.toString()]),
    }));
    const before = await contents();
    const opener = page.getByTestId('mobile-ai-chat-button');
    const chat = page.getByTestId('mobile-ai-chat');
    if (process.env.BA_AI_STREAM_FIXTURE === '1') {
      assert.equal(process.env.BA_AI_SEND_FIXTURE, '1');
      await checkChatStream(page, chat, output, engine.name(), mode => { streamMode = mode; });
      assert.deepEqual(await contents(), before);
    }
    if (process.env.BA_AI_ROUTING_FIXTURE === '1') {
      await checkChatRouting(page, chat, output, engine.name());
      assert.deepEqual(await contents(), before);
    }
    if (process.env.BA_AI_SOURCE_PICKER_FIXTURE === '1') {
      await checkSourcePickers(page, chat, output, engine.name());
      assert.deepEqual(await contents(), before);
    }
    if (process.env.BA_AI_SELECTION_ORIGIN_FIXTURE === '1') {
      await checkSelectionOrigin(page, chat, output, engine.name());
      assert.deepEqual(await contents(), before);
    }
    historyMode = 'pending';
    pendingHistory = Promise.withResolvers();
    const requestsBeforeInitial = historyRequests.length;
    await Promise.all([
      page.waitForRequest(request =>
        new URL(request.url()).pathname === '/graphql' &&
        request.postDataJSON()?.operationName === 'getCopilotSessions'
      ),
      opener.click(),
    ]);
    await chat.getByTestId('chat-panel-loading-state').waitFor();
    await Promise.all([
      page.waitForEvent('requestfailed', { predicate: request =>
        new URL(request.url()).pathname === '/graphql' &&
        request.postDataJSON()?.operationName === 'getCopilotSessions'
      }),
      chat.getByRole('button', { name: 'Close', exact: true }).click(),
    ]);
    await chat.waitFor({ state: 'detached' });
    pendingHistory.resolve();
    await page.waitForTimeout(100);
    assert.equal(historyRequests.length, requestsBeforeInitial + 1);
    assert.deepEqual(await contents(), before);
    historyMode = 'unavailable';
    await opener.click();
    await chat.waitFor();
    await speechCheckpoint('AFFiNE AI');
    await chat.locator('[data-chat-surface="mobile"] ai-chat-content').waitFor();
    const input = chat.getByTestId('chat-panel-input');
    await input.waitFor();
    const announce = async (control, label) => {
      await control.focus();
      await speechCheckpoint(label);
    };
    assert.equal(await input.getAttribute('aria-label'), 'Message to AI');
    assert.equal(await input.getAttribute('dir'), 'auto');
    assert.equal(await chat.getByRole('button', { name: 'Send message', exact: true }).count(), 1);
    assert.equal(await chat.getByRole('button', { name: 'Pin this chat', exact: true }).isDisabled(), true);
    await chat.getByTestId('chat-panel-history-error').waitFor();
    assert.equal(await chat.getByTestId('chat-panel-loading-state').count(), 0);
    const requestsBeforeRetry = apiRequests.length;
    await announce(chat.getByRole('button', { name: 'Retry', exact: true }), 'Retry');
    await page.keyboard.press('Enter');
    await chat.getByTestId('chat-panel-history-error').waitFor();
    assert(apiRequests.length > requestsBeforeRetry);
    await announce(input, 'Message to AI');
    await input.fill('Synthetic draft with no provider configured');
    await announce(chat.getByRole('button', { name: 'Send message', exact: true }), 'Send message');
    if (process.env.BA_AI_RECOVERY_FIXTURE === '1') await checkDraftRecovery(page, chat, output, engine.name(), true);
    await announce(chat.getByRole('button', { name: 'AI preferences', exact: true }), 'AI preferences');
    await page.keyboard.press('Enter');
    const menu = page.getByTestId('chat-input-preference');
    await menu.waitFor();
    await menu.getByText('Extended Thinking', { exact: true }).click();
    await menu.getByText('Done', { exact: true }).click();
    await menu.waitFor({ state: 'detached' });
    await chat.getByRole('button', { name: 'Close', exact: true }).click();
    await chat.waitFor({ state: 'detached' });
    await menu.waitFor({ state: 'detached' });
    assert.equal(await page.locator('#app').evaluate(element => element.inert), false);
    await opener.click();
    await input.waitFor();
    await chat.getByTestId('chat-panel-history-error').waitFor();
    if (orcaLog) await delay(750);
    await announce(chat.getByRole('button', { name: 'Chat history', exact: true }), 'Chat history');
    await page.keyboard.press('Enter');
    const history = page.locator('ai-session-history');
    const historyDialog = history.getByRole('dialog', { name: 'Chat history', exact: true });
    await historyDialog.waitFor();
    await page.waitForFunction(element => element.matches(':focus'), await historyDialog.elementHandle());
    await speechCheckpoint('Chat history dialog');
    await history.getByRole('alert').waitFor();
    assert.equal(await history.locator('.empty-container').count(), 0);
    assert.equal(await chat.getByRole('button', { name: 'Chat history', exact: true }).getAttribute('aria-expanded'), 'true');
    await announce(history.getByRole('button', { name: 'Close chat history', exact: true }), 'Close chat history');
    const historyBeforeRetry = historyRequests.length;
    await announce(history.getByRole('button', { name: 'Retry', exact: true }), 'History retry');
    await page.keyboard.press('Enter');
    await history.getByRole('alert').waitFor();
    assert(historyRequests.length > historyBeforeRetry);
    assert(await historyDialog.evaluate(element => element.matches(':focus')));
    await page.keyboard.press('Escape');
    await history.waitFor({ state: 'detached' });
    assert(await chat.isVisible());
    assert(await chat.getByRole('button', { name: 'Chat history', exact: true }).evaluate(element => element.matches(':focus')));

    const now = new Date().toISOString();
    historySessions = ['one', 'two'].map((name, index) => ({
      sessionId: 'synthetic-chat-' + name, workspaceId: before.workspaceId,
      docId: index ? null : before.id, title: 'Synthetic history ' + name,
      parentSessionId: null, promptName: 'Chat With AFFiNE AI', action: null,
      pinned: false, createdAt: now, updatedAt: now, messages: [],
    }));
    historyMode = 'populated';
    await page.keyboard.press('Enter');
    const firstHistory = history.getByRole('button', { name: 'Synthetic history one', exact: true });
    await firstHistory.waitFor();
    assert.equal(await history.locator('.ai-session-item').count(), 2);
    await page.evaluate(() => { document.documentElement.dir = 'rtl'; });
    for (const control of [firstHistory, history.getByRole('button', { name: 'Delete chat: Synthetic history one', exact: true }), history.getByRole('button', { name: 'Close chat history', exact: true })]) {
      const bounds = await control.boundingBox();
      assert(bounds && bounds.width >= 44 && bounds.height >= 44, JSON.stringify({ historyTouchTarget: await control.getAttribute('class'), bounds }));
    }
    const popupBounds = await historyDialog.boundingBox();
    assert(popupBounds && popupBounds.x >= 0 && popupBounds.x + popupBounds.width <= page.viewportSize().width);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.screenshot({ path: join(output, engine.name() + '-history-rtl-live.png') });
    await page.screenshot({ path: join(output, engine.name() + '-history-rtl.png'), animations: 'disabled' });
    await announce(firstHistory, 'Synthetic history one');
    await page.keyboard.press('Enter');
    await history.waitFor({ state: 'detached' });
    const firstTab = chat.getByRole('button', { name: 'Synthetic history one', exact: true });
    await firstTab.waitFor();
    assert.equal(await firstTab.getAttribute('aria-current'), 'true');
    await chat.getByRole('button', { name: 'Chat history', exact: true }).click();
    const secondHistory = history.getByRole('button', { name: 'Synthetic history two', exact: true });
    await secondHistory.waitFor();
    await secondHistory.focus();
    await page.keyboard.press('Enter');
    await history.waitFor({ state: 'detached' });
    await chat.getByRole('button', { name: 'Synthetic history two', exact: true }).waitFor();
    await firstTab.focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(element => element.getAttribute('aria-current') === 'true', await firstTab.elementHandle());
    historyMode = 'pending';
    pendingHistory = Promise.withResolvers();
    const requestsBeforeSessionLookup = historyRequests.length;
    const pendingSessionLookup = request => new URL(request.url()).pathname === '/graphql' &&
      request.postDataJSON()?.operationName === 'getCopilotHistories' &&
      request.postDataJSON()?.variables?.options?.sessionId === historySessions[1].sessionId;
    await Promise.all([
      page.waitForRequest(pendingSessionLookup),
      chat.getByRole('button', { name: 'Synthetic history two', exact: true }).click(),
    ]);
    await Promise.all([
      page.waitForEvent('requestfailed', { predicate: pendingSessionLookup }),
      chat.getByRole('button', { name: 'Close chat tab: Synthetic history two', exact: true }).click(),
    ]);
    pendingHistory.resolve();
    await page.waitForTimeout(100);
    assert.equal(historyRequests.length, requestsBeforeSessionLookup + 1);
    assert.equal(await firstTab.getAttribute('aria-current'), 'true');
    assert.equal(await chat.getByRole('button', { name: 'Synthetic history two', exact: true }).count(), 0);
    historyMode = 'populated';
    await chat.getByRole('button', { name: 'Chat history', exact: true }).click();
    await secondHistory.waitFor();
    await secondHistory.click();
    await history.waitFor({ state: 'detached' });
    await firstTab.click();
    await page.waitForFunction(element => element.getAttribute('aria-current') === 'true', await firstTab.elementHandle());
    await chat.getByRole('button', { name: 'Close chat tab: Synthetic history one', exact: true }).focus();
    await page.keyboard.press('Enter');
    await firstTab.waitFor({ state: 'detached' });
    assert.equal(await chat.getByRole('button', { name: 'Synthetic history two', exact: true }).getAttribute('aria-current'), 'true');
    assert(await chat.getByRole('button', { name: 'Synthetic history two', exact: true }).evaluate(element => element.matches(':focus')));
    historyMode = 'pending';
    pendingHistory = Promise.withResolvers();
    const requestsBeforePending = historyRequests.length;
    await chat.getByRole('button', { name: 'Chat history', exact: true }).click();
    await history.getByRole('status').waitFor();
    await page.waitForTimeout(100);
    await Promise.all([
      page.waitForEvent('requestfailed', { predicate: request =>
        new URL(request.url()).pathname === '/graphql' &&
        request.postDataJSON()?.operationName === 'getCopilotSessions'
      }),
      chat.getByRole('button', { name: 'Close', exact: true }).click(),
    ]);
    await chat.waitFor({ state: 'detached' });
    await history.waitFor({ state: 'detached' });
    pendingHistory.resolve();
    await page.waitForTimeout(100);
    assert.equal(historyRequests.length, requestsBeforePending + 1);
    historyMode = 'unavailable';
    await opener.click();
    await input.waitFor();
    for (const name of ['Chat history', 'Send message', 'AI preferences']) {
      const bounds = await chat.getByRole('button', { name, exact: true }).boundingBox();
      assert(bounds && bounds.width >= 44 && bounds.height >= 44, name + ' touch target');
    }
    await page.evaluate(() => { document.documentElement.dir = 'rtl'; });
    await page.screenshot({ path: join(output, engine.name() + '-rtl.png'), animations: 'disabled' });
    await page.keyboard.press('Escape');
    await chat.waitFor({ state: 'detached' });
    assert.deepEqual(await contents(), before);
    await page.evaluate(() => localStorage.setItem('global-state:affine-flag:enable_ai', 'false'));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await detail.waitFor();
    await page.locator('editor-host affine-paragraph v-line').first().waitFor();
    assert.equal(await opener.count(), 0);
    assert.deepEqual(await contents(), before);
    assert.deepEqual(errors, []);
    if (process.env.BA_AI_MESSAGE_ACK_FIXTURE === '1') {
      assert(!apiRequests.some(path => path.startsWith('/api/copilot/chat/')), 'Malformed message acknowledgements must not start generation');
      console.log(JSON.stringify({ engine: engine.name(), malformedMessageAcknowledgementRejected: true, generationTransportNotStarted: true, realProvider: false }));
    }
    console.log(JSON.stringify({ engine: engine.name(), browserVersion: browser.version(), build: expected, fullMobileClient: true, sharedChatRuntime: true, initialHistoryTransportAbort: true, sessionLookupTransportAbort: true, unavailableHistoryRetry: true, popupHistoryErrorRetry: true, popupFocusEscape: true, populatedHistory: 'synthetic GraphQL responses', nativeSessionTabKeyboard: true, historyPendingTeardown: true, historyTransportAbort: true, keyboardActions: true, touchTargets: true, orcaSession: !!orcaLog, preferenceAndHistoryMenus: true, menuTeardown: true, disabledAIEditorIntact: true, realProvider: false, pageErrors: errors.length, expectedUnavailableAPIRequests: apiRequests.length }));
  } catch (error) {
    console.error({ engine: engine.name(), errors, diagnostics: diagnostics.slice(-12), body: (await page.locator('body').innerText()).slice(-1800) });
    await page.screenshot({ path: join(output, engine.name() + '-failure.png'), timeout: 5000 }).catch(() => {});
    throw error;
  } finally {
    pendingHistory?.resolve();
    await browser.close();
  }
}
