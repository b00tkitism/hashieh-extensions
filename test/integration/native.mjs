// Use only packed SDK tools in an independent author directory. The host
// and its browser executable come from the checkout being verified.
//
//   node test/integration/native.mjs ../affine [--webkit] [--language=fa]
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { extname, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

const checkout = resolve(process.argv[2] ?? "../affine");
const sdk = resolve(import.meta.dirname, "../..");
const dist = join(checkout, "packages/frontend/apps/web/dist");
const { version: sdkVersion } = JSON.parse(
  await readFile(join(sdk, "packages/api/package.json"), "utf8"),
);
const { version } = JSON.parse(
  await readFile(join(checkout, "packages/frontend/apps/web/package.json"), "utf8"),
);
const { savedApproval } = await import(
  pathToFileURL(
    join(checkout, "packages/frontend/plugin-host/test/catalog-fixture.mjs"),
  )
);
const { chromium, webkit } = createRequire(join(checkout, "package.json"))(
  "playwright",
);
const engine = process.argv.includes("--webkit") ? webkit : chromium;
const language = process.argv
  .find((arg) => arg.startsWith("--language="))
  ?.slice("--language=".length);
const site = "http://localhost:33141";
const feed = "https://author.example.test";
const id = "org.example.counter";
const root = await mkdtemp(join(tmpdir(), "affine-author-"));
const bin = join(root, "node_modules/.bin");
/** What the app calls this in the chosen language. */
const texts = await Promise.all(
  ["en", language ?? "en"].map(async (name) =>
    JSON.parse(
      await readFile(
        join(checkout, `packages/frontend/i18n/src/resources/${name}.json`),
        "utf8",
      ),
    ),
  ),
);
const shown = (label) => {
  const [english, translated] = texts;
  const [, version = ""] = label.match(/ (\d\S*)$/) ?? [];
  const text = version ? label.replace(version, "{{version}}") : label;
  const key = Object.keys(english).find(
    (key) => key.startsWith("com.affine.plugins.") && english[key] === text,
  );
  assert(key, `No text ${text}`);
  return translated[key].replace("{{version}}", version);
};
const run = (cwd, command, ...args) =>
  execFileSync(command, args, { cwd, encoding: "utf8", timeout: 300_000 });
let browser;
try {
  // The kit is packed with the host of the checkout, as for a release.
  const kitFolder = join(root, "kit-source");
  await cp(join(sdk, "packages/test-kit"), kitFolder, {
    recursive: true,
    filter: (path) => !path.endsWith("dist"),
  });
  run(
    checkout,
    process.execPath,
    join(checkout, "tools/extensions/bundle-test-host.mjs"),
    join(kitFolder, "dist"),
  );
  // Dependencies of the kit too, so that no registry is needed.
  const packages = [
    join(sdk, "packages/api"),
    join(sdk, "packages/cli"),
    kitFolder,
    ...["dom-accessibility-api", "yjs", "lib0", "isomorphic.js"].map((name) =>
      join(sdk, "node_modules", name),
    ),
  ].map((folder) => {
    const [archive] = JSON.parse(
      run(
        folder,
        "npm",
        "pack",
        "--offline",
        "--ignore-scripts",
        "--json",
        "--pack-destination",
        root,
      ),
    );
    if (folder.startsWith(join(sdk, "packages")) || folder === kitFolder) {
      assert.equal(archive.version, sdkVersion);
      console.log("Packed", archive.id, archive.integrity);
    }
    return "./" + archive.filename;
  });
  await writeFile(
    join(root, "package.json"),
    '{"private":true,"type":"module"}',
  );
  run(
    root,
    "npm",
    "install",
    "--no-audit",
    "--no-fund",
    "--ignore-scripts",
    ...(process.env.CI ? [] : ["--offline"]),
    ...packages,
    join(checkout, "node_modules/happy-dom"),
    join(checkout, "node_modules/@types/node"),
    "typescript@5.9.3",
  );
  // Keep the relative path used by kit-plugins in the installed consumer.
  // Its typed fixture must resolve from this project, never a sibling in /tmp.
  const integration = join(root, "integration");
  await mkdir(integration);
  await cp(
    join(sdk, "test/fixtures/view-service.ts"),
    join(root, "fixtures/view-service.ts"),
  );
  let kit = await readFile(join(sdk, "test/integration/kit.mjs"), "utf8");
  for (const [line, file] of kit.matchAll(/import "\.\/(kit-.+\.mjs)";\n/g)) {
    // With the files that they import from beside them.
    const checks = new Map();
    const read = async (name) => {
      if (checks.has(name)) return;
      const text = await readFile(join(sdk, "test/integration", name), "utf8");
      checks.set(name, text);
      for (const [, next] of text.matchAll(/from "\.\/([\w-]+\.mjs)";/g)) {
        await read(next);
      }
    };
    await read(file);
    if (
      [...checks.values()].some((text) =>
        ['from "esbuild"', '"../.."', 'from "../../'].some((use) =>
          text.includes(use),
        ),
      )
    ) {
      // These checks use files of this repository, so they stay there.
      kit = kit.replace(line, "");
    } else {
      for (const [name, text] of checks) {
        await writeFile(join(integration, name), text);
      }
    }
  }
  const suite = join(integration, "kit.mjs");
  await writeFile(suite, kit);
  console.log(run(root, process.execPath, suite, checkout));
  const guide = await readFile(
    join(root, "node_modules/@hashieh-ext/test-kit/README.md"),
    "utf8",
  );
  const example = guide.match(/```js\n([\s\S]*?)\n```/)?.[1];
  assert(example && !example.includes("checkout:"));
  await writeFile(join(root, "example.mjs"), example);
  console.log(run(root, process.execPath, "--test", "example.mjs"));
  await mkdir(join(root, "plugins"));
  await cp(join(sdk, "examples/diagram"), join(root, "plugins/diagram"), {
    recursive: true,
  });
  run(root, join(bin, "create-hashieh-plugin"), id, "plugins/counter");
  const dir = join(root, "plugins/counter");
  // What the scaffold generates passes, without a checkout.
  console.log(run(dir, "npm", "test"));
  const file = join(dir, "affine-plugin.json");
  const manifest = JSON.parse(await readFile(file));
  manifest.capabilities = ["workspace.write"];
  manifest.activation = ["onWorkspace"];
  manifest.contributes.blockFlavours = [id + ":card"];
  manifest.contributes.commands[0].title = "Insert counter";
  manifest.contributes.commands[0].editor.aliases = ["counter"];
  manifest.contributes.commands[0].editor.write = true;
  const builds = [];
  for (const version of [1, 2]) {
    assert.equal(manifest.sdkVersion, sdkVersion);
    manifest.version = version + ".0.0";
    await writeFile(file, JSON.stringify(manifest));
    const fields =
      version === 1
        ? "defaults: {count:0},"
        : `
      defaults: {amount:"0"},
      storage: {
        defaults: {count:0},
        decode: ({count}) => ({amount:String(count)}),
        encode: ({amount}) => ({count:Number(amount)}),
      },`;
    await writeFile(
      join(dir, "renderer.ts"),
      `
import type {ConfigureHost, PluginContext, Selection} from "@hashieh-ext/api";
import type {TestEditor} from "@hashieh-ext/test-kit";
const flavour = "${id}:card";
let ctx: PluginContext;
export function configure(host: ConfigureHost) {
  host.registerBlock({
    flavour, version: ${version},
    ${fields}
    mount(el,block) {
      const card = document.createElement("button");
      card.dataset.card = block.id;
      card.textContent = ["v${version}",block.text,block.props.${version === 1 ? "count" : "amount"}].join(" ");
      card.onclick = async () => {
        const doc = await ctx.docs.current();
        const before = doc?.customBlock(block.id);
        if (!doc?.canWrite || !before) {
          return;
        }
        const props = ${version === 1 ? "{count:Number(before.props.count)+1}" : "{amount:String(Number(before.props.amount)+1)}"};
        doc.transact(() => doc.updateCustomBlock(block.id, {...before, props}, before));
      };
      // Save a file, and read one that the user picks.
      card.onkeydown = async ({key}) => {
        if (key === "s") {
          const saved = await ctx.files.save("متن.txt", new Blob(["Portable متن"]));
          card.title = String(saved);
        }
      };
      const open = document.createElement("button");
      open.type = "button";
      open.dataset.pick = block.id;
      open.textContent = "Open file";
      open.onclick = async () => {
        const [file] = await ctx.files.pick({accept: [".txt"]});
        card.title = file ? [file.name, await file.text()].join(": ") : "none";
      };
      el.append(card, open);
      return {dispose(){card.remove();open.remove();}};
    }
  });
}
export function activate(context: PluginContext) {
  ctx=context;
  ctx.commands.register("${id}.hello",async arg => {
    const selection = arg as Selection;
    const doc = await ctx.docs.current();
    if (doc?.canWrite && selection.doc === doc.id) {
      doc.transact(() => {
        const props = ${JSON.stringify(version === 1 ? { count: 7 } : { amount: "7" })};
        doc.insertCustomBlock({flavour,text:"Portable متن",props},selection.id);
      });
    }
  });
}`,
    );
    run(dir, join(bin, "tsc"));
    run(
      root,
      join(bin, "hashieh-plugin"),
      "doctor",
      "plugins/diagram",
      "plugins/counter",
    );
    run(root, join(bin, "hashieh-plugin"), "all");
    const catalog = join(root, "revision-" + version);
    await rename(join(root, "catalog"), catalog);
    const entries = JSON.parse(await readFile(join(catalog, "index.json")));
    assert.equal(entries.length, 2);
    builds.push({
      catalog,
      approvals: Object.fromEntries(
        entries.map((e) => [e.id, savedApproval(feed, e)]),
      ),
    });
  }
  let release = builds[0];
  browser = await engine.launch();
  const page = await browser.newPage({
    viewport: { width: 1440, height: 920 },
  });
  const errors = [];
  const configStatuses = [];
  page.on("response", (response) => {
    const request = response.request();
    if (
      request.url() === site + "/graphql" &&
      request.method() === "POST" &&
      request.postDataJSON()?.operationName === "serverConfig"
    ) {
      configStatuses.push(response.status());
    }
  });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (e) => {
    if (e.type() === "error" && !/404|INTERNAL_SERVER_ERROR/.test(e.text())) {
      console.log(e.text().slice(0, 300));
    }
  });
  page.setDefaultTimeout(22000);
  await page.addInitScript(
    ({ feed, approvals, language }) => {
      // Nobody can answer the save window of the browser here. Without it, the
      // file is a download.
      delete window.showSaveFilePicker;
      if (window !== top || localStorage.getItem("profile")) {
        return;
      }
      if (language) {
        localStorage.setItem("global-cache:i18n_lng", JSON.stringify(language));
      }
      localStorage.setItem("profile", "created");
      localStorage.setItem("app_config", '{"onBoarding":false}');
      localStorage.setItem("disableSharedWorker", "true");
      localStorage.setItem(
        "extensions:local:affine:trusted-plugin-server",
        feed,
      );
      for (const [id, token] of Object.entries(approvals)) {
        localStorage.setItem("extensions:local:enabled:" + id, token);
      }
    },
    { feed, approvals: release.approvals, language },
  );
  await page.route(/^https?:/, async (route) => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin !== feed && origin !== site) {
      return route.abort();
    }
    if (pathname === "/api/auth/session") {
      return route.fulfill({ json: {} });
    }
    // A missing config triggers retries during navigation. WebKit reports
    // cancelled requests from the previous page as access control errors.
    if (
      origin === site &&
      pathname === "/graphql" &&
      route.request().method() === "POST" &&
      route.request().postDataJSON()?.operationName === "serverConfig"
    ) {
      return route.fulfill({
        json: {
          data: {
            serverConfig: {
              version,
              baseUrl: site,
              name: "Example",
              type: "Selfhosted",
              initialized: true,
              features: ["LocalWorkspace"],
              calendarProviders: [],
              credentialsRequirement: {
                password: { minLength: 8, maxLength: 32 },
              },
            },
          },
        },
      });
    }
    if (pathname.startsWith("/api/") || pathname === "/graphql") {
      return route.fulfill({ status: 404 });
    }
    const base = origin === feed ? release.catalog : dist;
    const path = resolve(
      base,
      origin === feed
        ? pathname.slice(9)
        : extname(pathname)
          ? "." + pathname
          : "index.html",
    );
    assert(path.startsWith(base + sep));
    return route
      .fulfill({ path, headers: { "Access-Control-Allow-Origin": "*" } })
      .catch(() => route.fulfill({ status: 404 }));
  });
  await page.goto(site, { waitUntil: "domcontentloaded" });
  const paragraph = page.locator("affine-paragraph").first();
  await paragraph.waitFor({ timeout: 45000 });
  const previous = await paragraph.getAttribute("data-block-id");
  await page.getByTestId("sidebar-new-page-button").click();
  await page.waitForFunction((old) => {
    const block = document.querySelector("affine-paragraph")?.dataset.blockId;
    return block && block !== old;
  }, previous);
  const input = paragraph.locator("v-line").first();
  await input.waitFor();
  await page.locator("doc-title .inline-editor").first().click();
  await page.keyboard.type("Diagram", { delay: 35 });
  await paragraph.click();
  await page.keyboard.type("Project", { delay: 35 });
  await paragraph.filter({ hasText: "Project" }).waitFor();
  const keyboard = (key) => page.keyboard.press(key);
  async function slash(term, title) {
    await input.click({ position: { x: 4, y: 8 } });
    await keyboard("End");
    await page.keyboard.type(" /" + term, { delay: 35 });
    await page.getByText(title, { exact: true }).last().click();
  }
  const persist = () =>
    page.evaluate(async () => {
      const doc = document.querySelector("editor-host").store.id;
      const ws = window.currentWorkspace;
      for (const key of [ws.id, doc]) {
        await ws.engine.doc.waitForSynced(key, AbortSignal.timeout(30000));
      }
      return doc;
    });
  await slash("counter", "Insert counter");
  const card = page.locator("button[data-card]");
  await card.waitFor();
  const key = await card.getAttribute("data-card");
  assert.equal(await card.innerText(), "v1 Portable متن 7");
  const doc = await persist();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    card.press("s"),
  ]);
  assert.equal(download.suggestedFilename(), "متن.txt");
  const downloaded = await download.path();
  assert.equal(await readFile(downloaded, "utf8"), "Portable متن");
  await page.waitForFunction(
    () => document.querySelector("button[data-card]").title === "started",
  );
  // The editor can take focus back after a download. Open from the
  // block itself with a trusted click, independent of the current selection.
  const open = page.locator("button[data-pick]");
  assert.equal(await open.getAttribute("data-pick"), key);
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    open.click(),
  ]);
  assert.equal(chooser.isMultiple(), false);
  await chooser.setFiles({
    name: "back.txt",
    mimeType: "text/plain",
    buffer: await readFile(downloaded),
  });
  await page.waitForFunction(
    () =>
      document.querySelector("button[data-card]").title ===
      "back.txt: Portable متن",
  );
  console.log(engine.name(), "saved a file and read the one that was picked");
  release = builds[1];
  await page.reload({ waitUntil: "domcontentloaded" });
  await page
    .locator("affine-paragraph")
    .filter({ hasText: "Portable متن" })
    .first()
    .waitFor();
  assert.equal(await card.count(), 0);
  assert.equal(await open.count(), 0);
  assert.equal(await persist(), doc);
  async function change(label, approval, text) {
    await page.getByTestId("settings-modal-trigger").first().click();
    await page.getByTestId("plugin-settings").first().click();
    const button = page
      .locator(`article[data-plugin="${id}"]`)
      // "Update" also names the plugin.
      .getByRole("button", { name: shown(label) });
    await button.click();
    const review = page.locator("dialog").filter({ hasText: approval });
    await Promise.all([
      page.waitForEvent("domcontentloaded"),
      review.locator(".ext-accept").click(),
    ]);
    await card.waitFor();
    // The settings open again after a reload that began there.
    await page.getByTestId("plugin-settings").first().waitFor();
    await page.keyboard.press("Escape");
    await page.getByTestId("plugin-settings").first().waitFor({ state: "hidden" });
    assert.equal(await card.getAttribute("data-card"), key);
    assert.equal(await card.innerText(), text);
    console.log(engine.name(), label, key, text);
  }
  await change("Update", release.approvals[id], "v2 Portable متن 7");
  await card.click();
  await card.filter({ hasText: "متن 8" }).waitFor();
  assert.equal(await persist(), doc);
  await change(
    "Roll back to 1.0.0",
    builds[0].approvals[id],
    "v1 Portable متن 8",
  );
  await card.click();
  await card.filter({ hasText: "متن 9" }).waitFor();
  await persist();
  await change("Update to 2.0.0", release.approvals[id], "v2 Portable متن 9");
  await slash("diagram", "Quick diagram");
  const dialog = page.getByRole("dialog", { name: "Quick diagram" });
  const picker = dialog.getByRole("combobox");
  const menu = dialog.getByRole("button", { name: "Canvas actions" });
  await picker.fill("unavailable");
  await dialog.getByText("No matching diagrams").waitFor();
  await keyboard("Escape");
  assert.equal(await picker.inputValue(), "");
  if (language) {
    // Everything of the plugin follows the page, not only the toolbar below.
    const { direction } = await dialog.evaluate((el) => getComputedStyle(el));
    assert.equal(
      direction,
      await page.evaluate(() => document.documentElement.dir),
    );
    console.log("Language", language, direction);
  }
  const straight = dialog.getByRole("button", { name: "Straight" });
  const toolbar = dialog.getByRole("toolbar");
  await toolbar.evaluate((el) => {
    el.dir = "rtl";
  });
  await straight.focus();
  await keyboard("ArrowLeft");
  assert(
    await dialog
      .getByRole("button", { name: "Elbow" })
      .evaluate((el) => el === document.activeElement),
  );
  await toolbar.evaluate((el) => {
    el.dir = "ltr";
  });
  await straight.focus();
  await keyboard("ArrowRight");
  await keyboard("Enter");
  await dialog.getByRole("button", { name: "Elbow", pressed: true }).waitFor();
  await menu.press("ArrowDown");
  await page.getByRole("menuitem", { name: "Add empty frame" }).waitFor();
  await keyboard("Escape");
  assert(await menu.evaluate((button) => button === document.activeElement));
  await page.setViewportSize({ width: 360, height: 750 });
  assert(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  await menu.click();
  const popup = page.getByRole("menu", { name: "Canvas actions" });
  const box = await popup.boundingBox();
  assert(
    box &&
      box.x >= 0 &&
      box.y >= 0 &&
      box.x + box.width <= 360 &&
      box.y + box.height <= 750,
  );
  await picker.click();
  await popup.waitFor({ state: "detached" });
  await picker.fill("Publish");
  await picker.dispatchEvent("keydown", { key: "Enter", isComposing: true });
  assert(await picker.isVisible());
  await picker.press("Enter");
  await dialog.waitFor({ state: "detached" });
  await page.setViewportSize({ width: 1440, height: 920 });
  const canvas = page.locator("affine-edgeless-root").first();
  const read = () =>
    canvas.evaluate((el) => {
      const { surface } = el.gfx;
      return {
        shapes: surface
          .getElementsByType("shape")
          .map((s) => [s.id, s.shapeType, s.text?.toString(), s.index])
          .sort(),
        edges: surface
          .getElementsByType("connector")
          .map((c) => [c.id, c.source.id, c.target.id, c.mode, c.index]),
        frames: surface.children
          .filter((b) => b.flavour === "affine:frame")
          .map((b) => [
            b.id,
            b.props.title.toString(),
            Object.keys(b.props.childElementIds ?? {}).sort(),
          ]),
      };
    });
  const scene = await read();
  console.log("Native scene", scene);
  assert.deepEqual(scene.shapes.map((s) => s[2]).sort(), ["Publish", "Ready?"]);
  assert.equal(scene.edges.length, 1);
  assert.equal(scene.edges[0][3], 1);
  assert.deepEqual(
    scene.edges[0].slice(1, 3).sort(),
    scene.shapes.map((s) => s[0]),
  );
  assert.equal(
    new Set([...scene.shapes, ...scene.edges].map((row) => row.at(-1))).size,
    3,
  );
  const [edgeId, startId, endId] = scene.edges[0];
  const geometry = () =>
    canvas.evaluate(
      (el, [edge, a, b]) => {
        const surface = el.gfx.surface;
        return {
          vertices: [a, b].map((id) =>
            JSON.parse(surface.getElementById(id).xywh),
          ),
          path: surface
            .getElementById(edge)
            .absolutePath.map((p) => [p[0], p[1]]),
        };
      },
      [edgeId, startId, endId],
    );
  const initial = await geometry();
  assert(
    initial.path.length >= 2 && initial.path.flat().every(Number.isFinite),
  );
  const [start, end] = initial.vertices;
  assert.equal(end[0] - start[0], 256);
  assert.equal(end[1], start[1]);
  assert.deepEqual(end.slice(2), [156, 112]);
  const setLock = (locked) =>
    canvas.evaluate(
      (el, [id, locked]) => {
        el.gfx.surface.updateElement(id, { lockedBySelf: locked });
      },
      [startId, locked],
    );
  const restyle = async () => {
    await menu.click();
    await page
      .getByRole("menuitem", { name: "Restyle selected connectors" })
      .click();
  };
  await setLock(true);
  await canvas.evaluate((el, id) => {
    el.gfx.selection.set({ elements: [id], editing: false });
  }, edgeId);
  await keyboard("Alt+Shift+d");
  await dialog.getByRole("button", { name: "Curve" }).click();
  await restyle();
  await dialog.getByText(/Unlock the selection/).waitFor();
  assert.deepEqual(await read(), scene);
  await setLock(false);
  await restyle();
  await dialog.waitFor({ state: "detached" });
  const curved = await read();
  assert.deepEqual(curved.edges[0].slice(0, 4), [edgeId, startId, endId, 2]);
  await canvas.evaluate(
    (el, [id, bounds]) => {
      bounds[1] += 140;
      el.gfx.surface.updateElement(id, { xywh: JSON.stringify(bounds) });
    },
    [endId, end],
  );
  await page.waitForFunction(
    ([edge, y]) => {
      const surface = document.querySelector("affine-edgeless-root").gfx
        .surface;
      return surface
        .getElementById(edge)
        .absolutePath.some((p) => p[1] > y + 112);
    },
    [edgeId, end[1]],
  );
  const moved = await geometry();
  assert.notDeepEqual(moved.path, initial.path);
  assert.equal(moved.vertices[1][1], end[1] + 140);
  console.log(
    "Native path followed moved shape; locked endpoint blocked restyling; unlocked curve retained both IDs.",
  );
  // Resizing the window moved the centre. Both the frame and the next diagram
  // are drawn around it.
  await canvas.evaluate(
    (el, center) => el.gfx.viewport.setViewport(1, center),
    [(start[0] + end[0] + end[2]) / 2, start[1] + start[3] / 2],
  );
  await keyboard("Alt+Shift+d");
  await menu.click();
  await page.getByRole("menuitem", { name: "Add empty frame" }).click();
  await dialog.waitFor({ state: "detached" });
  const after = await read();
  assert.equal(after.frames[0][1], "Diagram");
  // The moved shape crosses the edge of the frame, the other lies inside it.
  assert(after.frames[0][2].includes(startId));
  assert(!after.frames[0][2].includes(endId));
  await canvas.evaluate((el) => el.gfx.doc.undo());
  assert.deepEqual(await read(), curved);
  await canvas.evaluate((el) => el.gfx.doc.redo());
  assert.deepEqual(await read(), after);
  // A diagram drawn inside the frame joins it, and one Undo removes it all.
  await keyboard("Alt+Shift+d");
  await picker.fill("Two steps");
  await picker.press("Enter");
  await dialog.waitFor({ state: "detached" });
  await page.waitForTimeout(500);
  const filled = await read();
  assert.equal(filled.shapes.length, 4);
  assert.equal(filled.frames[0][2].length, after.frames[0][2].length + 3);
  await canvas.evaluate((el) => el.gfx.doc.undo());
  await page.waitForTimeout(500);
  assert.deepEqual(await read(), after);
  await canvas.evaluate((el) => el.gfx.doc.redo());
  await page.waitForTimeout(500);
  assert.deepEqual(await read(), filled);
  await persist();
  await page.reload({ waitUntil: "domcontentloaded" });
  await canvas.waitFor();
  assert.deepEqual(await read(), filled);
  assert.deepEqual((await geometry()).vertices, moved.vertices);
  assert.equal(
    await page.locator(".ext-menu,.ext-picker,.ext-layout").count(),
    0,
  );
  assert(configStatuses.length > 0, "The app did not ask for its server configuration");
  assert.deepEqual(configStatuses, configStatuses.map(() => 200));
  assert.deepEqual(errors, []);
  console.log(
    "Field conversion, rollback, native controls, diagram, populated frame, Undo, Redo and persistence passed. Zero page errors.",
  );
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page && !page.isClosed()) {
    console.error(
      (
        await page.locator("body").innerText({ timeout: 2000 }).catch(String)
      ).slice(-900),
    );
  }
  throw error;
} finally {
  await browser?.close();
  await rm(root, { force: true, recursive: true });
}
