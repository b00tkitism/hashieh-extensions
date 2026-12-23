import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(process.argv[2] ?? '/dev/shm/ba-ai/affine');
const sdk = resolve(process.argv[3] ?? '/dev/shm/ba-ai/extensions');
const output = join(dirname(fileURLToPath(import.meta.url)), 'flashcards-browser');
const require = createRequire(join(root, 'packages/frontend/plugin-host/package.json'));
const { build } = require('esbuild');
const { chromium, webkit } = require('playwright');
const english = JSON.parse(await readFile(join(root, 'packages/frontend/i18n/src/resources/en.json'), 'utf8'));
const packed = process.argv.includes('--packed');
// A server that takes whole chats. Without it, the plugin asks for text.
const chat = process.argv.includes('--chat');
const manifest = JSON.parse(await readFile(join(sdk, packed ? 'catalog/ir.abnoos.flashcards/affine-plugin.json' : 'plugins/flashcards/affine-plugin.json'), 'utf8'));
const packedCode = packed ? await readFile(join(sdk, 'catalog/ir.abnoos.flashcards/dist/renderer.js'), 'utf8') : undefined;
await mkdir(output, { recursive: true });
const entry = `
import { Host } from './packages/frontend/plugin-host/src/host.ts';
${packed ? '' : `import { activate } from ${JSON.stringify(join(sdk, 'plugins/flashcards/renderer.ts'))};`}
import { content } from ${JSON.stringify(join(sdk, 'plugins/flashcards/content.ts'))};
import * as Y from 'yjs';
const values = new Map();
const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
let mode = 'complete';
let provider = { available: true${chat ? ', chat: true' : ''} };
const requests = [];
let aborted = 0;
const host = new Host({ version: '0.27.5', platform: 'web', modules: {}, storage, ai: {
  availability: async () => provider,
  async *chat(input, _scope, signal) {
    if (!input.responseSchema) throw new Error('No schema');
    requests.push({ context: [{ label: 'Selected flashcard source', text: input.messages[0].content }] });
    signal.addEventListener('abort', () => aborted++, { once: true });
    if (mode === 'wait') {
      await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }));
      return;
    }
    yield { type: 'object', value: { question: 'Which city is named?', answer: 'Paris' } };
    if (mode === 'interrupted') return;
    yield { type: 'complete', reason: 'stop' };
  },
  async *stream(input, _scope, signal) {
    if (provider.chat) throw new Error('The text request is for older servers');
    requests.push(input);
    signal.addEventListener('abort', () => aborted++, { once: true });
    if (mode === 'wait') {
      await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }));
      return;
    }
    yield { type: 'text', text: '{"question":"Which city is named?",' };
    yield { type: 'text', text: '"answer":"Paris"}' };
    if (mode === 'interrupted') return;
    yield { type: 'complete' };
  },
} });
host.account = 'account';
host.aiAccount = 'account';
const doc = new Y.Doc();
const rootDoc = new Y.Doc();
const peer = new Y.Doc();
const peerRoot = new Y.Doc();
const blocks = doc.getMap('blocks');
const text = new Y.Text('Paris is the capital of France.');
blocks.set('source', new Y.Map([['sys:flavour', 'affine:paragraph'], ['prop:text', text]]));
blocks.set('unrelated', new Y.Map([['sys:flavour', 'affine:paragraph'], ['prop:text', new Y.Text('Unrelated private content must not be sent.')]]));
Y.applyUpdate(peer, Y.encodeStateAsUpdate(doc));
doc.on('update', update => Y.applyUpdate(peer, update));
rootDoc.on('update', update => Y.applyUpdate(peerRoot, update));
const history = new Y.UndoManager(blocks);
const workspace = { id: 'workspace', rootYDoc: rootDoc, docCollection: { docs: new Map([['doc', { loaded: true, spaceDoc: doc }]]), meta: { getDocMeta: () => ({ title: 'Synthetic flashcards document' }) }, slots: { docListUpdated: { subscribe: () => ({ unsubscribe() {} }) } } }, engine: { doc: { waitForDocLoaded: async () => {} } } };
const store = { spaceDoc: doc, readonly: false, getBlock: () => ({ model: {} }), getParent: () => undefined };
const editor = document.querySelector('#editor');
editor.store = store;
host.binding.editor = () => ({ store, Text: Y.Text });
host.binding.view = () => ({ host: editor, mode: 'page' });
host.binding.docPermission = async () => () => !store.readonly;
host.binding.set(workspace, 'doc');
host.binding.attach(doc, history);
const selection = { workspace: 'workspace', doc: 'doc', id: 'source', offset: 0, selected: 'Paris', length: 5, flavour: 'affine:paragraph', writable: true };
host.actions.read = () => [selection];
const manifest = ${JSON.stringify(manifest)};
const loadPlugin = ${packed ? `async () => {
  const url = URL.createObjectURL(new Blob([${JSON.stringify(packedCode)}], { type: 'text/javascript' }));
  try { return await import(url); } finally { URL.revokeObjectURL(url); }
}` : 'async () => ({ activate })'};
const source = { installed: true, enabled: true, approval: 'fixture-approved', savedApproval: 'fixture-approved', assets: new Map(), base: 'https://example.test/', manifest, load: async () => {
  const plugin = await loadPlugin();
  return { activate: context => { plugin.activate(context); return context; } };
} };
storage.setItem('enabled:' + manifest.id, source.approval);
window.flashcardsReady = (async () => {
  await host.load([source]); await host.start();
  if (host.entries.get(manifest.id)?.status === 'failed') {
    throw new Error('Fixture plugin load failed: ' + host.entries.get(manifest.id)?.reason);
  }
  const context = await host.activate(manifest.id);
  const handle = await context.docs.current();
  context.storage.workspace.set('schedule:doc:unrelated', { doc: 'doc', block: 'unrelated', state: { due: '2030-01-01', reps: 12 } });
  document.querySelector('#draft').onclick = () => context.commands.execute('flashcards.ai');
  window.flashcards = {
    snapshot() { return { text: text.toString(), records: handle.records('source').entries(), schedules: context.storage.workspace.entries(), requests, aborted }; },
    setMode(value) { mode = value; }, setAvailable(value) { provider = value; },
    manual() { return context.commands.execute('flashcards.add', { workspace: 'workspace', doc: 'doc', id: 'source', offset: -1, selected: '' }); },
    change() { text.insert(0, 'Independent '); },
    peers() {
      for (const name of doc.share.keys()) peer.getMap(name);
      for (const name of rootDoc.share.keys()) peerRoot.getMap(name);
      return { doc: doc.toJSON(), peer: peer.toJSON(), root: rootDoc.toJSON(), peerRoot: peerRoot.toJSON() };
    },
    card() { return content(handle, handle.block('source')); },
  };
})();
`;
const compiled = await build({
  stdin: { contents: entry, resolveDir: root, sourcefile: 'flashcards-browser-entry.js' },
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

for (const engine of process.argv.includes('--webkit') ? [webkit] : [chromium, webkit]) {
  const browser = await engine.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
    const errors = [];
    let localBlobRequests = 0;
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const url = route.request().url();
      if (url === 'https://flashcards-fixture.invalid/') {
        return route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body><main id="editor" tabindex="0">Synthetic editor fixture</main><button id="draft">Draft flashcard</button></body></html>' });
      }
      if (url.startsWith('blob:https://flashcards-fixture.invalid/')) {
        localBlobRequests++;
        return route.continue();
      }
      return route.abort();
    });
    await page.goto('https://flashcards-fixture.invalid/');
    await page.addScriptTag({ content: compiled.outputFiles[0].text });
    await page.evaluate(() => window.flashcardsReady);
    const snapshot = () => page.evaluate(() => window.flashcards.snapshot());
    const initial = await snapshot();
    const open = async () => {
      await page.locator('#draft').click();
      await page.getByRole('dialog', { name: 'Draft flashcard with AI' }).waitFor();
    };
    const discard = async () => {
      await page.getByRole('button', { name: 'Discard', exact: true }).click();
      await page.getByRole('dialog').waitFor({ state: 'detached' });
    };
    await open();
    assert.equal((await snapshot()).requests.length, 0);
    await page.getByRole('button', { name: 'Generate draft', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('[aria-label="Question"]').value.length > 0);
    assert.deepEqual((await snapshot()).requests[0].context, [{ label: 'Selected flashcard source', text: 'Paris' }]);
    await page.getByRole('button', { name: 'Save card', exact: true }).evaluate(button => button.click());
    assert.deepEqual((await snapshot()).records, {});
    await page.screenshot({ path: join(output, engine.name() + (packed ? '-packed' : '') + '-draft.png'), animations: 'disabled' });
    await discard();
    assert.deepEqual((await snapshot()).schedules, initial.schedules);

    await page.evaluate(() => window.flashcards.setMode('wait'));
    await open();
    await page.getByRole('button', { name: 'Generate draft', exact: true }).click();
    await page.waitForFunction(() => window.flashcards.snapshot().requests.length === 2);
    await page.getByRole('button', { name: 'Stop', exact: true }).click();
    await page.getByRole('status').filter({ hasText: 'Stopped.' }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Save card', exact: true }).isDisabled(), true);
    assert((await snapshot()).aborted >= 2);
    await page.evaluate(() => window.flashcards.setMode('interrupted'));
    await page.getByRole('button', { name: 'Retry generation', exact: true }).click();
    await page.getByRole('status').filter({ hasText: 'could not finish' }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Save card', exact: true }).isDisabled(), true);
    await discard();

    await page.evaluate(() => { window.flashcards.setMode('complete'); window.flashcards.setAvailable({ available: false, reason: 'unavailable' }); });
    await open();
    await page.getByRole('button', { name: 'Generate draft', exact: true }).click();
    await page.getByRole('status').filter({ hasText: 'not configured' }).waitFor();
    assert.equal((await snapshot()).requests.length, 3);
    await discard();
    await page.evaluate(() => window.flashcards.manual());
    await page.getByRole('dialog', { name: 'Make flashcard', exact: true }).waitFor();
    await page.getByRole('textbox', { name: 'Question', exact: true }).fill('Manual question while AI is unavailable');
    await page.getByRole('button', { name: 'Save card', exact: true }).click();
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    const manual = await snapshot();
    assert.equal(manual.requests.length, 3);
    assert.equal(manual.records.question, 'Manual question while AI is unavailable');
    assert.equal(manual.text, initial.text);
    assert.equal(manual.schedules['schedule:doc:source'].state.reps, 0);
    await page.reload();
    await page.addScriptTag({ content: compiled.outputFiles[0].text });
    await page.evaluate(() => window.flashcardsReady);

    await open();
    await page.getByRole('button', { name: 'Generate draft', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('[aria-label="Question"]').value.length > 0);
    await page.evaluate(() => window.flashcards.change());
    await page.getByRole('status').filter({ hasText: 'Source or permissions changed' }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Save card', exact: true }).isDisabled(), true);
    await discard();
    assert.deepEqual((await snapshot()).records, {});
    assert.deepEqual((await snapshot()).schedules, initial.schedules);

    await page.reload();
    await page.addScriptTag({ content: compiled.outputFiles[0].text });
    await page.evaluate(() => window.flashcardsReady);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.evaluate(() => { document.documentElement.dir = 'rtl'; });
    await open();
    await page.getByRole('button', { name: 'Generate draft', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('[aria-label="Question"]').value.length > 0);
    await page.getByRole('textbox', { name: 'Question', exact: true }).fill('پایتخت فرانسه چیست؟');
    await page.getByRole('textbox', { name: 'Answer', exact: true }).fill('پاریس');
    await page.getByRole('textbox', { name: 'Question', exact: true }).dispatchEvent('keydown', { key: 'Enter', isComposing: true });
    assert.deepEqual((await snapshot()).records, {});
    await page.screenshot({ path: join(output, engine.name() + (packed ? '-packed' : '') + '-narrow-rtl.png'), animations: 'disabled' });
    const box = await page.getByRole('dialog').boundingBox();
    assert(box && box.x >= 0 && box.x + box.width <= 376);
    await page.getByRole('button', { name: 'Save card', exact: true }).focus();
    await page.keyboard.press('Enter');
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    const saved = await snapshot();
    assert.equal(saved.text, initial.text);
    assert.equal(saved.records.question, 'پایتخت فرانسه چیست؟');
    assert.equal(saved.records.answer, 'پاریس');
    assert.deepEqual(saved.schedules['schedule:doc:unrelated'], initial.schedules['schedule:doc:unrelated']);
    assert.equal(saved.schedules['schedule:doc:source'].state.reps, 0);
    const peers = await page.evaluate(() => window.flashcards.peers());
    assert.deepEqual(peers.peer, peers.doc);
    assert.deepEqual(peers.peerRoot, peers.root);
    assert.deepEqual(await page.evaluate(() => window.flashcards.card()), { question: 'پایتخت فرانسه چیست؟', answer: 'پاریس', invalid: false });
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ engine: engine.name(), actualHostAndPlugin: true, packedRenderer: packed, serverChat: chat, localBlobRequests, explicitContextOnly: true, trustedApproval: true, rejectedAndInterruptedInert: true, sourceAndSchedulesPreserved: true, manualWithoutAI: true, peerConvergence: true, narrowRTL: true, pageErrors: errors.length }));
  } finally {
    await browser.close();
  }
}
