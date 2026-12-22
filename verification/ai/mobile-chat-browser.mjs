import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(process.argv[2] ?? '/dev/shm/ba-ai/affine');
const output = join(dirname(fileURLToPath(import.meta.url)), 'mobile-chat-browser');
const require = createRequire(join(root, 'package.json'));
const { build } = await import(pathToFileURL(require.resolve('vite')));
const { vanillaExtractPlugin } = await import(pathToFileURL(require.resolve('@vanilla-extract/vite-plugin')));
const { chromium, webkit } = require('playwright');
const english = JSON.parse(await readFile(join(root, 'packages/frontend/i18n/src/resources/en.json'), 'utf8'));
await mkdir(output, { recursive: true });
const source = path => JSON.stringify(join(root, path));
const entry = `
import { createElement, useState, useCallback, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { setElementVars } from '@vanilla-extract/dynamic';
import { createLitPortal } from '@blocksuite/affine/components/portal';
import { html } from 'lit';
import { MobileAIChatDialog } from ${source('packages/frontend/core/src/mobile/pages/workspace/detail/mobile-ai-chat-dialog.tsx')};
import { globalVars } from ${source('packages/frontend/core/src/mobile/styles/variables.css.ts')};
import { observeNativeDialogs } from ${source('packages/frontend/core/src/mobile/modules/back-coordinator/native-dialogs.ts')};
import { presentAIReview } from ${source('packages/frontend/plugin-host/src/ai-review.ts')};
const layers = [];
let closed = 0, rejected = 0, applied = 0, disposed = 0, menuClicks = 0;
let hide;
const detach = observeNativeDialogs(options => {
  layers.push(options);
  return { dispose() { const index = layers.indexOf(options); if (index >= 0) layers.splice(index, 1); } };
});
function ChatBody() {
  useEffect(() => () => { disposed++; }, []);
  return createElement('div', { style: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, padding: '12px', boxSizing: 'border-box' } },
    createElement('div', { style: { flex: 1, overflow: 'auto' } }, 'Synthetic chat body: the container and nested review are real; no provider is connected.'),
    createElement('textarea', { 'aria-label': 'Prompt', rows: 3, dir: 'auto', style: { flexShrink: 0, boxSizing: 'border-box', width: '100%' } }),
    createElement('button', { id: 'menu', onClick: event => {
      const controller = new AbortController();
      createLitPortal({ template: html\`<button @click=\${() => { menuClicks++; controller.abort(); }}>Menu action</button>\`,
        abortController: controller, computePosition: { referenceElement: event.currentTarget, placement: 'top-start', autoUpdate: true } });
    } }, 'Open chat menu')
  );
}
function App() {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => { closed++; setOpen(false); }, []);
  hide = close;
  return createElement('div', null,
    createElement('button', { id: 'open', onClick: () => setOpen(true) }, 'Open AI chat'),
    open ? createElement(MobileAIChatDialog, { title: 'AFFiNE AI', closeLabel: 'Close chat', onClose: close }, createElement(ChatBody)) : null
  );
}
createRoot(document.querySelector('#root')).render(createElement(App));
window.mobileFixture = {
  stats: () => ({ layers: layers.length, closed, rejected, applied, disposed, menuClicks }),
  back() { layers.filter(layer => layer.enabled()).at(-1)?.handle(); },
  keyboard(height) { setElementVars(document.body, { [globalVars.appKeyboardHeight]: height + 'px' }); },
  hide: () => hide(),
  detach,
  review() {
    presentAIReview({ id: 'synthetic', status: 'reviewing', owner: { id: 'example.tools', name: 'Synthetic tools', version: '1.0.0' }, summary: 'Review a synthetic edit', document: { id: 'doc', title: 'Synthetic document' }, expiresAt: Date.now() + 300000 },
      { summary: 'Review a synthetic edit', document: { id: 'doc', title: 'Synthetic document' }, changes: [{ target: 'paragraph', before: 'Before', after: 'After' }] },
      { confirm: async () => { applied++; }, reject: () => { rejected++; }, subscribe: () => () => {} });
  },
};
`;
const compiled = await build({
  root, configFile: false, envFile: false, logLevel: 'warn',
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
    BUILD_CONFIG: JSON.stringify({ isMobileEdition: true, isAndroid: true, isIOS: false, enablePlugins: true, appBuildType: 'canary' }),
  },
  esbuild: { jsx: 'automatic' },
  plugins: [{
    name: 'mobile-fixture-entry',
    resolveId(id) {
      if (id === join(root, '__mobile_fixture__.js')) return '\0mobile-fixture.js';
      if (id === '@affine/i18n') return '\0fixture-i18n.js';
    },
    load(id) {
      if (id === '\0mobile-fixture.js') return entry;
      if (id === '\0fixture-i18n.js') return `const english = ${JSON.stringify(english)}; export const I18n = new Proxy({}, { get: (_target, key) => () => english[key] ?? String(key) });`;
    },
  }, vanillaExtractPlugin()],
  build: {
    write: false, minify: false,
    lib: { entry: join(root, '__mobile_fixture__.js'), name: 'MobileFixture', formats: ['iife'] },
  },
});
const files = (Array.isArray(compiled) ? compiled[0] : compiled).output;
const script = files.find(file => file.type === 'chunk' && file.isEntry).code;
const css = files.filter(file => file.type === 'asset' && file.fileName.endsWith('.css')).map(file => String(file.source)).join('\n');
assert(css.includes('100dvh'));
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => route.request().url() === 'https://mobile-chat-fixture.invalid/'
      ? route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><head><style>body{font-family:system-ui;--affine-background-primary-color:white;--affine-text-primary-color:#222;--affine-z-index-modal:100;--affine-z-index-popover:101;}'+css+'</style></head><body><main id="root"></main><aside id="already-inert" inert></aside></body></html>' })
      : route.abort());
    await page.goto('https://mobile-chat-fixture.invalid/');
    await page.addScriptTag({ content: script });
    await page.waitForFunction(() => !!document.querySelector('#open'), undefined, { timeout: 3000 }).catch(error => {
      assert.deepEqual(errors, []);
      throw error;
    });
    await page.locator('#open').click();
    const chat = page.getByRole('dialog', { name: 'AFFiNE AI', exact: true });
    await chat.waitFor();
    await page.waitForFunction(() => window.mobileFixture.stats().layers === 1);
    assert.equal(await page.locator('#root').evaluate(element => element.inert), true);
    assert.equal(await chat.getByRole('button', { name: 'Close chat' }).evaluate(element => element === document.activeElement), true);
    await chat.getByRole('button', { name: 'Open chat menu' }).click();
    await page.getByRole('button', { name: 'Menu action' }).click({ timeout: 3000 });
    assert.equal((await page.evaluate(() => window.mobileFixture.stats())).menuClicks, 1);
    const prompt = chat.getByRole('textbox', { name: 'Prompt' });
    await prompt.fill('متن آزمایشی');
    const composingHandled = await prompt.evaluate(element => !element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true, cancelable: true })));
    assert.equal(composingHandled, true);
    const repeatHandled = await prompt.evaluate(element => !element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', repeat: true, bubbles: true, cancelable: true })));
    assert.equal(repeatHandled, true);
    await page.evaluate(() => { document.documentElement.dir = 'rtl'; window.mobileFixture.keyboard(300); });
    const bounds = await chat.boundingBox();
    assert(bounds && bounds.x >= 0 && bounds.width <= 376 && bounds.height <= 513);
    const inputBounds = await prompt.boundingBox();
    assert(inputBounds && inputBounds.y + inputBounds.height <= bounds.y + bounds.height + 1);
    await page.screenshot({ path: join(output, engine.name() + '-rtl-keyboard.png'), animations: 'disabled' });
    await page.evaluate(() => { window.mobileFixture.keyboard(0); window.mobileFixture.review(); });
    await page.waitForFunction(() => window.mobileFixture.stats().layers === 2);
    await page.evaluate(() => window.mobileFixture.back());
    await page.waitForFunction(() => window.mobileFixture.stats().layers === 1);
    await page.waitForFunction(() => window.mobileFixture.stats().rejected === 1);
    assert.equal(await chat.isVisible(), true);
    assert.equal((await page.evaluate(() => window.mobileFixture.stats())).rejected, 1);
    assert.equal((await page.evaluate(() => window.mobileFixture.stats())).applied, 0);
    await page.evaluate(() => window.mobileFixture.back());
    await chat.waitFor({ state: 'detached' });
    await page.waitForFunction(() => window.mobileFixture.stats().layers === 0);
    await page.waitForFunction(() => window.mobileFixture.stats().disposed === 1);
    assert.equal((await page.evaluate(() => window.mobileFixture.stats())).disposed, 1);
    assert.equal(await page.locator('#root').evaluate(element => element.inert), false);
    assert.equal(await page.locator('#already-inert').evaluate(element => element.inert), true);
    assert.equal(await page.locator('#open').evaluate(element => element === document.activeElement), true);
    await page.locator('#open').click();
    await chat.getByRole('button', { name: 'Close chat' }).click();
    await chat.waitFor({ state: 'detached' });
    await page.locator('#open').click();
    await page.evaluate(() => window.mobileFixture.hide());
    await chat.waitFor({ state: 'detached' });
    await page.waitForFunction(() => window.mobileFixture.stats().layers === 0);
    await page.waitForFunction(() => window.mobileFixture.stats().disposed === 3);
    assert.equal((await page.evaluate(() => window.mobileFixture.stats())).disposed, 3);
    await page.locator('#open').click();
    await chat.waitFor();
    await page.keyboard.press('Escape');
    await chat.waitFor({ state: 'detached' });
    await page.waitForFunction(() => window.mobileFixture.stats().disposed === 4);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ engine: engine.name(), realContainerCSS: true, bodyPortalMenu: true, backgroundInertAndRestored: true, focusRestored: true, nestedHostReviewBack: true, keyboardInset: true, rtl: true, childTeardown: true, fullChatRuntime: false, pageErrors: errors.length }));
  } finally {
    await browser.close();
  }
}
