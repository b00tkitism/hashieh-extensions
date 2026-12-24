// The SDK showcase. First every demo runs in the packed test kit. Then the
// plugin is installed from a catalog into the built web app: open its panel,
// try every demo, clean up, disable and remove it, without page errors.
//
//   node test/integration/showcase.mjs ../affine [--kit] [--only=start,notes]
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { extname, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

import { build } from "esbuild";

import { buildCatalog, packagePlugin } from "../../packages/cli/build.mjs";

const checkout = resolve(
  process.argv[2]?.startsWith("--") ? "../affine" : (process.argv[2] ?? "../affine"),
);
const sdk = resolve(import.meta.dirname, "../..");
const dist = join(checkout, "packages/frontend/apps/web/dist");
const only = process.argv
  .find((arg) => arg.startsWith("--only="))
  ?.slice(7)
  .split(",");
const { savedApproval } = await import(
  pathToFileURL(
    join(checkout, "packages/frontend/plugin-host/test/catalog-fixture.mjs"),
  )
);
const { chromium } = createRequire(join(checkout, "package.json"))(
  "playwright",
);
const site = "http://localhost:33147";
const feed = "https://showcase.example.test";
const id = "org.affine.showcase";

// What the test kit cannot do: it has one note of plain paragraphs, no other
// app service and no screen. Each entry names the message it may stop with.
const noStore = /reading 'idGenerator'/;
const noEditor = /reading 'set'/;
const kitLimits = {
  "blocks.database": noStore,
  "databases.read": noStore,
  "databases.write": noStore,
  "databases.custom": noStore,
  // Only the manifest and the code are served, so no schema, asset or worker.
  "storage.settings": /Undeclared setting/,
  "storage.assets": /Missing offline asset/,
  "background.worker": /Missing offline asset/,
  "developer.plugins": /Undeclared dependency/,
  "storage.files": noEditor,
  "developer.embed": noEditor,
  // Nobody is there to choose a file or answer a question.
  "files.pick": /Timed out/,
  "panels.dialogs": /Timed out/,
};

/** Run every demo in the test kit, as installed from its packed archive. */
async function inKit(root) {
  const run = (cwd, ...args) =>
    execFileSync("npm", args, { cwd, encoding: "utf8", timeout: 120000 });
  const archives = ["api", "test-kit"].map((name) => {
    const [archive] = JSON.parse(
      run(
        join(sdk, "packages", name),
        "pack",
        "--offline",
        "--ignore-scripts",
        "--json",
        "--pack-destination",
        root,
      ),
    );
    return "./" + archive.filename;
  });
  await writeFile(join(root, "package.json"), '{"private":true}');
  run(
    root,
    "install",
    "--offline",
    "--no-audit",
    "--no-fund",
    "--ignore-scripts",
    ...archives,
  );
  const packed = createRequire(join(root, "package.json"));
  const { createWorkspace, createAI } = await import(
    pathToFileURL(join(root, "node_modules/@affine-ext/test-kit/index.mjs"))
  );
  assert(packed.resolve("@affine-ext/api"));
  const source = join(sdk, "examples/showcase");
  const outfile = join(root, "showcase.mjs");
  await build({
    entryPoints: [join(source, "renderer.ts")],
    outfile,
    bundle: true,
    format: "esm",
    platform: "browser",
    define: { "process.env.NODE_ENV": '"production"' },
    alias: { "@affine-ext/api": join(sdk, "packages/api/index.js") },
  });
  const manifest = JSON.parse(
    await readFile(join(source, "affine-plugin.json"), "utf8"),
  );
  delete manifest.optionalDependencies;
  // The kit serves the manifest and the code only.
  delete manifest.contributes.settings;
  delete manifest.locales;
  const ai = createAI();
  ai.setAvailability({ available: true, chat: true });
  const lab = await createWorkspace({
    checkout,
    ai,
    paragraphs: { first: "A note to try things in." },
  });
  try {
    const editor = await lab.editor("Ada");
    // The plugin draws, so it needs a DOM. It comes after the host has loaded:
    // with a `window` already there, the kit stops at "BUILD_CONFIG is not
    // defined".
    const { Window } = await import(
      pathToFileURL(
        createRequire(join(checkout, "package.json")).resolve("happy-dom"),
      )
    );
    const window = new Window({ url: "https://kit.example.test" });
    for (const name of [
      "window",
      "document",
      "HTMLElement",
      "customElements",
      "Element",
      "Node",
      "MutationObserver",
      "ResizeObserver",
      "Event",
      "KeyboardEvent",
      "DOMRect",
      "getComputedStyle",
      "requestAnimationFrame",
      "cancelAnimationFrame",
      "matchMedia",
    ]) {
      const value = name === "window" ? window : window[name];
      // Functions of the window need it as `this`; classes keep their names.
      globalThis[name] =
        typeof value === "function" && /^[a-z]/.test(name)
          ? value.bind(window)
          : value;
    }
    const module = await import(pathToFileURL(outfile));
    // The kit lacks the app's Lit and Yjs views, so some block and viewer
    // registrations cannot work in it. Leave those out, and say which.
    const skipped = new Set();
    const tolerant = (host) =>
      Object.fromEntries(
        Object.keys(host).map((name) => [
          name,
          (spec) => {
            try {
              host[name](spec);
            } catch (error) {
              skipped.add(`${name} (${error.message})`);
            }
          },
        ]),
      );
    await editor.install({
      manifest,
      create: () => ({
        ...module,
        configure: (host) => module.configure(tolerant(host)),
      }),
    });
    console.log("kit registrations left out:", [...skipped].join("; ") || "none");
    editor.permissions.answer(true);
    const unexpected = [];
    const counts = { worked: 0, cannot: 0, limited: 0 };
    const demos = editor.exports.demos();
    for (const { id: demo } of demos) {
      if (only && !only.includes(demo.split(".")[0])) {
        continue;
      }
      for (let i = 0; i < 6; i++) {
        ai.enqueue({ chunks: ["Hello from the test AI."] });
      }
      const out = window.document.createElement("div");
      window.document.body.append(out);
      // A demo that waits for an answer leaves nothing else to wake Node, so
      // the timer must, until the demo ends.
      let timer;
      // Agree to what a demo wants to change, as the user would.
      const approval = setInterval(() => {
        for (const review of editor.tools.reviews()) {
          if (review.state()?.status === "reviewing") {
            void review.approve();
          }
        }
      }, 50);
      const result = await Promise.race([
        editor.exports.run(demo, out),
        new Promise((done) => {
          timer = setTimeout(
            () => done({ status: "failed", text: "Timed out" }),
            12000,
          );
        }),
      ]);
      clearTimeout(timer);
      clearInterval(approval);
      const text = result.text.replace(/\n+/g, " | ");
      console.log(`kit ${result.status.padEnd(7)} ${demo}: ${text.slice(0, 200)}`);
      if (result.status !== "failed") {
        counts[result.status]++;
      } else if (kitLimits[demo]?.test(text)) {
        counts.limited++;
      } else {
        unexpected.push(`${demo}: ${text}`);
      }
    }
    const tools = editor.tools.list();
    console.log("kit AI actions:", tools.map((tool) => tool.id).join(", "));
    const count = tools.find((tool) => tool.id.endsWith("count-blocks"));
    if (count) {
      // The kit has no search, which this action also uses.
      console.log(
        "kit count-blocks:",
        await editor.tools.invoke(count, {}).then(
          JSON.stringify,
          (error) => `stopped: ${error.message}`,
        ),
      );
    }
    console.log("kit clean up:", await editor.exports.cleanUp());
    console.log(
      `Test kit: ${demos.length} demos, ${counts.worked} worked, ${counts.cannot} cannot run there, ${counts.limited} stopped by a limit of the kit.`,
    );
    assert.deepEqual(unexpected, [], "Demos failed in the test kit");
  } finally {
    await lab.dispose();
  }
}

const root = await mkdtemp(join(tmpdir(), "showcase-e2e-"));
let browser;
try {
  await inKit(await mkdtemp(join(root, "kit-")));
  if (process.argv.includes("--kit")) {
    await rm(root, { recursive: true, force: true });
    process.exit(0);
  }
  const catalog = join(root, "catalog");
  await buildCatalog(catalog, async (out) => [
    await packagePlugin(join(sdk, "examples/showcase"), out),
  ]);
  const entries = JSON.parse(await readFile(join(catalog, "index.json")));
  browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1440, height: 920 },
  });
  const page = await context.newPage();
  // A demo that opens a web page or a sign-in window gets it closed again.
  context.on("page", (other) => {
    if (other !== page) {
      void other.close().catch(() => {});
    }
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.stack ?? e.message));
  if (process.env.BA_SHOWCASE_LOG) {
    page.on("console", (e) => console.log("console:", e.text().slice(0, 300)));
  }
  if (process.env.BA_SHOWCASE_LOG) {
    page.on("requestfailed", (r) => console.log("failed:", r.url().slice(0, 200)));
  }
  page.setDefaultTimeout(20000);
  await page.addInitScript(
    ({ feed, approvals }) => {
      if (window !== top || localStorage.getItem("profile")) {
        return;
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
    {
      feed,
      approvals: Object.fromEntries(
        entries.map((e) => [e.id, savedApproval(feed, e)]),
      ),
    },
  );
  await context.route(/^https?:/, async (route) => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin !== feed && origin !== site) {
      // Like the test copy, there is no way out to the internet.
      return route.abort();
    }
    if (pathname === "/api/auth/session") {
      return route.fulfill({ json: {} });
    }
    if (pathname.startsWith("/api/") || pathname === "/graphql") {
      return route.fulfill({ status: 404 });
    }
    const base = origin === feed ? catalog : dist;
    const path = resolve(
      base,
      origin === feed
        ? pathname.slice("/plugins/".length)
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
  await page
    .locator("affine-paragraph")
    .first()
    .waitFor({ timeout: 45000 })
    .catch(async (error) => {
      await page.screenshot({ path: join(tmpdir(), "showcase-fail.png") });
      console.log("Page errors:", errors.slice(0, 5));
      throw error;
    });

  const sidebar = page.getByRole("button", {
    name: "SDK showcase",
    exact: true,
  });
  const panel = page.locator(".ba-show").first();
  const openPanel = async () => {
    if (!(await panel.isVisible())) {
      await sidebar
        .first()
        .click({ timeout: 8000 })
        .catch(async (error) => {
          await page.screenshot({ path: join(tmpdir(), "showcase-fail.png") });
          throw error;
        });
    }
    await panel.waitFor();
  };
  await openPanel().catch(async (error) => {
    await page.screenshot({ path: join(tmpdir(), "showcase-fail.png") });
    await page.getByTestId("settings-modal-trigger").first().click();
    await page.getByTestId("plugin-settings").first().click();
    await page.waitForTimeout(2000);
    console.log(await page.locator("[data-testid=setting-modal]").first().innerText().catch(String));
    throw error;
  });
  const areas = await panel
    .locator("details[data-area]")
    .evaluateAll((list) => list.map((item) => item.dataset.area));
  console.log("Areas:", areas.join(", "));

  // Permission questions and confirmations that demos open.
  const answer = async (elapsed) => {
    for (const name of ["Allow", "Yes please", "Choose me", "Apply reviewed changes"]) {
      const button = page.getByRole("button", { name, exact: true });
      if (await button.first().isVisible()) {
        await button
          .first()
          .click({ timeout: 2000 })
          .catch(() => {});
      }
    }
    const choice = page.locator("dialog[open].affine-ext-panel [role=option]");
    if (await choice.first().isVisible()) {
      await choice
        .first()
        .click({ timeout: 2000 })
        .catch(() => {});
    }
    // Anything else that waits for a person is closed after a while.
    if (elapsed > 4000) {
      await page.keyboard.press("Escape");
    }
  };
  const results = [];
  for (const area of areas) {
    if (only && !only.includes(area)) {
      continue;
    }
    await openPanel();
    const section = panel.locator(`details[data-area="${area}"]`);
    const demos = async () => {
      if ((await section.getAttribute("open")) === null) {
        await section.locator("summary").click();
      }
      await section.locator("li[data-demo]").first().waitFor();
      return section.locator("li[data-demo]");
    };
    const ids = await (await demos()).evaluateAll((list) =>
      list.map((item) => item.dataset.demo),
    );
    for (const demo of ids) {
      await openPanel();
      await demos();
      const item = section.locator(`li[data-demo="${demo}"]`);
      await item.getByRole("button", { name: /^Try it/ }).click();
      const badge = panel.locator(`li[data-demo="${demo}"] .ba-show-mark`);
      const started = Date.now();
      let status;
      do {
        await answer(Date.now() - started);
        await page.waitForTimeout(150);
        const back = page.getByRole("button", {
          name: "Back to the showcase",
        });
        if (await back.first().isVisible()) {
          await openPanel();
          await demos();
        }
        status = (await badge.count())
          ? await badge.getAttribute("data-status")
          : "gone";
        if (!["none", "gone", "running"].includes(status)) {
          break;
        }
      } while (Date.now() - started < 30000);
      await openPanel();
      await demos();
      if (status === "gone") {
        // The chat, for one, takes the place of the panel until it is opened again.
        await badge.waitFor({ timeout: 5000 }).catch(() => {});
        status = (await badge.count()) ? await badge.getAttribute("data-status") : "gone";
      }
      const text = (await item.locator(".ba-show-log").count())
        ? (await item.locator(".ba-show-log").innerText()).replace(/\n+/g, " | ")
        : "";
      results.push({ demo, status, text });
      console.log(`${status.padEnd(7)} ${demo}: ${text.slice(0, 260)}`);
      // Anything a demo left open would cover the next button.
      for (let i = 0; i < 3; i++) {
        await page.keyboard.press("Escape");
      }
    }
  }
  const count = (status) => results.filter((r) => r.status === status).length;
  console.log(
    `${results.length} demos: ${count("worked")} worked, ${count("cannot")} cannot run here, ${results.length - count("worked") - count("cannot")} failed.`,
  );
  await openPanel();
  await panel.getByRole("button", { name: "Clean up everything" }).click();
  const summary = panel.locator(".ba-show-summary");
  await summary.filter({ hasText: /Removed everything|Cleaned up/ }).waitFor();
  console.log("Clean up:", await summary.innerText());

  // Disable it, then remove it.
  page.on("dialog", (dialog) => void dialog.accept());
  const card = page.locator(`article[data-plugin="${id}"]`);
  const settings = async () => {
    await page.getByTestId("settings-modal-trigger").first().click();
    await page.getByTestId("plugin-settings").first().click();
    await card.waitFor();
  };
  await settings();
  await card.locator(".ext-switch").first().click();
  await page.waitForTimeout(1500);
  const accept = page.locator("dialog .ext-accept").first();
  if (await accept.isVisible()) {
    await accept.click();
  }
  await page.waitForTimeout(3000);
  await page.goto(site, { waitUntil: "domcontentloaded" });
  await page.getByTestId("settings-modal-trigger").first().waitFor();
  await page.waitForTimeout(3000);
  assert.equal(await sidebar.count(), 0, "The sidebar button stayed");
  await settings();
  await card.getByRole("button", { name: "SDK showcase details" }).click();
  await card.getByRole("button", { name: "Remove", exact: true }).click();
  await page
    .locator(`article[data-plugin="${id}"][data-installed="true"]`)
    .waitFor({ state: "detached" });
  console.log("Disabled and removed.");

  assert.deepEqual(errors, [], "Page errors");
  assert.deepEqual(
    results.filter((r) => !["worked", "cannot"].includes(r.status)),
    [],
    "Demos failed",
  );
  console.log("Showcase passed in Chromium. Zero page errors.");
} finally {
  await browser?.close();
  await rm(root, { recursive: true, force: true });
}
