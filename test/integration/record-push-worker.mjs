// Opt-in local Chromium check. Use no provider or persistent profile.
// QA_DISPOSABLE=1 node test/integration/record-push-worker.mjs ../affine
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

assert.equal(
  process.env.QA_DISPOSABLE,
  "1",
  "Disposable browser fixture required",
);
const checkout = resolve(process.argv[2] ?? "../affine");
const { chromium } = createRequire(join(checkout, "package.json"))(
  "playwright",
);
const source = await readFile(
  join(
    checkout,
    "packages/backend/server/src/core/extensions/record-push-script.ts",
  ),
);
const { recordPushWorker } = await import(
  "data:text/javascript;base64," + source.toString("base64")
);
const path = "/api/extension-push/";
const endpoint = "https://push.qa.invalid/delivery/synthetic";
const claims = [];
let pending = true;
let failures = 0;
const server = createServer(async (req, res) => {
  res.setHeader("cache-control", "no-store");
  if (req.method === "GET" && req.url === path + "worker.js") {
    // Provider registration is synthetic. Chromium executes the actual
    // worker code and receives synthetic transport events through CDP.
    res.setHeader("content-type", "application/javascript");
    return res.end(
      "PushManager.prototype.getSubscription=async()=>({endpoint:" +
        JSON.stringify(endpoint) +
        "});\n" +
        recordPushWorker,
    );
  }
  if (req.method === "POST" && req.url === path + "device") {
    let data = "";
    for await (const part of req) data += part;
    claims.push({
      body: JSON.parse(data),
      site: req.headers["sec-fetch-site"],
      header: req.headers["x-affine-record-push"],
    });
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ show: pending }));
    pending = false;
    return;
  }
  if (req.method === "GET" && (req.url === "/" || req.url === "/favicon.ico")) {
    res.setHeader("content-type", "text/html");
    return res.end("<!doctype html><title>Private alert check</title>");
  }
  failures++;
  res.writeHead(404).end();
});
const wait = async (test, name) => {
  const until = Date.now() + 10000;
  while (Date.now() < until) {
    if (await test()) return;
    await delay(60);
  }
  throw new Error("Timed out waiting for " + name);
};
let browser;
try {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  const origin = "http://127.0.0.1:" + port;
  browser = await chromium.launch({
    headless: true,
    // The headless shell always denies notifications.
    channel: "chromium",
    args: [
      "--disable-background-networking",
      "--disable-sync",
      "--disable-component-update",
      "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
    ],
  });
  const context = await browser.newContext();
  await context.grantPermissions(["notifications"], { origin });
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort(),
  );
  const observer = await context.newPage();
  const cdp = await context.newCDPSession(observer);
  let registrationId;
  cdp.on("ServiceWorker.workerRegistrationUpdated", ({ registrations }) => {
    for (const item of registrations)
      if (item.scopeURL === origin + path && !item.isDeleted)
        registrationId = item.registrationId;
  });
  await cdp.send("ServiceWorker.enable");
  const app = await context.newPage();
  await app.goto(origin);
  await app.evaluate(async (path) => {
    await navigator.serviceWorker.register(path + "worker.js", { scope: path });
  }, path);
  await wait(() => !!registrationId, "worker registration");
  await wait(
    () =>
      app.evaluate(
        async (path) =>
          (await navigator.serviceWorker.getRegistration(path))?.active
            ?.state === "activated",
        path,
      ),
    "activation",
  );
  assert.equal(await app.evaluate(() => Notification.permission), "granted");
  await app.close();
  const deliver = async (expected) => {
    assert.equal(context.pages().length, 1);
    assert.equal(observer.url(), "about:blank");
    await cdp.send("ServiceWorker.deliverPushMessage", {
      origin,
      registrationId,
      data: "",
    });
    await wait(() => claims.length === expected, "authenticated wake claim");
    assert.deepEqual(claims.at(-1), {
      body: { action: "claim", endpoint },
      site: "same-origin",
      header: "1",
    });
  };
  // Inspect the worker registration directly. Reopening the application
  // to look for the notification can miss a short-lived desktop alert.
  const worker = context.serviceWorkers().find(
    (entry) => entry.url() === origin + path + "worker.js",
  );
  assert(worker);
  const notices = () =>
    worker.evaluate(async () =>
      (await self.registration.getNotifications()).map(({ title, body, tag }) => ({
        title,
        body,
        tag,
      })),
    );
  assert.deepEqual(await notices(), []);
  await Promise.all([
    wait(async () => {
      const shown = await notices();
      if (!shown.length) return false;
      assert.deepEqual(shown, [
        { title: "Hashieh", body: "", tag: "hashieh-record-activity" },
      ]);
      return true;
    }, "browser notification"),
    deliver(1),
  ]);
  await worker.evaluate(async () => {
    for (const alert of await self.registration.getNotifications()) alert.close();
  });
  await wait(async () => !(await notices()).length, "notification close");
  // A second transport delivery cannot recreate a claimed notice.
  await deliver(2);
  const until = Date.now() + 500;
  do {
    assert.deepEqual(await notices(), []);
    await delay(50);
  } while (Date.now() < until);
  assert.equal(context.pages().length, 1);
  assert.equal(observer.url(), "about:blank");
  assert.equal(failures, 0);
  console.log(
    "Closed application page, real Chromium worker and notification, simulated push transport and claim server, duplicate ignored",
  );
} finally {
  await browser?.close();
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}
