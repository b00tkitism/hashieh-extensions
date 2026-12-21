import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { test } from "node:test";
import { inflateSync } from "node:zlib";
import { chromium } from "playwright-core";
import { editorAssets } from "../../addons/excalidraw/assets.ts";
import { readScene } from "../../addons/excalidraw/scene.ts";

test("narrow canvas panes expand without replacing the editor", async (t) => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN,
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setContent(
    '<main style="position:relative;width:900px;height:600px"></main>',
  );
  await page.addStyleTag({
    path: "marketplace/catalog/ir.abnoos.excalidraw/dist/style.css",
  });
  const source = await readFile("addons/excalidraw/controls.ts", "utf8");
  await page.evaluate(async (script) => {
    const url = URL.createObjectURL(
      new Blob([script], { type: "text/javascript" }),
    );
    const { drawingControls } = await import(url);
    URL.revokeObjectURL(url);
    const { dialog, frame, name, open } = drawingControls();
    window.session = new AbortController();
    document.querySelector("main").append(dialog);
    open(true, window.session.signal);
    name.disabled = false;
    name.value = "طرح";
    name.focus();
    window.original = frame.contentDocument;
  }, stripTypeScriptTypes(source));
  const pane = page.locator("main");
  const resize = (width) =>
    pane.evaluate((el, width) => {
      el.style.width = `${width}px`;
    }, width);
  const modal = page.locator("dialog:modal");
  const back = page.getByRole("button", { name: "Return to document" });
  assert.equal(await modal.count(), 0);
  await resize(112);
  await modal.waitFor({ timeout: 5000 });
  assert.equal(await back.isVisible(), false);
  await page.setViewportSize({ width: 320, height: 640 });
  const notice = modal.locator(".ba-file-notice");
  await notice.evaluate((node) => {
    node.textContent =
      "Sharing isn’t available here. Choose Export to save the drawing, then share the file.";
  });
  assert(await notice.isVisible());
  assert(
    await notice.evaluate(
      (node) =>
        node.scrollWidth <= node.clientWidth &&
        node.scrollHeight <= node.clientHeight &&
        node.getBoundingClientRect().bottom <=
          document.querySelector("iframe").getBoundingClientRect().top + 1,
    ),
  );
  await page.setViewportSize({ width: 1280, height: 720 });
  assert(
    await page.evaluate(
      () =>
        document.activeElement === document.querySelector("input") &&
        document.activeElement.value === "طرح" &&
        document.querySelector("iframe").contentDocument === window.original,
    ),
  );
  await resize(900);
  await back.click({ timeout: 5000 });
  assert.equal(await modal.count(), 0);
  await page.evaluate(() => window.session.abort());
  await resize(112);
  await page.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(done)),
      ),
  );
  assert.equal(await modal.count(), 0);
});

test(
  "the packaged phone editor saves blank boards and fits wide boards with pending live shapes",
  {
    timeout: 30000,
  },
  async (t) => {
    const asset = (name) =>
      readFile(`marketplace/catalog/ir.abnoos.excalidraw/${name}`);
    const parts = await Promise.all(editorAssets.map(asset));
    const script = inflateSync(Buffer.concat(parts));
    const css = await asset("assets/editor.css");
    const browser = await chromium.launch({
      executablePath: process.env.CHROME_BIN,
    });
    t.after(() => browser.close());
    const page = await browser.newPage({
      viewport: { width: 393, height: 700 },
      deviceScaleFactor: 3,
    });
    await page.route("**/*", (route) => {
      switch (route.request().url()) {
        case "https://editor.test/":
          return route.fulfill({
            contentType: "text/html",
            body: `<!doctype html><link rel="stylesheet" href="/editor.css">
            <body style="margin:0"><div id="drawing" style="height:100dvh"></div>
            <script type="module" src="/editor.js"></script></body>`,
          });
        case "https://editor.test/editor.js":
          return route.fulfill({
            contentType: "text/javascript",
            body: script,
          });
        case "https://editor.test/editor.css":
          return route.fulfill({ contentType: "text/css", body: css });
        default:
          return route.abort();
      }
    });
    await page.goto("https://editor.test/");
    const blank = await page.evaluate(async () => {
      const editor = await window.startBoardEditor(undefined, false);
      const { png, width, height } = await editor.render();
      const image = await createImageBitmap(png);
      if (width !== image.width || height !== image.height) {
        throw Error("The blank board PNG has inconsistent dimensions");
      }
      image.close();
      return {
        width,
        height,
        bytes: [...new Uint8Array(await png.arrayBuffer())],
      };
    });
    assert.deepEqual([blank.width, blank.height], [960, 640]);
    const empty = await readScene(new Blob([Uint8Array.from(blank.bytes)]));
    assert.deepEqual(JSON.parse(empty).elements, []);
    await page.reload();
    const reopened = await page.evaluate(async (scene) => {
      const editor = await window.startBoardEditor(scene, false);
      return JSON.parse(editor.download()).elements;
    }, empty);
    assert.deepEqual(reopened, []);
    await page.reload();
    const layers = await page.evaluate(async () => {
      const editor = await window.startBoardEditor(undefined, false);
      const shapes = ["base", "middle", "top"].map((id, i) => ({
        id,
        type: "rectangle",
        x: 5,
        y: 5,
        width: 20,
        height: 20,
        index: "a" + i,
        version: 5,
        versionNonce: 30 + i,
      }));
      // Record enumeration follows the order of writes, even after the
      // author has rearranged the layers.
      editor.receive([...shapes].reverse(), []);
      return editor
        .elements()
        .map(({ id, index, version, versionNonce }) => [
          id,
          index,
          version,
          versionNonce,
        ]);
    });
    assert.deepEqual(layers, [
      ["base", "a0", 5, 30],
      ["middle", "a1", 5, 31],
      ["top", "a2", 5, 32],
    ]);
    await page.reload();
    await page.evaluate(async () => {
      window.board = await window.startBoardEditor(undefined, false);
    });
    await page
      .locator('label:has([data-testid="toolbar-freedraw"])')
      .first()
      .click();
    await page.mouse.move(110, 255);
    await page.mouse.down();
    await page.mouse.move(220, 320, { steps: 6 });
    await page.mouse.up();
    await page.waitForFunction(() => !window.board.isEditing());
    const [stroke] = await page.evaluate(() => window.board.elements());
    assert.equal(stroke.type, "freedraw");
    assert.match(stroke.index, /^a0[0-9a-z]+V$/);
    const concurrent = await page.evaluate(() => {
      const [local] = window.board.elements();
      const peer = { ...local, id: "peer", index: "a0" };
      window.board.receive([peer], []);
      return window.board
        .elements()
        .map(({ id, version, versionNonce }) => [id, version, versionNonce]);
    });
    assert.deepEqual(concurrent, [
      ["peer", stroke.version, stroke.versionNonce],
      [stroke.id, stroke.version, stroke.versionNonce],
    ]);
    await page.reload();
    const preview = await page.evaluate(async () => {
      const scene = {
        type: "excalidraw",
        version: 2,
        elements: [
          {
            type: "rectangle",
            id: "wide",
            x: 0,
            y: 0,
            width: 1200,
            height: 800,
          },
        ],
      };
      const editor = await window.startBoardEditor(
        JSON.stringify(scene),
        false,
      );
      const { png, width, height } = await editor.render();
      return {
        width,
        height,
        bytes: [...new Uint8Array(await png.arrayBuffer())],
      };
    });
    assert.deepEqual([preview.width, preview.height], [1248, 848]);
    const embedded = await readScene(
      new Blob([Uint8Array.from(preview.bytes)]),
    );
    const [shape] = JSON.parse(embedded).elements;
    assert.deepEqual(
      [shape.id, shape.width, shape.height],
      ["wide", 1200, 800],
    );
    await page.reload();
    const opened = await page.evaluate(async () => {
      const shape = {
        type: "rectangle",
        y: 100,
        width: 170,
        height: 130,
        fillStyle: "solid",
        roughness: 0,
      };
      const scene = {
        type: "excalidraw",
        version: 2,
        elements: [
          { ...shape, id: "red", x: 10, backgroundColor: "#ff0000" },
          { ...shape, id: "blue", x: 940, backgroundColor: "#0000ff" },
        ],
      };
      const editor = await window.startBoardEditor(
        JSON.stringify(scene),
        false,
      );
      // The PNG predates the distant green shape. Apply the opening live
      // snapshot before listening for new edits, as the dialog does.
      editor.receive(
        [
          {
            ...shape,
            id: "green",
            x: 1820,
            backgroundColor: "#00ff00",
            version: 2,
            versionNonce: 41,
            index: "a2",
          },
        ],
        [],
      );
      editor.fit();
      let edits = 0;
      editor.onEdit(() => edits++);
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      );
      return {
        ids: JSON.parse(editor.download()).elements.map((e) => e.id),
        edits,
        editing: editor.isEditing(),
      };
    });
    assert.deepEqual(opened, {
      ids: ["red", "blue", "green"],
      edits: 0,
      editing: false,
    });

    // A complete export alone doesn't prove the user can see every shape.
    await page.waitForFunction(
      () => {
        for (const canvas of document.querySelectorAll("canvas")) {
          const { width, height } = canvas;
          if (!width || !height) {
            continue;
          }
          const pixels = canvas
            .getContext("2d")
            .getImageData(0, 0, width, height).data;
          let red = 0;
          let blue = 0;
          let green = 0;
          for (let i = 0; i < pixels.length; i += 4) {
            if (pixels[i + 3] !== 255) {
              continue;
            }
            if (pixels[i + 1] === 255 && !pixels[i] && !pixels[i + 2]) {
              green++;
            } else if (pixels[i + 1] !== 0) {
              continue;
            } else if (pixels[i] === 255 && pixels[i + 2] === 0) {
              red++;
            } else if (pixels[i + 2] === 255 && pixels[i] === 0) {
              blue++;
            }
          }
          if (red > 80 && blue > 80 && green > 80) {
            return true;
          }
        }
        return false;
      },
      null,
      { timeout: 5000 },
    );

    await page.reload();
    const { snapshot, download } = await page.evaluate(async () => {
      const base = { x: 10, y: 30, width: 40, height: 40 };
      const points = [
        [0, 0],
        [40, 40],
      ];
      const file = {
        id: "photo",
        mimeType: "image/png",
        created: 12,
        dataURL: document.createElement("canvas").toDataURL(),
      };
      const editor = await window.startBoardEditor(
        JSON.stringify({
          type: "excalidraw",
          version: 2,
          appState: {
            viewBackgroundColor: "#fff3bf",
            gridSize: 20,
            gridStep: 5,
            gridModeEnabled: true,
          },
          files: { photo: file, unused: { ...file, id: "unused" } },
          elements: [
            { ...base, id: "line", type: "line", points },
            { ...base, id: "arrow", type: "arrow", points },
            {
              ...base,
              id: "photo1",
              type: "image",
              fileId: "photo",
              status: "saved",
            },
            {
              ...base,
              id: "photo2",
              type: "image",
              fileId: "photo",
              status: "saved",
            },
            { ...base, id: "removed", type: "rectangle", isDeleted: true },
          ],
        }),
        true,
      );
      const before = editor.snapshot();
      editor.setTheme(false);
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      );
      if (before !== editor.snapshot()) {
        throw Error("Changing the theme modified the drawing");
      }
      return { snapshot: editor.snapshot(), download: editor.download() };
    });
    const draft = JSON.parse(snapshot);
    assert.deepEqual(draft, JSON.parse(download));
    assert.deepEqual(
      draft.elements.map((e) => e.id),
      ["line", "arrow", "photo1", "photo2"],
    );
    assert.deepEqual(Object.keys(draft.files), ["photo"]);
    assert.equal(draft.appState.viewBackgroundColor, "#fff3bf");
    assert(snapshot.length < download.length);

    await page.setContent(`<!doctype html><dialog class="ba-drawing">
      <header><button class="ba-primary">Save</button><small class="ba-error">Draft unavailable</small></header>
      <iframe></iframe></dialog>`);
    await page.addStyleTag({
      content: (await asset("dist/style.css")).toString(),
    });
    const margins = await page.evaluate(() => {
      const modal = document.querySelector("dialog");
      modal.showModal();
      const gaps = () => {
        const header = modal.querySelector("header").getBoundingClientRect();
        const warning = modal.querySelector("small").getBoundingClientRect();
        const frame = modal.querySelector("iframe").getBoundingClientRect();
        if (warning.top < header.bottom - 1) {
          throw Error("Draft warning overlaps Save");
        }
        return [header.top, innerHeight - frame.bottom];
      };
      modal.dataset.platform = "mobile";
      const mobile = gaps();
      modal.dataset.platform = "android";
      const android = gaps();
      modal.style.setProperty("--safe-area-inset-top", "39px");
      modal.style.setProperty("--safe-area-inset-bottom", "48px");
      return [mobile, android, gaps()];
    });
    assert.deepEqual(margins, [
      [0, 0],
      [24, 24],
      [39, 48],
    ]);
  },
);
