import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import {
  buildCatalog,
  compile,
  packagePlugin,
} from "../packages/cli/build.mjs";
import {
  encodeCatalog,
  limits,
  readPackage,
} from "../packages/cli/catalog.mjs";
import { publishOutput } from "../packages/cli/output.mjs";
import { sharedModules } from "../packages/cli/shared-modules.mjs";
import {
  findConflicts,
  manifestIssues,
  pendingFields,
  validateManifest,
} from "../packages/cli/manifest.mjs";
import { checkShortcut } from "../packages/cli/shortcuts.mjs";
import {
  diagnose,
  inspectFiles,
  inspectSource,
  sdkVersion,
} from "../packages/cli/doctor.mjs";
import { unzipSync } from "fflate";

test("doctor distinguishes generation consent from tool consent on every supported client", () => {
  const manifest = {
    id: "org.example.ai",
    name: "AI fixture",
    version: "1.0.0",
    sdkVersion: "1.0.0",
    tier: "stable",
    main: "dist/renderer.js",
    platforms: ["web", "desktop", "mobile"],
    capabilities: ["ai.generate", "ai.tools"],
  };
  validateManifest(manifest);
  for (const platform of ["web", "desktop", "mobile", "android"]) {
    const result = diagnose([manifest], { platform });
    assert.deepEqual(result.errors, []);
    assert(result.report.some((line) => line.includes("may consume quota")));
    assert(
      result.report.some((line) => line.includes("separate user confirmation")),
    );
  }
  assert.throws(
    () => validateManifest({ ...manifest, capabilities: ["ai.execute"] }),
    /Invalid manifest/,
  );
});

const table = JSON.parse(await readFile("test/fixtures/manifests.json"));
for (const { name, set, issue } of table.cases) {
  // The host runs the same table in plugin-host/test/sdk-manifest.mjs.
  test(`manifest: ${name}`, () => {
    const input = { ...table.base, ...set };
    if (issue === undefined) {
      validateManifest(input);
      return;
    }
    const paths = manifestIssues(input).map(({ path }) => path);
    assert(paths.includes(issue), `${issue} not in ${paths}`);
    assert.throws(
      () => validateManifest(input),
      (error) =>
        error.message.includes(`Invalid manifest at ${issue || "root"}: `),
    );
  });
}

test("doctor tells a plugin that uses the network not to wait for it at start", () => {
  const rule = /activate\(\) must not wait for the network.*10 seconds/;
  const lines = (changes) =>
    diagnose([{ ...table.base, ...changes }]).report.filter((line) =>
      rule.test(line),
    );
  assert.equal(lines({ capabilities: ["net"] }).length, 1);
  assert.equal(lines({ optionalCapabilities: ["net"] }).length, 1);
  assert.equal(lines({ capabilities: ["storage"] }).length, 0);
});

test("a rejected editor placement says which surfaces exclude each other", () => {
  const issues = manifestIssues({
    ...table.base,
    contributes: {
      commands: [
        {
          id: table.base.id + ".twice",
          title: "Twice",
          editor: { surfaces: ["toolbar", "more"] },
        },
      ],
    },
  });
  assert.deepEqual(
    issues.map(({ message }) => message),
    ['List each surface once, and "toolbar" or "more", not both'],
  );
});

test("one report lists every problem in a manifest and suggests names", () => {
  const input = {
    ...table.base,
    capabilites: ["net"],
    contributes: {
      command: [],
      commands: [
        { id: "graph.open", title: "", editor: { surface: ["slash"] } },
      ],
      slots: [{ id: "words.a", title: "A", slot: "app.sidbar" }],
    },
  };
  const issues = manifestIssues(input);
  const at = (path) =>
    issues.filter((issue) => issue.path === path).map((x) => x.message);
  assert.match(at("")[0], /"capabilites".*"capabilities"/);
  assert.match(at("contributes")[0], /"command".*"commands"/);
  assert.match(at("contributes.commands.0.id")[0], /"words\."/);
  assert.equal(at("contributes.commands.0.title").length, 1);
  assert.match(at("contributes.commands.0.editor")[0], /"surface".*"surfaces"/);
  assert.match(
    at("contributes.slots.0.slot")[0],
    /"app\.sidbar".*"app\.sidebar"/,
  );
  assert.throws(
    () => validateManifest(input),
    (error) => error.message.split("\n").length === issues.length,
  );
  for (const value of [null, [], "text", { contributes: [] }]) {
    assert.notEqual(manifestIssues(value).length, 0);
  }
  const [slot] = manifestIssues({
    ...table.base,
    contributes: {
      slots: [{ id: "words.a", title: "A", slot: "edgeless.toolbar" }],
    },
  });
  assert.match(
    slot.message,
    /one of: app\.sidebar, doc\.sidebar, settings, viewer/,
  );
});

test("doctor rejects activation events that nothing fires", () => {
  const manifest = (activation, more) => ({
    ...table.base,
    contributes: {
      commands: [{ id: "words.count", title: "Count" }],
      slots: [{ id: "words.panel", title: "Words", slot: "doc.sidebar" }],
      blockFlavours: ["org.example.words:card"],
    },
    activation,
    ...more,
  });
  const provider = {
    ...table.base,
    id: "org.example.base",
    contributes: {
      commands: [{ id: "base.open", title: "Open" }],
      blockFlavours: ["org.example.base:card"],
    },
  };
  const dependencies = { [provider.id]: "*" };
  assert.deepEqual(
    diagnose([
      manifest(
        [
          "onStartup",
          "onCommand:words.count",
          "onCommand:affine:open-settings",
          "onCommand:base.open",
          "onSlot:words.panel",
          "onSlot:app.sidebar",
          "onBlock:affine:paragraph",
          "onBlock:org.example.words:card",
          "onBlock:org.example.base:card",
        ],
        { dependencies },
      ),
      provider,
    ]).errors,
    [],
  );
  for (const [event, message] of [
    ["onCommand:words.cuont", /Did you mean "words\.count"/],
    ["onCommand:graph.open", /"graph\.open" is not declared/],
    ["onCommand:base.close", /org\.example\.base does not declare/],
    ["onSlot:doc.sidebr", /Did you mean "doc\.sidebar"/],
    ["onSlot:words.pane", /Did you mean "words\.panel"/],
    ["onBlock:org.example.words:crad", /Did you mean/],
    ["onBlock:org.example.base:row", /org\.example\.base does not declare/],
    ["onView:words.main", /not declared in contributes\.views/],
    ["onAITool:words.find", /not declared in contributes\.aiTools/],
  ]) {
    const { errors } = diagnose([
      manifest([event], { dependencies }),
      provider,
    ]);
    assert.equal(errors.length, 1, event);
    assert.match(errors[0], message);
    assert(errors[0].includes(event));
  }
});

test("doctor finds a followed command in any dependency with that ID segment", () => {
  const make = (id, command, more) => ({
    ...table.base,
    id,
    contributes: { commands: [{ id: command, title: "Command" }] },
    ...more,
  });
  const first = make("com.first.graph", "graph.open");
  const third = make("net.third.graph", "graph.close");
  const follow = (id, target, own, manifests = [first, third]) => {
    const dependencies = Object.fromEntries(manifests.map((m) => [m.id, "*"]));
    return make(id, own, { activation: [`onCommand:${target}`], dependencies });
  };
  const errors = (...manifests) => diagnose(manifests).errors;
  for (const target of ["graph.open", "graph.close"]) {
    for (const consumer of [
      follow("org.second.graph", target, "graph.find"),
      follow("org.x.notes", target, "notes.add"),
    ]) {
      assert.deepEqual(errors(consumer, first, third), []);
      assert.deepEqual(errors(third, first, consumer), []);
    }
  }
  const [missing, ...rest] = errors(
    follow("org.x.notes", "graph.clsoe", "notes.add"),
    first,
    third,
  );
  assert.deepEqual(rest, []);
  assert.match(
    missing,
    /com\.first\.graph and net\.third\.graph do not declare/,
  );
  assert.match(missing, /Did you mean "graph\.close"/);
  // Both its own list and the dependency can hold the intended command.
  assert.match(
    errors(
      follow("org.second.graph", "graph.fnid", "graph.find", [first]),
      first,
    ).join("\n"),
    /org\.second\.graph and com\.first\.graph do not declare.*"graph\.find"/,
  );
});

test("doctor names both plugins that define one command, and fields without effect", () => {
  const make = (id, contributes) => ({ ...table.base, id, contributes });
  const commands = [{ id: "graph.open", title: "Open" }];
  const slots = [{ id: "graph.panel", slot: "settings", title: "Graph" }];
  const rivals = ["com.first.graph", "org.second.graph"];
  for (const order of [rivals, rivals.toReversed()]) {
    const { errors } = diagnose(
      order.map((id) => make(id, { commands, slots })),
    );
    assert.deepEqual(errors, [
      `${order[0]} and ${order[1]} both define the command graph.open`,
    ]);
    assert.deepEqual(findConflicts(order.map((id) => make(id, { slots }))), []);
  }
  const [first, second, third] = [...rivals, "net.third.graph"];
  const on = (id, platforms, affine) => ({
    ...make(id, { commands }),
    platforms,
    ...(affine && { engines: { affine } }),
  });
  for (const pair of [
    [on(first, ["web"]), on(second, ["android"])],
    [on(first, ["web", "desktop"]), on(second, ["mobile"])],
    [on(first, ["web"], "<0.27.0"), on(second, ["web"], ">=0.27.0")],
  ]) {
    assert.deepEqual(diagnose(pair).errors, []);
  }
  for (const [one, other] of [
    [on(first, ["android"]), on(second, ["mobile"])],
    [on(first, ["web"], "^0.27.0"), on(second, ["web", "ios"])],
  ]) {
    assert.equal(findConflicts([one, other]).length, 1);
  }
  // The first owner is not the only one a plugin can meet.
  assert.deepEqual(
    findConflicts([
      on(first, ["web"]),
      on(second, ["ios"]),
      on(third, ["mobile"]),
    ]),
    [`${second} and ${third} both define the command graph.open`],
  );
  const { set } = table.cases.find(({ name }) => name === "every field");
  const complete = { ...table.base, ...set };
  assert.deepEqual(pendingFields(table.base), []);
  const { warnings } = diagnose([complete]);
  for (const field of pendingFields(complete)) {
    assert(warnings.some((line) => line.includes(`${field} is accepted`)));
  }
  assert(!pendingFields(complete).includes("hosts"));
  const silent = { ...table.base, capabilities: ["net"] };
  assert.match(diagnose([silent]).warnings.join(), /net without hosts/);
  assert.doesNotMatch(
    diagnose([{ ...silent, hosts: ["*"] }]).warnings.join(),
    /net without hosts/,
  );
  assert.match(
    diagnose([{ ...complete, version: "1.1.0" }]).warnings.join("\n"),
    /changelog has no entry for 1\.1\.0/,
  );
});

test("doctor explains shortcuts that would never run", () => {
  for (const value of [
    "$mod+Shift+KeyY",
    "$mod+k",
    "g i",
    "?",
    "F2",
    "$mod++",
    // Names from event.key match in any case, those from event.code do not.
    "$mod+enter",
    "escape",
    "Alt+arrowup",
    "$mod+f2",
    "Pause",
    "MediaPlayPause",
    "$mod+NumpadAdd",
    "CapsLock+F2",
    "Shift",
    "$mod+Shift",
    "Shift+ShiftLeft",
    "Alt+AltRight",
  ]) {
    assert.deepEqual(
      checkShortcut(value),
      { errors: [], warnings: [] },
      value,
    );
  }
  for (const [value, message] of [
    ["Ctrl+K", /"Ctrl".*\$mod or Control/],
    ["cmd+K", /\$mod or Meta/],
    ["shift+K", /Use Shift/],
    ["$mod+Esc", /Unknown key "Esc"/],
    ["$mod+", /Unknown key|Missing key/],
    ["g  i", /Missing key/],
    ["$mod+keyk", /Unknown key "keyk".*Did you mean "KeyK"/],
    ["$mod+space", /Unknown key "space".*Did you mean "Space"/],
    ["NumpadPlus", /Unknown key/],
    // The browser reports a modifier as held when it is pressed itself.
    ["MetaLeft", /Write "Meta" or "Meta\+MetaLeft"/],
    ["$mod+ShiftRight", /Write "\$mod\+Shift" or "\$mod\+Shift\+ShiftRight"/],
    ["ControlLeft", /"Control"/],
    ["AltLeft", /"Alt"/],
    ["shift", /Write "Shift"/],
  ]) {
    assert.match(checkShortcut(value).errors.join("\n"), message, value);
  }
  const warn = (value) => checkShortcut(value).warnings.join("\n");
  // This one runs, so it cannot be an error.
  assert.match(warn("Alt+Alt+F2"), /Repeated modifier/);
  assert.deepEqual(checkShortcut("Alt+Alt+F2").errors, []);
  assert.match(warn("AltGraph+KeyE"), /does not match/);
  assert.match(warn("AltGraph"), /does not match/);
  // On many keyboards this key is AltGr, which can run it.
  assert.match(warn("AltRight"), /AltGr/);
  assert.match(warn("$mod+ControlLeft"), /not on Apple devices/);
  assert.match(warn("$mod+MetaLeft"), /only on Apple devices/);
  // The host adds Command on macOS, where Option with these types text.
  for (const value of ["Alt+Shift+W", "Alt+KeyW", "Alt+1", "Alt+Slash"]) {
    assert.match(warn(value), /Add \$mod/, value);
  }
  for (const value of ["$mod+Alt+W", "$mod+Alt+KeyW", "$mod+Alt+Slash"]) {
    assert.equal(warn(value), "", value);
  }
  assert.match(warn("$mod+Alt+/"), /never matches there.*"Slash"/);
  assert.match(warn("$mod+Shift+1"), /Digit1/);
});

test("doctor compares the manifest with the plugin's files and covers every folder", async (t) => {
  const dir = await create(t);
  const { file, manifest } = inspectSource(dir);
  assert.deepEqual(inspectFiles(dir, manifest), { errors: [], warnings: [] });
  const { commands } = manifest.contributes;
  const changed = {
    ...manifest,
    locales: { fa: "./locales/fa.json" },
    contributes: {
      commands: [...commands, { id: "template.lost", title: "Lost" }],
      settings: { $ref: "./settings.json" },
    },
  };
  const inspect = () => inspectFiles(dir, changed);
  assert.equal(inspect().errors.length, 2);
  assert.match(inspect().errors[0], /settings\.json: File not found/);
  assert.match(inspect().warnings[0], /template\.lost is declared/);
  await mkdir(join(dir, "locales"));
  await writeFile(join(dir, "locales/fa.json"), "{}");
  await testTexts(dir, manifest);
  for (const [text, message] of [
    ["{", /JSON/],
    ["[]", /JSON object/],
    ['{"type":"array"}', /"type": "object"/],
    ['{"type":"object","required":["size"]}', /not described: size/],
    ['{"type":"object","properties":{"key":{"format":"secret"}}}', /must be a string/],
  ]) {
    await writeFile(join(dir, "settings.json"), text);
    assert.equal(inspect().errors.length, 1);
    assert.match(inspect().errors[0], message);
  }
  await writeFile(
    join(dir, "settings.json"),
    '{"type":"object","properties":{"key":{"type":"string","format":"secret"}}}',
  );
  const { errors } = inspectFiles(dir, { ...changed, capabilities: [] });
  assert.match(errors[0], /storage capability/);
  changed.capabilities = ["storage"];
  assert.deepEqual(inspect().errors, []);
  await writeFile(join(dir, "settings.json"), '{"type":"object"}');
  assert.deepEqual(inspect().errors, []);
  // A presenter that starts too late to change the first menu.
  await writeFile(
    join(dir, "menus.ts"),
    'ctx.commands.present("template.run", () => false);',
  );
  const early = (activation) =>
    inspectFiles(dir, { ...changed, activation }).warnings.filter((text) =>
      text.includes("commands.present"),
    );
  assert.match(early(["onCommand:template.run"])[0], /Add onDoc/);
  assert.deepEqual(early(["onCommand:template.run", "onDoc"]), []);
  // A proposal returns a plan, whatever else its schema says.
  const proposal = async (kind, schema) => {
    await writeFile(
      join(dir, "tools.ts"),
      `export const tool = defineAITool({
        id: "template.propose", // { not a bracket
        kind: "${kind}",
        inputSchema: { type: "object", properties: { text: { type: "string" } } },
        ${schema}
        run: ({ text }: { text: string }) => ({ summary: \`}\${text}\`, operations: [] }),
      });`,
    );
    return inspect().errors;
  };
  const empty = 'outputSchema: { type: "object", properties: {}, required: [] },';
  for (const kind of ["propose-edit", "propose-action"]) {
    const [error] = await proposal(kind, empty);
    assert.match(error, /"template\.propose" fits no plan.*Leave outputSchema out/);
    assert.deepEqual(await proposal(kind, ""), []);
    assert.deepEqual(await proposal(kind, "outputSchema: plan,"), []);
  }
  assert.deepEqual(await proposal("read", empty), []);
  await writeFile(file, JSON.stringify(changed));
  const { files } = await packagePlugin(dir, join(dir, "catalog"));
  assert(files["locales/fa.json"] && files["settings.json"]);
  const other = join(dir, "../other");
  await mkdir(other);
  await writeFile(
    join(other, "affine-plugin.json"),
    JSON.stringify({ ...manifest, id: "bad" }),
  );
  await rm(join(dir, "settings.json"));
  assert.throws(
    () =>
      execFileSync(
        process.execPath,
        ["packages/cli/build.mjs", "doctor", other, dir],
        { encoding: "utf8", stdio: "pipe" },
      ),
    ({ stderr }) =>
      /plugin ID/.test(stderr) && /settings\.json: File not found/.test(stderr),
  );
});

async function create(t) {
  const tmp = await mkdtemp(join(tmpdir(), "affine-plugin-"));
  t.after(() => rm(tmp, { force: true, recursive: true }));
  const dir = join(tmp, "template");
  execFileSync(process.execPath, [
    "packages/cli/create.mjs",
    "org.example.template",
    dir,
  ]);
  return dir;
}
test("create, build and package a command-only plugin without AFFiNE sources", async (t) => {
  const dir = await create(t);
  const out = join(dir, "catalog");
  const result = await packagePlugin(dir, out);
  const zip = unzipSync(await readFile(join(out, result.id + ".zip")));
  assert.deepEqual(Object.keys(zip).sort(), [
    "affine-plugin.json",
    "dist/renderer.js",
  ]);
  assert.equal((await packagePlugin(dir, out)).zipSha256, result.zipSha256);
  await writeFile(join(dir, "THIRD-PARTY.txt"), "plugin notices");
  const withNotices = await packagePlugin(dir, out);
  assert.notEqual(withNotices.zipSha256, result.zipSha256);
  assert.match(withNotices.files["THIRD-PARTY.txt"], /^[a-f0-9]{64}$/);
  const packaged = unzipSync(await readFile(join(out, result.id + ".zip")));
  assert.equal(
    new TextDecoder().decode(packaged["THIRD-PARTY.txt"]),
    "plugin notices",
  );
  const plugin = await import(join(dir, "dist/renderer.js"));
  let handler, notice;
  plugin.activate({
    selection: { getAll: () => [] },
    commands: {
      register: (id, fn) => {
        handler = fn;
      },
    },
    ui: { notify: (t) => (notice = t) },
  });
  handler();
  assert.equal(notice, "Hello from org.example.template");
});
test("doctor checks the exact SDK, Android support, engines and dependency order without a build", async (t) => {
  const dir = await create(t);
  const { manifest } = inspectSource(dir);
  const sdk = JSON.parse(await readFile("packages/api/package.json"));
  assert.equal(sdkVersion, sdk.version);
  const cli = (args) =>
    execFileSync(
      process.execPath,
      ["packages/cli/build.mjs", "doctor", dir, ...args],
      {
        encoding: "utf8",
        stdio: "pipe",
      },
    );
  assert.ok(
    cli(["--platform", "android"]).includes("stable · SDK " + sdkVersion),
  );
  for (const version of ["~1.0.0", "1.4.0", "^1", "1.5.0", undefined]) {
    assert.throws(
      () => diagnose([{ ...manifest, sdkVersion: version }]),
      /sdkVersion/,
    );
  }
  assert.throws(
    () => diagnose([{ ...manifest, apiVersion: "1.0.0" }]),
    /Invalid manifest/,
  );
  assert.throws(() => cli(["--platform", "other"]), /Unknown platform/);
  assert(!(await readdir(dir)).includes("dist"));
  const provider = {
    ...manifest,
    id: "org.example.provider",
    version: "1.1.0",
    activation: [],
    contributes: {},
  };
  const required = { ...manifest, dependencies: { [provider.id]: "^1" } };
  const valid = diagnose([required, provider]);
  assert.deepEqual(valid.errors, []);
  assert.match(valid.report[0], /provider.*1\.1\.0/);
  assert.match(diagnose([required]).errors[0], /missing/);
  assert.match(
    diagnose([required, { ...provider, dependencies: { [manifest.id]: "*" } }])
      .errors[0],
    /cycle/,
  );
  const optional = diagnose([
    { ...manifest, optionalDependencies: required.dependencies },
  ]);
  assert.equal(optional.errors.length, 0);
  assert.match(optional.warnings[0], /optional/);
  const incompatible = diagnose(
    [{ ...manifest, engines: { affine: "~0.27.5" }, platforms: ["desktop"] }],
    { affine: "0.28.0", platform: "android" },
  );
  assert.equal(incompatible.errors.length, 2);
});
test("the stable starter pins a compatible SDK and validates passive dependencies", async (t) => {
  const dir = await create(t);
  const manifest = JSON.parse(await readFile(join(dir, "affine-plugin.json")));
  const pkg = JSON.parse(await readFile(join(dir, "package.json")));
  const sdk = JSON.parse(await readFile("packages/api/package.json"));
  assert.equal(manifest.sdkVersion, sdk.version);
  assert.equal(pkg.devDependencies["@hashieh-ext/api"], manifest.sdkVersion);
  assert.equal(
    pkg.devDependencies["create-hashieh-plugin"],
    manifest.sdkVersion,
  );
  const optionalDependencies = { "org.example.provider": "^2" };
  validateManifest({ ...manifest, optionalDependencies });
  for (const invalid of [
    { optionalDependencies: { [manifest.id]: "*" } },
    { optionalDependencies: { "org.example.provider": "bad" } },
    { optionalDependencies, dependencies: optionalDependencies },
  ]) {
    assert.throws(
      () => validateManifest({ ...manifest, ...invalid }),
      /Invalid/,
    );
  }
});

test("rejects oversized manifests before replacing a working package", async (t) => {
  const dir = await create(t);
  const out = join(dir, "catalog");
  const file = join(dir, "affine-plugin.json");
  const original = await readFile(file);
  const { id } = await packagePlugin(dir, out);
  const zip = await readFile(join(out, id + ".zip"));
  const padded = Buffer.alloc(256 * 1024 + 1, " ");
  original.copy(padded);
  await writeFile(file, padded);
  await assert.rejects(packagePlugin(dir, out), /too large/);
  assert.deepEqual(
    await readFile(join(out, id, "affine-plugin.json")),
    original,
  );
  assert.deepEqual(await readFile(join(out, id + ".zip")), zip);
  await writeFile(file, padded.subarray(0, -1));
  assert.equal((await packagePlugin(dir, out)).id, id);
});
test("asset paths must be portable and settings inside assets are packaged once", async (t) => {
  const dir = await create(t);
  const out = join(dir, "catalog");
  const file = join(dir, "affine-plugin.json");
  const manifest = JSON.parse(await readFile(file));
  manifest.contributes.settings = { $ref: "./assets/settings.json" };
  await writeFile(file, JSON.stringify(manifest));
  await mkdir(join(dir, "assets"));
  await writeFile(join(dir, "assets/settings.json"), '{"type":"object"}');
  const { files, id } = await packagePlugin(dir, out);
  assert.equal(Object.keys(files).length, 3);
  assert.ok(files["assets/settings.json"]);
  await writeFile(join(dir, "assets/not portable.txt"), "test");
  await assert.rejects(packagePlugin(dir, out), /Invalid package path/);
  assert.equal(
    await readFile(join(out, id, "assets/settings.json"), "utf8"),
    '{"type":"object"}',
  );
});
test("a later build failure leaves the published catalog usable", async (t) => {
  const dir = await create(t);
  const cwd = resolve(dir, "..");
  const plugins = join(cwd, "plugins");
  const out = join(cwd, "catalog");
  const first = join(plugins, "first");
  const last = join(plugins, "last");
  const id = "org.example.template";
  await mkdir(plugins);
  await rename(dir, first);
  const buildAll = () =>
    execFileSync(process.execPath, [resolve("packages/cli/build.mjs"), "all"], {
      cwd,
      stdio: "pipe",
    });
  buildAll();
  const previous = await Promise.all(
    ["index.json", id + ".zip", id + "/dist/renderer.js"].map(async (name) => [
      name,
      await readFile(join(out, name)),
    ]),
  );
  await writeFile(join(out, "keep.txt"), "unrelated");
  await writeFile(join(first, "renderer.ts"), "export const version = 2;");
  // Changed files need a higher version.
  const file = join(first, "affine-plugin.json");
  const manifest = JSON.parse(await readFile(file, "utf8"));
  await writeFile(file, JSON.stringify({ ...manifest, version: "1.0.1" }));
  await mkdir(last);
  await writeFile(join(last, "affine-plugin.json"), "{}");
  assert.throws(buildAll, /Invalid manifest/);
  for (const [name, content] of previous) {
    assert.deepEqual(await readFile(join(out, name)), content);
  }
  await rm(last, { recursive: true });
  buildAll();
  assert.notDeepEqual(await readFile(join(out, id + ".zip")), previous[1][1]);
  await rm(first, { recursive: true });
  buildAll();
  assert.deepEqual(JSON.parse(await readFile(join(out, "index.json"))), []);
  await assert.rejects(readFile(join(out, id + ".zip")), { code: "ENOENT" });
  assert.equal(await readFile(join(out, "keep.txt"), "utf8"), "unrelated");
});
test("a failed renderer, worker or package build preserves the last complete dist", async (t) => {
  const dir = await create(t);
  const renderer = join(dir, "renderer.ts");
  const worker = join(dir, "worker.ts");
  const style = join(dir, "style.css");
  const dist = join(dir, "dist");
  const snapshot = async () => {
    const files = new Map();
    for (const name of await readdir(dist)) {
      files.set(name, await readFile(join(dist, name)));
    }
    return files;
  };
  await writeFile(worker, "export const version = 1;");
  await writeFile(style, "p { color: red }");
  await compile(dir);
  const previous = await snapshot();
  assert.equal(previous.size, 3);
  await writeFile(renderer, "export const broken = ;");
  await assert.rejects(compile(dir), /Build failed/);
  assert.deepEqual(await snapshot(), previous);
  await writeFile(renderer, "export const version = 2;");
  await writeFile(worker, "export const broken = ;");
  await assert.rejects(compile(dir), /Build failed/);
  assert.deepEqual(await snapshot(), previous);
  await rm(worker);
  await rm(style);
  await mkdir(join(dir, "assets"));
  const invalid = join(dir, "assets/bad path");
  await writeFile(invalid, "invalid");
  await assert.rejects(
    packagePlugin(dir, join(dir, "catalog")),
    /Invalid package path/,
  );
  assert.deepEqual(await snapshot(), previous);
  await rm(invalid);
  await compile(dir);
  const next = await snapshot();
  assert.deepEqual([...next.keys()], ["renderer.js"]);
  assert.notDeepEqual(next.get("renderer.js"), previous.get("renderer.js"));
});
test("builds sharing a source respect its lock even with different catalogs", async (t) => {
  const dir = await create(t);
  const lock = join(dir, ".dist-lock");
  await mkdir(lock);
  const backup = join(lock, "previous");
  await writeFile(backup, "saved");
  await assert.rejects(compile(dir), /recovery needed/);
  await assert.rejects(
    packagePlugin(dir, join(dir, "catalog")),
    /recovery needed/,
  );
  assert.equal(await readFile(backup, "utf8"), "saved");
});
test("a build refuses a non-directory dist without replacing it", async (t) => {
  const dir = await create(t);
  const dist = join(dir, "dist");
  await writeFile(dist, "unrelated");
  await assert.rejects(compile(dir), /dist must be a directory/);
  assert.equal(await readFile(dist, "utf8"), "unrelated");
});
test("staged files, ZIP and index must agree before the previous catalog is replaced", async (t) => {
  const dir = await create(t);
  const out = join(dir, "catalog");
  const [original] = await buildCatalog(out, async (stage) => [
    await packagePlugin(dir, stage),
  ]);
  const zip = original.id + ".zip";
  const renderer = original.id + "/dist/renderer.js";
  const names = [zip, renderer, "index.json"];
  const snapshot = () =>
    Promise.all(names.map((name) => readFile(join(out, name))));
  const previous = await snapshot();
  await writeFile(join(dir, "renderer.ts"), "export const version = 2;");
  for (const [file, error] of [
    [renderer, /Integrity mismatch/],
    [zip, /ZIP integrity mismatch/],
    [original.id + "/extra.txt", /Unlisted/],
    [null, /Manifest/],
  ]) {
    await assert.rejects(
      buildCatalog(out, async (stage) => {
        const entry = await packagePlugin(dir, stage);
        if (file) {
          await writeFile(join(stage, file), "stale");
        } else {
          entry.version = "0.9.0";
        }
        return [entry];
      }),
      error,
    );
    assert.deepEqual(await snapshot(), previous);
  }
});
test("the CLI module can be imported from a stdin program", () => {
  const result = execFileSync(process.execPath, ["--input-type=module", "-"], {
    input: `import { compile } from "./packages/cli/build.mjs"; console.log(typeof compile);`,
    stdio: "pipe",
  });
  assert.equal(result.toString().trim(), "function");
});
test("a missing staged ZIP leaves the published catalog intact", async (t) => {
  const dir = await create(t);
  const out = join(dir, "catalog");
  const publish = (populate) => buildCatalog(out, populate);
  await publish(async (stage) => [await packagePlugin(dir, stage)]);
  const id = "org.example.template";
  const original = await readFile(join(out, id + ".zip"));
  const index = await readFile(join(out, "index.json"));
  await writeFile(join(dir, "renderer.ts"), "export const version = 3;");
  await assert.rejects(
    publish(async (stage) => {
      const entry = await packagePlugin(dir, stage);
      await rm(join(stage, id + ".zip"));
      return [entry];
    }),
    { code: "ENOENT" },
  );
  assert.deepEqual(await readFile(join(out, "index.json")), index);
  assert.deepEqual(await readFile(join(out, id + ".zip")), original);
  assert.deepEqual(
    await readFile(join(out, id, "dist/renderer.js")),
    Buffer.from(unzipSync(original)["dist/renderer.js"]),
  );
});
test("a failed final rename rolls back the replacement directory", async (t) => {
  const dir = await create(t);
  const dist = join(dir, "dist");
  await mkdir(dist);
  await writeFile(join(dist, "renderer.js"), "previous");
  await assert.rejects(
    publishOutput(dir, async (stage) => {
      await mkdir(join(stage, "dist"));
      await writeFile(join(stage, "dist/renderer.js"), "replacement");
      return { next: ["dist"], replace: ["dist"], commit: "missing.json" };
    }),
    { code: "ENOENT" },
  );
  assert.equal(await readFile(join(dist, "renderer.js"), "utf8"), "previous");
  assert.ok(!(await readdir(dir)).includes(".build-lock"));
});
test("catalog limits use UTF-8 bytes and the complete package budget", async (t) => {
  assert.throws(
    () => encodeCatalog(["ژ".repeat(limits.index / 2)]),
    /too large/,
  );
  assert.throws(() => encodeCatalog(Array(257).fill({})), /Too many plugins/);
  const dir = await create(t);
  const files = ["a.txt", "b.txt"];
  for (const file of files) {
    await writeFile(join(dir, file), "1234");
  }
  t.mock.property(limits, "asset", 4);
  t.mock.property(limits, "package", 8);
  assert.equal(readPackage(dir, files).size, 2);
  limits.package = 7;
  assert.throws(() => readPackage(dir, files), /too large/);
  limits.package = 8;
  limits.asset = 3;
  assert.throws(() => readPackage(dir, files), /too large/);
});
test("upgrade detects host limit changes before rewriting declarations", async (t) => {
  const dir = await create(t);
  const frontend = join(dir, "packages/frontend");
  await mkdir(join(frontend, "core"), { recursive: true });
  await writeFile(join(frontend, "core/package.json"), '{"version":"0.27.5"}');
  const host = join(frontend, "plugin-host/src");
  await mkdir(host, { recursive: true });
  const changed = { ...limits, files: limits.files - 1 };
  await writeFile(
    join(host, "limits.ts"),
    `export const limits = ${JSON.stringify(changed)} as const;`,
  );
  assert.throws(
    () =>
      execFileSync(
        process.execPath,
        [resolve("scripts/check-upgrade.mjs"), dir],
        {
          cwd: dir,
          stdio: "pipe",
        },
      ),
    /Catalog limit mismatch: files/,
  );
  await assert.rejects(
    readFile(join(dir, "packages/internals/generated/modules.d.ts")),
    {
      code: "ENOENT",
    },
  );
});
test("a failed compatibility check preserves the working declarations", async (t) => {
  const dir = await create(t);
  const host = join(dir, "packages/frontend/plugin-host/src");
  const core = join(dir, "packages/frontend/core");
  const generated = join(dir, "packages/internals/generated");
  for (const folder of [host, core, generated, join(dir, "plugins")]) {
    await mkdir(folder, { recursive: true });
  }
  await writeFile(join(core, "package.json"), '{"version":"0.28.0"}');
  await writeFile(
    join(host, "module-versions.ts"),
    `export const moduleVersions = () => (${JSON.stringify(
      Object.fromEntries(
        Object.entries(sharedModules).map(([name, range]) => [
          name,
          range.replace("^", "").replace("*", "0.28.0"),
        ]),
      ),
    )});`,
  );
  const modules = join(generated, "modules.d.ts");
  await writeFile(modules, "// working declarations\n");
  await writeFile(
    join(host, "limits.ts"),
    `export const limits = ${JSON.stringify(limits)};`,
  );
  const check = () =>
    execFileSync(
      process.execPath,
      [resolve("scripts/check-upgrade.mjs"), dir, "--write"],
      { cwd: dir, stdio: "pipe" },
    );
  assert.throws(check, /Missing plugin SDK contract/);
  const contract = join(host, "sdk-version.ts");
  await writeFile(contract, 'export const sdkVersion = "2.0.0";');
  assert.throws(check, /Plugin SDK mismatch/);
  await writeFile(contract, `export const sdkVersion = "${sdkVersion}";`);
  assert.throws(
    () =>
      execFileSync(
        process.execPath,
        [resolve("scripts/check-upgrade.mjs"), dir],
        {
          cwd: dir,
          stdio: "pipe",
        },
      ),
    /diagnostics against AFFiNE 0.28.0/,
  );
  assert.equal(await readFile(modules, "utf8"), "// working declarations\n");
});
test("standalone packs cannot invalidate indexed plugins or replace a ZIP with a directory", async (t) => {
  const dir = await create(t);
  const out = join(dir, "catalog");
  const original = await packagePlugin(dir, out);
  const zip = join(out, original.id + ".zip");
  const bytes = await readFile(zip);
  const index = join(out, "index.json");
  const listing = JSON.stringify([original]);
  await writeFile(index, listing);
  await writeFile(join(dir, "renderer.ts"), "export const version = 2;");
  await assert.rejects(packagePlugin(dir, out), /indexed plugin/);
  const path = join(dir, "affine-plugin.json");
  const manifest = JSON.parse(await readFile(path));
  manifest.id += ".zip";
  manifest.contributes = {};
  await writeFile(path, JSON.stringify(manifest));
  await assert.rejects(packagePlugin(dir, out), /indexed plugin/);
  assert.equal(await readFile(index, "utf8"), listing);
  assert.deepEqual(await readFile(zip), bytes);
  await rm(index);
  await assert.rejects(packagePlugin(dir, out), /output collision/);
  assert.deepEqual(await readFile(zip), bytes);
});
test("the development watcher refuses a production catalog before its first rebuild", async (t) => {
  const dir = await create(t);
  const out = join(dir, "catalog");
  const original = await packagePlugin(dir, out);
  const index = join(out, "index.json");
  const listing = JSON.stringify([original]);
  const zip = join(out, original.id + ".zip");
  const bytes = await readFile(zip);
  await writeFile(index, listing);
  await writeFile(join(dir, "renderer.ts"), "export const version = 2;");
  assert.throws(
    () =>
      execFileSync(
        process.execPath,
        [resolve("packages/cli/build.mjs"), "dev"],
        {
          cwd: dir,
          env: { ...process.env, HASHIEH_PLUGIN_OUTPUT: out },
          stdio: "pipe",
          timeout: 10000,
        },
      ),
    /separate development catalog/,
  );
  assert.equal(await readFile(index, "utf8"), listing);
  assert.deepEqual(await readFile(zip), bytes);
  await assert.rejects(readFile(join(out, "revision.json")), {
    code: "ENOENT",
  });
});
test("a package destination cannot replace source code or unrelated directories", async (t) => {
  const dir = await create(t);
  const out = resolve(dir, "..");
  const target = join(out, "org.example.template");
  await mkdir(target);
  await writeFile(join(target, "notes.txt"), "keep");
  await assert.rejects(packagePlugin(dir, out), /output collision/);
  assert.equal(await readFile(join(target, "notes.txt"), "utf8"), "keep");
  await rm(target, { recursive: true });
  await rename(dir, target);
  const source = await readFile(join(target, "renderer.ts"));
  await assert.rejects(packagePlugin(target, out), /output collision/);
  assert.deepEqual(await readFile(join(target, "renderer.ts")), source);
});
test("standalone publication preserves unrelated ZIPs and extra files in existing packages", async (t) => {
  const dir = await create(t);
  const out = join(dir, "catalog");
  const id = "org.example.template";
  const zip = join(out, id + ".zip");
  await mkdir(out);
  await writeFile(zip, "keep");
  await assert.rejects(packagePlugin(dir, out), /output collision/);
  assert.equal(await readFile(zip, "utf8"), "keep");
  await rm(zip);
  await packagePlugin(dir, out);
  const notes = join(out, id, "notes.txt");
  await writeFile(notes, "user notes");
  await assert.rejects(packagePlugin(dir, out), /ZIP contents/);
  assert.equal(await readFile(notes, "utf8"), "user notes");
});
test("a published package is never cleaned as if it were a source tree", async (t) => {
  const dir = await create(t);
  const out = join(dir, "catalog");
  const { id } = await packagePlugin(dir, out);
  const expanded = join(out, id);
  const renderer = join(expanded, "dist/renderer.js");
  const bytes = await readFile(renderer);
  await assert.rejects(compile(expanded), /Missing renderer source/);
  assert.deepEqual(await readFile(renderer), bytes);
});
test("publishing refuses outputs inside generated files or packaged assets", async (t) => {
  const dir = await create(t);
  for (const folder of ["dist", "assets"]) {
    const root = join(dir, folder);
    await mkdir(root);
    const keep = join(root, "keep.txt");
    await writeFile(keep, "keep");
    await assert.rejects(
      packagePlugin(dir, join(root, "catalog")),
      /output inside/,
    );
    assert.equal(await readFile(keep, "utf8"), "keep");
  }
});
test("only one publisher can modify an output at a time", async (t) => {
  const dir = await create(t);
  const out = join(dir, "catalog");
  await buildCatalog(out, async (stage) => {
    await assert.rejects(packagePlugin(dir, out), /already in progress/);
    return [await packagePlugin(dir, stage)];
  });
  const index = join(out, "index.json");
  const before = await readFile(index);
  await buildCatalog(out, async (stage) => [await packagePlugin(dir, stage)]);
  assert.deepEqual(await readFile(index), before);
});
test("a catalog build cannot replace a development feed", async (t) => {
  const dir = await create(t);
  const out = join(dir, "catalog");
  await mkdir(out);
  await writeFile(join(out, "revision.json"), '{"time":1}');
  await assert.rejects(
    buildCatalog(out, async () => []),
    /development catalog/,
  );
  await assert.rejects(readFile(join(out, "index.json")), { code: "ENOENT" });
});
test("host-incompatible manifests cannot replace a working plugin", async (t) => {
  const dir = await create(t);
  const out = join(dir, "catalog");
  const file = join(dir, "affine-plugin.json");
  const manifest = JSON.parse(await readFile(file));
  const entry = await packagePlugin(dir, out);
  const zip = join(out, entry.id + ".zip");
  const previous = await readFile(zip);
  const slot = { id: "template.example", title: "Test", slot: "app.sidebar" };
  await writeFile(join(dir, "node.ts"), "export const version = 1;");
  for (const change of [
    { version: "next" },
    { apiVersion: "bad range" },
    { name: "" },
    { tier: "internals" },
    { engines: { affine: "not a version" } },
    { capabilities: ["unknown"] },
    { activation: ["unknown"] },
    { platforms: [] },
    { platforms: ["other"] },
    { node: "dist/node.js" },
    { dependencies: { "org.example.lib": "???" } },
    { contributes: { slots: [slot, slot] } },
    { contributes: { settings: {} } },
    {
      apiVersion: "^1.3.0",
      contributes: { blockFlavours: [manifest.id + ":card"] },
    },
    { contributes: { inlineAttributes: ["bold"] } },
    {
      contributes: {
        inlineAttributes: [manifest.id + ".ref", manifest.id + ".ref"],
      },
    },
    {
      tier: "internals",
      engines: { affine: "~0.27.5" },
      contributes: { blockFlavours: ["org.other:card"] },
    },
  ]) {
    await writeFile(file, JSON.stringify({ ...manifest, ...change }));
    await assert.rejects(
      packagePlugin(dir, out),
      /Invalid manifest/,
      JSON.stringify(change),
    );
    assert.deepEqual(await readFile(zip), previous);
  }
});
test("renderer packages reject Node entries and omit unused Node sources", async (t) => {
  const dir = await create(t);
  const out = join(dir, "catalog");
  const file = join(dir, "affine-plugin.json");
  const manifest = JSON.parse(await readFile(file));
  await writeFile(
    file,
    JSON.stringify({
      ...manifest,
      node: "dist/node.js",
      capabilities: ["node"],
    }),
  );
  await writeFile(
    join(dir, "node.ts"),
    "export function double(n: number) { return n * 2; }",
  );
  await assert.rejects(packagePlugin(dir, out), /Invalid manifest/);
  await writeFile(file, JSON.stringify(manifest));
  const next = await packagePlugin(dir, out);
  assert.deepEqual(Object.keys(next.files), [
    "affine-plugin.json",
    "dist/renderer.js",
  ]);
  assert.deepEqual(await readdir(join(dir, "dist")), ["renderer.js"]);
});
test("validates contextual actions before bundling", async (t) => {
  const dir = await create(t);
  const file = join(dir, "affine-plugin.json");
  const manifest = JSON.parse(await readFile(file));
  assert.equal(manifest.sdkVersion, sdkVersion);
  const [cmd] = manifest.contributes.commands;
  assert.ok(cmd.editor.surfaces.includes("slash"));
  for (const changes of [
    { surfaces: ["toolbar", "more"] },
    { surfaces: ["other"] },
    { write: true },
    { selection: "unknown" },
    { title: "" },
    { flavours: [] },
    { aliases: [false] },
  ]) {
    cmd.editor = { surfaces: ["slash"], ...changes };
    await writeFile(file, JSON.stringify(manifest));
    await assert.rejects(compile(dir), /editor|workspace.write/);
  }
  cmd.icon = "<svg/>";
  await writeFile(file, JSON.stringify(manifest));
  await assert.rejects(compile(dir), /SVG/);
});
test("rewrites shared ESM to exact host identity, rejects private imports and wrong tier", async (t) => {
  const dir = await create(t);
  const src = join(dir, "renderer.ts");
  await writeFile(
    src,
    `import {Doc} from 'yjs'; export const activate=()=>Doc`,
  );
  await compile(dir);
  const Doc = class {};
  globalThis.__AFFINE_EXT__ = { modules: { yjs: { Doc } } };
  t.after(() => delete globalThis.__AFFINE_EXT__);
  assert.equal((await import(join(dir, "dist/renderer.js"))).activate(), Doc);
  for (const name of [
    "@affine/core/src/private",
    "@blocksuite/affine/std",
    "@blocksuite/affine/store/src/private",
  ]) {
    await writeFile(src, `import '${name}';`);
    await assert.rejects(
      compile(dir),
      /Unlisted shared module|Internals tier required/,
    );
  }
});
test("TSX uses the host JSX runtime and workers cannot import application modules", async (t) => {
  const dir = await create(t);
  await rm(join(dir, "renderer.ts"));
  await writeFile(
    join(dir, "renderer.tsx"),
    `export const activate=()=> <strong>Hello</strong>`,
  );
  await compile(dir);
  const jsx = (tag, props) => [tag, props.children];
  globalThis.__AFFINE_EXT__ = { modules: { "react/jsx-runtime": { jsx } } };
  t.after(() => delete globalThis.__AFFINE_EXT__);
  assert.deepEqual((await import(join(dir, "dist/renderer.js"))).activate(), [
    "strong",
    "Hello",
  ]);
  await writeFile(join(dir, "worker.ts"), `import "@affine/core"`);
  await assert.rejects(compile(dir), /Host modules require a renderer/);
});
test(
  "npm-style symlink dev command publishes changed code and a revision",
  { timeout: 30000 },
  async (t) => {
    const dir = await create(t);
    const bin = join(dir, "hashieh-plugin");
    await symlink(resolve("packages/cli/bin.mjs"), bin);
    const child = spawn(process.execPath, [bin, "dev"], {
      cwd: dir,
      stdio: ["ignore", "pipe", "inherit"],
    });
    t.after(() => child.kill());
    const revision = async () => {
      const [message] = await once(child.stdout, "data");
      assert.match(message.toString(), /Rebuilt org.example.template/);
      return JSON.parse(await readFile(join(dir, ".hashieh-dev/revision.json")))
        .time;
    };
    const initial = await revision();
    await writeFile(
      join(dir, "renderer.ts"),
      `export const activate=()=>12345`,
    );
    assert((await revision()) > initial);
    const mod = await import(
      join(dir, ".hashieh-dev/org.example.template/dist/renderer.js")
    );
    assert.equal(mod.activate(), 12345);
    child.kill();
    await once(child, "close");
  },
);

/** Doctor reports "%key%" texts that no language file has. */
async function testTexts(dir, manifest) {
  const keyed = {
    ...manifest,
    name: "%name%",
    locales: { en: "./locales/en.json", de: "./locales/de.json" },
    contributes: {
      commands: [
        {
          ...manifest.contributes.commands[0],
          title: "%open%",
          editor: { surfaces: ["slash"], aliases: ["%alias%", "plain"] },
        },
      ],
    },
  };
  await writeFile(
    join(dir, "locales/en.json"),
    JSON.stringify({ name: "Name", open: "Open" }),
  );
  await writeFile(
    join(dir, "locales/de.json"),
    JSON.stringify({ name: "Name", alias: "auf", n: 1 }),
  );
  const { errors, warnings } = inspectFiles(dir, keyed);
  assert.match(errors.join("\n"), /en\.json has no text for %alias%$/m);
  assert.match(warnings.join("\n"), /de\.json has no text for %open%$/m);
  assert.match(warnings.join("\n"), /only strings are used, not n \(de\)/);
  const { locales: _, ...without } = keyed;
  assert.match(inspectFiles(dir, without).errors[0], /has no "locales"/);
  // Settings may be named like the words of a schema.
  const title = (key) => ({ type: "string", title: `%${key}%` });
  const settings = {
    type: "object",
    properties: { title: title("first"), default: title("second") },
    examples: [{ title: "%value%" }],
  };
  await writeFile(join(dir, "texts.json"), JSON.stringify(settings));
  const named = inspectFiles(dir, {
    ...keyed,
    contributes: { ...keyed.contributes, settings: { $ref: "./texts.json" } },
  }).errors.join("\n");
  assert.match(named, /first/);
  assert.match(named, /second/);
  assert.doesNotMatch(named, /value/);
  await rm(join(dir, "texts.json"));
  await rm(join(dir, "locales/en.json"));
  await rm(join(dir, "locales/de.json"));
}
