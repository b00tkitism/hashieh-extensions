import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(process.argv[2] ?? '/dev/shm/ba-ai/affine');
const output = join(dirname(fileURLToPath(import.meta.url)), 'proposal-browser');
const require = createRequire(join(root, 'packages/frontend/plugin-host/package.json'));
const { build } = require('esbuild');
const { chromium, webkit } = require('playwright');
const english = JSON.parse(await readFile(join(root, 'packages/frontend/i18n/src/resources/en.json'), 'utf8'));
await mkdir(output, { recursive: true });
const entry = `
import { Host } from './packages/frontend/plugin-host/src/host.ts';
import { prepareAIEdit } from './packages/frontend/plugin-host/src/ai-edits.ts';
import { presentAIReview } from './packages/frontend/plugin-host/src/ai-review.ts';
import * as Y from 'yjs';
const storageValues = new Map();
const storage = { getItem: key => storageValues.get(key) ?? null, setItem: (key, value) => storageValues.set(key, value), removeItem: key => storageValues.delete(key) };
const host = new Host({ version: '0.27.5', platform: 'web', modules: {}, storage, aiEdits: (...args) => prepareAIEdit(host.binding, 'reviewed-ai')(...args), aiReview: presentAIReview });
host.account = 'account';
host.aiAccount = 'account';
const doc = new Y.Doc();
const peer = new Y.Doc();
const blocks = doc.getMap('blocks');
const text = new Y.Text('Hello world 🌏');
blocks.set('block', new Y.Map([['sys:flavour', 'affine:paragraph'], ['prop:text', text]]));
Y.applyUpdate(peer, Y.encodeStateAsUpdate(doc));
doc.on('update', update => Y.applyUpdate(peer, update));
const history = new Y.UndoManager(blocks);
const workspace = { id: 'workspace', rootYDoc: new Y.Doc(), docCollection: { docs: new Map([['doc', { loaded: true, spaceDoc: doc }]]), meta: { getDocMeta: () => ({ title: 'Synthetic review document' }) }, slots: { docListUpdated: { subscribe: () => ({ unsubscribe() {} }) } } }, engine: { doc: { waitForDocLoaded: async () => {} } } };
const store = { spaceDoc: doc, readonly: false, getBlock: () => ({ model: {} }), getParent: () => undefined };
const editor = document.querySelector('#editor');
editor.store = store;
host.binding.editor = () => ({ store, Text: Y.Text });
host.binding.view = () => ({ host: editor, mode: 'page' });
host.binding.docPermission = async () => () => true;
host.binding.set(workspace, 'doc');
host.binding.attach(doc, history);
const source = { installed: true, enabled: true, approval: 'fixture-approved', savedApproval: 'fixture-approved', assets: new Map(), base: 'https://example.test/', manifest: { id: 'example.review', name: 'Review fixture', version: '1.0.0', sdkVersion: '1.0.0', main: 'dist/renderer.js', tier: 'stable', platforms: ['web'], capabilities: ['ai.tools', 'workspace.write'] }, load: async () => ({ activate: context => context }) };
storage.setItem('enabled:example.review', source.approval);
const objectSchema = properties => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const stringSchema = maxLength => ({ type: 'string', maxLength });
const identity = { account: 'account', workspaceId: 'workspace', docId: 'doc', sessionId: 'session', clientId: 'client', editorStateId: 'state' };
window.proposalFixtureReady = (async () => {
  await host.load([source]); await host.start();
  const context = await host.activate('example.review');
  context.ai.registerTool({ id: 'edit', kind: 'propose-edit', description: 'Propose a synthetic edit', inputSchema: objectSchema({}), outputSchema: objectSchema({ summary: stringSchema(400), operations: { type: 'array', maxItems: 32, items: objectSchema({ type: { ...stringSchema(20), enum: ['text.replace'] }, blockId: stringSchema(256), start: { type: 'integer', minimum: 0 }, expected: stringSchema(16384), replacement: stringSchema(16384) }) } }), run: () => ({ summary: 'Replace one word. Review the exact before and after text.', operations: [{ type: 'text.replace', blockId: 'block', start: 6, expected: 'world', replacement: 'friend' }] }) });
  let latest;
  document.querySelector('#review').onclick = () => host.proposals.review(latest.proposalId);
  window.proposalFixture = {
    async propose() { const tool = host.ai.list(identity)[0]; latest = await host.ai.invoke({ ...identity, signal: new AbortController().signal, requestId: crypto.randomUUID(), current: () => true }, tool.id, tool.revision, {}); return latest; },
    text: () => text.toString(), peer: () => peer.getMap('blocks').get('block').get('prop:text').toString(),
    status: () => host.proposals.state(latest.proposalId).status,
    undo: () => history.undo(), redo: () => history.redo(),
    change: () => text.insert(0, 'Independent '),
  };
})();
`;
const compiled = await build({
  stdin: { contents: entry, resolveDir: root, sourcefile: 'proposals-browser-entry.js' },
  bundle: true, write: false, format: 'iife', platform: 'browser',
  define: { 'process.env.NODE_ENV': '"production"' },
  plugins: [{
    name: 'fixture-localization-and-shared-yjs',
    setup(builder) {
      builder.onResolve({ filter: /^@affine\/i18n$/ }, () => ({ path: 'english', namespace: 'fixture-i18n' }));
      builder.onLoad({ filter: /.*/, namespace: 'fixture-i18n' }, () => ({ contents: `const english = ${JSON.stringify(english)}; export const I18n = new Proxy({}, {get: (_target, key) => () => english[key] ?? String(key)});`, loader: 'js' }));
      builder.onResolve({ filter: /^yjs$/ }, () => ({ path: require.resolve('yjs') }));
    },
  }],
});

for (const engine of [chromium, webkit]) {
  const browser = await engine.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => route.request().url() === 'https://proposal-fixture.invalid/'
      ? route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body><main id="editor" tabindex="0">Synthetic editor fixture</main><button id="review">Review proposal</button></body></html>' })
      : route.abort());
    await page.goto('https://proposal-fixture.invalid/');
    await page.addScriptTag({ content: compiled.outputFiles[0].text });
    await page.evaluate(() => window.proposalFixtureReady);
    await page.evaluate(() => window.proposalFixture.propose());
    assert.equal(await page.evaluate(() => window.proposalFixture.text()), 'Hello world 🌏');
    await page.locator('#review').click();
    const dialog = page.getByRole('dialog', { name: english['com.affine.plugins.ai.review'] });
    await dialog.waitFor();
    const apply = dialog.getByRole('button', { name: english['com.affine.plugins.ai.apply'], exact: true });
    assert.equal(await page.evaluate(() => document.activeElement?.textContent), english['com.affine.plugins.ai.reject']);
    await apply.evaluate(button => button.click());
    assert.equal(await page.evaluate(() => window.proposalFixture.text()), 'Hello world 🌏');
    await page.screenshot({ path: join(output, engine.name() + '-preview.png'), animations: 'disabled' });
    await apply.focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.proposalFixture.status() === 'applied');
    assert.equal(await page.evaluate(() => window.proposalFixture.text()), 'Hello friend 🌏');
    assert.equal(await page.evaluate(() => window.proposalFixture.peer()), 'Hello friend 🌏');
    assert.equal(await apply.isDisabled(), true);
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    await page.evaluate(() => window.proposalFixture.undo());
    assert.equal(await page.evaluate(() => window.proposalFixture.text()), 'Hello world 🌏');
    await page.evaluate(() => window.proposalFixture.redo());
    assert.equal(await page.evaluate(() => window.proposalFixture.text()), 'Hello friend 🌏');
    await page.evaluate(() => window.proposalFixture.undo());
    await page.setViewportSize({ width: 375, height: 812 });
    await page.evaluate(() => { document.documentElement.dir = 'rtl'; });
    await page.evaluate(() => window.proposalFixture.propose());
    await page.locator('#review').click();
    await dialog.waitFor();
    const bounds = await dialog.boundingBox();
    assert(bounds && bounds.x >= 0 && bounds.width <= 375 && bounds.y >= 0);
    await page.screenshot({ path: join(output, engine.name() + '-mobile-rtl.png'), animations: 'disabled' });
    await dialog.getByRole('button', { name: english['com.affine.plugins.ai.reject'], exact: true }).click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(() => window.proposalFixture.status()), 'rejected');
    assert.equal(await page.evaluate(() => window.proposalFixture.text()), 'Hello world 🌏');
    await page.evaluate(() => window.proposalFixture.propose());
    await page.locator('#review').click();
    await page.evaluate(() => window.proposalFixture.change());
    await page.waitForFunction(() => window.proposalFixture.status() === 'stale');
    assert.equal(await apply.isDisabled(), true);
    assert.equal(await page.evaluate(() => window.proposalFixture.text()), 'Independent Hello world 🌏');
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ engine: engine.name(), trustedKeyboardApproval: true, syntheticApprovalRejected: true, undoRedoAndPeer: true, mobileRTL: true, staleRejected: true, pageErrors: errors.length }));
  } finally {
    await browser.close();
  }
}
