import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { checkDraftRecovery } from './draft-recovery-workflow.mjs';
import { DRAFT_FIXTURE_URL, draftFixtureRequestKind } from './draft-fixture-routing.mjs';
import { checkPendingInbox, checkPendingReview } from './pending-inbox-browser.mjs';

const root = resolve(process.argv[2] ?? '/dev/shm/ba-ai/affine');
const output = resolve(process.env.BA_AI_OUTPUT_DIR);
const require = createRequire(join(root, 'package.json'));
const { build } = await import(pathToFileURL(require.resolve('vite')));
const { vanillaExtractPlugin } = await import(pathToFileURL(require.resolve('@vanilla-extract/vite-plugin')));
const swc = require('unplugin-swc').default;
const { chromium, webkit } = require('playwright');
const source = path => JSON.stringify(join(root, 'packages/frontend/core/src', path));
await mkdir(output, { recursive: false });
const entry = `
import { Framework, MemoryMemento } from '@toeverything/infra';
import { signal } from '@preact/signals-core';
import { BehaviorSubject } from 'rxjs';
import { deleteDB, openDB } from 'idb';
import { AIDraftService } from ${source('modules/ai-button/services/ai-draft.ts')};
import { AIDraftStorage } from ${source('modules/ai-button/services/ai-draft-storage.ts')};
import { AIPendingStorage } from ${source('modules/ai-button/services/ai-pending-storage.ts')};
import { AIChatInput } from ${source('blocksuite/ai/components/ai-chat-input/ai-chat-input.ts')};
import { AIChatRuntime, DocAIChatSessionStrategy } from ${source('blocksuite/ai/runtime/chat/index.ts')};
import { AIAppEvents } from ${source('blocksuite/ai/provider/ai-app-events.ts')};
import { bindPendingChatRequests } from ${source('blocksuite/ai/provider/pending-chat-requests.ts')};
import { setAIRequestService } from ${source('blocksuite/ai/runtime/request/provider.ts')};
customElements.define('draft-owner-input', AIChatInput);
const globalState = new MemoryMemento();
const legacyFiles = new MemoryMemento();
const legacy = { input: 'Synthetic legacy draft', quote: '', markdown: '', images: [{ name: 'legacy.png', size: 3, type: 'image/png', cacheKey: 'AIDraftFile:legacy' }] };
globalState.set('AIDrafts', legacy);
legacyFiles.set('AIDraftFile:legacy', new Uint8Array([1, 2, 3]).buffer);
const account$ = new BehaviorSubject({ id: 'account-a' });
const server = { id: 'server-a', baseUrl: 'https://owner.example.invalid', account$ };
const framework = new Framework();
framework.service(AIDraftStorage, () => new AIDraftStorage('ai-owner-browser'));
framework.service(AIPendingStorage, () => new AIPendingStorage('ai-pending-browser'));
framework.service(AIDraftService, container => new AIDraftService(container.get(AIDraftStorage), { server }, { globalState }, { get: async key => legacyFiles.get(key) }, container.get(AIPendingStorage)));
const provider = framework.provider();
const manager = provider.get(AIDraftService);
const storage = provider.get(AIDraftStorage);
const pendingStorage = provider.get(AIPendingStorage);
let draft = manager.createDraft('workspace-a', 'doc-a');
let input;
let pendingChanges = 0;
let stopWatchingPending;
let sendCount = 0;
let normalCompletions = 0;
let failSend = false;
let lastSend;
const editorHost = { isConnected: true, store: { id: 'doc-a', workspace: { id: 'workspace-a' } } };
const requestService = {
  getSessions: async () => [], getRecentSessions: async () => [], getSession: async () => null,
  createSessionWithHistory: async () => ({ sessionId: 'fixture-session', workspaceId: 'workspace-a', docId: 'doc-a', messages: [] }),
  getActiveEditorContext() {}, cancelActiveEditorWork() {}, waitForSelectedSources: async () => {},
  histories: { ids: async () => [] },
  async executeAction(action, options) {
    sendCount++;
    lastSend = { action, input: options.input, scopeSelectors: options.scopeSelectors, focusSelectors: options.focusSelectors,
      attachmentCount: options.attachments.length, contexts: options.contexts, liveEditorContext: options.liveEditorContext ?? null };
    if (failSend) throw new Error('Synthetic interrupted transport');
    options.onMessageCreated?.('fixture-message');
    return (async function* () { yield 'Synthetic browser response'; })();
  },
};
setAIRequestService(requestService, 'workspace-a');
AIAppEvents.userInfo.next({ id: 'account-a', name: 'Fixture', email: 'fixture@example.invalid', avatarUrl: null });
const stopPendingBinding = bindPendingChatRequests(manager, 'workspace-a', requestService, () => {});
const runtime = new AIChatRuntime({ request: requestService, scope: { kind: 'doc', workspaceId: 'workspace-a', docId: 'doc-a' }, strategy: new DocAIChatSessionStrategy() });
const confirm = options => new Promise(resolve => {
  const dialog = document.createElement('dialog');
  const heading = document.createElement('h2');
  heading.textContent = options.title;
  const message = document.createElement('p');
  message.textContent = options.message;
  dialog.append(heading, message);
  for (const [label, value] of [[options.confirmText, true], [options.cancelText, false]]) {
    const button = document.createElement('button');
    button.textContent = label;
    button.onclick = () => { dialog.close(); dialog.remove(); resolve(value); };
    dialog.append(button);
  }
  dialog.addEventListener('cancel', () => { dialog.remove(); resolve(false); });
  document.body.append(dialog);
  dialog.showModal();
});
window.draftFixture = {
  requestSend(text, fail = false) {
    failSend = fail;
    const canvas = document.createElement('canvas');
    canvas.width = 2; canvas.height = 2;
    canvas.getContext('2d').fillRect(0, 0, 2, 2);
    const imageBytes = Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]), character => character.charCodeAt(0));
    AIAppEvents.requestSendWithChat.next({ host: editorHost, input: text, context: {
      quote: 'Reviewed quote', markdown: '**Reviewed selection**', docs: ['reviewed-document'],
      attachments: [{ sourceId: 'reviewed-file', name: 'reviewed.pdf' }], html: '<script>inert review HTML</script>',
      images: [new File([imageBytes], 'reviewed.png', { type: 'image/png', lastModified: 1 })],
    } });
    return AIAppEvents.requestSendWithChat.value?.pendingRequest;
  },
  sendStats: () => ({ sendCount, normalCompletions, lastSend, status: runtime.getSnapshot().status }),
  async unrelatedComposer() {
    await runtime.dispatch({ type: 'setComposerText', text: 'Unrelated runtime draft' });
    await runtime.dispatch({ type: 'addScopeSelector', item: { kind: 'doc', docId: 'unrelated-document' } });
    await runtime.dispatch({ type: 'addAttachment', attachment: 'unrelated-file' });
  },
  composer: () => runtime.getSnapshot().composer,
  watchPending() {
    stopWatchingPending?.();
    stopWatchingPending = draft.pending.watch(() => pendingChanges++);
  },
  pendingNotifications: () => pendingChanges,
  listPending: () => draft.pending.list(),
  retainPending(identity) {
    return draft.pending.enqueue(identity, {
      input: '  Pending فارسی\\r\\n日本語 👩🏽‍💻  ', quote: 'selected quote', markdown: '**selected**',
      snapshot: '{"blocks":["selected"]}', html: '<div>selected</div>',
      docs: ['selected-document'], attachments: [{ sourceId: 'selected-file', name: 'selected.pdf' }],
      images: [new File(['first'], 'same.png', { type: 'image/png', lastModified: 1 }), new File(['other'], 'same.png', { type: 'image/png', lastModified: 1 })],
    });
  },
  async readPending(id) {
    const request = await draft.pending.read(id);
    if (!request) return null;
    return { id: request.id, createdAt: request.createdAt, revision: request.revision, status: request.status,
      input: request.input, images: await Promise.all(request.payload.images.map(image => image.text())),
      docs: request.payload.docs, attachments: request.payload.attachments, snapshot: request.payload.snapshot, html: request.payload.html };
  },
  async claimPending(id, revision) {
    try { return { ok: true, claim: await draft.pending.claim(id, revision) }; }
    catch (error) { return { ok: false, error: error.name }; }
  },
  releasePending: claim => draft.pending.releaseUnsent(claim),
  acknowledgePending: claim => draft.pending.acknowledge(claim),
  select(accountId, workspace = 'workspace-a', doc = 'doc-a') {
    account$.next(accountId ? { id: accountId } : null);
    AIAppEvents.userInfo.next(accountId ? { id: accountId, name: 'Fixture', email: 'fixture@example.invalid', avatarUrl: null } : null);
    draft = manager.createDraft(workspace, doc);
    if (input) { input.workspaceId = workspace; input.docId = doc; input.aiDraftService = draft; }
  },
  async read() {
    const value = await draft.getDraft();
    return { input: value.input, quote: value.quote, images: await Promise.all(value.images.map(file => file.text())), missing: value.missingImages.length, issue: draft.issue.value ?? null };
  },
  async write(patch) {
    try { await draft.setDraft(patch); return { ok: true }; }
    catch (error) { return { ok: false, error: error.name }; }
  },
  async attach() { await draft.setDraft({ images: [new File(['first'], 'same.png', { type: 'image/png' }), new File(['other'], 'same.png', { type: 'image/png' })] }); },
  async loseFiles() { const database = await openDB('ai-owner-browser'); try { await database.clear('files'); } finally { database.close(); } },
  async mount() {
    await runtime.dispatch({ type: 'initialize' });
    input = new AIChatInput();
    input.host = editorHost;
    input.runtime = runtime;
    input.aiDraftService = draft;
    input.workspaceId = 'workspace-a'; input.docId = 'doc-a';
    input.serverService = { server };
    input.aiModelService = { models: signal([]), modelId: signal(undefined), setScope() {} };
    input.aiToolsConfigService = { config: signal({}) };
    input.reasoningConfig = { enabled: signal(false), setEnabled() {} };
    input.searchMenuConfig = { addContextAvailable: false };
    input.docDisplayConfig = { getDocMeta: () => undefined, getTitle: docId => docId, getTagTitle: () => '' };
    input.onChatSuccess = () => { normalCompletions++; };
    input.chatContextValue = { images: [], quote: '', markdown: '', status: 'idle' };
    input.updateContext = patch => { input.chatContextValue = { ...input.chatContextValue, ...patch }; };
    input.onDraftRestored = value => { input.chatContextValue = { ...input.chatContextValue, quote: value.quote, markdown: value.markdown, images: value.images }; };
    input.notificationService = { confirm, toast() {} };
    document.body.append(input);
  },
  legacy: () => ({ record: globalState.get('AIDrafts'), bytes: Array.from(new Uint8Array(legacyFiles.get('AIDraftFile:legacy'))) }),
  async checkDatabaseReset() {
    input?.remove();
    await draft.setDraft({ input: 'Reset recovery fixture', images: [new File(['first'], 'same.png', { type: 'image/png' }), new File(['other'], 'same.png', { type: 'image/png' })] });
    const original = await draft.getDraft();
    const exported = await draft.exportDraft(original);
    await deleteDB('ai-owner-browser');
    let staleWrite;
    try { await draft.setDraft({ input: 'Stale after reset' }); }
    catch (error) { staleWrite = error.name; }
    const empty = await draft.getDraft();
    const review = await draft.prepareRecovery(exported);
    await draft.applyRecovery(review);
    const restored = await draft.getDraft();
    const newer = await openDB('ai-owner-browser', 2);
    let versionError;
    try {
      try { await draft.getDraft(); } catch (error) { versionError = error.name; }
      return { staleWrite, emptyInput: empty.input, before: review.before.input, input: restored.input, images: await Promise.all(restored.images.map(file => file.text())), versionError, storedDrafts: await newer.count('drafts'), storedFiles: await newer.count('files'), backupAfterUpgrade: JSON.parse(await (await draft.exportDraft(restored)).text()).draft.input };
    } finally { newer.close(); }
  },
  dispose() { stopWatchingPending?.(); stopPendingBinding(); input?.remove(); runtime.dispose(); setAIRequestService(null); manager.dispose(); storage.dispose(); pendingStorage.dispose(); },
};
`;
const compiled = await build({
  root, configFile: false, envFile: false, logLevel: 'warn',
  resolve: { alias: { '@affine/core': join(root, 'packages/frontend/core/src') } },
  assetsInclude: ['**/*.md', '**/*.zip'],
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
    BUILD_CONFIG: JSON.stringify({ isMobileEdition: true, isWeb: true, enablePlugins: true, appBuildType: 'canary' }),
  },
  plugins: [{
    name: 'draft-owner-fixture',
    resolveId: id => id === join(root, '__draft_owner__.js') ? '\0draft-owner' : undefined,
    load: id => id === '\0draft-owner' ? entry : undefined,
  }, vanillaExtractPlugin(), swc.vite({ jsc: {
    parser: { syntax: 'typescript', tsx: true, decorators: true },
    target: 'es2022',
    transform: { react: { runtime: 'automatic' }, useDefineForClassFields: false, decoratorVersion: '2022-03' },
  } })],
  build: { write: false, minify: false, lib: { entry: join(root, '__draft_owner__.js'), name: 'DraftOwnerFixture', formats: ['iife'] } },
});
const files = (Array.isArray(compiled) ? compiled[0] : compiled).output;
const script = files.find(file => file.type === 'chunk' && file.isEntry).code;
console.log(JSON.stringify({ fixtureScriptSha256: createHash('sha256').update(script).digest('hex') }));
const css = files.filter(file => file.type === 'asset' && file.fileName.endsWith('.css')).map(file => String(file.source)).join('\n');
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch({ headless: true });
  const errors = [];
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
    await context.route('**/*', route => {
      const kind = draftFixtureRequestKind(route.request().url(), route.request().resourceType());
      if (kind === 'document') return route.fulfill({ contentType: 'text/html', body: `<!doctype html><html dir="rtl"><head><style>body{font-family:system-ui}${css}</style></head><body></body></html>` });
      if (kind === 'local-image') return route.continue();
      return route.abort();
    });
    const pages = await Promise.all([context.newPage(), context.newPage()]);
    for (const page of pages) {
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(DRAFT_FIXTURE_URL);
      await page.addScriptTag({ content: script });
    }
    const [page, peer] = pages;
    await Promise.all(pages.map(page => page.evaluate(() => window.draftFixture.read())));
    const merged = await Promise.all([
      page.evaluate(() => window.draftFixture.write({ input: 'First view' })),
      peer.evaluate(() => window.draftFixture.write({ quote: 'Independent quote' })),
    ]);
    assert(merged.every(result => result.ok));
    await Promise.all(pages.map(page => page.evaluate(() => window.draftFixture.read())));
    const conflict = await Promise.all([
      page.evaluate(() => window.draftFixture.write({ input: 'Concurrent A' })),
      peer.evaluate(() => window.draftFixture.write({ input: 'Concurrent B' })),
    ]);
    assert.equal(conflict.filter(result => result.ok).length, 1);
    assert.equal(conflict.find(result => !result.ok).error, 'AIDraftConflictError');
    const saved = await page.evaluate(() => window.draftFixture.read());
    assert.equal(saved.quote, 'Independent quote');
    await page.evaluate(() => window.draftFixture.attach());
    assert.deepEqual((await peer.evaluate(() => window.draftFixture.read())).images, ['first', 'other']);
    for (const boundary of [['account-b', 'workspace-a', 'doc-a'], [null, 'workspace-a', 'doc-a'], ['account-a', 'workspace-b', 'doc-a'], ['account-a', 'workspace-a', 'doc-b']]) {
      await page.evaluate(args => window.draftFixture.select(...args), boundary);
      assert.equal((await page.evaluate(() => window.draftFixture.read())).input, '');
    }
    await page.evaluate(() => window.draftFixture.select('account-a'));
    assert.equal((await page.evaluate(() => window.draftFixture.read())).input, saved.input);
    await page.evaluate(() => window.draftFixture.loseFiles());
    assert.equal((await page.evaluate(() => window.draftFixture.read())).missing, 2);
    await page.evaluate(() => window.draftFixture.mount());
    const remove = page.getByRole('button', { name: 'Remove unavailable attachments', exact: true });
    await remove.waitFor();
    assert(await page.getByRole('button', { name: 'Send message', exact: true }).isDisabled());
    await remove.click();
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.equal((await page.evaluate(() => window.draftFixture.read())).missing, 2);
    await remove.click();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await remove.waitFor({ state: 'detached' });
    assert.equal((await page.evaluate(() => window.draftFixture.read())).missing, 0);
    const exporter = page.getByRole('button', { name: 'Export older draft', exact: true });
    const bounds = await exporter.boundingBox();
    assert(bounds && bounds.height >= 44 && bounds.width >= 44);
    await exporter.focus();
    await page.keyboard.press('Enter');
    await page.getByRole('dialog').getByText(/no account or workspace ownership information/).waitFor();
    const downloading = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    const download = await downloading;
    const destination = join(output, `${engine.name()}-legacy.json`);
    await download.saveAs(destination);
    const exported = JSON.parse(await readFile(destination, 'utf8'));
    assert.equal(exported.owner, null);
    assert.equal(exported.draft.input, 'Synthetic legacy draft');
    assert.equal(exported.attachments[0].data, 'AQID');
    assert.deepEqual((await page.evaluate(() => window.draftFixture.legacy())).bytes, [1, 2, 3]);
    assert.equal((await page.evaluate(() => window.draftFixture.read())).input, saved.input);
    await page.screenshot({ path: join(output, `${engine.name()}-recovery-rtl.png`) });
    if (process.env.BA_AI_RECOVERY_FIXTURE === '1') await checkDraftRecovery(page, page.locator('draft-owner-input'), output, engine.name());
    const pending = await checkPendingInbox(page, peer, async () => {
      await peer.reload();
      await peer.addScriptTag({ content: script });
    });
    const pendingReview = await checkPendingReview(page, output, engine.name());
    assert.deepEqual(await page.evaluate(() => window.draftFixture.checkDatabaseReset()), {
      staleWrite: 'AIDraftConflictError', emptyInput: '', before: '', input: 'Reset recovery fixture', images: ['first', 'other'], versionError: 'VersionError', storedDrafts: 1, storedFiles: 2, backupAfterUpgrade: 'Reset recovery fixture',
    });
    await Promise.all(pages.map(page => page.evaluate(() => window.draftFixture.dispose())));
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ engine: engine.name(), browserVersion: browser.version(), actualIndexedDB: true, sameOriginTwoViews: true, disjointMerge: true, conflictingWriteRejected: true, ownerBoundaries: true, equalNameImageBytesPreserved: true, missingAttachmentConfirmation: true, nativeKeyboardExport: true, unattributedExportPreservesOriginal: true, exportBytesVerified: true, rtlTouchTarget: true, deletedDatabaseReopened: true, staleWriteAfterResetRejected: true, reviewedBackupRestoresBytes: true, newerSchemaFailsClosed: true, ...pending, ...pendingReview, pageErrors: errors.length, liveProvider: false }));
  } finally { await browser.close(); }
}
