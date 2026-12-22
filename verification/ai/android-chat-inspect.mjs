import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const root = resolve(process.argv[2]);
const output = resolve(process.env.BA_AI_OUTPUT_DIR);
const { _android } = createRequire(join(root, 'package.json'))('playwright');
const devices = await _android.devices({ port: Number(process.env.BA_ANDROID_PORT), omitDriverInstall: true });
assert.equal(devices.length, 1);
const [device] = devices;
assert.equal(device.serial(), 'emulator-5588');
await mkdir(output, { recursive: true });
try {
  const page = await (await device.webView({ pkg: 'ir.abnoos.betteraffine' })).page();
  if (process.env.BA_IME_DIAGNOSTIC === '1') {
    await page.evaluate(() => {
      window.__baImeEvents.length = 0;
      window.AffineAndroidIME.setEditorFocused(false);
    });
    for (const [horizontal, vertical] of [[430, 1248], [180, 1146], [646, 1248], [646, 1248], [610, 1146], [360, 1450]]) {
      await device.shell(`input tap ${horizontal} ${vertical}`);
      await page.waitForTimeout(100);
    }
  }
  const result = await page.evaluate(() => ({
    events: window.__baImeEvents,
    input: document.querySelector('[data-testid="chat-panel-input"]')?.outerHTML,
    value: document.querySelector('[data-testid="chat-panel-input"]')?.value,
  }));
  await writeFile(join(output, 'inspection.json'), JSON.stringify(result, null, 2));
  console.log('Diagnostic focus override:', process.env.BA_IME_DIAGNOSTIC === '1');
  console.log(JSON.stringify(result));
} finally {
  await device.close();
}
