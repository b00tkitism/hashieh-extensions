import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

const fork = resolve(process.argv[2]);
const output = resolve(process.env.BA_AI_OUTPUT_DIR);
const expectedBuild = process.env.BA_AI_BUILD ?? "aiwork012";
const phase = process.env.BA_BOARD_PHASE ?? "workflows";
assert(["workflows", "recovery", "reopen", "eviction", "native-import"].includes(phase));
const prior =
  phase !== "workflows"
    ? JSON.parse(await readFile(process.env.BA_BOARD_REPORT, "utf8"))
    : undefined;
const title = prior?.title ?? "NativePNG" + randomBytes(5).toString("hex");
const drawingTitle = prior?.drawingTitle ?? "NativeTouch" + randomBytes(5).toString("hex");
const blankTitle = prior?.blankTitle ?? "NativeBlank" + randomBytes(5).toString("hex");
if (prior) {
  assert.equal(prior.serial, "emulator-5588");
  assert.match(title, /^NativePNG[a-f0-9]{10}$/);
  assert.match(drawingTitle, /^NativeTouch[a-f0-9]{10}$/);
  assert.match(blankTitle, /^NativeBlank[a-f0-9]{10}$/);
  if (phase !== "recovery") {
    assert([title + ".excalidraw", title + ".excalidraw.json"].includes(prior.export.filename));
  }
  if (prior.nativeImport) assert.match(prior.nativeImport.title, /^NativePicked[a-f0-9]{10}$/);
}
const pkg = "ir.abnoos.betteraffine";
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const imageSignatures = (scene) =>
  scene.elements
    .filter((element) => element.type === "image")
    .map((element) => {
      const { id, fileId, x: left, y: top, width, height } = element;
      return {
        id,
        fileId,
        x: left,
        y: top,
        width,
        height,
        hash: hash(scene.files[fileId].dataURL),
      };
    });
const { _android } = createRequire(join(fork, "package.json"))("playwright");
const devices = await _android.devices({
  port: Number(process.env.BA_ANDROID_PORT),
  omitDriverInstall: true,
});
assert.equal(devices.length, 1);
const [device] = devices;
assert.equal(device.serial(), "emulator-5588");
device.setDefaultTimeout(60000);
await mkdir(output, { recursive: true });
const shell = async (command) => (await device.shell(command)).toString().trim();
const screenshot = async (name) =>
  writeFile(join(output, name + ".png"), await device.screenshot());
const report = {
  ...prior,
  build: expectedBuild,
  serial: device.serial(),
  phase,
  title,
  drawingTitle,
  blankTitle,
  catalogRequests: [],
  checks: [],
};
const checkpoint = (message) => {
  report.checks.push(message);
  console.log(message);
};
const errors = [];
let page;

function observeEditors() {
  const observed = new WeakMap();
  let stopped = false;
  const inspect = () => {
    if (stopped) return;
    for (const frame of document.querySelectorAll(".ba-prepared iframe, .ba-drawing iframe")) {
      const target = frame.contentWindow;
      if (!target || observed.has(target)) continue;
      const state = {
        original: target.startBoardEditor,
        descriptor: Object.getOwnPropertyDescriptor(target, "startBoardEditor"),
        document: null,
        onPointer: (event) => {
          if (window.__baNativePointers?.length < 256)
            window.__baNativePointers.push({ trusted: event.isTrusted, type: event.pointerType });
        },
      };
      observed.set(target, state);
      const wrapped = async (...args) => {
        const api = await state.original(...args);
        if (stopped) return api;
        window.__baNativeBoard = { api, frame };
        window.__baNativePointers = [];
        state.document?.removeEventListener("pointerup", state.onPointer);
        state.document = frame.contentDocument;
        state.document?.addEventListener("pointerup", state.onPointer);
        return api;
      };
      Object.defineProperty(target, "startBoardEditor", {
        configurable: true,
        enumerable: state.descriptor?.enumerable ?? true,
        get: () => state.original && wrapped,
        set: (value) => {
          state.original = value;
        },
      });
    }
  };
  const observer = new MutationObserver(inspect);
  observer.observe(document, { childList: true, subtree: true });
  inspect();
  window.__baStopBoardObserver = () => {
    stopped = true;
    observer.disconnect();
    for (const frame of document.querySelectorAll(".ba-prepared iframe, .ba-drawing iframe")) {
      const target = frame.contentWindow;
      const state = target && observed.get(target);
      if (!state) continue;
      state.document?.removeEventListener("pointerup", state.onPointer);
      if (!state.descriptor && state.original === undefined) delete target.startBoardEditor;
      else
        Object.defineProperty(target, "startBoardEditor", {
          configurable: true,
          enumerable: state.descriptor?.enumerable ?? true,
          writable: true,
          value: state.original,
        });
    }
    delete window.__baNativeBoard;
    delete window.__baNativePointers;
    delete window.__baStopBoardObserver;
  };
}

function makeScene(count) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 192;
  const context = canvas.getContext("2d");
  const pixels = context.createImageData(canvas.width, canvas.height);
  let state = 17;
  const elements = [];
  const files = {};
  for (let imageIndex = 0; imageIndex < count; imageIndex++) {
    for (let byteIndex = 0; byteIndex < pixels.data.length; byteIndex++) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      pixels.data[byteIndex] = byteIndex % 4 === 3 ? 255 : state >>> 24;
    }
    context.putImageData(pixels, 0, 0);
    const fileId = `asset${imageIndex}`;
    files[fileId] = { id: fileId, mimeType: "image/png", dataURL: canvas.toDataURL(), created: 1 };
    elements.push({
      type: "image",
      id: `photo${imageIndex}`,
      fileId,
      status: "saved",
      x: (imageIndex % 6) * 195,
      y: Math.floor(imageIndex / 6) * 195,
      width: 192,
      height: 192,
      version: 1,
      versionNonce: imageIndex + 1,
      seed: imageIndex + 1,
      scale: [1, 1],
    });
  }
  return { type: "excalidraw", version: 2, elements, files };
}

try {
  assert.equal(await shell("getprop ro.kernel.qemu"), "1");
  assert.equal(await shell("settings get global airplane_mode_on"), "1");
  page = await (await device.webView({ pkg })).page();
  page.setDefaultTimeout(90000);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("https://native-plugins-fixture.invalid/**", (route) => {
    report.catalogRequests.push(new URL(route.request().url()).pathname);
    return route.abort();
  });
  await page.route("**/api/auth/session", (route) => route.fulfill({ json: { user: null } }));
  await page.route("**/graphql", (route) => route.fulfill({ status: 404 }));
  await page.locator("#app[data-version]").waitFor();
  assert.equal(await page.locator("#app").getAttribute("data-version"), expectedBuild);
  assert.equal(await page.evaluate(() => navigator.onLine), false);
  let recordedDraft = false;
  const acknowledgeDraftReload = async () => {
    const xml = await shell(
      "uiautomator dump /sdcard/ba-ai-navigation.xml >/dev/null && cat /sdcard/ba-ai-navigation.xml",
    );
    const leave = xml
      .match(/<node [^>]+>/g)
      ?.find(
        (node) =>
          node.includes('text="LEAVE THIS PAGE"') &&
          node.includes(`package="${pkg}"`) &&
          node.includes('resource-id="android:id/button1"'),
      );
    if (!leave) return;
    assert(phase === "recovery" || recordedDraft);
    assert.equal(report.images.length, 24);
    assert(xml.includes('text="Confirm Navigation"'));
    const [left, top, right, bottom] = leave
      .match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/)
      .slice(1)
      .map(Number);
    await shell(`input tap ${Math.floor((left + right) / 2)} ${Math.floor((top + bottom) / 2)}`);
    checkpoint("Native navigation warning explicitly accepted for the recorded synthetic draft");
  };
  await acknowledgeDraftReload();
  await page.addInitScript(observeEditors);
  await page.reload({ waitUntil: "domcontentloaded" });
  await acknowledgeDraftReload();
  await page.locator("#app[data-version]").waitFor();
  assert.equal(await page.locator("#app").getAttribute("data-version"), expectedBuild);
  const button = (name, scope = page) => scope.getByRole("button", { name, exact: true });
  const dialog = page.locator("dialog.ba-drawing[open]");
  const canvas = page.locator("affine-edgeless-root").first();
  const ready = async () => {
    await dialog.locator(".ba-primary:enabled").waitFor();
    await page.waitForFunction(
      () =>
        window.__baNativeBoard?.frame.isConnected &&
        window.__baNativeBoard.frame.closest("dialog.ba-drawing[open]"),
    );
  };
  const snapshot = () => page.evaluate(() => JSON.parse(window.__baNativeBoard.api.snapshot()));
  const entries = () =>
    canvas.evaluate((element) =>
      element.gfx.surface.children
        .filter((model) => model.props.caption?.startsWith("Excalidraw: "))
        .map((model) => ({
          id: model.id,
          source: model.props.sourceId,
          caption: model.props.caption,
        })),
    );
  const matchingEntry = async (name) => {
    await page.waitForFunction(
      (name) =>
        document
          .querySelector("affine-edgeless-root")
          ?.gfx.surface.children.some((model) => model.props.caption === `Excalidraw: ${name}`),
      name,
    );
    const matches = (await entries()).filter((entry) => entry.caption === `Excalidraw: ${name}`);
    assert.equal(matches.length, 1);
    return matches[0];
  };
  const hideKeyboard = async () => {
    const shown = () => shell('dumpsys window displays | grep "type=ime "');
    if ((await shown()).includes("visible=true")) {
      await shell("input keyevent BACK");
      for (let attempt = 0; attempt < 20 && (await shown()).includes("visible=true"); attempt++)
        await page.waitForTimeout(100);
      assert(!(await shown()).includes("visible=true"));
    }
  };
  const nativeFrame = async () => {
    const xml = await shell(
      "uiautomator dump /sdcard/ba-ai-whiteboards.xml >/dev/null && cat /sdcard/ba-ai-whiteboards.xml",
    );
    const node = xml
      .match(/<node [^>]+>/g)
      ?.find(
        (node) =>
          node.includes('class="android.webkit.WebView"') && node.includes(`package="${pkg}"`),
      );
    const bounds = node?.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
    if (!bounds) await writeFile(join(output, "missing-webview.xml"), xml);
    assert(bounds, "Missing native WebView bounds");
    const [left, top, right, bottom] = bounds.slice(1).map(Number);
    return { left, top, right, bottom, ratio: await page.evaluate(() => devicePixelRatio) };
  };
  const tap = async (locator) => {
    await locator.click({ trial: true });
    const bounds = await locator.boundingBox();
    assert(bounds);
    const native = await nativeFrame();
    const horizontal = Math.round(native.left + (bounds.x + bounds.width / 2) * native.ratio);
    const vertical = Math.round(native.top + (bounds.y + bounds.height / 2) * native.ratio);
    assert(
      horizontal > native.left &&
        horizontal < native.right &&
        vertical > native.top &&
        vertical < native.bottom,
    );
    await shell(`input tap ${horizontal} ${vertical}`);
  };
  const welcome = async () => {
    const detail = page.getByTestId("detail-page-header-more-button");
    const recent = page.getByTestId("recent-docs");
    const collapsed = recent.locator('[role="switch"][data-collapsed="true"]');
    const document = recent.getByTestId("doc-card").filter({ hasText: "Getting Started" }).first();
    await collapsed.or(document).or(detail).filter({ visible: true }).first().waitFor();
    if (await collapsed.isVisible()) await collapsed.click();
    await document.or(detail).filter({ visible: true }).first().waitFor();
    if (!(await detail.isVisible()))
      await document.getByTestId("doc-card-header").locator("h3").click();
    await page
      .locator("affine-page-root, affine-edgeless-root")
      .filter({ visible: true })
      .first()
      .waitFor();
    if (!(await canvas.isVisible())) {
      await detail.click();
      await page.getByTestId("switch-edgeless-mode-button").click();
    }
    await canvas.waitFor();
    await button("Browse whiteboards").waitFor();
  };
  const reopen = async (name) => {
    await tap(button("Browse whiteboards"));
    await tap(button(name));
    await ready();
    assert.equal(await dialog.getByLabel("Board name").inputValue(), name);
    await dialog.locator("aside").filter({ hasText: "Live" }).waitFor();
  };
  const leave = async () => {
    await tap(dialog.locator(".ba-back"));
    await dialog.waitFor({ state: "detached" });
  };
  const recover = async () => {
    assert.equal(
      (await entries()).some((entry) => entry.caption === `Excalidraw: ${title}`),
      false,
    );
    await tap(button("Browse whiteboards"));
    await tap(page.getByRole("button", { name: new RegExp("^Recover draft · " + title + " ·") }));
    await ready();
    assert.equal(await dialog.getByLabel("Board name").inputValue(), title);
    assert.deepEqual(imageSignatures(await snapshot()), report.images);
    await dialog
      .locator("small")
      .filter({ hasText: "Draft saved locally" })
      .waitFor({ state: "attached" });
    checkpoint(
      "Unpublished 24-PNG draft survives renderer reload and recovers without changing any image",
    );
  };

  const edgelessSetting = page.getByTestId("enable_mobile_edgeless_editing");
  if ((await button("Experimental features").isVisible()) || (await edgelessSetting.isVisible())) {
    assert.equal(await page.locator("article[data-plugin][data-enabled=true]").count(), 7);
    if (!(await edgelessSetting.isVisible())) await button("Experimental features").click();
    const enabled = edgelessSetting.locator('input[type="checkbox"]');
    if (!(await enabled.isChecked())) await edgelessSetting.click();
    assert.equal(await enabled.isChecked(), true);
    await page.getByTestId("page-header-back").last().click();
    await button("Experimental features").waitFor();
    await page.getByTestId("page-header-back").last().click();
    await button("Experimental features").waitFor({ state: "hidden" });
    checkpoint("Edgeless editing enabled through the native settings UI");
  }
  await welcome();
  const documentBefore = await page
    .locator("editor-host")
    .first()
    .evaluate((editor) => ({
      id: editor.store.id,
      paragraphs: editor.store
        .getModelsByFlavour("affine:paragraph")
        .map((model) => [model.id, model.props.text.toString()]),
    }));
  report.document = documentBefore.id;

  if (phase === "workflows") {
    const initial = await entries();
    await tap(button("Add whiteboard"));
    await ready();
    await leave();
    assert.deepEqual(await entries(), initial);
    checkpoint("Untouched Leave creates no board");

    await tap(button("Add whiteboard"));
    await ready();
    await dialog.getByLabel("Board name").fill(blankTitle);
    await hideKeyboard();
    assert.equal((await snapshot()).elements.length, 0);
    await tap(button("Save board", dialog));
    await dialog.waitFor({ state: "detached" });
    report.blank = await matchingEntry(blankTitle);
    await reopen(blankTitle);
    assert.equal((await snapshot()).elements.length, 0);
    await leave();
    checkpoint("Explicit blank Save persists and reopens live");

    await tap(button("Add whiteboard"));
    await ready();
    await dialog.getByLabel("Board name").fill(drawingTitle);
    await hideKeyboard();
    const draw = async (tool, count) => {
      const frame = dialog.frameLocator("iframe");
      await tap(frame.locator(`label:has([data-testid="toolbar-${tool}"])`).first());
      const bounds = await frame.locator("canvas.interactive").first().boundingBox();
      assert(bounds);
      const native = await nativeFrame();
      const left = Math.round(native.left + (bounds.x + bounds.width * 0.3) * native.ratio);
      const top = Math.round(native.top + (bounds.y + bounds.height * 0.32) * native.ratio);
      const right = Math.round(native.left + (bounds.x + bounds.width * 0.65) * native.ratio);
      const bottom = Math.round(native.top + (bounds.y + bounds.height * 0.54) * native.ratio);
      await shell(`input swipe ${left} ${top} ${right} ${bottom} 650`);
      await page.waitForFunction(
        (count) => JSON.parse(window.__baNativeBoard.api.snapshot()).elements.length === count,
        count,
      );
      const pointers = await page.evaluate(() => window.__baNativePointers);
      assert(pointers.some((event) => event.trusted && event.type === "touch"));
      const scene = await snapshot();
      assert.equal(scene.elements.at(-1).type, tool);
      assert(scene.elements.at(-1).width > 20 && scene.elements.at(-1).height > 20);
    };
    await draw("rectangle", 1);
    await matchingEntry(drawingTitle);
    await screenshot("native-drawing");
    await tap(button("Save board", dialog));
    await dialog.waitFor({ state: "detached" });
    const firstDrawing = await matchingEntry(drawingTitle);
    await tap(button("Browse whiteboards"));
    await tap(button("Locate " + drawingTitle));
    const preview = page.locator(`affine-edgeless-image img[alt="Excalidraw: ${drawingTitle}"]`);
    await preview.waitFor();
    await preview.evaluate((image) => image.decode());
    await tap(preview);
    await ready();
    assert.equal(await dialog.getByLabel("Board name").inputValue(), drawingTitle);
    assert.equal((await snapshot()).elements.length, 1);
    await draw("ellipse", 2);
    await leave();
    report.drawing = await matchingEntry(drawingTitle);
    assert.equal(report.drawing.id, firstDrawing.id);
    assert.notEqual(report.drawing.source, firstDrawing.source);
    await reopen(drawingTitle);
    report.drawnElements = (await snapshot()).elements;
    assert.deepEqual(
      report.drawnElements.map((element) => element.type),
      ["rectangle", "ellipse"],
    );
    await leave();
    checkpoint(
      "Native touch drawing, automatic placement, preview tap, second drawing and live Leave preserve the same block",
    );

    await tap(button("Browse whiteboards"));
    const scene = await page.evaluate(makeScene, 24);
    report.images = imageSignatures(scene);
    assert.equal(new Set(report.images.map((image) => image.hash)).size, 24);
    await page.evaluate(
      ({ scene, title }) => {
        const original = HTMLInputElement.prototype.click;
        window.__baRestoreFilePicker = () => {
          HTMLInputElement.prototype.click = original;
        };
        HTMLInputElement.prototype.click = function () {
          if (this.type !== "file") return original.call(this);
          window.__baRestoreFilePicker();
          const transfer = new DataTransfer();
          transfer.items.add(
            new File([JSON.stringify(scene)], title + ".excalidraw", { type: "application/json" }),
          );
          this.files = transfer.files;
          this.dispatchEvent(new Event("change", { bubbles: true }));
        };
      },
      { scene, title },
    );
    await tap(button("Import drawing"));
    await ready();
    assert.equal(await dialog.getByLabel("Board name").inputValue(), title);
    assert.deepEqual(imageSignatures(await snapshot()), report.images);
    await dialog
      .locator("small")
      .filter({ hasText: "Draft saved locally" })
      .waitFor({ state: "attached" });
    recordedDraft = true;
    await page.reload({ waitUntil: "domcontentloaded" });
    await acknowledgeDraftReload();
    await welcome();
    await recover();
  } else if (phase === "recovery") {
    assert.equal(documentBefore.id, prior.document);
    await recover();
  }
  if (phase === "workflows" || phase === "recovery") {
    await tap(button("Save board", dialog));
    await dialog.waitFor({ state: "detached" });
    report.imagesBoard = await matchingEntry(title);
    await reopen(title);
    assert.deepEqual(imageSignatures(await snapshot()), report.images);
    await screenshot("images-reopened");
    checkpoint(
      "24 distinct embedded PNGs import, save and reopen with exact IDs, bytes and geometry",
    );

    const sharing = await page.evaluate(() => {
      const original = window.__AFFINE_NATIVE_FILE_SAVER__;
      if (typeof original !== "function") throw new Error("Missing registered native saver");
      window.__baRestoreSaver = () => {
        window.__AFFINE_NATIVE_FILE_SAVER__ = original;
      };
      window.__baNativeSaves = [];
      window.__AFFINE_NATIVE_FILE_SAVER__ = async (data, name) => {
        const raw = await data.arrayBuffer();
        const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", raw));
        const item = {
          name,
          size: data.size,
          type: data.type,
          digest: Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(""),
        };
        window.__baNativeSaves.push(item);
        try {
          await original(data, name);
          item.done = true;
        } catch (error) {
          item.error = String(error);
          throw error;
        }
      };
      return typeof navigator.share;
    });
    if (sharing === "undefined") {
      await tap(dialog.locator("summary"));
      await tap(button("Share drawing", dialog));
      const notice = dialog.locator(".ba-file-notice").filter({ hasText: "Choose Export" });
      await notice.waitFor();
      assert(
        await notice.evaluate(
          (element) =>
            element.scrollHeight <= element.clientHeight &&
            element.scrollWidth <= element.clientWidth,
        ),
      );
      await screenshot("share-guidance");
      checkpoint("Unavailable sharing gives visible unclipped Export guidance");
    }
    const files = async () =>
      (await shell("ls -1 /sdcard/Download")).split("\n").filter((name) => name.startsWith(title));
    const cache = () => shell(`run-as ${pkg} ls -A cache/file-saver`);
    assert.deepEqual(await files(), []);
    for (const index of [0, 1]) {
      await tap(dialog.locator("summary"));
      await tap(button("Export", dialog));
      await page.waitForFunction((index) => window.__baNativeSaves.length === index + 1, index);
      const item = await page.evaluate((index) => window.__baNativeSaves[index], index);
      assert.equal(item.name, title + ".excalidraw");
      assert.equal(item.type, "application/json");
      assert(item.size > 2 * 1024 ** 2);
      let saveControl;
      for (let attempt = 0; attempt < 8; attempt++) {
        const xml = await shell(
          "uiautomator dump /sdcard/ba-ai-export.xml >/dev/null && cat /sdcard/ba-ai-export.xml",
        );
        if (!xml.includes(title + ".excalidraw")) continue;
        saveControl = xml
          .match(/<node [^>]+>/g)
          ?.find(
            (node) =>
              /package="[^"]*documentsui"/i.test(node) &&
              /text="save"/i.test(node) &&
              node.includes('enabled="true"') &&
              node.includes('clickable="true"'),
          );
        if (saveControl) break;
      }
      assert(saveControl, "Native DocumentsUI Save as did not open");
      assert.match(await cache(), /^[a-f0-9-]{36}$/);
      if (index === 0) {
        await screenshot("native-save-as");
        await shell("input keyevent BACK");
        if ((await shell("dumpsys window | grep mCurrentFocus")).includes("documentsui"))
          await shell("input keyevent BACK");
      } else {
        const [left, top, right, bottom] = saveControl
          .match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/)
          .slice(1)
          .map(Number);
        await shell(
          `input tap ${Math.floor((left + right) / 2)} ${Math.floor((top + bottom) / 2)}`,
        );
      }
      await page.waitForFunction(
        (index) => window.__baNativeSaves[index]?.done || window.__baNativeSaves[index]?.error,
        index,
      );
      const result = await page.evaluate((index) => window.__baNativeSaves[index], index);
      assert.equal(result.done, true, result.error);
      assert.equal(await cache(), "");
      await ready();
      assert.equal(await dialog.locator(".ba-error").count(), 0);
      assert.deepEqual(imageSignatures(await snapshot()), report.images);
      if (index === 0) {
        assert.deepEqual(await files(), []);
        checkpoint(
          "System Save as cancellation leaves no file or staged bytes and preserves the live scene",
        );
      } else {
        const names = await files();
        assert.equal(names.length, 1);
        assert.match(names[0], /^NativePNG[a-f0-9]{10}\.excalidraw(?:\.json)?$/);
        const data = await device.shell("cat /sdcard/Download/" + names[0]);
        assert.equal(data.length, result.size);
        assert.equal(hash(data), result.digest);
        const exported = JSON.parse(data);
        assert.equal(exported.type, "excalidraw");
        assert.deepEqual(imageSignatures(exported), report.images);
        report.export = { ...result, filename: names[0] };
        checkpoint(
          "Actual native saved file matches the saver input SHA-256 and all 24 original PNG signatures",
        );
      }
    }
    await leave();
  } else {
    assert.equal(documentBefore.id, prior.document);
    report.images = prior.images;
    if (phase === "native-import") {
      const before = await entries();
      const importedTitle = "NativePicked" + randomBytes(5).toString("hex");
      const dumpPicker = () =>
        shell(
          "uiautomator dump /sdcard/ba-ai-picker.xml >/dev/null && cat /sdcard/ba-ai-picker.xml",
        );
      const pickerNodes = (xml) =>
        (xml.match(/<node [^>]+>/g) ?? []).filter((node) =>
          /package="[^"]*documentsui"/i.test(node),
        );
      const tapPickerNode = async (node) => {
        assert(node);
        const [left, top, right, bottom] = node
          .match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/)
          .slice(1)
          .map(Number);
        await shell(
          `input tap ${Math.floor((left + right) / 2)} ${Math.floor((top + bottom) / 2)}`,
        );
      };
      const waitPicker = async () => {
        for (let attempt = 0; attempt < 8; attempt++) {
          const xml = await dumpPicker();
          if (pickerNodes(xml).length) return xml;
        }
        throw new Error("Native DocumentsUI file picker did not open");
      };
      await tap(button("Browse whiteboards"));
      await tap(button("Import drawing"));
      await waitPicker();
      await screenshot("native-picker-cancel");
      await shell("input keyevent BACK");
      await page.waitForFunction(
        () => document.querySelectorAll('input[type="file"]').length === 0,
      );
      await button("Import drawing").waitFor();
      assert.equal(await dialog.count(), 0);
      assert.deepEqual(await entries(), before);
      checkpoint(
        "Canceling the actual native import picker removes its input and creates no board",
      );
      await page.evaluate(() => {
        window.__baNativePicked = [];
        const observe = (event) => {
          const input = event.target;
          if (!(input instanceof HTMLInputElement) || input.type !== "file") return;
          const file = input.files?.[0];
          if (!file) return;
          const item = {
            name: file.name,
            size: file.size,
            type: file.type,
            trusted: event.isTrusted,
          };
          window.__baNativePicked.push(item);
          file
            .arrayBuffer()
            .then((raw) => crypto.subtle.digest("SHA-256", raw))
            .then((digest) => {
              item.digest = Array.from(new Uint8Array(digest), (byte) =>
                byte.toString(16).padStart(2, "0"),
              ).join("");
            })
            .catch(() => {
              item.error = "Could not read the selected native file";
            });
        };
        document.addEventListener("change", observe, true);
        window.__baRestoreNativePickerObserver = () =>
          document.removeEventListener("change", observe, true);
      });
      await tap(button("Import drawing"));
      let picker = await waitPicker();
      let fileNode = pickerNodes(picker).find((node) =>
        node.includes(`text="${prior.export.filename}"`),
      );
      if (!fileNode) {
        await tapPickerNode(
          pickerNodes(picker).find((node) => node.includes('content-desc="Show roots"')),
        );
        picker = await dumpPicker();
        await tapPickerNode(pickerNodes(picker).find((node) => node.includes('text="Downloads"')));
        for (let attempt = 0; attempt < 8 && !fileNode; attempt++) {
          picker = await dumpPicker();
          fileNode = pickerNodes(picker).find((node) =>
            node.includes(`text="${prior.export.filename}"`),
          );
        }
      }
      await writeFile(join(output, "native-picker.xml"), picker);
      assert(fileNode, "The previously exported drawing is not selectable in the native picker");
      await screenshot("native-picker-selected-file");
      await tapPickerNode(fileNode);
      await ready();
      await page.waitForFunction(
        () => window.__baNativePicked[0]?.digest || window.__baNativePicked[0]?.error,
      );
      const picked = await page.evaluate(() => window.__baNativePicked);
      assert.equal(picked.length, 1);
      assert.equal(picked[0].trusted, true);
      assert.equal(picked[0].name, prior.export.filename);
      assert.equal(picked[0].size, prior.export.size);
      assert.equal(picked[0].digest, prior.export.digest);
      assert.equal(await dialog.getByLabel("Board name").inputValue(), title);
      assert.deepEqual(imageSignatures(await snapshot()), prior.images);
      await dialog.getByLabel("Board name").fill(importedTitle);
      await hideKeyboard();
      await tap(button("Save board", dialog));
      await dialog.waitFor({ state: "detached" });
      const imported = await matchingEntry(importedTitle);
      assert.notEqual(imported.id, prior.imagesBoard.id);
      assert.equal((await entries()).length, before.length + 1);
      await reopen(importedTitle);
      assert.deepEqual(imageSignatures(await snapshot()), prior.images);
      await screenshot("native-import-reopened");
      await leave();
      report.nativeImport = {
        picked: picked[0],
        board: imported,
        title: importedTitle,
        realSystemPicker: true,
        cancellationClean: true,
      };
      checkpoint(
        "Actual DocumentsUI import returns the exact saved file through a trusted change event and preserves all 24 PNGs in a new board",
      );
    }
    if (phase === "eviction") {
      report.eviction = await page.evaluate(async () => {
        const name = 'affine-plugin-local:["local","ir.abnoos.excalidraw"]';
        const before = (await indexedDB.databases()).map((database) => database.name).sort();
        if (!before.includes(name)) throw new Error("Expected private plugin store is missing");
        const database = await new Promise((resolve, reject) => {
          const request = indexedDB.open(name);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        const keys = await new Promise((resolve, reject) => {
          const request = database.transaction("local").objectStore("local").getAllKeys();
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        }).finally(() => database.close());
        if (keys.some((key) => Array.isArray(key) && key.length > 2))
          throw new Error("Refusing to evict a store with unpublished private records");
        await new Promise((resolve, reject) => {
          const request = indexedDB.deleteDatabase(name);
          request.onsuccess = resolve;
          request.onerror = () => reject(request.error);
          request.onblocked = () => reject(new Error("Private database is still open"));
        });
        const after = (await indexedDB.databases()).map((database) => database.name).sort();
        return { name, before, after, keys };
      });
      assert.deepEqual(
        report.eviction.after,
        report.eviction.before.filter((name) => name !== report.eviction.name),
      );
      await page.reload({ waitUntil: "domcontentloaded" });
      await welcome();
      checkpoint(
        "Only the empty private Excalidraw journal database was evicted; plugin cache and native document data remain",
      );
    }
    for (let attempt = 0; attempt < 3; attempt++) {
      await reopen(title);
      assert.deepEqual(imageSignatures(await snapshot()), prior.images);
      await leave();
    }
    assert.deepEqual(await matchingEntry(title), prior.imagesBoard);
    await reopen(drawingTitle);
    assert.deepEqual((await snapshot()).elements, prior.drawnElements);
    await leave();
    assert.deepEqual(await matchingEntry(drawingTitle), prior.drawing);
    await reopen(blankTitle);
    assert.equal((await snapshot()).elements.length, 0);
    await leave();
    assert.deepEqual(await matchingEntry(blankTitle), prior.blank);
    if (prior.nativeImport) {
      await reopen(prior.nativeImport.title);
      assert.deepEqual(imageSignatures(await snapshot()), prior.images);
      await leave();
      assert.deepEqual(await matchingEntry(prior.nativeImport.title), prior.nativeImport.board);
      checkpoint(
        "The board created through the real native file picker retains its identity and every image after restart",
      );
    }
    const data = await device.shell("cat /sdcard/Download/" + prior.export.filename);
    assert.equal(hash(data), prior.export.digest);
    checkpoint(
      "Repeated offline reopen preserves all 24 PNGs, both native shapes, independent blank board and saved file",
    );
    await screenshot("cold-reopened");
  }
  const documentAfter = await page
    .locator("editor-host")
    .first()
    .evaluate((editor) => ({
      id: editor.store.id,
      paragraphs: editor.store
        .getModelsByFlavour("affine:paragraph")
        .map((model) => [model.id, model.props.text.toString()]),
    }));
  assert.deepEqual(documentAfter, documentBefore);
  assert.deepEqual(
    report.catalogRequests.filter((path) => !path.endsWith("/index.json")),
    [],
  );
  assert.deepEqual(errors, []);
  report.pageErrors = errors.length;
  report.observerCleanup = await page.evaluate(() => {
    window.__baStopBoardObserver?.();
    const frames = [...document.querySelectorAll(".ba-prepared iframe, .ba-drawing iframe")];
    return {
      remainingGlobals: ["__baNativeBoard", "__baNativePointers", "__baStopBoardObserver"].filter(
        (name) => name in window,
      ),
      connectedFrames: frames.length,
      wrappedFrames: frames.filter(
        (frame) => Object.getOwnPropertyDescriptor(frame.contentWindow, "startBoardEditor")?.get,
      ).length,
    };
  });
  assert.deepEqual(report.observerCleanup.remainingGlobals, []);
  assert.equal(report.observerCleanup.wrappedFrames, 0);
  checkpoint("Native board observer restores connected editor functions and removes test globals");
  await writeFile(join(output, "report.json"), JSON.stringify(report, null, 2));
  console.log(
    JSON.stringify({
      build: expectedBuild,
      phase,
      title,
      checks: report.checks.length,
      export: report.export,
      pageErrors: errors.length,
    }),
  );
} catch (error) {
  await screenshot("failure").catch(() => {});
  await writeFile(
    join(output, "partial-report.json"),
    JSON.stringify({ ...report, errors }, null, 2),
  );
  if (page)
    await writeFile(
      join(output, "failure.txt"),
      (await page.locator("body").innerText()).slice(-8000),
    ).catch(() => {});
  throw error;
} finally {
  try {
    if (page)
      await page
        .evaluate(() => {
          window.__baRestoreFilePicker?.();
          window.__baRestoreSaver?.();
          window.__baRestoreNativePickerObserver?.();
          window.__baStopBoardObserver?.();
          delete window.__baNativeBoard;
        })
        .catch(() => {});
  } finally {
    await device.close();
  }
}
