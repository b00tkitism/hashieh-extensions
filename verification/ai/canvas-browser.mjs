import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(process.argv[2] ?? '/dev/shm/ba-ai/affine');
const sdk = resolve(process.argv[3] ?? '/dev/shm/ba-ai/extensions');
const consumer = process.argv.includes('--consumer');
const consumerManifest = consumer ? JSON.parse(await readFile(join(sdk, 'addons/excalidraw/affine-plugin.json'), 'utf8')) : undefined;
const output = join(dirname(fileURLToPath(import.meta.url)), 'canvas-browser');
const require = createRequire(join(root, 'packages/frontend/plugin-host/package.json'));
const { build } = require('esbuild');
const { chromium, webkit } = require('playwright');
const english = JSON.parse(await readFile(join(root, 'packages/frontend/i18n/src/resources/en.json'), 'utf8'));
await mkdir(output, { recursive: true });
const entry = `
import { TestWorkspace } from './blocksuite/framework/store/src/test/test-workspace.ts';
import { RootBlockSchemaExtension } from './blocksuite/affine/model/src/blocks/root/root-block-model.ts';
import { SurfaceBlockSchemaExtension } from './blocksuite/affine/blocks/surface/src/surface-model.ts';
import { ShapeElementModel } from './blocksuite/affine/model/src/elements/shape/shape.ts';
import { Host } from './packages/frontend/plugin-host/src/host.ts';
import { prepareAIEdit } from './packages/frontend/plugin-host/src/ai-edits.ts';
import { presentAIReview } from './packages/frontend/plugin-host/src/ai-review.ts';
${consumer ? `import { registerDiagramTool } from ${JSON.stringify(join(sdk, 'addons/excalidraw/ai.ts'))};` : ''}
import * as Y from 'yjs';
import { generateKeyBetween } from 'fractional-indexing';
const extensions = [RootBlockSchemaExtension, SurfaceBlockSchemaExtension];
function nativeDoc(update) {
  const collection = new TestWorkspace({ id: 'workspace' });
  collection.meta.initialize();
  const document = collection.createDoc('doc');
  const store = document.getStore({ extensions });
  document.load();
  if (update) Y.applyUpdate(document.spaceDoc, update);
  else { const root = store.addBlock('affine:page'); store.addBlock('affine:surface', {}, root); }
  const surface = store.getBlocksByFlavour('affine:surface')[0].model;
  return { collection, document, store, surface };
}
const native = nativeDoc();
const peer = nativeDoc(Y.encodeStateAsUpdate(native.document.spaceDoc));
const storageValues = new Map();
const storage = { getItem: key => storageValues.get(key) ?? null, setItem: (key, value) => storageValues.set(key, value), removeItem: key => storageValues.delete(key) };
const host = new Host({ version: '0.27.5', platform: 'web', modules: {}, storage, aiEdits: (...args) => prepareAIEdit(host.binding, 'reviewed-native-ai')(...args), aiReview: presentAIReview });
host.account = 'account';
host.aiAccount = 'account';
const workspace = { id: 'workspace', rootYDoc: native.collection.doc, docCollection: { docs: new Map([['doc', { loaded: true, spaceDoc: native.document.spaceDoc }]]), meta: { getDocMeta: () => ({ title: 'Native diagram fixture' }) }, slots: { docListUpdated: { subscribe: () => ({ unsubscribe() {} }) } } }, engine: { doc: { waitForDocLoaded: async () => {} } } };
const editor = document.querySelector('#editor'); editor.store = native.store;
const canvasRoot = document.createElement('affine-edgeless-root'); editor.append(canvasRoot);
const gfx = { surface: native.surface, doc: native.store, getElementById: id => native.surface.getElementById(id), layer: { generateIndex: () => generateKeyBetween(native.surface.elementModels.map(model => model.index).sort().at(-1) ?? null, null) }, viewport: { center: { x: 250, y: 120 }, zoom: 1, width: 1000, height: 800 } };
canvasRoot.gfx = gfx;
host.binding.editor = () => ({ store: native.store });
host.binding.view = () => ({ host: editor, mode: 'edgeless' });
host.binding.docPermission = async () => () => true;
host.binding.set(workspace, 'doc');
const history = new Y.UndoManager(native.document.spaceDoc.getMap('blocks'));
host.binding.attach(native.document.spaceDoc, history);
let changes = 0;
let middlewareCalls = 0;
native.surface.applyMiddlewares([() => { middlewareCalls++; throw new Error('Editing middleware must not run while staging'); }]);
native.document.spaceDoc.on('update', update => { changes++; Y.applyUpdate(peer.document.spaceDoc, update); });
const stringSchema = maxLength => ({ type: 'string', maxLength });
const objectSchema = (properties, required = Object.keys(properties)) => ({ type: 'object', properties, required, additionalProperties: false });
const position = { type: 'array', maxItems: 2, minItems: 2, items: { type: 'number', minimum: 0, maximum: 1 } };
const reference = { oneOf: [objectSchema({ key: stringSchema(64), position }, ['key']), objectSchema({ id: stringSchema(256), position }, ['id'])] };
const shapeSchema = objectSchema({ type: { ...stringSchema(30), enum: ['canvas.shape'] }, key: stringSchema(64), shape: { ...stringSchema(10), enum: ['rect','ellipse','diamond','triangle'] }, bounds: { type: 'array', maxItems: 4, minItems: 4, items: { type: 'number', minimum: -1000000, maximum: 1000000 } }, text: stringSchema(2048), filled: { type: 'boolean' } }, ['type','key','shape','bounds']);
const edgeSchema = objectSchema({ type: { ...stringSchema(30), enum: ['canvas.connector'] }, key: stringSchema(64), source: reference, target: reference, mode: { ...stringSchema(20), enum: ['straight','orthogonal','curve'] } }, ['type','key','source','target']);
const plan = { summary: 'Create a native diagram after your review.', operations: [
 { type: 'canvas.connector', key: 'edge', source: { key: 'start' }, target: { key: 'finish' }, mode: 'orthogonal' },
 { type: 'canvas.shape', key: 'start', shape: 'rect', bounds: [20, 20, 180, 90], text: 'Start 🌏', filled: true },
 { type: 'canvas.shape', key: 'finish', shape: 'diamond', bounds: [320, 20, 180, 90], text: 'Review' }
] };
const source = { installed: true, enabled: true, approval: 'fixture-approved', savedApproval: 'fixture-approved', assets: new Map(), base: 'https://example.test/', manifest: { id: 'example.native-diagram', name: 'Native diagram fixture', version: '1.0.0', sdkVersion: '1.0.0', main: 'dist/renderer.js', tier: 'stable', platforms: ['web'], capabilities: ['ai.tools', 'workspace.write'] }, load: async () => ({ activate: context => context }) };
${consumer ? `Object.assign(source.manifest, ${JSON.stringify(consumerManifest)});` : ''}
storage.setItem('enabled:' + source.manifest.id, source.approval);
const identity = { account: 'account', workspaceId: 'workspace', docId: 'doc', sessionId: 'session', clientId: 'client', editorStateId: 'state' };
const snapshot = surface => surface.elementModels.map(model => model.serialize()).sort((left,right) => left.id.localeCompare(right.id));
window.nativeReady = (async () => {
 await host.load([source]); await host.start();
 const context = await host.activate(source.manifest.id);
 ${consumer ? 'registerDiagramTool(context);' : `context.ai.registerTool({ id: 'diagram', kind: 'propose-edit', editor: 'edgeless', description: 'Propose a native diagram', inputSchema: objectSchema({}), outputSchema: objectSchema({ summary: stringSchema(400), operations: { type: 'array', maxItems: 32, items: { oneOf: [shapeSchema, edgeSchema] } } }), run: () => plan });`}
 const input = ${consumer ? JSON.stringify({ summary: 'Create a reviewed native diagram.', nodes: [{ key: 'start', label: 'Start 🌏' }, { key: 'finish', label: 'Review', shape: 'diamond' }], edges: [{ source: 'start', target: 'finish' }] }) : '{}'};
 let latest;
 document.querySelector('#review').onclick = () => host.proposals.review(latest.proposalId);
 window.nativeFixture = {
  async propose(extra = {}) { const tool = host.ai.list(identity)[0]; latest = await host.ai.invoke({ ...identity, signal: new AbortController().signal, requestId: crypto.randomUUID(), current: () => true }, tool.id, tool.revision, { ...input, ...extra }); return latest; },
  cancel: () => host.proposals.cancel('client', 'session'),
  lock(id, value) { const model = native.surface.getElementById(id); if (value) model.lock(); else model.unlock(); },
  tools: () => host.ai.list(identity),
  readonly(value) { host.binding.readOnly = value; },
  status: () => host.proposals.state(latest.proposalId).status,
  scene: () => JSON.parse(JSON.stringify(snapshot(native.surface))),
  peer: () => JSON.parse(JSON.stringify(snapshot(peer.surface))),
  changes: () => changes,
  middlewareCalls: () => middlewareCalls,
  undo: () => history.undo(), redo: () => history.redo(),
  persisted() { const restored = nativeDoc(Y.encodeStateAsUpdate(native.document.spaceDoc)); const scene = snapshot(restored.surface); restored.collection.dispose(); return JSON.parse(JSON.stringify(scene)); },
  invalidNativeDraft() { try { native.surface.createElementData({ type: 'shape', h: 123 }); return false; } catch { return native.surface.createElementData({ type: 'shape' }).doc === null; } },
  failedConstructor() { class FailedShape extends ShapeElementModel { constructor(options) { super(options); throw new Error('Failed constructor'); } } native.surface._extendElement({ failure: FailedShape }); try { native.surface.createElementData({ type: 'failure' }); return false; } catch { return !native.surface._decoratorState.creating && !native.surface._decoratorState.skipField && FailedShape._decoratorState === undefined && native.surface.createElementData({ type: 'shape' }).doc === null; } },
 };
})();
`;
const compiled = await build({
  stdin: { contents: entry, resolveDir: root, sourcefile: 'canvas-native-browser-entry.js' },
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
    const page = await browser.newPage({ viewport: { width: 1100, height: 1000 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => route.request().url() === 'https://canvas-fixture.invalid/'
      ? route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body><main id="editor">Native model fixture</main><button id="review">Review diagram</button></body></html>' })
      : route.abort());
    await page.goto('https://canvas-fixture.invalid/');
    await page.addScriptTag({ content: compiled.outputFiles[0].text });
    await page.evaluate(() => window.nativeReady);
    assert.equal(await page.evaluate(() => window.nativeFixture.invalidNativeDraft()), true);
    assert.equal(await page.evaluate(() => window.nativeFixture.failedConstructor()), true);
    const preview = await page.evaluate(() => window.nativeFixture.propose());
    assert.equal(preview.diagram.shapes.length, 2);
    assert.equal(preview.diagram.connectors.length, 1);
    assert.deepEqual(await page.evaluate(() => window.nativeFixture.scene()), []);
    assert.equal(await page.evaluate(() => window.nativeFixture.changes()), 0);
    assert.equal(await page.evaluate(() => window.nativeFixture.middlewareCalls()), 0);
    await page.locator('#review').click();
    const dialog = page.getByRole('dialog', { name: english['com.affine.plugins.ai.review'] });
    await dialog.waitFor();
    assert.equal(await dialog.getByRole('img', { name: english['com.affine.plugins.ai.diagram'] }).count(), 1);
    assert.equal(await dialog.locator('.ext-ai-details').evaluate(element => element.scrollTop), 0);
    await page.screenshot({ path: join(output, engine.name() + (consumer ? '-consumer' : '') + '-diagram-preview.png'), animations: 'disabled' });
    await dialog.locator('.ext-ai-details').focus();
    await page.keyboard.press('PageDown');
    await page.waitForFunction(() => document.querySelector('.ext-ai-details').scrollTop > 0);
    await dialog.locator('.ext-ai-details').evaluate(element => { element.scrollTop = 0; });
    await dialog.getByRole('button', { name: english['com.affine.plugins.ai.apply'], exact: true }).click();
    await page.waitForFunction(() => window.nativeFixture.status() === 'applied');
    const scene = await page.evaluate(() => window.nativeFixture.scene());
    assert.equal(scene.length, 3);
    assert.equal(scene.filter(element => element.type === 'shape').length, 2);
    const connector = scene.find(element => element.type === 'connector');
    assert(scene.some(element => element.type === 'shape' && element.id === connector.source.id));
    assert(scene.some(element => element.type === 'shape' && element.id === connector.target.id));
    assert.equal(connector.mode, 1);
    assert.deepEqual(await page.evaluate(() => window.nativeFixture.peer()), scene);
    assert.deepEqual(await page.evaluate(() => window.nativeFixture.persisted()), scene);
    assert.equal(await page.evaluate(() => window.nativeFixture.changes()), 1);
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    await page.evaluate(() => window.nativeFixture.undo());
    assert.deepEqual(await page.evaluate(() => window.nativeFixture.scene()), []);
    assert.deepEqual(await page.evaluate(() => window.nativeFixture.peer()), []);
    await page.evaluate(() => window.nativeFixture.redo());
    assert.deepEqual(await page.evaluate(() => window.nativeFixture.scene()), scene);
    assert.deepEqual(await page.evaluate(() => window.nativeFixture.peer()), scene);
    if (consumer) {
      await page.evaluate(() => window.nativeFixture.propose());
      await page.locator('#review').click();
      await dialog.getByRole('button', { name: english['com.affine.plugins.ai.reject'], exact: true }).click();
      assert.equal(await page.evaluate(() => window.nativeFixture.status()), 'rejected');
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'detached' });
      assert.deepEqual(await page.evaluate(() => window.nativeFixture.scene()), scene);
      await page.evaluate(() => { window.nativeFixture.readonly(true); });
      assert.deepEqual(await page.evaluate(() => window.nativeFixture.tools()), []);
      await page.evaluate(() => { window.nativeFixture.readonly(false); });
      await page.evaluate(() => window.nativeFixture.propose());
      await page.evaluate(() => window.nativeFixture.cancel());
      assert.equal(await page.evaluate(() => window.nativeFixture.status()), 'rejected');
      assert.deepEqual(await page.evaluate(() => window.nativeFixture.scene()), scene);
      const endpoint = scene.find(element => element.type === 'shape').id;
      await page.evaluate(id => window.nativeFixture.lock(id, true), endpoint);
      const locked = await page.evaluate(() => window.nativeFixture.scene());
      const refused = await page.evaluate(async id => {
        try { await window.nativeFixture.propose({ attachTo: id }); return null; }
        catch (error) { return error.code; }
      }, endpoint);
      assert.equal(refused, 'permission_denied');
      assert.deepEqual(await page.evaluate(() => window.nativeFixture.scene()), locked);
      await page.evaluate(id => window.nativeFixture.lock(id, false), endpoint);
      await page.evaluate(id => window.nativeFixture.propose({ attachTo: id }), endpoint);
      await page.locator('#review').click();
      await page.evaluate(id => window.nativeFixture.lock(id, true), endpoint);
      const concurrent = await page.evaluate(() => window.nativeFixture.scene());
      await page.waitForFunction(() => window.nativeFixture.status() === 'stale');
      assert.equal(await dialog.getByRole('button', { name: english['com.affine.plugins.ai.apply'], exact: true }).isDisabled(), true);
      assert.deepEqual(await page.evaluate(() => window.nativeFixture.scene()), concurrent);
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'detached' });
      await page.evaluate(id => window.nativeFixture.lock(id, false), endpoint);
      const beforeAttachment = await page.evaluate(() => window.nativeFixture.scene());
      await page.evaluate(id => window.nativeFixture.propose({ attachTo: id }), endpoint);
      await page.locator('#review').click();
      await dialog.getByRole('button', { name: english['com.affine.plugins.ai.apply'], exact: true }).click();
      await page.waitForFunction(() => window.nativeFixture.status() === 'applied');
      const attached = await page.evaluate(() => window.nativeFixture.scene());
      assert.equal(attached.length, beforeAttachment.length + 4);
      assert(attached.some(element => element.type === 'connector' && element.source.id === endpoint));
      assert.deepEqual(await page.evaluate(() => window.nativeFixture.persisted()), attached);
      assert.deepEqual(await page.evaluate(() => window.nativeFixture.peer()), attached);
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'detached' });
      await page.evaluate(() => window.nativeFixture.undo());
      assert.deepEqual(await page.evaluate(() => window.nativeFixture.scene()), beforeAttachment);
    }
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ engine: engine.name(), diagramConsumer: consumer, nativeModels: true, inertPreparation: true, atomicTransaction: true, forwardReferences: !consumer, undoRedo: true, nativePeerAndRestore: true, lockedAndConcurrentEndpoints: consumer, rejectionAndCancellation: consumer, pageErrors: errors.length }));
  } finally {
    await browser.close();
  }
}
