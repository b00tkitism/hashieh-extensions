import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const root = resolve(process.argv[2]);
const output = resolve(process.env.BA_AI_OUTPUT_DIR);
const expected = process.env.BA_AI_BUILD ?? 'aiwork012';
const pkg = 'ir.abnoos.betteraffine';
const { _android } = createRequire(join(root, 'package.json'))('playwright');
const devices = await _android.devices({ port: Number(process.env.BA_ANDROID_PORT), omitDriverInstall: true });
assert.equal(devices.length, 1);
const [device] = devices;
assert.equal(device.serial(), 'emulator-5588');
device.setDefaultTimeout(60000);
await mkdir(output, { recursive: true });
const shell = async command => (await device.shell(command)).toString().trim();
const screenshot = async name => writeFile(join(output, name + '.png'), await device.screenshot());
const nativeInsets = () => shell('dumpsys window displays | grep -E "type=(ime|statusBars|navigationBars)"');
const visibleIME = text => text.split('\n').find(line => line.includes('type=ime ') && line.includes('visible=true'));
const errors = [];
let page;
let fixture;
try {
  assert.equal(await shell('getprop ro.kernel.qemu'), '1');
  assert.equal(await shell('settings get global airplane_mode_on'), '1');
  page = await (await device.webView({ pkg })).page();
  page.setDefaultTimeout(60000);
  page.on('pageerror', error => errors.push(error.message));
  assert.equal(await page.locator('#app').getAttribute('data-version'), expected);
  assert.equal(await page.getByTestId('mobile-ai-chat').count(), 0);
  const detail = page.getByTestId('detail-page-header-more-button');
  const recent = page.getByTestId('recent-docs');
  const collapsed = recent.locator('[role="switch"][data-collapsed="true"]');
  const welcome = recent.getByTestId('doc-card').filter({ hasText: 'Getting Started' }).first();
  await collapsed.or(welcome).or(detail).filter({ visible: true }).first().waitFor();
  if (await collapsed.isVisible()) await collapsed.click();
  await welcome.or(detail).filter({ visible: true }).first().waitFor();
  if (!(await detail.isVisible())) await welcome.getByTestId('doc-card-header').locator('h3').click();
  await page.locator('affine-page-root, affine-edgeless-root').filter({ visible: true }).first().waitFor();
  if (await page.locator('affine-edgeless-root').isVisible()) {
    await detail.click();
    await page.getByTestId('switch-page-mode-button').click();
  }
  await page.locator('affine-page-root').waitFor();
  await page.locator('editor-host affine-paragraph v-line').first().waitFor();
  fixture = await page.locator('editor-host').first().evaluate(editor => {
    const store = editor.store;
    const note = store.getModelsByFlavour('affine:note')[0];
    if (!note) throw new Error('Missing document note');
    const before = store.getModelsByFlavour('affine:paragraph').map(model => [model.id, model.props.text.toString()]);
    const blockId = store.addBlock('affine:paragraph', {}, note);
    return { docId: store.id, blockId, before, pixelRatio: devicePixelRatio };
  });
  const paragraph = page.locator(`affine-paragraph[data-block-id="${fixture.blockId}"]`);
  await paragraph.waitFor();
  await paragraph.scrollIntoViewIfNeeded();
  await paragraph.locator('rich-text').evaluate(element => {
    window.__baEditorEvents = [];
    for (const type of ['beforeinput', 'input', 'compositionstart', 'compositionend']) {
      element.addEventListener(type, event => window.__baEditorEvents.push({
        type: event.type, data: event.data, inputType: event.inputType,
        composing: event.isComposing, trusted: event.isTrusted,
      }));
    }
  });
  const xml = await shell('uiautomator dump /sdcard/ba-ai-editor.xml >/dev/null && cat /sdcard/ba-ai-editor.xml');
  const webview = xml.match(/<node [^>]+>/g)?.find(node =>
    node.includes('class="android.webkit.WebView"') && node.includes(`package="${pkg}"`));
  const nativeFrame = webview?.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
  assert(nativeFrame);
  const [webviewLeft, webviewTop] = nativeFrame.slice(1).map(Number);
  const editorBounds = () => paragraph.locator('rich-text').evaluate(element => {
    const editorRoot = element.inlineEditor?.rootElement;
    if (!editorRoot) throw new Error('Missing inline editor root');
    return editorRoot.getBoundingClientRect().toJSON();
  });
  const touch = async (bounds, offset = 14, duration = 0) => {
    const horizontal = Math.round(webviewLeft + (bounds.x + offset) * fixture.pixelRatio);
    const vertical = Math.round(webviewTop + (bounds.y + bounds.height / 2) * fixture.pixelRatio);
    await shell(duration ? `input swipe ${horizontal} ${vertical} ${horizontal} ${vertical} ${duration}` : `input tap ${horizontal} ${vertical}`);
  };
  await touch(await editorBounds());
  for (let attempt = 0; attempt < 20 && !visibleIME(await nativeInsets()); attempt++) await page.waitForTimeout(250);
  assert(visibleIME(await nativeInsets()), 'Editor touch did not open the native keyboard');
  await paragraph.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  const bounds = await editorBounds();
  const keyboardFrame = visibleIME(await nativeInsets()).match(/frame=\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
  assert(keyboardFrame);
  assert(webviewTop + bounds.bottom * fixture.pixelRatio <= Number(keyboardFrame[2]));
  assert(await paragraph.evaluate(element => element.contains(document.activeElement)));
  for (const [horizontal, vertical] of [[430, 1248], [180, 1146], [646, 1248], [646, 1248], [610, 1146], [360, 1450]]) {
    await shell(`input tap ${horizontal} ${vertical}`);
    await page.waitForTimeout(100);
  }
  const text = () => paragraph.evaluate(element => element.model.props.text.toString());
  await page.waitForFunction(blockId => document.querySelector(`affine-paragraph[data-block-id="${blockId}"]`)?.model.props.text.toString().toLowerCase() === 'hello ', fixture.blockId);
  await screenshot('typed');
  await shell('input tap 646 1351');
  await page.waitForFunction(blockId => document.querySelector(`affine-paragraph[data-block-id="${blockId}"]`)?.model.props.text.toString().toLowerCase() === 'hello', fixture.blockId);
  await touch(await editorBounds(), 14, 1200);
  await page.waitForFunction(() => document.getSelection()?.toString().toLowerCase() === 'hello');
  await screenshot('selection');
  await shell('input tap 646 1351');
  await page.waitForFunction(blockId => document.querySelector(`affine-paragraph[data-block-id="${blockId}"]`)?.model.props.text.toString() === '', fixture.blockId);
  const events = await page.evaluate(() => window.__baEditorEvents);
  await writeFile(join(output, 'events.json'), JSON.stringify(events, null, 2));
  assert(events.some(event => event.type === 'beforeinput' && event.inputType === 'insertText' && event.trusted));
  assert.equal(await text(), '');
  await shell('input keyevent BACK');
  for (let attempt = 0; attempt < 20 && visibleIME(await nativeInsets()); attempt++) await page.waitForTimeout(250);
  assert(!visibleIME(await nativeInsets()));
  assert(await page.getByTestId('detail-page-header-more-button').isVisible());
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ build: expected, serial: device.serial(), realGboardTyping: true, richTextDeletion: true, nativeLongPressSelection: true, selectionDeletion: true, nativeBackHidesIME: true, pageErrors: errors.length }));
} catch (error) {
  await screenshot('failure').catch(() => {});
  if (page) {
    await writeFile(join(output, 'failure.json'), JSON.stringify(await page.evaluate(() => ({
      events: window.__baEditorEvents,
      selection: document.getSelection()?.toString(),
      focus: document.activeElement?.outerHTML.slice(0, 1000),
    })), null, 2)).catch(() => {});
  }
  throw error;
} finally {
  try {
    if (fixture && page) {
      const restored = await page.locator('editor-host').first().evaluate((editor, fixture) => {
        if (editor.store.id !== fixture.docId) throw new Error('Changed document during editor test');
        const model = editor.store.getBlock(fixture.blockId)?.model;
        if (model) editor.store.deleteBlock(model);
        return editor.store.getModelsByFlavour('affine:paragraph').map(model => [model.id, model.props.text.toString()]);
      }, fixture);
      assert.deepEqual(restored, fixture.before);
      console.log('Original document restored; only the appended synthetic paragraph was removed');
    }
  } finally {
    await device.close();
  }
}
