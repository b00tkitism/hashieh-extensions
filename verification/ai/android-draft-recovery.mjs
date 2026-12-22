import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

const fork = resolve(process.argv[2]);
const output = resolve(process.env.BA_AI_OUTPUT_DIR);
const build = process.env.BA_AI_BUILD;
const phase = process.env.BA_RECOVERY_PHASE ?? "workflow";
assert.match(build, /^aiwork[0-9]{3}$/);
assert(["workflow", "reopen", "layout"].includes(phase));
const prior =
  phase !== "workflow"
    ? JSON.parse(await readFile(process.env.BA_RECOVERY_REPORT, "utf8"))
    : undefined;
if (prior) {
  assert.equal(prior.build, process.env.BA_RECOVERY_BASE_BUILD ?? build);
  assert.equal(prior.serial, "emulator-5588");
}
const prefix = prior?.prefix ?? `BADraft${randomBytes(5).toString("hex")}`;
assert.match(prefix, /^BADraft[a-f0-9]{10}$/);
const pkg = "ir.abnoos.betteraffine";
const digest = (value) => createHash("sha256").update(value).digest("hex");
const { _android } = createRequire(join(fork, "package.json"))("playwright");
const devices = await _android.devices({
  port: Number(process.env.BA_ANDROID_PORT),
  omitDriverInstall: true,
});
assert.equal(devices.length, 1);
const [device] = devices;
assert.equal(device.serial(), "emulator-5588");
device.setDefaultTimeout(60000);
await mkdir(output, { recursive: false });
const shell = async (command) => (await device.shell(command)).toString().trim();
const screenshot = async (name) =>
  writeFile(join(output, `${name}.png`), await device.screenshot());
const report = {
  ...prior,
  build,
  phase,
  prefix,
  serial: device.serial(),
  checks: [],
  realProvider: false,
  pageErrors: null,
  originalDocumentIntact: false,
  observerRemoved: false,
};
const errors = [];
let page;
const checkpoint = (text) => {
  report.checks.push(text);
  console.log(text);
};
const hierarchy = async () => {
  for (let attempt = 0; attempt < 8; attempt++) {
    const xml = await shell(
      "uiautomator dump /sdcard/ba-ai-draft-window.xml >/dev/null && cat /sdcard/ba-ai-draft-window.xml",
    );
    if (xml.includes("<hierarchy")) return xml;
  }
  throw new Error("No native UI hierarchy");
};
const nodes = (xml) => xml.match(/<node [^>]+>/g) ?? [];
const pickerNodes = (xml) => nodes(xml).filter((node) => /package="[^"]*documentsui"/i.test(node));
const nativeBounds = (node) => {
  const match = node?.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
  assert(match, "Missing native bounds");
  return match.slice(1).map(Number);
};
const tapNode = async (node) => {
  const [left, top, right, bottom] = nativeBounds(node);
  await shell(`input tap ${Math.floor((left + right) / 2)} ${Math.floor((top + bottom) / 2)}`);
};
const imeVisible = async () =>
  /type=ime .*visible=true/.test(await shell("dumpsys window displays"));
const hideKeyboard = async () => {
  if (await imeVisible()) {
    await shell("input keyevent BACK");
    for (let attempt = 0; attempt < 20 && (await imeVisible()); attempt++)
      await page.waitForTimeout(100);
    assert.equal(await imeVisible(), false);
  }
};
const tap = async (locator) => {
  await hideKeyboard();
  await locator.click({ trial: true });
  const xml = await hierarchy();
  const [left, top] = nativeBounds(
    nodes(xml).find(
      (node) =>
        node.includes('class="android.webkit.WebView"') && node.includes(`package="${pkg}"`),
    ),
  );
  const bounds = await locator.boundingBox();
  assert(bounds);
  const scale = await page.evaluate(() => devicePixelRatio);
  await shell(
    `input tap ${Math.round(left + (bounds.x + bounds.width / 2) * scale)} ${Math.round(top + (bounds.y + bounds.height / 2) * scale)}`,
  );
};
const waitPicker = async () => {
  for (let attempt = 0; attempt < 8; attempt++) {
    const xml = await hierarchy();
    if (pickerNodes(xml).length) return xml;
  }
  throw new Error("Actual Android file picker did not open");
};
const downloads = async () => {
  let xml = await waitPicker();
  const roots = pickerNodes(xml).find((node) => node.includes('content-desc="Show roots"'));
  assert(roots);
  await tapNode(roots);
  xml = await hierarchy();
  await tapNode(pickerNodes(xml).find((node) => node.includes('text="Downloads"')));
  return waitPicker();
};
const filename = (suffix) => `${prefix}${suffix}.json`;
const readDownload = async (name) => {
  assert.match(name, /^BADraft[a-f0-9]{10}[A-Za-z]+\.json$/);
  return device.shell(`cat /sdcard/Download/${name}`);
};
const cacheEmpty = async () =>
  assert.equal(await shell(`run-as ${pkg} ls -A cache/file-saver`), "");

try {
  assert.equal(await shell("getprop ro.kernel.qemu"), "1");
  assert.equal(await shell("settings get global airplane_mode_on"), "1");
  page = await (await device.webView({ pkg })).page();
  page.setDefaultTimeout(90000);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/api/auth/session", (route) => route.fulfill({ json: { user: null } }));
  await page.route("**/graphql", (route) => route.fulfill({ status: 404 }));
  await page.goto("https://localhost/", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.querySelector("#app")?.getAttribute("data-version"));
  assert.equal(await page.locator("#app").getAttribute("data-version"), build);
  const native = await page.evaluate(() => ({
    platform: Capacitor.getPlatform(),
    storage: Capacitor.isPluginAvailable("NbStoreDocStorage"),
    online: navigator.onLine,
  }));
  assert.deepEqual(native, { platform: "android", storage: true, online: false });
  const detail = page.getByTestId("detail-page-header-more-button");
  const recent = page.getByTestId("recent-docs");
  const collapsed = recent.locator('[role="switch"][data-collapsed="true"]');
  const welcome = recent.getByTestId("doc-card").filter({ hasText: "Getting Started" }).first();
  await collapsed.or(welcome).or(detail).filter({ visible: true }).first().waitFor();
  if (await collapsed.isVisible()) await tap(collapsed);
  await welcome.or(detail).filter({ visible: true }).first().waitFor();
  if (!(await detail.isVisible())) await tap(welcome.getByTestId("doc-card-header").locator("h3"));
  await page.locator("editor-host").first().waitFor();
  const documentState = () =>
    page
      .locator("editor-host")
      .first()
      .evaluate((editor) => ({
        id: editor.store.id,
        text: editor.store
          .getModelsByFlavour("affine:paragraph")
          .map((model) => [model.id, model.props.text.toString()]),
      }));
  const before = await documentState();
  report.document = before.id;
  report.documentDigest = digest(JSON.stringify(before));
  if (prior) {
    assert.equal(report.document, prior.document);
    assert.equal(report.documentDigest, prior.documentDigest);
  }
  await page.evaluate(() => {
    if (window.__baDraftRecoveryObserver) throw new Error("A previous observer is still installed");
    const original = window.__AFFINE_NATIVE_FILE_SAVER__;
    if (typeof original !== "function") throw new Error("Native saver unavailable");
    const state = { saves: [], picks: [], cleanup: null };
    const sha = async (value) =>
      Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", value)), (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join("");
    const observe = (event) => {
      const input = event.target;
      if (!(input instanceof HTMLInputElement) || input.type !== "file" || !input.files?.length)
        return;
      const file = input.files[0];
      const record = { trusted: event.isTrusted, name: file.name, size: file.size };
      if (state.picks.length >= 16) throw new Error("Picker observer limit");
      state.picks.push(record);
      file
        .arrayBuffer()
        .then(sha)
        .then(
          (value) => {
            record.digest = value;
          },
          () => {
            record.error = true;
          },
        );
    };
    document.addEventListener("change", observe, true);
    window.__AFFINE_NATIVE_FILE_SAVER__ = async (blob, name) => {
      const record = {
        name,
        size: blob.size,
        type: blob.type,
        digest: await sha(await blob.arrayBuffer()),
      };
      if (state.saves.length >= 16) throw new Error("Saver observer limit");
      state.saves.push(record);
      try {
        await original(blob, name);
        record.done = true;
      } catch (error) {
        record.error = true;
        throw error;
      }
    };
    state.cleanup = () => {
      document.removeEventListener("change", observe, true);
      window.__AFFINE_NATIVE_FILE_SAVER__ = original;
      delete window.__baDraftRecoveryObserver;
    };
    window.__baDraftRecoveryObserver = state;
  });
  const chat = page.getByTestId("mobile-ai-chat");
  const input = chat.getByTestId("chat-panel-input");
  const openChat = async () => {
    await tap(page.getByTestId("mobile-ai-chat-button"));
    await input.waitFor();
    await chat.getByTestId("chat-panel-history-error").waitFor();
  };
  const closeChat = async () => {
    await tap(chat.getByRole("button", { name: "Close", exact: true }));
    await chat.waitFor({ state: "detached" });
  };
  const nativeExport = async (suffix, cancel = false) => {
    const count = await page.evaluate(() => window.__baDraftRecoveryObserver.saves.length);
    await tap(chat.getByRole("button", { name: "Export this draft", exact: true }));
    await tap(page.getByRole("button", { name: "Continue", exact: true }));
    await page.waitForFunction(
      (count) => window.__baDraftRecoveryObserver.saves.length === count + 1,
      count,
    );
    let xml = await waitPicker();
    await screenshot(`save-${suffix}`);
    if (cancel) {
      await hideKeyboard();
      await shell("input keyevent BACK");
    } else {
      xml = await downloads();
      await tapNode(
        pickerNodes(xml).find((node) => node.includes('class="android.widget.EditText"')),
      );
      await shell("input keycombination 113 29");
      await shell(`input text ${filename(suffix)}`);
      await hideKeyboard();
      xml = await hierarchy();
      assert(
        pickerNodes(xml).some((node) => node.includes(`text="${filename(suffix)}"`)),
        "Native filename replacement failed",
      );
      await tapNode(
        pickerNodes(xml).find(
          (node) => /text="save"/i.test(node) && node.includes('enabled="true"'),
        ),
      );
    }
    await page.waitForFunction(
      (count) =>
        window.__baDraftRecoveryObserver.saves[count]?.done ||
        window.__baDraftRecoveryObserver.saves[count]?.error,
      count,
    );
    const saved = await page.evaluate(
      (count) => window.__baDraftRecoveryObserver.saves[count],
      count,
    );
    assert.equal(saved.done, true);
    assert.equal(saved.name, "affine-ai-draft-recovery.json");
    assert.equal(saved.type, "application/json");
    await cacheEmpty();
    if (cancel) return;
    const bytes = await readDownload(filename(suffix));
    assert.equal(bytes.length, saved.size);
    assert.equal(digest(bytes), saved.digest);
    await writeFile(join(output, filename(suffix)), bytes, { flag: "wx" });
    return { ...saved, filename: filename(suffix), contents: JSON.parse(bytes) };
  };
  const choose = async (name, cancel = false) => {
    const count = await page.evaluate(() => window.__baDraftRecoveryObserver.picks.length);
    await tap(chat.getByRole("button", { name: "Import recovered draft", exact: true }));
    await waitPicker();
    if (cancel) {
      await screenshot("picker-cancel");
      await shell("input keyevent BACK");
      await page.waitForFunction(
        () => document.querySelectorAll('input[type="file"]').length === 0,
      );
      return;
    }
    assert.match(name, /^BADraft[a-f0-9]{10}[A-Za-z]+\.json$/);
    const findFile = (xml) => pickerNodes(xml).find((node) =>
      node.includes('resource-id="android:id/title"') && node.includes(`text="${name}"`),
    );
    let xml = await downloads();
    let target = findFile(xml);
    if (!target) {
      const search = pickerNodes(xml).find((node) => node.includes('content-desc="Search"'));
      assert(search, "Native recovery picker search is unavailable");
      await tapNode(search);
      let field;
      for (let attempt = 0; attempt < 8; attempt++) {
        xml = await hierarchy();
        field = pickerNodes(xml).find((node) => node.includes(':id/search_src_text"'));
        if (field) break;
      }
      assert(field, "Native recovery picker search input is unavailable");
      await tapNode(field);
      await shell(`input text ${name}`);
      await shell("input keyevent ENTER");
    }
    for (let attempt = 0; attempt < 8; attempt++) {
      if (target) break;
      xml = await hierarchy();
      target = findFile(xml);
    }
    await writeFile(join(output, `picker-${count}.xml`), xml, { flag: "wx" });
    assert(target, `Native recovery file is not selectable: ${name}`);
    await tapNode(target);
    await page.getByTestId("ai-draft-recovery-review").waitFor();
    checkpoint("Native recovery review opened from the exact file-picker result");
    await page.waitForFunction(
      (count) =>
        window.__baDraftRecoveryObserver.picks[count]?.digest ||
        window.__baDraftRecoveryObserver.picks[count]?.error,
      count,
    );
    const selected = await page.evaluate(
      (count) => window.__baDraftRecoveryObserver.picks[count],
      count,
    );
    const bytes = await readDownload(name);
    assert.equal(selected.trusted, true);
    assert.equal(selected.name, name);
    assert.equal(selected.digest, digest(bytes));
  };
  const acceptReview = async () => {
    const review = page.getByTestId("ai-draft-recovery-review");
    assert.equal(await review.locator("script,img,iframe").count(), 0);
    await tap(review.getByRole("button", { name: "Import reviewed draft", exact: true }));
    await review.waitFor({ state: "detached" });
  };
  const verifyRecovered = async () => {
    await page.waitForFunction(
      (value) => document.querySelector('[data-testid="chat-panel-input"]')?.value === value,
      report.recoveredText.replace(/\r\n/g, "\n"),
    );
    await chat
      .getByRole("button", { name: "Remove unavailable attachments", exact: true })
      .waitFor();
    assert.equal(
      await chat.getByRole("button", { name: "Send message", exact: true }).isDisabled(),
      true,
    );
    const preview = chat.locator("image-preview-grid img");
    await preview.waitFor();
    await preview.evaluate((image) => image.decode());
    assert.equal(await preview.evaluate((image) => image.naturalWidth), 1);
  };
  await openChat();
  if (phase === "workflow") {
    report.originalText = await input.inputValue();
    await nativeExport("Cancel", true);
    assert.equal(await input.inputValue(), report.originalText);
    checkpoint("Native Save as cancellation preserves the draft and removes staged bytes");
    report.originalBackup = await nativeExport("Original");
    assert.equal(report.originalBackup.contents.draft.input, report.originalText);
    const encoded = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1;
      const context = canvas.getContext("2d");
      context.fillStyle = "#ff0000";
      context.fillRect(0, 0, 1, 1);
      return canvas.toDataURL("image/png").split(",")[1];
    });
    report.recoveredText = "  Native recovered پرسش\r\nnext line  \r\n";
    const available = {
      name: "recovered.png",
      type: "image/png",
      size: Buffer.from(encoded, "base64").length,
      cacheKey: "portable:0",
    };
    const missing = {
      name: "unavailable.png",
      type: "image/png",
      size: 12,
      cacheKey: "portable:1",
    };
    const fixture = {
      format: "affine-ai-draft-recovery",
      version: 1,
      owner: null,
      draft: {
        input: report.recoveredText,
        quote: "<img src=x onerror=alert(1)>",
        markdown: "**recovered**",
        images: [available, missing],
      },
      attachments: [
        { ...available, data: encoded, missing: false },
        { ...missing, data: null, missing: true },
      ],
    };
    const file = Buffer.from(JSON.stringify(fixture));
    await device.push(file, `/sdcard/Download/${filename("Fixture")}`);
    assert.equal(digest(await readDownload(filename("Fixture"))), digest(file));
    await shell(
      `am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file:///sdcard/Download/${filename("Fixture")}`,
    );
    await choose(undefined, true);
    assert.equal(await input.inputValue(), report.originalText);
    checkpoint("Actual Android picker cancellation detaches the input and preserves the old draft");
    await choose(filename("Fixture"));
    await screenshot("review-before-back");
    await shell("input keyevent BACK");
    await page.getByTestId("ai-draft-recovery-review").waitFor({ state: "detached" });
    assert.equal(await chat.isVisible(), true);
    assert.equal(await input.inputValue(), report.originalText);
    checkpoint(
      "Native Back dismisses only recovery review, leaving the chat and original draft intact",
    );
    await choose(filename("Fixture"));
    await acceptReview();
    await verifyRecovered();
    report.recoveredBackup = await nativeExport("Recovered");
    assert.equal(report.recoveredBackup.contents.draft.input, report.recoveredText);
    assert.deepEqual(
      report.recoveredBackup.contents.attachments.map((item) => item.data),
      [encoded, null],
    );
    checkpoint(
      "Trusted DocumentsUI import and Save as preserve exact CRLF, Unicode, image bytes and missing metadata",
    );
    await closeChat();
    await page.evaluate(async (docId) => {
      const database = await new Promise((resolve, reject) => {
        const request = indexedDB.open("affine-ai-drafts", 1);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        const keys = await new Promise((resolve, reject) => {
          const request = database.transaction("drafts").objectStore("drafts").getAllKeys();
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        if (keys.length !== 1 || JSON.parse(keys[0]).at(-1) !== docId)
          throw new Error("Refusing to delete drafts outside this isolated fixture");
      } finally {
        database.close();
      }
      await new Promise((resolve, reject) => {
        const request = indexedDB.deleteDatabase("affine-ai-drafts");
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      });
    }, report.document);
    await openChat();
    assert.equal(await input.inputValue(), "");
    await choose(report.recoveredBackup.filename);
    await acceptReview();
    await verifyRecovered();
    checkpoint(
      "Deleting only the isolated AI draft database recovers exact draft content through its external native backup",
    );
  } else {
    if (phase === "layout") {
      await choose(report.recoveredBackup.filename);
      await acceptReview();
    }
    await verifyRecovered();
    if (phase === "layout") {
      report.layout = await chat.locator("ai-chat-messages").evaluate((element) => {
        const container = element.querySelector(".chat-panel-messages-container");
        const placeholder = element.querySelector(".messages-placeholder");
        const error = element.querySelector('[data-testid="chat-panel-history-error"]');
        if (!container || !placeholder || !error)
          throw new Error("History error layout is unavailable");
        return {
          container: container.getBoundingClientRect().toJSON(),
          placeholder: placeholder.getBoundingClientRect().toJSON(),
          error: error.getBoundingClientRect().toJSON(),
          scrollTop: element.scrollTop,
          viewportHeight: innerHeight,
        };
      });
      await screenshot("crowded-history-layout");
      checkpoint("Captured native history layout with both recovery notices, image and quote");
      const messages = chat.locator("ai-chat-messages");
      const viewport = await messages.boundingBox();
      assert(viewport && viewport.height > 24);
      const [nativeLeft, nativeTop] = nativeBounds(
        nodes(await hierarchy()).find((node) =>
          node.includes('class="android.webkit.WebView"') && node.includes(`package="${pkg}"`),
        ),
      );
      const scale = await page.evaluate(() => devicePixelRatio);
      const swipeLeft = Math.round(nativeLeft + (viewport.x + 8) * scale);
      const swipeTop = Math.round(nativeTop + (viewport.y + 8) * scale);
      const swipeBottom = Math.round(nativeTop + (viewport.y + viewport.height - 8) * scale);
      for (let attempt = 0; attempt < 6; attempt++) {
        if (await messages.evaluate((element) => element.scrollTop <= 1)) break;
        await shell(`input swipe ${swipeLeft} ${swipeTop} ${swipeLeft} ${swipeBottom} 350`);
      }
      report.layout.scrollableStart = await messages.evaluate((element) => ({
        viewportTop: element.getBoundingClientRect().top,
        placeholderTop: element.querySelector(".messages-placeholder").getBoundingClientRect().top,
        scrollTop: element.scrollTop,
      }));
      assert(report.layout.scrollableStart.scrollTop <= 1);
      assert(report.layout.scrollableStart.placeholderTop >= report.layout.scrollableStart.viewportTop - 1);
      await screenshot("crowded-history-start");
      checkpoint("Native touch scrolling reaches the beginning of crowded history without clipping");
    } else {
      const repeated = await nativeExport("Reopened");
      assert.equal(repeated.digest, report.recoveredBackup.digest);
      checkpoint(
        "Cold-process reopening retains exact recoverable text, attachment bytes and missing metadata offline",
      );
    }
    await choose(report.originalBackup.filename);
    await acceptReview();
    assert.equal(await input.inputValue(), report.originalText);
    await chat
      .getByRole("button", { name: "Remove unavailable attachments", exact: true })
      .waitFor({ state: "detached" });
    checkpoint(
      "Explicit native recovery restores the original draft after the qualification workflow",
    );
  }
  await screenshot("recovered-draft");
  await closeChat();
  assert.deepEqual(await documentState(), before);
  assert.deepEqual(errors, []);
  await cacheEmpty();
  await page.evaluate(() => window.__baDraftRecoveryObserver.cleanup());
  assert.equal(await page.evaluate(() => "__baDraftRecoveryObserver" in window), false);
  if (phase === "layout") {
    assert(
      report.layout.placeholder.top >= report.layout.container.top - 1,
      "The history placeholder overflows above its scrollable container",
    );
  }
  report.pageErrors = 0;
  report.originalDocumentIntact = true;
  report.observerRemoved = true;
  await writeFile(join(output, "report.json"), JSON.stringify(report, null, 2), { flag: "wx" });
  console.log(
    JSON.stringify({
      build,
      phase,
      serial: device.serial(),
      checks: report.checks.length,
      pageErrors: 0,
      originalDocumentIntact: true,
      observerRemoved: true,
      realProvider: false,
    }),
  );
} catch (error) {
  report.pageErrors = errors.length;
  await screenshot("failure").catch(() => {});
  await writeFile(join(output, "failure.txt"), String(error)).catch(() => {});
  await writeFile(join(output, "partial-report.json"), JSON.stringify(report, null, 2)).catch(
    () => {},
  );
  await hierarchy()
    .then((xml) => writeFile(join(output, "window.xml"), xml))
    .catch(() => {});
  for (let attempt = 0; attempt < 4; attempt++) {
    const focus = await shell("dumpsys window | grep mCurrentFocus=").catch(() => "");
    if (!/documentsui/i.test(focus)) break;
    await shell("input keyevent BACK").catch(() => {});
  }
  throw error;
} finally {
  await page?.evaluate(() => window.__baDraftRecoveryObserver?.cleanup()).catch(() => {});
  await device.close();
}
