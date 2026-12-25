import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import { chromium } from "playwright-core";

// The real plugin, on a page that is resized under it.
const { outputFiles } = await build({
  entryPoints: ["plugins/annotations/renderer.ts"],
  bundle: true,
  format: "iife",
  globalName: "plugin",
  write: false,
});

test("a highlight in progress covers the area drawn when the PDF is resized", async (t) => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 1000, height: 1100 },
  });
  // Marks need crypto.randomUUID, which exists only on a secure origin.
  await page.route("http://localhost/", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<!doctype html><body style="margin:0"><main style="position:absolute;left:10px;top:20px"></main>',
    }),
  );
  await page.goto("http://localhost/");
  await page.addScriptTag({ content: outputFiles[0].text });
  await page.evaluate(() => {
    window.records = {};
    const block = { id: "pdf", props: { sourceId: "blob" } };
    const doc = {
      id: "doc",
      canWrite: true,
      blocks: () => [block],
      block: () => block,
      transact: (run) => run(),
      records: () => ({
        entries: () => records,
        set: (key, value) => (records[key] = value),
      }),
      onDidChange: () => ({ dispose() {} }),
    };
    const ctx = {
      signal: new AbortController().signal,
      log: console,
      env: { supports: () => false },
      workspaces: { current: { id: "workspace", activeDocId: "doc" } },
      docs: { get: async () => doc },
      ui: {
        injectStyle: (css) => {
          const style = document.createElement("style");
          style.textContent = css;
          document.head.append(style);
        },
        slots: { register: (_, mount) => (window.mount = mount) },
        openPanel: (_, render) => {
          window.panel = document.createElement("div");
          document.body.append(panel);
          render(panel);
        },
        dismiss: () => panel.remove(),
        controls: {
          textarea: () => document.createElement("textarea"),
          button: () => document.createElement("button"),
          footer: (items) => {
            const footer = document.createElement("div");
            footer.append(...items);
            return footer;
          },
        },
      },
    };
    plugin.activate(ctx);
    const el = document.querySelector("main");
    let view;
    window.resize = (width, height) => {
      Object.assign(el.style, { width: `${width}px`, height: `${height}px` });
      const props = { blobId: "blob", page: 0, width: 400, height: 500 };
      props.transform = [width / 400, 0, 0, height / 500, 0, 0];
      if (view) {
        window.kept = view.update(props);
      } else {
        view = mount(el, props);
      }
    };
  });

  const near = (area, wanted) => {
    for (const [key, value] of Object.entries(wanted)) {
      assert(
        Math.abs(area[key] - value) < 0.005,
        `${key} is ${area[key]}, not ${value}`,
      );
    }
  };
  // Page position to pointer position.
  const at = (x, y) => [10 + x, 20 + y];
  const preview = () =>
    page.evaluate(() => {
      const box = document.querySelector("main").getBoundingClientRect();
      const { x, y, width, height } = document
        .querySelector("main div > div")
        .getBoundingClientRect();
      return {
        x: (x - box.x) / box.width,
        y: (y - box.y) / box.height,
        width: width / box.width,
        height: height / box.height,
      };
    });
  const saved = async () => {
    await page.evaluate(() => panel.querySelector("form").requestSubmit());
    return page.evaluate(() => {
      const [{ mark }] = Object.values(records);
      window.records = {};
      return mark;
    });
  };
  const highlight = page.getByRole("button", {
    name: "Highlight",
    exact: true,
  });
  const start = async () => {
    await page.evaluate(() => resize(400, 500));
    await highlight.click();
    await page.mouse.move(...at(40, 100));
    await page.mouse.down();
  };
  const half = { x: 0.1, y: 0.2, width: 0.4, height: 0.3 };

  await start();
  await page.mouse.move(...at(200, 250));
  near(await preview(), half);
  await page.mouse.up();
  near(await saved(), half);

  // Larger, with the pointer moving on afterwards.
  await start();
  await page.mouse.move(...at(100, 200));
  await page.evaluate(() => resize(800, 1000));
  assert.equal(await page.evaluate(() => kept), true);
  await page.mouse.move(...at(400, 500));
  near(await preview(), half);
  await page.mouse.up();
  near(await saved(), half);

  // Smaller, and released without another move: the pointer decides.
  await start();
  await page.mouse.move(...at(100, 125));
  await page.evaluate(() => resize(200, 250));
  await page.mouse.up();
  near(await saved(), half);

  // Hidden while the button goes up: keep what was drawn last.
  await start();
  await page.mouse.move(...at(200, 250));
  await page.evaluate(() => resize(0, 0));
  await page.mouse.up();
  near(await saved(), half);
});
