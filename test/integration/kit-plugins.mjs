// Several plugins in one profile: order, withdrawal, versions and optional
// providers, as Settings handles them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createWorkspace } from "@hashieh-ext/test-kit";
import { routedConsumer } from "../fixtures/view-service.ts";

const checkout =
  process.argv[2] === "-" ? undefined : (process.argv[2] ?? "../affine");
const provider = "org.example.provider";
const consumer = "org.example.consumer";

const manifest = (id, extra = {}) => ({
  id,
  name: id.split(".").at(-1),
  version: "1.0.0",
  sdkVersion: "1.0.0",
  tier: "stable",
  main: "dist/renderer.js",
  platforms: ["web"],
  capabilities: [],
  ...extra,
});

/** A plugin that offers `greet`, and records when it starts and stops. */
function greeter(log, version = "1.0.0") {
  return {
    manifest: manifest(provider, { version }),
    create: () => ({
      activate(ctx) {
        log.push(`start ${version}`);
        ctx.onDispose(() => log.push(`stop ${version}`));
        ctx.plugins.provide({
          greet: (args) => `${version} greets ${args[0]}`,
        });
        return { version };
      },
    }),
  };
}

const caller = (range = "^1.0.0", kind = "dependencies") => ({
  manifest: manifest(consumer, { [kind]: { [provider]: range } }),
  create: () => ({
    activate(ctx) {
      const seen = [ctx.plugins.status(provider).status];
      ctx.plugins.onDidChange(provider, ({ status }) => seen.push(status));
      return {
        seen,
        status: () => ctx.plugins.status(provider),
        greet: () => ctx.plugins.invoke(provider, "greet", ["you"]),
      };
    },
  }),
});

async function editor(t) {
  const lab = await createWorkspace({ checkout });
  t.after(() => lab.dispose());
  return lab.editor("A");
}

test("Z02 and Z06 a typed service call finishes a draft and moves only its route", async (t) => {
  const lab = await createWorkspace({ checkout, dom: true });
  t.after(() => lab.dispose());
  const a = await lab.editor("A");
  const id = consumer + ".page";
  await a.install([greeter([]), {
    manifest: manifest(consumer, {
      dependencies: { [provider]: "^1" },
      contributes: { views: [{ id, title: "Test view" }] },
    }),
    create: () => routedConsumer,
  }]);
  const api = a.plugin(consumer).exports;
  const page = await a.mount(id);
  assert.equal(api.version, "1.0.0");
  assert.equal(page.element.textContent, "root");
  assert.ok(new URL(api.link()).pathname.endsWith("/group/one"));
  assert.equal(await api.save(), "1.0.0 greets reader");
  await a.ui.waitFor(() => page.element.textContent === "group/one");
  api.remove();
  assert.equal(page.element.textContent, "");
});

test("a provider starts before the plugin that needs it, and stops it", async (t) => {
  const a = await editor(t);
  const log = [];
  // Listed after the one that needs it, and still started first.
  await a.install([caller(), greeter(log)]);
  assert.deepEqual(log, ["start 1.0.0"]);
  assert.equal(a.plugin(consumer).status, "active");
  assert.equal(await a.plugin(consumer).exports.greet(), "1.0.0 greets you");
  // The shortcuts are about the first plugin of the profile.
  assert.equal(a.exports.status().status, "available");
  assert.equal(a.plugin(consumer).manifest.name, "consumer");

  await a.plugin(provider).disable();
  assert.equal(a.plugin(provider).status, "disabled");
  assert.equal(a.plugin(consumer).status, "disabled");
  assert.throws(() => a.plugin(consumer).context, /not active/);
  assert.equal(log.at(-1), "stop 1.0.0");

  await a.plugin(provider).enable();
  await a.plugin(consumer).enable();
  assert.equal(await a.plugin(consumer).exports.greet(), "1.0.0 greets you");
  await a.restart();
  assert.equal(await a.plugin(consumer).exports.greet(), "1.0.0 greets you");
});

test("an incompatible provider keeps the plugin that needs it out, and an update lets it in", async (t) => {
  const a = await editor(t);
  const log = [];
  await assert.rejects(
    a.install([greeter(log), caller("^2.0.0")]),
    /2\.0\.0|requires|version/i,
  );
  assert.equal(a.plugin(provider).status, "active");
  // As a server that withdraws a download which nobody could approve.
  assert.throws(() => a.plugin(consumer), /not installed/);
  await a.install(greeter(log, "2.0.0"));
  await a.install(caller("^2.0.0"));
  assert.equal(await a.plugin(consumer).exports.greet(), "2.0.0 greets you");

  // The provider leaves the range again: the consumer cannot run.
  await a.install(greeter(log, "3.0.0"));
  assert.equal(a.plugin(provider).status, "active");
  assert.notEqual(a.plugin(consumer).status, "active");
  assert.match(a.plugin(consumer).reason, /./);
});

test("a required provider that is missing keeps the plugin out", async (t) => {
  const a = await editor(t);
  await assert.rejects(a.install(caller()), /org\.example\.provider/);
});

test("an optional provider can appear later, and leave again", async (t) => {
  const a = await editor(t);
  const log = [];
  await a.install(caller("^1.0.0", "optionalDependencies"));
  assert.equal(a.exports.status().status, "missing");
  // Listed by the server, but not yet installed by the user.
  await a.install(greeter(log), { enable: false });
  assert.equal(a.plugin(provider).status, "disabled");
  assert.equal(a.exports.status().status, "missing");
  const { exports } = a.plugin(consumer);
  await a.plugin(provider).enable();
  assert.equal(
    a.plugin(consumer).exports,
    exports,
    "the consumer keeps running",
  );
  assert.equal(exports.status().status, "available");
  assert.ok(exports.seen.includes("available"), `${exports.seen}`);
  assert.equal(await exports.greet(), "1.0.0 greets you");

  await a.plugin(provider).remove();
  assert.equal(exports.status().status, "missing");
  await assert.rejects(exports.greet());
  assert.equal(a.plugin(consumer).status, "active");
});

test("rollback of one plugin leaves the others", async (t) => {
  const a = await editor(t);
  const log = [];
  await a.install([greeter(log), caller()]);
  await a.install(greeter(log, "1.1.0"));
  assert.equal(await a.plugin(consumer).exports.greet(), "1.1.0 greets you");
  await a.plugin(provider).rollback();
  assert.equal(await a.plugin(consumer).exports.greet(), "1.0.0 greets you");
  assert.equal(a.plugin(provider).manifest.version, "1.0.0");
});

test("two formats of the workspace settings live side by side", async (t) => {
  const lab = await createWorkspace({ checkout });
  t.after(() => lab.dispose());
  const id = "org.example.sizes";
  const release = (settingsVersion) => ({
    manifest: manifest(id, {
      version: `${settingsVersion}.0.0`,
      settingsVersion,
      capabilities: ["workspace.write"],
      contributes: { settings: { $ref: "settings.json" } },
    }),
    files: {
      "settings.json": JSON.stringify({
        type: "object",
        properties: {
          size: { type: settingsVersion === 1 ? "string" : "number" },
          color: { type: "string", default: "red" },
        },
      }),
    },
    create: () => ({
      migrateSettings: ({ size, ...rest }, from) =>
        size === undefined ? rest : { ...rest, size: Number(size) + from },
      activate: () => ({}),
    }),
  });
  const a = await lab.editor("A");
  const b = await lab.editor("B");
  await a.install(release(1));
  await b.install(release(2));
  const old = a.context.settings;
  const current = b.context.settings;
  old.set("size", "5", "workspace");
  await lab.sync();
  assert.equal(current.get("size", "workspace"), 6);
  current.set("color", "blue", "workspace");
  old.set("size", "7", "workspace");
  await lab.sync();
  assert.equal(current.get("size", "workspace"), 8);
  assert.equal(current.get("color", "workspace"), "blue");
  assert.equal(old.get("size", "workspace"), "7");
  assert.equal(old.get("color", "workspace"), "red");
});
