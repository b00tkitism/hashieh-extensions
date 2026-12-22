import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const root = resolve(process.argv[2] ?? '/dev/shm/ba-ai/affine');
const output = resolve(process.env.BA_AI_OUTPUT_DIR ?? join(import.meta.dirname, 'android-chat'));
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
const errors = [];
const diagnostics = [];
const operations = [];
const pendingInitial = Promise.withResolvers();
let holdInitial = false;
let initialQueries = 0;
const nativeInsets = () => shell('dumpsys window displays | grep -E "type=(ime|statusBars|navigationBars)"');
const visibleIME = text => text.split('\n').find(line => line.includes('type=ime ') && line.includes('visible=true'));
let hierarchyFailures = 0;
const hierarchy = async () => {
  for (let attempt = 0; attempt < 4; attempt++) {
    const xml = await shell('uiautomator dump /sdcard/ba-ai-window.xml >/dev/null && cat /sdcard/ba-ai-window.xml');
    if (xml.includes('<hierarchy')) return xml;
    await writeFile(join(output, `hierarchy-retry-${++hierarchyFailures}.txt`), xml, { flag: 'wx' });
  }
  throw new Error('Native hierarchy dump did not return XML');
};
const webviewFrame = xml => {
  const node = xml.match(/<node [^>]+>/g)?.find(node =>
    node.includes('class="android.webkit.WebView"') && node.includes(`package="${pkg}"`));
  const bounds = node?.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
  assert(bounds, 'Missing native WebView bounds');
  return bounds.slice(1).map(Number);
};
let page;
try {
  assert.equal(await shell('getprop ro.kernel.qemu'), '1');
  assert.equal(await shell('settings get global airplane_mode_on'), '1');
  page = await (await device.webView({ pkg })).page();
  page.setDefaultTimeout(90000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') diagnostics.push(message.text().slice(0, 350));
  });
  await page.route('**/api/auth/session', route => route.fulfill({ json: { user: null } }));
  await page.route('**/graphql', async route => {
    const operation = route.request().postDataJSON()?.operationName;
    operations.push(operation);
    if (holdInitial && ['getCopilotSessions', 'getCopilotHistories'].includes(operation)) {
      initialQueries++;
      await pendingInitial.promise;
      return route.fulfill({ status: 404 }).catch(() => {});
    }
    return route.fulfill({ status: 404 });
  });
  await page.evaluate(() => localStorage.setItem('app_config', '{"onBoarding":false}'));
  await page.goto('https://localhost/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelector('#app')?.getAttribute('data-version'));
  assert.equal(await page.locator('#app').getAttribute('data-version'), expected);
  const native = await page.evaluate(() => ({
    platform: Capacitor.getPlatform(),
    storage: Capacitor.isPluginAvailable('NbStoreDocStorage'),
    online: navigator.onLine,
    userAgent: navigator.userAgent,
    width: innerWidth,
    height: innerHeight,
    devicePixelRatio,
  }));
  assert.equal(native.platform, 'android');
  assert.equal(native.storage, true);
  assert.equal(native.online, false);
  console.log('Native runtime', JSON.stringify(native));
  const detail = page.getByTestId('detail-page-header-more-button');
  const recent = page.getByTestId('recent-docs');
  const collapsed = recent.locator('[role="switch"][data-collapsed="true"]');
  const welcome = recent.getByTestId('doc-card').filter({ hasText: 'Getting Started' }).first();
  await collapsed.or(welcome).or(detail).filter({ visible: true }).first().waitFor();
  if (await collapsed.isVisible()) await collapsed.click();
  await welcome.or(detail).filter({ visible: true }).first().waitFor();
  if (!(await detail.isVisible())) await welcome.getByTestId('doc-card-header').locator('h3').click();
  await detail.waitFor();
  await page.locator('affine-page-root, affine-edgeless-root').filter({ visible: true }).first().waitFor();
  if (await page.locator('affine-edgeless-root').isVisible()) {
    await detail.click();
    await page.getByTestId('switch-page-mode-button').click();
  }
  await page.locator('editor-host affine-paragraph v-line').first().waitFor();
  const contents = () => page.locator('editor-host').first().evaluate(editor => ({
    id: editor.store.id,
    text: editor.store.getModelsByFlavour('affine:paragraph').map(model => [model.id, model.props.text.toString()]),
  }));
  const before = await contents();
  const opener = page.getByTestId('mobile-ai-chat-button');
  const chat = page.getByTestId('mobile-ai-chat');
  holdInitial = true;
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
  pendingInitial.resolve();
  await page.waitForTimeout(100);
  assert.equal(initialQueries, 1);
  assert.deepEqual(await contents(), before);
  holdInitial = false;
  await opener.click();
  await chat.waitFor();
  const input = chat.getByTestId('chat-panel-input');
  await input.waitFor();
  await chat.getByTestId('chat-panel-history-error').waitFor();
  assert.equal(await input.getAttribute('aria-label'), 'Message to AI');
  await input.fill('');
  await input.evaluate(element => {
    element.blur();
    window.__baImeEvents = [];
    for (const type of ['compositionstart', 'compositionupdate', 'compositionend', 'beforeinput', 'input']) {
      element.addEventListener(type, event => window.__baImeEvents.push({
        type: event.type, data: event.data, inputType: event.inputType,
        composing: event.isComposing, trusted: event.isTrusted,
      }));
    }
  });
  const initialFrame = webviewFrame(await hierarchy());
  const bounds = await input.boundingBox();
  assert(bounds);
  await shell(`input tap ${Math.round(initialFrame[0] + (bounds.x + bounds.width / 2) * native.devicePixelRatio)} ${Math.round(initialFrame[1] + (bounds.y + bounds.height / 2) * native.devicePixelRatio)}`);
  await page.waitForTimeout(2500);
  await screenshot('keyboard');
  const windows = await shell('dumpsys window | grep -E "mCurrentFocus|mInputMethodTarget|mImeLayeringTarget|mImeInputTarget"');
  const keyboard = await shell('dumpsys input_method | grep -E "mInputShown|mIsInputViewShown|mImeWindowVis|mCurMethodId"');
  const xml = await hierarchy();
  await writeFile(join(output, 'keyboard.xml'), xml);
  console.log('Native focus', windows, keyboard);
  const geometry = await page.evaluate(() => {
    const dialog = document.querySelector('[data-testid="mobile-ai-chat"]');
    const input = document.querySelector('[data-testid="chat-panel-input"]');
    return {
      innerHeight, viewportHeight: visualViewport?.height,
      dialog: dialog?.getBoundingClientRect().toJSON(),
      input: input?.getBoundingClientRect().toJSON(),
      focus: document.activeElement?.getAttribute('data-testid'),
      nativeInsets: Object.fromEntries(['top', 'bottom'].map(side => [side,
        getComputedStyle(document.documentElement).getPropertyValue('--safe-area-inset-' + side)])),
      bodyStyle: document.body.style.cssText,
    };
  });
  console.log('Chat geometry', JSON.stringify(geometry));
  const insets = await nativeInsets();
  await writeFile(join(output, 'insets.txt'), insets);
  const ime = visibleIME(insets);
  assert(ime, 'Native IME is not visibly open');
  const imeFrame = ime.match(/frame=\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
  assert(imeFrame);
  const keyboardTop = Number(imeFrame[2]);
  const [webviewLeft, webviewTop] = webviewFrame(xml);
  const inputBottom = webviewTop + geometry.input.bottom * native.devicePixelRatio;
  assert(inputBottom <= keyboardTop, JSON.stringify({ failure: 'Native keyboard covers the chat input', inputBottom, keyboardTop, webviewTop }));
  assert(geometry.input.top >= 0 && geometry.dialog.bottom <= geometry.viewportHeight + 1);
  assert.equal(Number(imeFrame[3]), 720);
  assert.equal(Number(imeFrame[4]), 1600);
  for (const [horizontal, vertical] of [[430, 1248], [180, 1146], [646, 1248], [646, 1248], [610, 1146], [360, 1450]]) {
    await shell(`input tap ${horizontal} ${vertical}`);
    await page.waitForTimeout(100);
  }
  await page.waitForFunction(() => document.querySelector('[data-testid="chat-panel-input"]')?.value.toLowerCase() === 'hello ');
  const events = await page.evaluate(() => window.__baImeEvents);
  await writeFile(join(output, 'ime-events.json'), JSON.stringify(events, null, 2));
  assert(events.filter(event => event.type === 'input' && event.trusted).length >= 6);
  assert(events.every(event => event.trusted));
  assert(!operations.some(operation => /createCopilot(Session|Message)/.test(operation ?? '')));
  await screenshot('composed');
  const composed = await input.boundingBox();
  const horizontal = Math.round(webviewLeft + (composed.x + 14) * native.devicePixelRatio);
  const vertical = Math.round(webviewTop + (composed.y + composed.height / 2) * native.devicePixelRatio);
  await shell(`input swipe ${horizontal} ${vertical} ${horizontal} ${vertical} 1200`);
  await page.waitForFunction(() => {
    const input = document.querySelector('[data-testid="chat-panel-input"]');
    return input && input.selectionEnd > input.selectionStart;
  });
  const selection = await input.evaluate(element => ({ start: element.selectionStart, end: element.selectionEnd, text: element.value.slice(element.selectionStart, element.selectionEnd) }));
  assert.equal(selection.text.toLowerCase().trim(), 'hello');
  await screenshot('selection');
  await shell(`input tap ${Math.round(webviewLeft + (composed.x + 110) * native.devicePixelRatio)} ${vertical}`);
  await page.waitForFunction(() => {
    const input = document.querySelector('[data-testid="chat-panel-input"]');
    return input && input.selectionEnd === input.selectionStart;
  });
  await shell('input keyevent BACK');
  for (let attempt = 0; attempt < 20 && visibleIME(await nativeInsets()); attempt++) await page.waitForTimeout(250);
  assert(!visibleIME(await nativeInsets()), 'First native Back should hide the IME');
  assert(await chat.isVisible(), 'Hiding the keyboard must not dismiss chat');
  await chat.getByRole('button', { name: 'Chat history', exact: true }).click();
  const history = page.locator('ai-session-history');
  await history.getByRole('alert').waitFor();
  await shell('input keyevent BACK');
  await history.waitFor({ state: 'detached' });
  assert(await chat.isVisible(), 'History Back must not dismiss its parent chat');
  await shell('input keyevent BACK');
  await chat.waitFor({ state: 'detached' });
  assert.equal(await page.locator('#app').evaluate(element => element.inert), false);
  await page.getByTestId('mobile-ai-chat-button').click();
  await input.waitFor();
  assert.equal((await input.inputValue()).toLowerCase(), 'hello ');
  await chat.getByRole('button', { name: 'Close', exact: true }).click();
  await chat.waitFor({ state: 'detached' });
  assert.deepEqual(await contents(), before);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ build: expected, serial: device.serial(), nativeStorage: true, initialHistoryTransportAbort: true, realGboardTyping: true, trustedCompositionEvents: events.filter(event => event.type.startsWith('composition') && event.trusted).length, nativeLongPressSelection: selection, nativeBackOrder: ['keyboard', 'history', 'chat'], draftPreserved: true, originalDocumentIntact: true, pageErrors: errors.length, realProvider: false }));
} catch (error) {
  if (page) {
    await writeFile(join(output, 'failure-ime-events.json'), JSON.stringify(await page.evaluate(() => window.__baImeEvents ?? []), null, 2)).catch(() => {});
  }
  console.error({ errors, diagnostics: diagnostics.slice(-12), body: page ? (await page.locator('body').innerText()).slice(-1800) : '' });
  await screenshot('failure').catch(() => {});
  throw error;
} finally {
  pendingInitial.resolve();
  await device.close();
}
