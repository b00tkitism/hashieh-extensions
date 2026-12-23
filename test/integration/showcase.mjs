// The SDK showcase, installed from a catalog into the built web app: open its
// panel, try every demo, clean up, disable and remove it, without page errors.
//
//   node test/integration/showcase.mjs ../affine [--only=start,notes] [--mobile]
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { extname, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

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

const root = await mkdtemp(join(tmpdir(), "showcase-e2e-"));
let browser;
try {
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
      await sidebar.first().click();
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
  const answer = async () => {
    for (const name of ["Allow", "Yes please", "Choose me"]) {
      const button = page.getByRole("button", { name, exact: true });
      if (await button.first().isVisible()) {
        await button
          .first()
          .click({ timeout: 2000 })
          .catch(() => {});
      }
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
        await answer();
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
      const text = (await item.locator(".ba-show-log").count())
        ? (await item.locator(".ba-show-log").innerText()).replace(/\n+/g, " | ")
        : "";
      results.push({ demo, status, text });
      console.log(`${status.padEnd(7)} ${demo}: ${text.slice(0, 260)}`);
      // Anything a demo left open would cover the next button.
      await page.keyboard.press("Escape");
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
