// The examples that draw something, in the built app: each appears, follows a
// change and leaves nothing behind when it is turned off.
//
//   node test/integration/examples-browser.mjs ../affine [--webkit]
import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { extname, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

import { authorFolder, run, sdk } from "./authoring.mjs";

const checkout = resolve(process.argv[2] ?? "../affine");
const dist = join(checkout, "packages/frontend/apps/web/dist");
const { savedApproval } = await import(
  pathToFileURL(
    join(checkout, "packages/frontend/plugin-host/test/catalog-fixture.mjs"),
  )
);
const { chromium, webkit } = createRequire(join(checkout, "package.json"))(
  "playwright",
);
const engine = process.argv.includes("--webkit") ? webkit : chromium;
const site = "http://localhost:33142";
const feed = "https://author.example.test";
const names = ["board", "internals", "lit-panel", "react-panel"];
const root = await mkdtemp(join(tmpdir(), "affine-examples-browser-"));
let browser;
try {
  await authorFolder(root, checkout);
  await writeFile(join(root, "package.json"), '{ "type": "module" }\n');
  const cli = join(sdk, "packages/cli/bin.mjs");
  for (const name of names) {
    await cp(join(sdk, "examples", name), join(root, name), {
      recursive: true,
      filter: (path) => !path.endsWith("dist"),
    });
    run(join(root, name), cli, "build");
  }
  run(root, cli, "catalog", ...names, "--out", "release");
  const release = join(root, "release");
  const entries = JSON.parse(await readFile(join(release, "index.json")));
  const approvals = Object.fromEntries(
    entries.map((entry) => [entry.id, savedApproval(feed, entry)]),
  );

  browser = await engine.launch();
  const page = await browser.newPage({
    viewport: { width: 1440, height: 920 },
  });
  page.setDefaultTimeout(30_000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(
    ({ feed, approvals }) => {
      if (window !== top || localStorage.getItem("profile")) return;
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
    { feed, approvals },
  );
  await page.route(/^https?:/, async (route) => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin !== feed && origin !== site) return route.abort();
    if (pathname === "/api/auth/session") return route.fulfill({ json: {} });
    if (pathname.startsWith("/api/") || pathname === "/graphql") {
      return route.fulfill({ status: 404 });
    }
    const base = origin === feed ? release : dist;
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
  const paragraphs = page.locator("affine-paragraph");
  await paragraphs.first().waitFor({ timeout: 60_000 });
  const newNote = async (title) => {
    const previous = await paragraphs.first().getAttribute("data-block-id");
    await page.getByTestId("sidebar-new-page-button").click();
    await page.waitForFunction((old) => {
      const block = document.querySelector("affine-paragraph")?.dataset.blockId;
      return block && block !== old;
    }, previous);
    await page.locator("doc-title .inline-editor").first().click();
    await page.keyboard.type(title, { delay: 30 });
    await paragraphs.first().click();
  };
  const command = async (title) => {
    await page.getByTestId("slider-bar-quick-search-button").click();
    const search = page.getByTestId("cmdk-quick-search");
    await search.locator("input").fill(title);
    await search.getByText(title, { exact: true }).first().click();
  };
  const saved = () =>
    page.evaluate(async () => {
      const doc = document.querySelector("editor-host").store.id;
      const ws = window.currentWorkspace;
      for (const key of [ws.id, doc]) {
        await ws.engine.doc.waitForSynced(key, AbortSignal.timeout(30_000));
      }
    });
  const turnOff = async (id) => {
    await page.getByTestId("settings-modal-trigger").first().click();
    await page.getByTestId("plugin-settings").first().click();
    const card = page.locator(`article[data-plugin="${id}"]`);
    const button = (name) => card.getByRole("button", { name, exact: true });
    // A switch; older builds of the app have two buttons instead.
    await card.getByRole("switch").or(button("Disable")).click();
    await card
      .getByRole("switch", { checked: false })
      .or(button("Enable"))
      .waitFor();
    await page.keyboard.press("Escape");
  };

  // Internals: its own block, kept after a reload, with a readable fallback.
  await newNote("Readings");
  await page.keyboard.type("/meter", { delay: 30 });
  await page.getByText("Add a meter", { exact: true }).last().click();
  const meter = page.locator("button[data-meter]");
  await meter.click();
  await meter.filter({ hasText: "1" }).waitFor();
  await saved();
  await page.reload({ waitUntil: "domcontentloaded" });
  await meter.filter({ hasText: "1" }).waitFor({ timeout: 60_000 });
  console.log(engine.name(), "internals: inserted, updated, kept");

  // Its own service, over AFFiNE's services.
  await command("Count notes and tags");
  await page
    .getByText(/^Notes: [1-9]\d*, tags: \d+$/)
    .first()
    .waitFor();
  console.log(engine.name(), "internals: counted through the app's services");

  // The schema allows the meter in a note alone, also from a nested line.
  await newNote("Nested");
  // A paragraph stays at the top, for newNote to wait on.
  await page.keyboard.type("A list:", { delay: 30 });
  await page.keyboard.press("Enter");
  await page.keyboard.type("- one", { delay: 30 });
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await page.keyboard.type("/meter", { delay: 30 });
  await page.getByText("Add a meter", { exact: true }).last().click();
  await meter.waitFor();
  console.log(engine.name(), "internals: inserted from a nested line");

  // React: beside the note, follows its headings.
  await newNote("Plan");
  await page.keyboard.type("# Heat", { delay: 30 });
  await page.getByTestId("right-sidebar-toggle").click();
  // One tab per panel; older builds of the app have one tab for all plugins.
  await page
    .locator(
      '[data-testid^="sidebar-tab-plugin-slot:"], [data-testid="sidebar-tab-plugins"]',
    )
    .click();
  const outline = page.locator('section[aria-label="Outline"]');
  await outline.getByRole("button", { name: "Heat" }).waitFor();
  await outline.getByRole("searchbox").fill("cold");
  await outline
    .getByRole("button", { name: "Heat" })
    .waitFor({ state: "detached" });
  await outline.getByRole("searchbox").fill("");
  await newNote("Other");
  await outline.getByText("No headings").waitFor();
  console.log(engine.name(), "react-panel: mounted and updated");
  await turnOff("org.example.outline");
  await outline.waitFor({ state: "detached" });
  console.log(engine.name(), "react-panel: disposed");

  // Lit: a page of its own.
  await command("Show the tag overview");
  const overview = page.getByText("No tags yet", { exact: true });
  await overview.waitFor();
  await turnOff("org.example.tags");
  await overview.waitFor({ state: "detached" });
  console.log(engine.name(), "lit-panel: mounted and disposed");

  // Board: asks to write when the user wants to, then shows the change.
  await command("Open the status board");
  await page.getByRole("button", { name: "Add a Status property" }).click();
  await page.locator("dialog .ext-accept").click();
  const status = page.getByRole("combobox", { name: "Status of Plan" });
  await page.waitForFunction(
    () =>
      !document.querySelector('select[aria-label="Status of Plan"]')?.disabled,
  );
  await status.selectOption("Doing");
  const doing = page
    .locator("section", {
      has: page.getByText("Doing", {
        exact: true,
      }),
    })
    .last();
  await doing.getByRole("button", { name: "Plan" }).waitFor();
  console.log(engine.name(), "board: mounted and updated");
  await turnOff("org.example.board");
  await status.waitFor({ state: "detached" });
  console.log(engine.name(), "board: disposed");

  assert.deepEqual(errors, []);
  console.log("Examples in", engine.name(), "passed");
} finally {
  await browser?.close();
  await rm(root, { recursive: true, force: true });
}
