import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const fork = resolve(process.argv[2]);
const sdk = resolve(process.env.BA_SDK_ROOT ?? '/dev/shm/ba-ai/extensions');
const output = resolve(process.env.BA_AI_OUTPUT_DIR);
const expected = process.env.BA_AI_BUILD ?? 'aiwork012';
const phase = process.env.BA_PLUGIN_PHASE ?? 'install';
assert(['install', 'offline'].includes(phase));
const catalogPath = resolve(process.env.BA_PLUGIN_CATALOG ?? join(sdk, 'marketplace/catalog'));
const base = 'https://native-plugins-fixture.invalid/web';
const feed = base + '/plugins/';
const pkg = 'ir.abnoos.betteraffine';
const { _android } = createRequire(join(fork, 'package.json'))('playwright');
const { marketplace } = await import(pathToFileURL(join(sdk, 'marketplace/server.mjs')));
const { savedApproval } = await import(pathToFileURL(join(fork, 'packages/frontend/plugin-host/test/catalog-fixture.mjs')));
const catalogBytes = await readFile(join(catalogPath, 'index.json'));
const catalog = JSON.parse(catalogBytes);
const ids = ['annotations', 'block-index', 'flashcards', 'linked', 'workbench', 'excalidraw', 'graph'].map(name => 'ir.abnoos.' + name);
assert.deepEqual(catalog.map(entry => entry.id).sort(), [...ids].sort());
const manifests = new Map(await Promise.all(catalog.map(async entry => {
  const manifest = JSON.parse(await readFile(join(catalogPath, entry.id, 'affine-plugin.json')));
  assert.equal(manifest.sdkVersion, '1.0.0');
  return [entry.id, manifest];
})));
const devices = await _android.devices({ port: Number(process.env.BA_ANDROID_PORT), omitDriverInstall: true });
assert.equal(devices.length, 1);
const [device] = devices;
assert.equal(device.serial(), 'emulator-5588');
device.setDefaultTimeout(60000);
await mkdir(output, { recursive: true });
const data = await mkdtemp('/dev/shm/ba-ai-native-market-');
const server = marketplace({ token: randomUUID(), data, roots: [catalogPath] });
await new Promise(done => server.listen(0, '127.0.0.1', done));
const local = `http://127.0.0.1:${server.address().port}/web/plugins/`;
const requests = [];
const approvals = [];
const errors = [];
const diagnostics = [];
let offline = phase === 'offline';
let page;
const shell = async command => (await device.shell(command)).toString().trim();
const screenshot = async name => writeFile(join(output, name + '.png'), await device.screenshot());
const isMetadata = name => name === 'index.json' || name.endsWith('/affine-plugin.json');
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
  await page.route('**/graphql', route => route.fulfill({ status: 404 }));
  await page.route(feed + '**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const name = url.pathname.slice('/web/plugins/'.length);
    assert.equal(request.method(), 'GET');
    assert.equal(await request.headerValue('authorization'), null);
    assert.equal(await request.headerValue('cookie'), null);
    if (name !== 'index.json') {
      const [id, ...parts] = name.split('/');
      const entry = catalog.find(entry => entry.id === id);
      assert(entry, 'Unknown plugin download');
      assert.equal(url.searchParams.get('sha256'), entry.files[parts.join('/')]);
      assert(entry.files[parts.join('/')]);
    }
    requests.push({ name, offline });
    if (offline) return route.abort();
    const response = await fetch(local + name + url.search);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('access-control-allow-origin'), '*');
    return route.fulfill({
      contentType: response.headers.get('content-type'),
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: Buffer.from(await response.arrayBuffer()),
    });
  });
  await page.locator('#app[data-version]').waitFor();
  assert.equal(await page.locator('#app').getAttribute('data-version'), expected);
  const native = await page.evaluate(() => ({
    platform: Capacitor.getPlatform(), storage: Capacitor.isPluginAvailable('NbStoreDocStorage'),
    online: navigator.onLine, server: localStorage.getItem('affine:trusted-plugin-server'),
  }));
  assert.equal(native.platform, 'android');
  assert.equal(native.storage, true);
  assert.equal(native.online, false);
  console.log('Native catalog runtime', JSON.stringify({ build: expected, phase, ...native }));
  const button = (name, scope = page) => scope.getByRole('button', { name, exact: true });
  const row = id => page.locator(`article[data-plugin="ir.abnoos.${id}"]`);
  const active = page.locator('article[data-plugin][data-enabled=true]');
  const settings = async () => {
    if (await button('Add plugin').isVisible()) return;
    const home = page.getByTestId('settings-button');
    const detail = page.getByTestId('detail-page-header-more-button');
    await home.or(detail).filter({ visible: true }).first().waitFor();
    if (await detail.isVisible()) await page.getByTestId('page-header-back').click();
    await home.click();
    await button('Add plugin').waitFor();
  };
  const confirm = async (control, required, accepted = true, id) => {
    const decision = page.waitForEvent('dialog').then(async dialog => {
      try {
        assert.equal(dialog.type(), 'confirm');
        for (const text of required) assert(dialog.message().includes(text), `Missing approval text: ${text}`);
      } catch (error) {
        await dialog.dismiss();
        throw error;
      }
      if (accepted) await dialog.accept();
      else await dialog.dismiss();
      approvals.push({ id: id ?? 'catalog-server', accepted, required });
    });
    await Promise.all([decision, control.click()]);
  };
  const approval = id => {
    const entry = catalog.find(entry => entry.id === id);
    const manifest = manifests.get(id);
    const required = [manifest.name, manifest.version, savedApproval(base, entry)];
    if (manifest.capabilities.includes('ai.generate')) required.push('ai.generate: Send explicitly supplied text to AFFiNE AI. May use your AI quota.');
    if (manifest.capabilities.includes('ai.tools')) required.push('ai.tools: Expose plugin actions and their results to AFFiNE chat. Edits require separate confirmation.');
    return required;
  };
  const reload = async action => {
    await Promise.all([page.waitForEvent('domcontentloaded'), action()]);
    await settings();
    assert.equal(await page.locator('#app').getAttribute('data-version'), expected);
  };
  const installed = async count => {
    await page.waitForFunction(count => document.querySelectorAll('article[data-plugin][data-enabled=true]').length === count, count);
    assert.equal(await page.locator('article[data-installed=true]').count(), count);
    assert.deepEqual(await page.locator('.ext-settings [role="alert"]').allTextContents(), []);
  };

  await settings();
  if (phase === 'install') {
    assert.equal(native.server, null, 'Use the owned pristine AI test profile, not an existing installation');
    assert.equal(await page.locator('article[data-plugin]').count(), 0);
    await screenshot('empty');
    await button('Add plugin').click();
    await page.getByLabel('HTTPS catalog URL').fill(feed + 'index.json');
    await reload(() => confirm(button('Save and reload'), [feed]));
    await button('Install', row('block-index')).waitFor();
    assert.equal(await page.locator('article[data-plugin]').count(), 7);
    assert.equal(await active.count(), 0);
    assert.equal(await page.locator('article[data-installed=true]').count(), 0);
    assert(requests.every(request => isMetadata(request.name)));
    assert(await button('Install', row('linked')).isDisabled());
    assert(await button('Install', row('workbench')).isDisabled());
    const beforeCancel = requests.length;
    await confirm(button('Install', row('flashcards')), approval('ir.abnoos.flashcards'), false, 'ir.abnoos.flashcards');
    assert.equal(await active.count(), 0);
    assert(requests.slice(beforeCancel).every(request => isMetadata(request.name)));
    console.log('Seven available, zero installed; cancelled AI-generation permission made no code requests');
    for (const key of ['block-index', 'linked', 'workbench', 'flashcards', 'annotations', 'graph', 'excalidraw']) {
      const id = 'ir.abnoos.' + key;
      const action = () => confirm(button('Install', row(key)), approval(id), true, id);
      if (key === 'linked') await reload(action);
      else await action();
      await button('Disable', row(key)).waitFor();
      assert.equal(await row(key).getAttribute('data-enabled'), 'true');
      assert.deepEqual(await row(key).getByRole('alert').allTextContents(), []);
      if (key === 'block-index') assert(await button('Install', row('linked')).isEnabled());
      console.log('Approved and enabled', id, manifests.get(id).version);
    }
    await installed(7);
    assert.equal(approvals.filter(item => item.accepted && item.id !== 'catalog-server').length, 7);
    assert.equal(requests.filter(request => request.name.endsWith('.part')).length, 16);
    await screenshot('approved');
    offline = true;
    const beforeOffline = requests.length;
    await reload(() => page.reload({ waitUntil: 'domcontentloaded' }));
    await installed(7);
    assert.deepEqual(requests.slice(beforeOffline).map(request => request.name), ['index.json']);
    await button('Disable', row('graph')).click();
    await button('Enable', row('graph')).waitFor();
    assert.equal(await active.count(), 6);
    await confirm(button('Enable', row('graph')), approval('ir.abnoos.graph'), true, 'ir.abnoos.graph');
    await installed(7);
    assert(requests.slice(beforeOffline).every(request => request.name === 'index.json'));
    console.log('Seven packages restored offline; disabled Graph stays disabled until explicit reapproval');
  } else {
    assert(native.server?.startsWith(base));
    await installed(7);
    console.log('Cold-started native process restores all seven installed packages without an available catalog');
    await reload(() => page.reload({ waitUntil: 'domcontentloaded' }));
    await installed(7);
    assert(requests.length > 0);
    assert(requests.every(request => request.name === 'index.json' && request.offline));
  }
  await screenshot('offline');
  assert.deepEqual(errors, []);
  const report = {
    build: expected, phase, serial: device.serial(), catalogSha256: createHash('sha256').update(catalogBytes).digest('hex'),
    entries: catalog.map(entry => ({ id: entry.id, version: entry.version, zipSha256: entry.zipSha256 })),
    enabled: await active.count(), approvals, requests, nativeStorage: true, modelProvider: false, pageErrors: errors,
  };
  await writeFile(join(output, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ build: expected, phase, enabled: report.enabled, realMarketplaceHandler: true, explicitApprovals: approvals.length, offlineRestore: true, pageErrors: errors.length }));
} catch (error) {
  console.error({ errors, diagnostics: diagnostics.slice(-12), requests: requests.slice(-25), approvals, body: page ? (await page.locator('body').innerText()).slice(-2500) : '' });
  await screenshot('failure').catch(() => {});
  await writeFile(join(output, 'failure.json'), JSON.stringify({ errors, approvals, requests }, null, 2)).catch(() => {});
  throw error;
} finally {
  await device.close();
  await new Promise(done => server.close(done));
  await rm(data, { recursive: true, force: true });
}
