// Run from the SDK checkout. Only a new synthetic browser profile is used.
// node test/integration/record-cache-browser.mjs ../affine
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";

const checkout = resolve(process.argv[2] ?? "../affine");
const require = createRequire(join(checkout, "package.json"));
const { build } = require("esbuild");
const source = join(checkout, "packages/frontend/plugin-host/src/record-offline-storage.ts");
const bundle = await build({
  entryPoints: [source], globalName: "recordPages", platform: "browser",
  bundle: true, write: false, format: "iife",
});
const profile = await mkdtemp(join(tmpdir(), "clients-record-cache-"));
const origin = "https://offline.fixture.invalid/";
const pageKey = "sample-device-only";
const digest = "sha256:" + "1".repeat(64);

async function launch(offline, check) {
  const context = await chromium.launchPersistentContext(profile, {
    executablePath: process.env.CHROMIUM_EXECUTABLE,
    offline, headless: true,
  });
  try {
    await context.route("**/*", route => route.request().url() === origin
      ? route.fulfill({ contentType: "text/html", body: "<title>Offline fixture</title>" })
      : route.abort());
    const page = await context.newPage();
    await page.goto(origin);
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    await page.evaluate(({ digest, pageKey }) => {
      const storage = {
        getItem: key => localStorage.getItem(key),
        removeItem: key => localStorage.removeItem(key),
        setItem: (key, value) => localStorage.setItem(key, value),
        keys: () => Object.keys(localStorage),
      };
      self.pages = {
        storage,
        slot: (index, subject = "alice") => recordPages.pageSlot(
          storage, "org.example.pages",
          JSON.stringify([subject, pageKey, index]), digest,
        ),
        db: () => new Promise((resolve, reject) => {
          const opened = indexedDB.open("affine-host:record-pages:v1");
          opened.onerror = () => reject(opened.error);
          opened.onsuccess = () => {
            const db = opened.result;
            const request = db.transaction("local").objectStore("local").getAll();
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
            db.close();
          };
        }),
        active: (id, release) => id === "org.example.pages" && digest === release,
      };
    }, { digest, pageKey });
    assert.equal(await page.evaluate(() => navigator.onLine), !offline);
    return await check(page);
  } finally {
    await context.close();
  }
}

const result = await launch(false, async page => page.evaluate(async () => {
  const { storage, slot, db } = pages;
  if (!await recordPages.protectedPages(storage)) throw new Error("Cannot clone device keys");
  const now = Date.now();
  const items = index => [{
    type: "sample", id: String(index), schemaVersion: 1,
    values: { title: "synthetic-کتاب" }, version: "synthetic",
  }];
  for (let index = 0; index < 4; index++)
    await (await slot(index)).save(items(index), now, now + 120000, () => {});
  const limit = await (await slot(4)).save(items(4), now, now + 120000, () => {})
    .then(() => "unbounded", error => error.code);
  await (await slot(0)).save(items(10), now, now + 120000, () => {});
  const sealed = await db();
  return {
    limit, rows: sealed.length,
    plaintext: JSON.stringify([localStorage, sealed]).includes("synthetic-کتاب"),
    protected: sealed.every(row => !row.key.extractable && row.key.algorithm.name === "AES-GCM"),
    exportable: await crypto.subtle.exportKey("raw", sealed[0].key).then(() => true, () => false),
  };
}));
assert.deepEqual(result, { limit: "limit", rows: 4, plaintext: false, protected: true, exportable: false });

await launch(true, async page => {
  const restored = await page.evaluate(async () => {
    const { storage, slot, active } = pages;
    recordPages.followRecordPages(storage, active);
    const first = (await slot(0)).restore(() => {});
    const [item] = await first.read();
    const wrongAccount = await slot(0, "bob").then(value => value.restore(() => {}))
      .then(() => "leaked", error => error.code);
    await (await slot(0)).forget();
    const forgotten = await first.read().then(() => "leaked", error => error.code);
    return { item: [item.id, item.values.title], wrongAccount, forgotten };
  });
  assert.deepEqual(restored, { item: ["10", "synthetic-کتاب"], wrongAccount: "not_found", forgotten: "stale" });
  await page.context().setOffline(false);
  await page.waitForFunction(async () => pages.storage.keys().length === 0 && (await pages.db()).length === 0);
});
console.log("Y07 Chromium verified encrypted storage across process restart, bounds, isolation and reconnect cleanup");

// A device can evict one database entry while retaining local storage.
// Keep another page in the same profile to catch overbroad recovery.
await launch(false, async page => {
  const count = await page.evaluate(async () => {
    const { storage, slot, db } = pages;
    const save = async index => {
      const now = Date.now();
      await (await slot(index)).save([{
        type: "sample", id: String(index), schemaVersion: 1,
        values: { title: "کوچک" }, version: "synthetic",
      }], now, now + 120000, () => {});
    };
    await save(0);
    const { token } = JSON.parse(storage.getItem(storage.keys()[0]));
    await save(1);
    await new Promise((resolve, reject) => {
      const opened = indexedDB.open("affine-host:record-pages:v1");
      opened.onerror = () => reject(opened.error);
      opened.onsuccess = () => {
        const db = opened.result;
        const transaction = db.transaction("local", "readwrite");
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error);
        transaction.objectStore("local").delete(token);
        db.close();
      };
    });
    return [storage.keys().length, (await db()).length];
  });
  assert.deepEqual(count, [2, 1]);
});
await launch(true, async page => {
  const recovery = await page.evaluate(async () => {
    const { storage, slot, db } = pages;
    const missing = await slot(0);
    const lost = await missing.restore(() => {}).read().then(() => "read", e => e.code);
    const again = await slot(0).then(page => page.restore(() => {}))
      .then(() => "restored", e => e.code);
    const remaining = await slot(1);
    const [item] = await remaining.restore(() => {}).read();
    const available = await recordPages.protectedPages({
      ...storage, keys() { throw new DOMException("Storage denied", "SecurityError"); },
    });
    const retained = storage.keys().length;
    await remaining.forget();
    return { lost, again, item: item.id, available, retained,
      left: [storage.keys().length, (await db()).length] };
  });
  assert.deepEqual(recovery, {
    lost: "stale", again: "not_found", item: "1", available: false, retained: 1, left: [0, 0],
  });
});
console.log("Z14 Chromium verified partial eviction, isolated cleanup and storage denial");
