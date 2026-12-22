import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = resolve(process.argv[2] ?? "/dev/shm/ba-ai/affine");
const output = resolve(process.env.BA_AI_OUTPUT_DIR);
const require = createRequire(join(root, "package.json"));
const { build } = await import(pathToFileURL(require.resolve("vite")));
const { vanillaExtractPlugin } = await import(
  pathToFileURL(require.resolve("@vanilla-extract/vite-plugin"))
);
const { chromium, webkit } = require("playwright");
const source = (path) =>
  JSON.stringify(join(root, "packages/frontend/core/src/blocksuite/ai", path));
await mkdir(output, { recursive: false });
const entry = `
import { LitElement, html } from 'lit';
import { AIHistoryClear } from ${source("components/ai-history-clear/ai-history-clear.ts")};
import { AIChatRuntime } from ${source("runtime/chat/runtime.ts")};
import { DocAIChatSessionStrategy } from ${source("runtime/chat/session-strategy.ts")};
import { AIChatScopeController } from ${source("runtime/chat/scope-controller.ts")};
import { AIAppEvents } from ${source("provider/ai-app-events.ts")};
import { setAIRequestService } from ${source("runtime/request/provider.ts")};
import { ChatInputPreference } from ${source("components/ai-chat-input/preference-popup.ts")};
import { AIModelService } from ${source("../../modules/ai-button/services/models.ts")};
import { effects as menuEffects } from '@blocksuite/affine/components/context-menu';
import { signal } from '@preact/signals-core';
import { Framework, MemoryMemento } from '@toeverything/infra';
import { BehaviorSubject, Subject } from 'rxjs';
menuEffects();
customElements.define('history-clear-fixture', AIHistoryClear);
customElements.define('model-preference-fixture', ChatInputPreference);
let confirm, confirmations = 0, deletes = 0, cleared = 0, toasts = 0;
const request = { cancelActiveEditorWork() {}, getSessions: async () => [], createScopedService() { return { ...this }; } };
setAIRequestService(request, 'workspace-1');
const user = id => id ? { id, name: id, email: id + '@example.invalid', avatarUrl: null } : null;
AIAppEvents.userInfo.next(user('account-1'));
class ScopeOwner extends LitElement {
  runtime;
  control = new AIHistoryClear();
  lifetime = new AIChatScopeController(this, () => ['doc-1'], scope => {
    this.runtime?.dispose();
    this.runtime = scope?.accountId ? new AIChatRuntime({ request: scope.request, scope: { kind: 'doc', workspaceId: 'workspace-1', docId: 'doc-1' }, strategy: new DocAIChatSessionStrategy() }) : null;
    this.control.runtime = this.runtime;
    this.control.session = this.runtime ? { sessionId: 'session-1' } : undefined;
  });
  constructor() {
    super();
    this.control.doc = { id: 'doc-1' };
    this.control.chatContextValue = { status: 'idle', messages: [{ role: 'user', content: 'Synthetic question' }] };
    this.control.notificationService = {
      confirm: () => { confirmations++; return new Promise(resolve => { confirm = resolve; }); },
      toast: () => { toasts++; },
    };
    this.control.onClearHistory = async ids => { if (JSON.stringify(ids) !== '["session-1"]') throw Error('Wrong captured session'); deletes++; };
    this.control.onHistoryCleared = () => { cleared++; };
  }
  connectedCallback() { super.connectedCallback(); this.append(this.control); }
  render() { return html\`<slot></slot>\`; }
}
customElements.define('scope-owner-fixture', ScopeOwner);
const owner = new ScopeOwner();
document.body.append(owner);
window.lifetimeFixture = {
  stats: () => ({ confirmations, deletes, cleared, toasts, observers: AIAppEvents.userInfo.observers.length }),
  confirm: value => confirm(value),
  account: id => AIAppEvents.userInfo.next(user(id)),
  metadata: () => AIAppEvents.userInfo.next({ ...user('account-1'), name: 'Updated display name' }),
  disconnect: () => owner.remove(),
  reconnect: () => document.body.append(owner),
};
const account$ = new BehaviorSubject({ id: 'model-account-1' });
const ai$ = new Subject();
const modelRequests = [];
const framework = new Framework();
framework.service(AIModelService, () => new AIModelService(
  { globalState: new MemoryMemento() },
  { gql: options => new Promise((resolve, reject) => modelRequests.push({ options, resolve, reject })) },
  { subscription: { ai$ } },
  { server: { account$ } },
));
const modelService = framework.provider().get(AIModelService);
const preferences = new ChatInputPreference();
preferences.aiModelService = modelService;
preferences.toolsConfigService = { config: signal({}), setConfig() {} };
preferences.notificationService = { toast() {} };
preferences.onAISubscribe = async () => {};
window.modelFixture = {
  start() { modelService.setScope('workspace-1', 'chat'); document.body.append(preferences); },
  finish(index, success) {
    const request = modelRequests[index];
    if (success) request.resolve({ currentUser: { copilot: { routeOptions: { choices: [{ id: 'model-a', displayName: 'Model A', available: true }] } } } });
    else request.reject(new Error('Synthetic private model transport payload'));
  },
  refresh: () => ai$.next(),
  account: id => account$.next(id ? { id } : null),
  stats: () => ({ count: modelRequests.length, aborted: modelRequests.map(request => request.options.signal.aborted), model: modelService.modelId.value ?? null, state: modelService.loadState.value, accountObservers: account$.observers.length, subscriptionObservers: ai$.observers.length }),
  dispose() { preferences.remove(); modelService.dispose(); },
};
`;
const compiled = await build({
  root,
  configFile: false,
  envFile: false,
  logLevel: "warn",
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
    BUILD_CONFIG: JSON.stringify({
      isMobileEdition: true,
      isWeb: true,
      enablePlugins: true,
      appBuildType: "canary",
    }),
  },
  plugins: [
    {
      name: "chat-lifetime-fixture",
      resolveId(id) {
        if (id === join(root, "__chat_lifetime__.js")) return "\0chat-lifetime";
      },
      load(id) {
        if (id === "\0chat-lifetime") return entry;
      },
    },
    vanillaExtractPlugin(),
  ],
  build: {
    write: false,
    minify: false,
    lib: {
      entry: join(root, "__chat_lifetime__.js"),
      name: "ChatLifetimeFixture",
      formats: ["iife"],
    },
  },
});
const files = (Array.isArray(compiled) ? compiled[0] : compiled).output;
const script = files.find((file) => file.type === "chunk" && file.isEntry).code;
const css = files
  .filter((file) => file.type === "asset" && file.fileName.endsWith(".css"))
  .map((file) => String(file.source))
  .join("\n");
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/*", (route) =>
      route.request().url() === "https://chat-lifetime-fixture.invalid/"
        ? route.fulfill({
            contentType: "text/html",
            body:
              '<!doctype html><html dir="rtl"><head><style>body{font-family:system-ui;--affine-icon-color:black;}' +
              css +
              "</style></head><body></body></html>",
          })
        : route.abort(),
    );
    await page.goto("https://chat-lifetime-fixture.invalid/");
    await page.addScriptTag({ content: script });
    const button = page.getByRole("button", { name: "Clear chat history", exact: true });
    await button.waitFor();
    const bounds = await button.boundingBox();
    assert(bounds && bounds.width >= 44 && bounds.height >= 44);
    await button.focus();
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => window.lifetimeFixture.stats().confirmations === 1);
    assert.equal(await button.isDisabled(), true);
    await page.evaluate(() => {
      window.lifetimeFixture.account(null);
      window.lifetimeFixture.confirm(true);
    });
    await page.waitForTimeout(20);
    assert.equal((await page.evaluate(() => window.lifetimeFixture.stats())).deletes, 0);
    await page.evaluate(() => window.lifetimeFixture.account("account-1"));
    await page.waitForFunction(
      () => !document.querySelector("history-clear-fixture button").disabled,
    );
    await button.focus();
    await page.keyboard.press("Space");
    await page.waitForFunction(() => window.lifetimeFixture.stats().confirmations === 2);
    await page.evaluate(() => {
      window.lifetimeFixture.metadata();
      window.lifetimeFixture.confirm(true);
    });
    await page.waitForFunction(() => window.lifetimeFixture.stats().cleared === 1);
    assert.deepEqual(await page.evaluate(() => window.lifetimeFixture.stats()), {
      confirmations: 2,
      deletes: 1,
      cleared: 1,
      toasts: 1,
      observers: 1,
    });
    await button.click();
    await page.waitForFunction(() => window.lifetimeFixture.stats().confirmations === 3);
    await page.evaluate(() => {
      window.lifetimeFixture.disconnect();
      window.lifetimeFixture.confirm(true);
    });
    await page.waitForTimeout(20);
    assert.deepEqual(await page.evaluate(() => window.lifetimeFixture.stats()), {
      confirmations: 3,
      deletes: 1,
      cleared: 1,
      toasts: 1,
      observers: 0,
    });
    await page.evaluate(() => window.lifetimeFixture.reconnect());
    await button.waitFor();
    await page.screenshot({ path: join(output, engine.name() + "-history-clear-rtl.png") });
    await page.evaluate(() => window.lifetimeFixture.disconnect());
    assert.equal((await page.evaluate(() => window.lifetimeFixture.stats())).observers, 0);
    await page.evaluate(() => window.modelFixture.start());
    const preferences = page.getByRole('button', { name: 'AI preferences', exact: true });
    await preferences.click();
    const menu = page.getByTestId('chat-input-preference');
    await menu.getByRole('status').filter({ hasText: 'Loading model options' }).waitFor();
    await page.evaluate(() => window.modelFixture.finish(0, false));
    const retry = menu.getByText('Model options unavailable. Retry', { exact: true });
    await retry.waitFor();
    assert.equal(await menu.getByRole('status').count(), 0);
    assert.equal(await page.getByText('Synthetic private model transport payload').count(), 0);
    await retry.click();
    await menu.waitFor({ state: 'detached' });
    await page.waitForFunction(() => window.modelFixture.stats().count === 2);
    await preferences.click();
    await menu.getByRole('status').waitFor();
    await page.evaluate(() => window.modelFixture.finish(1, true));
    await menu.getByText('Model', { exact: true }).waitFor();
    await menu.getByText('Model', { exact: true }).click();
    await page.getByText('A', { exact: true }).waitFor();
    await page.getByText('A', { exact: true }).click();
    await page.waitForFunction(() => window.modelFixture.stats().model === 'model-a');
    await preferences.click();
    await menu.waitFor();
    await page.screenshot({ path: join(output, engine.name() + '-model-menu-rtl.png') });
    await page.evaluate(() => window.modelFixture.refresh());
    await menu.waitFor({ state: 'detached' });
    await page.waitForFunction(() => window.modelFixture.stats().count === 3);
    await preferences.click();
    await menu.getByRole('status').waitFor();
    await page.evaluate(() => window.modelFixture.account(null));
    await menu.waitFor({ state: 'detached' });
    assert.equal((await page.evaluate(() => window.modelFixture.stats())).aborted[2], true);
    await page.evaluate(() => window.modelFixture.finish(2, true));
    await page.waitForFunction(() => window.modelFixture.stats().state === 'idle');
    assert.equal((await page.evaluate(() => window.modelFixture.stats())).model, null);
    await page.evaluate(() => window.modelFixture.dispose());
    const modelStats = await page.evaluate(() => window.modelFixture.stats());
    assert.equal(modelStats.accountObservers, 0);
    assert.equal(modelStats.subscriptionObservers, 0);
    assert.deepEqual(errors, []);
    console.log(
      JSON.stringify({
        engine: engine.name(),
        browserVersion: browser.version(),
        nativeKeyboardButton: true,
        rtlTouchTarget: true,
        accountConfirmationRevoked: true,
        sameAccountMetadataPreserved: true,
        detachConfirmationRevoked: true,
        observersReleased: true,
        liveModelMenuLoadingRetrySelection: true,
        modelAccountTransportAbort: true,
        modelObserversReleased: true,
        realComponentsAndRuntime: true,
        syntheticRequests: true,
        liveProvider: false,
        pageErrors: errors.length,
      }),
    );
  } finally {
    await browser.close();
  }
}
