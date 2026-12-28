// The official plugins in the main sidebar of the built app, in a workspace
// where no note is open: each entry is there from the beginning, works, and
// shows where the keyboard is.
//
//   npm run market:build && node test/integration/sidebar.mjs ../affine [--webkit]
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { extname, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

const checkout = resolve(process.argv[2] ?? "../affine");
const dist = join(checkout, "packages/frontend/apps/web/dist");
const { version } = JSON.parse(
  await readFile(join(checkout, "packages/frontend/apps/web/package.json"), "utf8"),
);
const release = resolve(import.meta.dirname, "../../marketplace/catalog");
const { savedApproval } = await import(
  pathToFileURL(
    join(checkout, "packages/frontend/plugin-host/test/catalog-fixture.mjs"),
  )
);
const { chromium, webkit } = createRequire(join(checkout, "package.json"))(
  "playwright",
);
const engine = process.argv.includes("--webkit") ? webkit : chromium;
const site = "http://localhost:33143";
const feed = "https://official.example.test";
const entries = JSON.parse(await readFile(join(release, "index.json")));
const approvals = Object.fromEntries(
  entries.map((entry) => [entry.id, savedApproval(feed, entry)]),
);
const titles = ["Flashcards", "Dashboard", "Graph", "Whiteboards"];

const browser = await engine.launch();
try {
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
    const [base, file] =
      origin === feed
        ? [release, pathname.slice("/plugins/".length)]
        : [dist, extname(pathname) ? "." + pathname : "index.html"];
    const path = resolve(base, file);
    assert(path.startsWith(base + sep));
    return route
      .fulfill({ path, headers: { "Access-Control-Allow-Origin": "*" } })
      .catch(() => route.fulfill({ status: 404 }));
  });

  await page.goto(site, { waitUntil: "domcontentloaded" });
  await page.locator("affine-paragraph").first().waitFor({ timeout: 60_000 });
  const workspace = await page.evaluate(() => window.currentWorkspace.id);
  // The plugins have run before, so they wait for what they declare.
  for (const start of [1, 2]) {
    await page.goto(`${site}/workspace/${workspace}/all`, {
      waitUntil: "domcontentloaded",
    });
    for (const title of titles) {
      await page
        .locator(".affine-ext-slot")
        .getByRole("button", { name: title })
        .first()
        .waitFor()
        .catch(() => assert.fail(`Start ${start}: no ${title} on "All docs"`));
    }
  }
  console.log(engine.name(), "all entries are there without an open note");

  for (const title of titles) {
    const entry = page
      .locator(".affine-ext-slot")
      .getByRole("button", { name: title })
      .first();
    // Focus from the keyboard, as :focus-visible wants it.
    await entry.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    const { outlineStyle, outlineWidth } = await entry.evaluate((node) => {
      const { outlineStyle, outlineWidth } = getComputedStyle(node);
      return { outlineStyle, outlineWidth };
    });
    assert.deepEqual([outlineStyle, outlineWidth], ["solid", "2px"], title);
  }
  console.log(engine.name(), "each entry shows the focus");

  // A board needs a note. Without one, the add-on offers a new one.
  await page
    .locator(".affine-ext-slot")
    .getByRole("button", { name: "Whiteboards" })
    .first()
    .click();
  await page
    .getByRole("button", { name: "New note with a whiteboard" })
    .click();
  await page
    .frameLocator("iframe")
    .locator(".excalidraw canvas")
    .first()
    .waitFor();
  const opened = await page.evaluate(() => {
    const { pathname } = location;
    return { pathname, title: document.title };
  });
  assert.doesNotMatch(opened.pathname, /\/all$/);
  assert.match(opened.title, /Whiteboard/);
  console.log(engine.name(), "a whiteboard in a new note");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
