// A native deployment loaded through the production discovery, activation,
// account and policy paths, with synthetic cloud and workspace services.
// Run from the SDK checkout. Use a fresh private Chromium profile per client.
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const checkout = resolve(process.argv[2] ?? "../affine");
const host = join(checkout, "packages/frontend/plugin-host");
const require = createRequire(join(checkout, "package.json"));
const { build } = require("esbuild");
const { catalogEntry } = await import(pathToFileURL(join(host, "test/catalog-fixture.mjs")));
const id = "org.example.offline";
const workspaceId = crypto.randomUUID();
const main = "dist/renderer.js";
const manifest = {
  id, name: "Synthetic offline", version: "1.0.0", sdkVersion: "1.1.0",
  tier: "stable", platforms: ["desktop", "android"], main,
  capabilities: ["records.read", "records.offline", "records.notify"],
};
const renderer = await build({
  stdin: {
    resolveDir: resolve(import.meta.dirname, "../fixtures"),
    contents: `
      import { recordOfflineFixture } from "./record-offline";
      import { recordDeliveryFixture } from "./record-delivery";
      export function configure(host) {
        host.registerRecordType({type:"sample",version:1,fields:[
          {key:"title",kind:"text"},{key:"private",kind:"text"}
        ]});
        host.registerRecordType({type:"reading",version:1,fields:[
          {key:"value",kind:"number"},{key:"private",kind:"text"}
        ]});
      }
      export function activate(ctx) {
        const ws = () => ({ id: "${workspaceId}" });
        return {
          ...recordOfflineFixture(ctx, ws),
          nativeAlerts: recordDeliveryFixture(ctx, ws).nativeAlerts,
        };
      }`,
    loader: "ts",
  },
  bundle: true, write: false, format: "esm",
});
const contents = {
  "affine-plugin.json": JSON.stringify(manifest),
  [main]: renderer.outputFiles[0].text,
};
const entry = catalogEntry(id, contents);
const pack = { entries: [entry], files: {} };
for (const [file, hash] of Object.entries(entry.files))
  pack.files[hash] = Buffer.from(contents[file]).toString("base64");

const bundle = await build({
  stdin: {
    contents: `export {Host} from './host';
      export {discoverSources, accountStorage} from './startup';
      export {connectAccounts} from './accounts';
      export {Doc} from 'yjs';`,
    resolveDir: join(host, "src"), loader: "ts",
  },
  define: {
    BUILD_CONFIG: JSON.stringify({ enablePlugins: true, deploymentPlugins: true }),
    "process.env.NODE_ENV": '"production"',
  },
  bundle: true, write: false, globalName: "installed", format: "iife", logLevel: "error",
});

async function boot({ id, pack, platform, workspaceId, stage }) {
  const { Host, discoverSources, accountStorage, connectAccounts, Doc } = globalThis.installed;
  const storage = accountStorage();
  const questions = [];
  const calls = [];
  const nativeReviews = [];
  const commands = [];
  let enabled = false;
  const channel = platform === "android" ? "android" : "linux";
  const runtime = new Host({
    platform, version: "0.27.5", modules: {}, storage, dataStorage: accountStorage(),
    recordSession: async ({ origin }) => origin === "https://cloud.fixture.invalid"
      ? { binding: "1".repeat(64), until: Date.now() + 900000 } : null,
    recordPush: async request => {
      if (request.origin !== "https://cloud.fixture.invalid" || request.account !== "alice")
        throw new Error("Unbound native request");
      commands.push(request.action);
      if (request.action !== "status") enabled = request.action === "enable";
      return { native: channel, supported: true, transport: "configured",
        permission: enabled ? "granted" : "default", enabled };
    },
    confirmChange: async change => {
      if (change.kind === "record-follow" && change.change.native === channel) {
        nativeReviews.push(change.change.action);
        return true;
      }
      if (change.kind !== "record-persist") throw new Error("Unexpected review");
      questions.push(change.fields);
      return true;
    },
  });
  const result = await discoverSources(platform, storage, runtime.errors, {
    deployment: async () => pack, version: "0.27.5", featureOverrides: runtime.featureOverrides,
  });
  if (result.account !== undefined || result.server || result.sources.length !== 1)
    throw new Error("Expected embedded native release " + runtime.errors.join(" "));
  const account = { id: "alice", name: "Alice", label: "Alice" };
  const observable = value => ({
    value, subscribe(fn) { fn(value); return { unsubscribe() {} }; },
  });
  const server = { scope: { get: () => ({ session: { account$: observable(account) } }) } };
  const workspace = {
    id: workspaceId, flavour: "cloud", rootYDoc: new Doc(),
    scope: { get: () => ({ server, server$: observable(server) }) },
    docCollection: {
      docs: new Map(), meta: { name: "Synthetic" },
      slots: { docListUpdated: { subscribe: () => ({ unsubscribe() {} }) } },
    },
  };
  const policyVersion = crypto.randomUUID();
  const enrollmentId = crypto.randomUUID();
  const target = { accountId: account.id, workspaceId };
  const origin = "https://cloud.fixture.invalid";
  const gate = runtime.useWorkspacePolicy(async () => ({
    target, origin, serverKey: origin, same: () => true,
    watchAccount: () => () => {},
    access: async () => {
      calls.push("access");
      return { ...target, extensionPolicy: 1,
        access: { permissions: { Workspace_Read: true, Workspace_Sync: true } } };
    },
    subscribe: (_modern, listener) => { listener.ready(); return () => {}; },
    get: async () => {
      calls.push("policy");
      return { ...target, result: { status: "current", revision: null, canManage: false,
        policy: { otherwise: "allow", rules: [] } } };
    },
  }));
  runtime.binding.organisation = () => ({
    local: false, people: { me: () => account },
    access: {
      serverOrigin: () => origin, watchAccount: () => () => {},
      watchAccess: (_name, _changed, _end, options) => { options.ready(); return () => {}; },
      recordPolicy: async ({ task, ...scope }) => {
        calls.push(task.action);
        if (task.action !== "connect") throw new Error("Expected connect");
        return { ...scope, result: { status: "connected",
          authority: { leaseId: crypto.randomUUID(), enrollmentId, policyVersion } } };
      },
      recordQuery: async ({ task, ...scope }) => {
        calls.push(task.action);
        if (task.action !== "cache" || task.persist.fields.length !== 1)
          throw new Error("Expected explicit selection");
        const values = scope.type === "sample" ? { title: "کتاب" } : { value: 7 };
        return { ...scope, result: { status: "cached", validFor: 120000, persistent: true,
          items: [{ type: scope.type, id: crypto.randomUUID(), version: crypto.randomUUID(),
            schemaVersion: 1, values }] } };
      },
    },
  });
  await runtime.load(result.sources);
  const accounts = connectAccounts(runtime, {
    cloud: {}, framework: {}, reload() { throw new Error("Unexpected account change"); },
  });
  runtime.binding.set(workspace);
  if (!(await accounts.ready)) throw new Error("Account unavailable");
  await gate.settled();
  if (gate.mode !== (stage === "online" ? "ready" : "offline"))
    throw new Error("Policy check failed " + gate.mode);
  await runtime.start();
  const fixture = await runtime.activate(id);
  if (!fixture) throw new Error("Failed to activate " + runtime.errors.join(" "));
  const support = await fixture.persistentSupport();
  const data = [];
  for (const type of ["sample", "reading"]) {
    if (stage === "online") {
      const result = await fixture.savePersistent(type);
      data.push({ count: result.count, active: result.expiresAt > Date.now(),
        persistent: result.persistent });
    } else {
      data.push(await fixture.reopenPersistent(type));
    }
  }
  const cacheCalls = calls.splice(0);
  const alerts = [];
  if (stage === "online") {
    alerts.push(await fixture.nativeAlerts("sample", "status"));
    alerts.push(await fixture.nativeAlerts("reading", "enable"));
    alerts.push(await fixture.nativeAlerts("sample", "disable"));
  }
  return { support, calls: cacheCalls, questions, data, alerts, commands, nativeReviews };
}

for (const platform of ["desktop", "android"]) {
  const profile = await mkdtemp(join(tmpdir(), "clients-cache-" + platform + "-"));
  for (const stage of ["online", "offline"]) {
    const origin = "https://device.fixture.invalid/";
    const context = await chromium.launchPersistentContext(profile, {
      executablePath: process.env.CHROMIUM_EXECUTABLE, offline: stage === "offline", headless: true,
    });
    try {
      const requests = [];
      await context.route("**/*", route => {
        if (route.request().url() === origin)
          return route.fulfill({ contentType: "text/html",
            body: "<!doctype html><title>Fixture</title><body>" });
        requests.push(route.request().url());
        return route.abort();
      });
      const page = await context.newPage();
      const failures = [];
      page.on("pageerror", error => {
        if (failures.length < 3)
          failures.push(error.name + " " + error.message.slice(0, 300));
      });
      await page.goto(origin);
      assert.equal(await page.evaluate(() => navigator.onLine), stage === "online");
      await page.addScriptTag({ content: bundle.outputFiles[0].text });
      assert.equal(await page.evaluate(() => typeof globalThis.installed?.Host),
        "function", failures.join("\n") || "The host bundle did not initialize");
      const result = await page.evaluate(boot, { id, pack, workspaceId, platform, stage });
      assert.deepEqual(failures, []);
      assert.equal(result.support, "persistent");
      assert.deepEqual(requests, []);
      if (stage === "online") {
        assert.deepEqual(result.questions, [["title"], ["value"]]);
        assert.deepEqual(result.calls, ["access", "policy", "connect", "cache", "connect",
          "connect", "cache", "connect"]);
        assert.deepEqual(result.data, Array(2).fill({ count: 1, active: true, persistent: true }));
        const channel = platform === "android" ? "android" : "linux";
        assert.deepEqual(result.alerts,
          [false, true, false].map(enabled => ({ channel, enabled })));
        assert.deepEqual(result.commands, ["status", "status", "enable", "status", "disable"]);
        assert.deepEqual(result.nativeReviews, ["enable", "disable"]);
      } else {
        assert.deepEqual(result.calls, []);
        assert.deepEqual(result.questions, []);
        assert.deepEqual(result.commands, []);
        assert.deepEqual(result.data, [[["title"]], [["value"]]]);
        await context.setOffline(false);
        await page.waitForFunction(() => !Object.keys(localStorage)
          .some(k => k.includes("host:record-page:")));
      }
    } finally {
      await context.close();
    }
  }
  console.log("Y07 " + platform + " deployment verified through native host startup in Chromium with synthetic account, cloud and workspace");
  console.log("Y12 " + platform + " public SDK status, enable and disable verified with a synthetic native bridge");
}
