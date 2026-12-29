import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import {
  chmod,
  cp,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  symlink,
  utimes,
  writeFile,
} from "node:fs/promises";
import { SourceMap } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { setTimeout } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { unzipSync, zipSync } from "fflate";
import { compile, packagePlugin } from "../packages/cli/build.mjs";
import { findPackages } from "../packages/cli/catalog.mjs";
import { sdkVersion } from "../packages/cli/manifest.mjs";
import { publishOutput } from "../packages/cli/output.mjs";

const cli = resolve("packages/cli/bin.mjs");
const creator = resolve("packages/cli/create.mjs");
const provider = "org.example.provider";
const consumer = "org.example.consumer";

async function workspace(t) {
  const root = await mkdtemp(join(tmpdir(), "affine-cli-"));
  t.after(() => rm(root, { force: true, recursive: true }));
  return root;
}
function run(cwd, ...args) {
  const { HASHIEH_PLUGIN_OUTPUT: _, ...env } = process.env;
  const result = spawnSync(process.execPath, args, {
    cwd,
    env,
    encoding: "utf8",
    timeout: 60000,
  });
  assert.equal(result.error, undefined);
  return result;
}
const plugin = (cwd, ...args) => run(cwd, cli, ...args);
function succeed(result) {
  assert.equal(result.status, 0, result.stderr);
  return result;
}
function fail(result, message) {
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stderr, message);
  // A message for the author, without the CLI's own stack.
  assert.doesNotMatch(result.stderr, /\n\s+at .*\.mjs/);
}
async function scaffold(root, id, folder = id.split(".").at(-1)) {
  succeed(run(root, creator, id, folder));
  return join(root, folder);
}
async function change(dir, update) {
  const file = join(dir, "affine-plugin.json");
  const manifest = JSON.parse(await readFile(file));
  await writeFile(file, JSON.stringify({ ...manifest, ...update }));
}
const listed = async (out) =>
  JSON.parse(await readFile(join(out, "index.json"))).map(({ id }) => id);

/** A running `dev` and everything that it has printed. */
function startDev(t, cwd, ...args) {
  const child = spawn(process.execPath, [cli, "dev", ...args], {
    cwd,
    stdio: ["ignore", "pipe", "pipe"],
  });
  t.after(() => child.kill("SIGKILL"));
  let output = "";
  let from = 0;
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding("utf8").on("data", (text) => {
      output += text;
      child.emit("output");
    });
  }
  let ended = false;
  child.on("close", () => {
    ended = true;
    child.emit("output");
  });
  return {
    /** Complete after `stop`: errors and results arrive separately. */
    output: () => output,
    /** Wait for text printed after the last match. */
    async until(pattern, time = 60000) {
      const signal = AbortSignal.timeout(time);
      for (;;) {
        const found = output.slice(from).match(pattern);
        if (found) {
          from += found.index + found[0].length;
          return found;
        }
        const more =
          !ended && (await once(child, "output", { signal }).catch(() => {}));
        assert.ok(more, `Expected ${pattern} in:\n${output}`);
      }
    },
    async stop() {
      child.kill("SIGTERM");
      const [code] = await once(child, "close");
      return code;
    },
  };
}

test("the commands refuse an older Node instead of doing nothing", async (t) => {
  const root = await workspace(t);
  const old = join(root, "old.mjs");
  await writeFile(
    old,
    `Object.defineProperty(process, "versions", {
      value: { ...process.versions, node: process.env.FAKE_NODE },
    });`,
  );
  const start = (version, ...args) =>
    spawnSync(
      process.execPath,
      ["--import", pathToFileURL(old).href, ...args],
      {
        cwd: root,
        encoding: "utf8",
        env: { ...process.env, FAKE_NODE: version },
      },
    );
  for (const version of ["18.20.0", "20.19.0", "22.17.1"]) {
    fail(start(version, cli, "build"), /Node 22\.18 or newer.*this is/);
    fail(start(version, creator, provider), /Node 22\.18 or newer/);
  }
  assert.deepEqual(await readdir(root), ["old.mjs"]);
  for (const version of ["22.18.0", "24.0.0"]) {
    fail(start(version, cli, "build"), /affine-plugin\.json/);
  }
  for (const name of ["cli", "test-kit"]) {
    const { engines } = JSON.parse(
      await readFile(`packages/${name}/package.json`),
    );
    assert.equal(engines.node, ">=22.18");
  }
});

test("help, version and mistakes are answered without a stack", async (t) => {
  const root = await workspace(t);
  assert.match(succeed(plugin(root, "--help")).stdout, /catalog .*zip/);
  assert.match(succeed(plugin(root, "dev", "-h")).stdout, /--with/);
  assert.equal(succeed(plugin(root, "--version")).stdout, sdkVersion + "\n");
  assert.match(succeed(run(root, creator, "--help")).stdout, /Usage/);
  fail(plugin(root, "publish"), /Unknown command "publish".*catalog/);
  fail(plugin(root, "build", "--outt", "x"), /--outt/);
  fail(plugin(root, "pack", "one", "two"), /Unexpected argument.*two/);
  fail(plugin(root, "catalog", "missing"), /missing/);
  fail(plugin(root, "doctor", "--with"), /Missing value for --with/);
  fail(run(root, creator, "Name"), /plugin ID/);
  const verbose = plugin(root, "build", "--verbose");
  assert.equal(verbose.status, 1);
  assert.match(verbose.stderr, /\n\s+at /);
  const dir = await scaffold(root, provider);
  await writeFile(join(dir, "renderer.ts"), "export const broken = ;");
  // The author's line, not only its number.
  fail(plugin(dir, "build"), /Build failed[^]*renderer\.ts[^]*broken = ;/);
});

test("the internals starter pins the app types and the SDK together", async (t) => {
  const root = await workspace(t);
  succeed(run(root, creator, provider, "types", "--template", "internals"));
  const file = (name) => readFile(join(root, "types", name)).then(JSON.parse);
  const pkg = JSON.parse(await readFile("packages/internals/package.json"));
  const { engines, sdkVersion: requested } = await file("affine-plugin.json");
  const { devDependencies } = await file("package.json");
  assert.equal(engines.affine[0], "~");
  assert.equal(requested, sdkVersion);
  assert.equal(pkg.version, engines.affine.slice(1) + "-sdk." + sdkVersion);
  assert.equal(devDependencies[pkg.name], pkg.version);
  assert.equal(
    devDependencies["@hashieh-ext/api"],
    pkg.dependencies["@hashieh-ext/api"],
  );
  assert.equal(pkg.dependencies["@hashieh-ext/api"], sdkVersion);
});

test("a new plugin can run dev, pack and release in any order", async (t) => {
  const root = await workspace(t);
  const dir = await scaffold(root, provider);
  const { scripts } = JSON.parse(await readFile(join(dir, "package.json")));
  const script = (name) => {
    const [command, ...args] = scripts[name].split(" ");
    assert.equal(command, "hashieh-plugin");
    return succeed(plugin(dir, ...args));
  };
  assert.equal(scripts.dev, "hashieh-plugin dev");
  for (let round = 0; round < 2; round++) {
    const dev = startDev(t, dir);
    await dev.until(/Rebuilt org\.example\.provider/);
    assert.equal(await dev.stop(), 0);
    script("pack");
    script("release");
    script("doctor");
  }
  assert.deepEqual(await listed(join(dir, "release")), [provider]);
  assert.deepEqual(await listed(join(dir, ".hashieh-dev")), [provider]);
  assert.deepEqual((await readdir(join(dir, "catalog"))).sort(), [
    provider,
    provider + ".zip",
  ]);
  const ignored = (await readFile(join(dir, ".gitignore"), "utf8")).split("\n");
  for (const name of await readdir(dir)) {
    const source = /^(?:renderer(?:\.test)?\.ts|\.gitignore|.*\.json)$/.test(
      name,
    );
    assert.equal(ignored.includes(name + "/"), !source, name);
  }
  // The message names a way out that works.
  fail(plugin(dir, "pack", "--out", ".hashieh-dev"), /development.*--out/);
  fail(plugin(dir, "catalog", "--out", ".hashieh-dev"), /development.*--out/);
  fail(plugin(dir, "dev", "--out", "release"), /separate development/);
});

test("catalog joins source folders, packages, ZIPs and catalogs", async (t) => {
  const root = await workspace(t);
  const dir = await scaffold(root, provider);
  const other = await scaffold(root, consumer);
  await change(other, { dependencies: { [provider]: "^1" } });
  succeed(plugin(dir, "pack"));
  succeed(plugin(dir, "catalog", "--out", "release"));
  const zip = await readFile(join(dir, "catalog", provider + ".zip"));
  // Another packer made this one, so its bytes must stay as they are.
  const foreign = Buffer.from(
    zipSync(unzipSync(zip), { level: 1, mtime: new Date(2020, 1, 1) }),
  );
  assert.notDeepEqual(foreign, zip);
  await writeFile(join(root, "foreign.zip"), foreign);
  for (const [input, archive] of [
    ["provider", zip],
    ["foreign.zip", foreign],
    [`provider/catalog/${provider}`, zip],
    ["provider/release", zip],
    ["provider/release/index.json", zip],
  ]) {
    const { stderr } = succeed(
      plugin(root, "catalog", "consumer", input, "--out", "out"),
    );
    assert.equal(stderr, "", input);
    assert.deepEqual(await listed(join(root, "out")), [consumer, provider]);
    assert.deepEqual(
      await readFile(join(root, "out", provider + ".zip")),
      archive,
    );
  }
  const before = await readFile(join(root, "out/index.json"));
  fail(
    plugin(root, "catalog", "provider", "foreign.zip", "--out", "out"),
    /org\.example\.provider is given more than once/,
  );
  assert.deepEqual(await readFile(join(root, "out/index.json")), before);
  // A marketplace can hold the dependency, so this is no failure.
  const alone = succeed(plugin(root, "catalog", "consumer", "--out", "out"));
  assert.match(alone.stderr, /Warning: .*requires org\.example\.provider/);
  assert.deepEqual(await listed(join(root, "out")), [consumer]);
  await assert.rejects(readFile(join(root, "out", provider + ".zip")), {
    code: "ENOENT",
  });
});

test("built packages are checked before use", async (t) => {
  const root = await workspace(t);
  const dir = await scaffold(root, provider);
  const out = join(root, "out");
  await packagePlugin(dir, out);
  const files = unzipSync(await readFile(join(out, provider + ".zip")));
  const zip = join(root, "changed.zip");
  const reject = async (changes, message) => {
    const next = { ...files, ...changes };
    for (const [name, bytes] of Object.entries(next)) {
      if (!bytes) {
        delete next[name];
      }
    }
    await writeFile(zip, zipSync(next));
    assert.throws(() => findPackages(zip), message);
  };
  await reject({ "../escape.js": new Uint8Array(1) }, /Invalid package path/);
  await reject({ "affine-plugin.json": undefined }, /Missing affine-plugin/);
  await reject({ "dist/renderer.js": undefined }, /Missing dist\/renderer/);
  await reject(
    { "affine-plugin.json": new Uint8Array(256 * 1024 + 1) },
    /too large/,
  );
  await writeFile(zip, "not a ZIP");
  assert.throws(() => findPackages(zip), /Cannot read .*changed\.zip/);
  await symlink(join(dir, "renderer.ts"), join(out, provider, "link.js"));
  assert.throws(() => findPackages(join(out, provider)), /Unsupported/);
  assert.throws(() => findPackages(dir), /source, not a built package/);
  // Nothing outside the listed files of a catalog is trusted.
  succeed(plugin(dir, "catalog", "--out", "release"));
  await writeFile(join(dir, "release", provider, "dist/renderer.js"), "x");
  fail(
    plugin(root, "catalog", "provider/release", "--out", "next"),
    /Integrity mismatch/,
  );
});

test("dev serves a plugin together with what it requires", async (t) => {
  const root = await workspace(t);
  const dir = await scaffold(root, provider);
  const other = await scaffold(root, consumer);
  await change(other, { dependencies: { [provider]: "^1" } });
  succeed(plugin(dir, "pack"));
  const needed =
    /org\.example\.consumer requires org\.example\.provider@\^1; missing[^]*--with/;
  fail(plugin(other, "dev"), needed);
  await assert.rejects(listed(join(other, ".hashieh-dev")), { code: "ENOENT" });
  const zip = join(dir, "catalog", provider + ".zip");
  const packed = startDev(t, other, "--with", zip);
  await packed.until(/Rebuilt org\.example\.consumer with org\.example\.prov/);
  const feed = join(other, ".hashieh-dev");
  assert.deepEqual(await listed(feed), [consumer, provider]);
  await writeFile(join(other, "renderer.ts"), "export const version = 2;");
  await packed.until(/Rebuilt org\.example\.consumer with/);
  assert.deepEqual(await listed(feed), [consumer, provider]);
  assert.equal(await packed.stop(), 0);
  // Its source folder is rebuilt too.
  const source = startDev(t, other, "--with", "../provider");
  await source.until(/Rebuilt/);
  await writeFile(join(dir, "renderer.ts"), "export const latest = 12345;");
  await source.until(/Rebuilt/);
  assert.match(
    await readFile(join(feed, provider, "dist/renderer.js"), "utf8"),
    /12345/,
  );
  await source.stop();
  // A copy of the plugin itself in a catalog does not replace its source.
  succeed(plugin(root, "catalog", "consumer", "provider", "--out", "all"));
  const both = startDev(t, other, "--with", "../all");
  await both.until(/Rebuilt org\.example\.consumer with org\.example\.prov/);
  await both.stop();
  assert.deepEqual(await listed(feed), [consumer, provider]);
  // Packages that are no longer asked for leave the catalog.
  await change(other, { dependencies: undefined });
  const single = startDev(t, other);
  await single.until(/Rebuilt/);
  await single.stop();
  assert.deepEqual((await readdir(feed)).sort(), [
    "index.json",
    consumer,
    consumer + ".zip",
    "revision.json",
  ]);
  fail(
    plugin(dir, "dev", "--out", feed),
    /for org\.example\.consumer.*separate development/,
  );
});

test("dev waits for a fix when the first build fails", async (t) => {
  const root = await workspace(t);
  const dir = await scaffold(root, provider);
  const shared = join(root, "shared.ts");
  await writeFile(shared, "export const value = ;");
  await writeFile(
    join(dir, "renderer.ts"),
    `import { value } from "../shared"; export const read = () => value;`,
  );
  const dev = startDev(t, dir);
  await dev.until(/shared\.ts[^]*value = ;[^]*Waiting for changes/);
  const built = async () => {
    await dev.until(/Rebuilt/);
    const file = join(dir, ".hashieh-dev", provider, "dist/renderer.js");
    return readFile(file, "utf8");
  };
  // Files outside the plugin's folder count, before and after a success.
  await writeFile(shared, "export const value = 'first';");
  assert.match(await built(), /first/);
  await writeFile(shared, "export const value = 'second';");
  assert.match(await built(), /second/);
  await writeFile(join(dir, "affine-plugin.json"), "{");
  await dev.until(/JSON/);
  assert.equal(await dev.stop(), 0);
  assert.ok(!(await readdir(dir)).includes(".dist-lock"));
  fail(plugin(root, "dev", "nowhere"), /affine-plugin\.json/);
  fail(plugin(dir, "dev", "--out", "dist/feed"), /output inside dist/);
});

test("dev finds an imported file that was missing or incomplete", async (t) => {
  const root = await workspace(t);
  const dir = await scaffold(root, provider);
  const use = (path, more = "") =>
    writeFile(
      join(dir, "renderer.ts"),
      `import { value } from "${path}"; ${more}export const read = () => value;`,
    );
  const built = async () => {
    await dev.until(/Rebuilt/);
    const file = join(dir, ".hashieh-dev", provider, "dist/renderer.js");
    return readFile(file, "utf8");
  };
  await writeFile(join(root, "ext.ts"), "export const other = 1;");
  await use("../ext");
  const dev = startDev(t, dir);
  await dev.until(/No matching export[^]*Waiting for changes/);
  await writeFile(join(root, "ext.ts"), "export const value = 'complete';");
  assert.match(await built(), /complete/);
  // The same after a build that succeeded.
  await use("../gone.js");
  await dev.until(/Could not resolve/);
  await writeFile(join(root, "gone.ts"), "export const value = 'created';");
  assert.match(await built(), /created/);
  await use("../new/folder/file");
  await dev.until(/Could not resolve/);
  await mkdir(join(root, "new/folder"), { recursive: true });
  await writeFile(
    join(root, "new/folder/file.ts"),
    "export const value = 'nested';",
  );
  let code = "";
  while (!code.includes("nested")) {
    code = await built();
  }
  await use("../ext", 'import "../look.css"; ');
  await dev.until(/Could not resolve/);
  await writeFile(join(root, "look.css"), ".look { color: red }");
  await dev.until(/Rebuilt/);
  assert.match(
    await readFile(
      join(dir, ".hashieh-dev", provider, "dist/style.css"),
      "utf8",
    ),
    /\.look/,
  );
  assert.equal(await dev.stop(), 0);
});

test("dev ends when changing the source cannot help", async (t) => {
  const root = await workspace(t);
  const dir = await scaffold(root, provider);
  const lock = join(dir, ".dist-lock");
  await mkdir(lock);
  fail(plugin(dir, "dev"), /already in progress or recovery needed/);
  await rm(lock, { recursive: true });
  await writeFile(join(dir, "dist"), "a file");
  fail(plugin(dir, "dev"), /dist must be a directory/);
  await rm(join(dir, "dist"));
  await mkdir(join(dir, ".hashieh-dev/.build-lock"), { recursive: true });
  fail(plugin(dir, "dev"), /already in progress or recovery needed/);
});

test("dev finds what completes a folder that it imports", async (t) => {
  const root = await workspace(t);
  const dir = await scaffold(root, provider);
  await mkdir(join(root, "shared"));
  await mkdir(join(root, "library"));
  await mkdir(join(root, "elsewhere"));
  await symlink(join(root, "elsewhere"), join(dir, "linked"));
  await writeFile(
    join(root, "library/package.json"),
    JSON.stringify({ main: "./code/main.js" }),
  );
  let dev;
  for (const [path, file] of [
    ["../shared", "shared/index.ts"],
    ["../library", "library/code/main.js"],
    ["./linked", "elsewhere/index.ts"],
    ["../late.js?raw", "late.js"],
  ]) {
    await writeFile(
      join(dir, "renderer.ts"),
      `import { value } from "${path}"; export const read = () => value;`,
    );
    dev ??= startDev(t, dir);
    await dev.until(/Could not resolve/);
    await mkdir(dirname(join(root, file)), { recursive: true });
    await writeFile(join(root, file), `export const value = "in ${file}";`);
    const built = join(dir, ".hashieh-dev", provider, "dist/renderer.js");
    do {
      await dev.until(/Rebuilt/);
    } while (!(await readFile(built, "utf8")).includes(`in ${file}`));
  }
  assert.equal(await dev.stop(), 0);
});

/** Wait until none of these processes builds, and count their builds. */
async function settle(...running) {
  const count = () =>
    running.map((dev) => dev.output().match(/Rebuilt/g)?.length ?? 0);
  const end = Date.now() + 120000;
  for (let before = count(); ; before = count()) {
    // Longer than one build can take on a busy computer.
    await setTimeout(4000);
    if (String(before) === String(count())) {
      return before;
    }
    assert.ok(Date.now() < end, `Still building: ${count()}`);
  }
}

test("dev follows folders that are replaced", async (t) => {
  const root = await workspace(t);
  const dir = await scaffold(root, provider);
  const library = join(root, "library/dist");
  const versions = join(root, "versions");
  await mkdir(library, { recursive: true });
  await mkdir(join(dir, "src/gen"), { recursive: true });
  await mkdir(join(versions, "one"), { recursive: true });
  await symlink("versions/one", join(root, "current"));
  const inside = join(dir, "src/gen/value.ts");
  const outside = join(library, "value.js");
  const write = (file, value) =>
    writeFile(file, `export const value = "${value}";`);
  await write(inside, "start");
  await write(outside, "start");
  await write(join(versions, "one/value.js"), "start");
  await writeFile(
    join(dir, "renderer.ts"),
    `export { value as inside } from "./src/gen/value";
export { value as outside } from "../library/dist/value.js";
export { value as linked } from "../current/value.js";`,
  );
  const dev = startDev(t, dir);
  await dev.until(/Rebuilt/);
  const built = join(dir, ".hashieh-dev", provider, "dist/renderer.js");
  const follows = async (value) => {
    const end = Date.now() + 60000;
    const read = () => readFile(built, "utf8").catch(() => "");
    while (!(await read()).includes(`"${value}"`)) {
      assert.ok(Date.now() < end, `${value} is missing in:\n${dev.output()}`);
      await setTimeout(20);
    }
  };
  // ext4 gives the new folder the inode number of the old one.
  const recreate = async (folder) => {
    await rm(folder, { recursive: true });
    await mkdir(folder);
  };
  const swap = async (folder, file, value) => {
    await mkdir(folder + "-next");
    await write(join(folder + "-next", file), value);
    await rename(folder, `${folder}-${value}`);
    await rename(folder + "-next", folder);
  };
  for (let round = 1; round <= 3; round++) {
    for (const [name, file] of [
      ["inside", inside],
      ["outside", outside],
    ]) {
      await recreate(dirname(file));
      await write(file, `${name} recreated ${round}`);
      await follows(`${name} recreated ${round}`);
      await write(file, `${name} edited ${round}`);
      await follows(`${name} edited ${round}`);
      await swap(dirname(file), basename(file), `${name} swapped ${round}`);
      await follows(`${name} swapped ${round}`);
      await write(file, `${name} edited again ${round}`);
      await follows(`${name} edited again ${round}`);
    }
  }
  // Other changes to the folders above are none to the source.
  const before = await settle(dev);
  for (const folder of [root, join(root, "library"), versions]) {
    await chmod(folder, 0o755);
    await utimes(folder, 1, 1);
  }
  assert.deepEqual(await settle(dev), before);
  // The folder above the one that holds the file, and a link to it.
  const next = join(root, "library-next");
  await mkdir(join(next, "dist"), { recursive: true });
  await write(join(next, "dist/value.js"), "above");
  await rename(join(root, "library"), join(root, "library-old"));
  await rename(next, join(root, "library"));
  await follows("above");
  await write(outside, "above, edited");
  await follows("above, edited");
  await mkdir(join(versions, "two"));
  await write(join(versions, "two/value.js"), "second version");
  await symlink("versions/two", join(root, "link"));
  await rename(join(root, "link"), join(root, "current"));
  await follows("second version");
  await write(join(versions, "two/value.js"), "second version, edited");
  await follows("second version, edited");
  // The plugin itself. Its old place stays free for the new folder.
  await cp(dir, join(root, "provider-next"), {
    recursive: true,
    filter: (path) => !path.includes(".hashieh-dev"),
  });
  await rename(dir, join(root, "provider-old"));
  await dev.until(/Missing affine-plugin\.json/);
  await rename(join(root, "provider-next"), dir);
  await dev.until(/Rebuilt/);
  await write(inside, "moved");
  await follows("moved");
  assert.equal(await dev.stop(), 0);
  assert.doesNotMatch(dev.output(), /Cannot watch|MaxListeners/);
});

test("dev reports an import path that goes through a file", async (t) => {
  const root = await workspace(t);
  const dir = await scaffold(root, provider);
  const file = join(root, "value.ts");
  await writeFile(file, "export const value = 1;");
  await symlink("loop", join(root, "loop"));
  const use = (path) =>
    writeFile(
      join(dir, "renderer.ts"),
      `import { value } from "${path}"; export const read = () => value;`,
    );
  await use("../value.ts/part");
  const dev = startDev(t, dir);
  await dev.until(/value\.ts\/part"[^]*renderer\.ts:1[^]*Waiting for changes/);
  await use("../value");
  await dev.until(/Rebuilt/);
  for (const path of ["../value.ts/part", "../loop/part"]) {
    await use(path);
    await dev.until(
      new RegExp(`Could not resolve "${path}"[^]*renderer\\.ts:1`),
    );
  }
  // The file can become a folder.
  await use("../value.ts/part");
  await dev.until(/Could not resolve/);
  await rm(file);
  await mkdir(file);
  await writeFile(join(file, "part.ts"), "export const value = 2;");
  await dev.until(/Rebuilt/);
  assert.equal(await dev.stop(), 0);
  assert.doesNotMatch(dev.output(), /ENOTDIR|ELOOP/);
});

test("dev processes ignore what the others write in the plugin", async (t) => {
  const root = await workspace(t);
  const dir = await scaffold(root, provider);
  await mkdir(join(dir, "src"));
  const outputs = ["feed-a", "feed-b", "src", "."];
  const running = outputs.map((out) => startDev(t, dir, "--out", out));
  for (const dev of running) {
    await dev.until(/Rebuilt/);
  }
  // A new folder can still look like a source.
  const before = await settle(...running);
  // In one step, because writing first empties a file, which is a change too.
  await writeFile(join(root, "next.ts"), 'export const value = "edited";');
  await rename(join(root, "next.ts"), join(dir, "renderer.ts"));
  const after = await settle(...running);
  assert.deepEqual(
    after,
    before.map((builds) => builds + 1),
  );
  for (const [index, dev] of running.entries()) {
    assert.match(
      await readFile(
        join(dir, outputs[index], provider, "dist/renderer.js"),
        "utf8",
      ),
      /edited/,
    );
    assert.equal(await dev.stop(), 0);
  }
});

test("dev follows a package that another process builds", async (t) => {
  const root = await workspace(t);
  const dir = await scaffold(root, provider);
  const other = await scaffold(root, consumer);
  const feed = join(other, "feed");
  const needed = startDev(t, dir, "--out", feed);
  await needed.until(/Rebuilt/);
  const dev = startDev(t, other, "--with", feed);
  await dev.until(/Rebuilt org\.example\.consumer with/);
  await writeFile(join(dir, "renderer.ts"), 'export const value = "newer";');
  const file = join(other, ".hashieh-dev", provider, "dist/renderer.js");
  while (!(await readFile(file, "utf8").catch(() => "")).includes("newer")) {
    await dev.until(/Rebuilt/);
  }
  assert.equal(await dev.stop(), 0);
  assert.equal(await needed.stop(), 0);
});

/** Hold a lock like another build that is running. */
async function holdLock(folder, name) {
  const held = Promise.withResolvers();
  const end = Promise.withResolvers();
  const build = publishOutput(
    folder,
    async () => {
      held.resolve();
      await end.promise;
      return { next: [], replace: [] };
    },
    { lockName: name },
  );
  await Promise.race([held.promise, build]);
  return () => {
    end.resolve();
    return build;
  };
}

test("dev waits while another build uses the same source", async (t) => {
  const root = await workspace(t);
  const dir = await scaffold(root, provider);
  const other = await scaffold(root, consumer);
  const file = join(other, ".hashieh-dev", provider, "dist/renderer.js");
  const lock = join(dir, ".dist-lock");
  let release = await holdLock(dir, ".dist-lock");
  const dev = startDev(t, other, "--with", "../provider");
  await dev.until(/Waiting for another build/);
  await release();
  await dev.until(/Rebuilt/);
  const edit = (value) =>
    writeFile(join(dir, "renderer.ts"), `export const value = "${value}";`);
  release = await holdLock(dir, ".dist-lock");
  await edit("second");
  await dev.until(/Waiting for another build/);
  await release();
  await dev.until(/Rebuilt/);
  assert.match(await readFile(file, "utf8"), /second/);
  assert.doesNotMatch(dev.output(), /recovery/);
  // Nobody holds this one. dev goes on when the author has removed it.
  await mkdir(lock);
  await edit("third");
  await dev.until(/recovery needed/);
  await rm(lock, { recursive: true });
  await dev.until(/Rebuilt/);
  assert.match(await readFile(file, "utf8"), /third/);
  // Waiting does not keep it from ending, and it leaves no lock of its own.
  release = await holdLock(dir, ".dist-lock");
  await edit("fourth");
  await dev.until(/Waiting for another build/);
  assert.equal(await dev.stop(), 0);
  assert.ok(
    !(await readdir(join(other, ".hashieh-dev"))).includes(".build-lock"),
  );
  await release();
});

test("a lock of a build that was killed is reported at once", async (t) => {
  const root = await workspace(t);
  const dir = await scaffold(root, provider);
  const script = `import { publishOutput } from ${JSON.stringify(
    pathToFileURL(resolve("packages/cli/output.mjs")),
  )};
await publishOutput(${JSON.stringify(dir)}, () => process.kill(process.pid, "SIGKILL"), { lockName: ".dist-lock" });`;
  const killed = run(root, "--input-type=module", "--eval", script);
  assert.equal(killed.signal, "SIGKILL");
  for (const command of ["build", "dev"]) {
    const result = plugin(dir, command);
    fail(result, /interrupted build left .*\.dist-lock.*recovery needed/);
    assert.doesNotMatch(result.stderr, /Waiting/);
  }
});

test("a command that is stopped leaves no lock", async (t) => {
  const root = await workspace(t);
  await mkdir(join(root, "plugins"));
  const dir = await scaffold(root, provider, "plugins/one");
  const release = await holdLock(dir, ".dist-lock");
  const out = join(root, "out");
  for (const [args, signal] of [
    [["pack", dir, "--out", out], "SIGINT"],
    [["catalog", dir, "--out", out], "SIGTERM"],
    [["all", "--out", out], "SIGINT"],
    [["build", dir], "SIGINT"],
    [["pack", dir, "--out", out], "SIGHUP"],
  ]) {
    // A terminal signals the whole group, and npm repeats it.
    const child = spawn(process.execPath, [cli, ...args], {
      cwd: root,
      detached: true,
      stdio: ["ignore", "ignore", "pipe"],
    });
    t.after(() => child.kill("SIGKILL"));
    const ended = once(child, "close");
    let output = "";
    child.stderr.setEncoding("utf8");
    for await (const text of child.stderr.iterator({
      destroyOnReturn: false,
    })) {
      output += text;
      if (/Waiting for another build/.test(output)) {
        break;
      }
    }
    process.kill(-child.pid, signal);
    child.kill(signal);
    child.stderr.on("data", (text) => (output += text)).resume();
    // The same end as without a lock, for a script that runs more commands.
    assert.deepEqual(await ended, [null, signal], output);
    assert.doesNotMatch(output, /hashieh-plugin:/);
    assert.deepEqual(args.includes(out) ? await readdir(out) : [], []);
  }
  await release();
  succeed(plugin(root, "all", "--out", out));
});

test("a build that is stopped is not published", async (t) => {
  const root = await workspace(t);
  const dir = await scaffold(root, provider);
  const out = join(root, "out");
  await packagePlugin(dir, out);
  const zip = join(out, provider + ".zip");
  const before = await readFile(zip);
  await change(dir, { version: "1.0.1" });
  const stop = new AbortController();
  const building = packagePlugin(dir, out, { signal: stop.signal });
  while (!(await readdir(dir)).includes(".dist-lock")) {
    await setTimeout(1);
  }
  stop.abort();
  await assert.rejects(building, { name: "AbortError" });
  assert.deepEqual(await readFile(zip), before);
  assert.deepEqual((await readdir(out)).sort(), [provider, provider + ".zip"]);
  assert.ok(!(await readdir(dir)).includes(".dist-lock"));
});

test("two dev processes keep a shared source up to date", async (t) => {
  const root = await workspace(t);
  const dir = await scaffold(root, provider);
  const other = await scaffold(root, consumer);
  const running = [
    startDev(t, dir),
    startDev(t, other, "--with", "../provider"),
    // The same plugin and output as the first.
    startDev(t, dir),
  ];
  for (const dev of running) {
    await dev.until(/Rebuilt/);
  }
  const files = [dir, other].map((folder) =>
    join(folder, ".hashieh-dev", provider, "dist/renderer.js"),
  );
  for (let count = 1; count <= 6; count++) {
    await writeFile(
      join(dir, "renderer.ts"),
      `export const value = "edit ${count}";`,
    );
    for (const file of files) {
      const end = Date.now() + 60000;
      // A build that replaces the file can be running.
      const read = () => readFile(file, "utf8").catch(() => "");
      while (!(await read()).includes(`edit ${count}`)) {
        assert.ok(Date.now() < end, `${file} is older than edit ${count}`);
        await setTimeout(20);
      }
    }
  }
  for (const dev of running) {
    assert.equal(await dev.stop(), 0);
    assert.doesNotMatch(dev.output(), /recovery|in progress/);
  }
});

test("dev follows sources that share a folder with its output", async (t) => {
  const root = await workspace(t);
  const dir = await scaffold(root, provider);
  await mkdir(join(dir, "src"));
  await writeFile(join(dir, "renderer.ts"), 'export * from "./src/value";');
  let count = 0;
  for (const [cwd, folder, out] of [
    [dir, ".", "."],
    [root, "provider", "."],
    [dir, ".", "src"],
  ]) {
    const source = join(dir, "src/value.ts");
    await writeFile(source, `export const value = ${++count};`);
    const dev = startDev(t, cwd, folder, "--out", out);
    await dev.until(/Rebuilt/);
    await writeFile(source, `export const value = "edit ${++count}";`);
    await dev.until(/Rebuilt/);
    assert.match(
      await readFile(join(cwd, out, provider, "dist/renderer.js"), "utf8"),
      new RegExp(`edit ${count}`),
    );
    // Its own output is no change, or this would never end.
    await assert.rejects(dev.until(/Rebuilt/, 1000), /Expected/);
    assert.equal(await dev.stop(), 0);
  }
});

test("catalogs that share a dependency can be used together", async (t) => {
  const root = await workspace(t);
  await scaffold(root, provider);
  const dir = await scaffold(root, consumer);
  for (const name of ["x", "y"]) {
    await scaffold(root, `org.example.${name}`);
    succeed(plugin(root, "catalog", "provider", name, "--out", `with-${name}`));
  }
  const ids = [provider, "org.example.x", "org.example.y"];
  await change(dir, {
    dependencies: Object.fromEntries(ids.map((id) => [id, "^1"])),
  });
  const both = ["--with", "../with-x", "--with", "../with-y"];
  const feed = join(dir, ".hashieh-dev");
  const start = async (...args) => {
    const dev = startDev(t, dir, ...args);
    await dev.until(/Rebuilt/);
    await dev.stop();
    assert.deepEqual((await listed(feed)).sort(), [consumer, ...ids].sort());
    return dev.output();
  };
  succeed(plugin(dir, "doctor", ...both));
  assert.doesNotMatch(await start(...both), /Warning/);
  succeed(plugin(root, "catalog", "with-x", "with-y", "--out", "joined"));
  assert.deepEqual((await listed(join(root, "joined"))).sort(), ids);
  // Different copies: the first counts, for dev and for doctor.
  await change(join(root, "provider"), { version: "2.0.0" });
  succeed(plugin(root, "catalog", "provider", "y", "--out", "with-y"));
  assert.match(
    await start(...both),
    /Warning: org\.example\.provider is given more than once.*with-y/,
  );
  succeed(plugin(dir, "doctor", ...both));
  const reversed = ["--with", "../with-y", "--with", "../with-x"];
  const wrong = /requires org\.example\.provider@\^1; 2\.0\.0/;
  fail(plugin(dir, "doctor", ...reversed), wrong);
  fail(plugin(dir, "dev", ...reversed), wrong);
  // Source that the author names counts before any built copy.
  const source = [...both, "--with", "../provider"];
  fail(plugin(dir, "doctor", ...source), wrong);
  fail(plugin(dir, "dev", ...source), wrong);
  fail(
    plugin(root, "catalog", "with-x", "with-y", "--out", "joined"),
    /org\.example\.provider is given more than once/,
  );
});

test("CSS modules of different plugins do not share names", async (t) => {
  const root = await workspace(t);
  const css = `.title { color: red; animation: turn 1s }
.panel { composes: base from "./base.module.css"; color: blue }
@keyframes turn { to { top: 0 } }`;
  const names = [];
  for (const id of [provider, consumer]) {
    const dir = await scaffold(root, id);
    await writeFile(join(dir, "panel.module.css"), css);
    await writeFile(join(dir, "base.module.css"), ".base { margin: 0 }");
    // A package can hide the kind of file behind another name.
    const lib = join(dir, "node_modules/lib");
    await mkdir(lib, { recursive: true });
    await writeFile(
      join(lib, "package.json"),
      JSON.stringify({ name: "lib", exports: { "./box": "./box.module.css" } }),
    );
    await writeFile(join(lib, "box.module.css"), ".box { margin: 1px }");
    await writeFile(
      join(dir, "renderer.ts"),
      `import styles from "./panel.module.css";
import box from "lib/box";
export function activate(context: unknown) {
  const longName = context;
  return [longName, longName, styles, box];
}`,
    );
    const seen = [];
    for (const options of [{}, { development: true }, { sourcemap: true }]) {
      await compile(dir, options);
      const file = join(dir, "dist/renderer.js");
      const code = await readFile(file, "utf8");
      const sheet = await readFile(join(dir, "dist/style.css"), "utf8");
      const { activate } = await import(
        `${pathToFileURL(file)}?${seen.length}`
      );
      const [, , styles, box] = activate();
      const used = [...Object.values(styles), box.box].flatMap((name) =>
        name.split(" "),
      );
      const defined = [
        ...sheet.matchAll(/(?:^|[}\s])(?:\.|@keyframes )([\w-]+)/g),
      ].map(([, name]) => name);
      for (const name of used) {
        assert.ok(defined.includes(name), name);
      }
      seen.push([...new Set([...used, ...defined])].sort());
      const map = code.match(/sourceMappingURL=data:[^,]+,(\S+)/);
      assert.equal(Boolean(map), Object.keys(options).length > 0);
      if (map) {
        const { sources } = JSON.parse(Buffer.from(map[1], "base64"));
        assert.ok(sources.includes("../renderer.ts"), sources);
        assert.ok(!sources.some((path) => path.includes(root)), sources);
        assert.match(code, /sourceURL=affine-plugin:/);
      }
      if (!options.development) {
        assert.doesNotMatch(sheet, new RegExp(root));
        assert.doesNotMatch(code.replace(/\/\/# .*/g, ""), /longName/);
      }
    }
    names.push(seen);
  }
  const [[first], [second]] = names;
  assert.equal(first.length, 5);
  assert.deepEqual(
    first.filter((name) => second.includes(name)),
    [],
  );
  // The author tests the names that are published.
  for (const [release, ...others] of names) {
    assert.deepEqual(others, [release, release]);
  }
});

test("a build does not depend on the current folder", async (t) => {
  const root = await workspace(t);
  await mkdir(join(root, "plugins"));
  const dir = await scaffold(root, provider, "plugins/one");
  const lib = join(dir, "node_modules/cjs");
  await mkdir(lib, { recursive: true });
  await writeFile(join(lib, "package.json"), '{ "name": "cjs" }');
  await writeFile(
    join(lib, "index.js"),
    `/*! A licence */
module.exports = () => "in cjs";`,
  );
  await writeFile(join(root, "plugins/part.cjs"), "exports.part = 'part';");
  await writeFile(join(dir, "it's.ts"), "export const lazy = 'lazy';");
  await writeFile(
    join(dir, "later.ts"),
    "export const later = await Promise.resolve('later');",
  );
  await writeFile(join(dir, "panel.module.css"), ".panel { color: red }");
  await writeFile(join(dir, "style.css"), ".own { color: red }");
  // An object of the plugin with a path as its key stays as it is.
  await writeFile(
    join(dir, "renderer.ts"),
    `import read from "cjs";
import { part } from "../part.cjs";
import styles from "./panel.module.css";
import "./style.css";
export const all = async () => [
  read(), part, (await import("./it's")).lazy, { "it's.ts": 1 }, styles.panel,
  (await import("./later")).later,
];
export const stop = () => { throw Error("here"); };`,
  );
  // The same source elsewhere, also from another place in the repository.
  const copy = join(root, "a/longer/path/plugins");
  await cp(join(root, "plugins"), copy, { recursive: true });
  for (const flags of [[], ["--sourcemap"]]) {
    const hashes = new Set();
    for (const [cwd, folder] of [
      [dir, "."],
      [root, "plugins/one"],
      ["/", dir],
      [join(copy, "one"), "."],
      [root, join(copy, "one")],
    ]) {
      const out = join(root, "out");
      succeed(plugin(cwd, "catalog", folder, "--out", out, ...flags));
      const [{ zipSha256 }] = JSON.parse(
        await readFile(join(out, "index.json")),
      );
      hashes.add(zipSha256);
    }
    assert.equal(hashes.size, 1);
    const file = join(root, "out", provider, "dist/renderer.js");
    const code = await readFile(file, "utf8");
    const { all } = await import(`${pathToFileURL(file)}?${flags}`);
    const [cjs, part, lazy, object, name, later] = await all();
    assert.deepEqual(
      [cjs, part, lazy, object, later],
      ["in cjs", "part", "lazy", { "it's.ts": 1 }, "later"],
    );
    assert.match(name, /_panel$/);
    const script = code.replace(/\/\/# .*/g, "");
    assert.ok(!script.includes(basename(root)));
    assert.equal(script.match(/it's\.ts/g).length, 1);
    assert.doesNotMatch(script, /node_modules|part\.cjs|later\.ts/);
    const sheet = join(root, "out", provider, "dist/style.css");
    assert.equal((await readFile(sheet, "utf8")).match(/own/g).length, 1);
    if (flags.length) {
      const [, data] = code.match(/sourceMappingURL=data:[^,]+,(\S+)/);
      const map = new SourceMap(JSON.parse(Buffer.from(data, "base64")));
      const before = code.slice(0, code.indexOf('Error("here")')).split("\n");
      const { originalSource, originalLine } = map.findEntry(
        before.length - 1,
        before.at(-1).length,
      );
      assert.equal(originalSource, "../renderer.ts");
      assert.equal(originalLine, 8);
    }
  }
  // Messages still name files from where the author runs the command.
  await writeFile(join(dir, "renderer.ts"), "export const broken = ;");
  fail(plugin(root, "build", "plugins/one"), / plugins\/one\/renderer\.ts:1:/);
  fail(plugin(dir, "build"), / renderer\.ts:1:/);
});

test("a CSS module does not change which code a build contains", async (t) => {
  const root = await workspace(t);
  const dir = await scaffold(root, provider);
  const lib = join(dir, "node_modules/lib");
  await mkdir(lib, { recursive: true });
  await writeFile(join(lib, "package.json"), '{ "name": "lib" }');
  await writeFile(
    join(lib, "index.js"),
    `if (process.env.NODE_ENV !== "production") module.exports = "code for development";
else module.exports = "code for production";`,
  );
  await writeFile(join(dir, "panel.module.css"), ".panel { color: red }");
  for (const styles of ["", 'export { default } from "./panel.module.css";']) {
    await writeFile(
      join(dir, "renderer.ts"),
      `export { default as lib } from "lib"; ${styles}`,
    );
    for (const [options, wanted] of [
      [{}, "production"],
      [{ sourcemap: true }, "production"],
      [{ development: true }, "development"],
    ]) {
      await compile(dir, options);
      const file = join(dir, "dist/renderer.js");
      const { lib } = await import(`${pathToFileURL(file)}?${Math.random()}`);
      assert.equal(lib, `code for ${wanted}`);
      if (!options.development) {
        const code = await readFile(file, "utf8");
        assert.doesNotMatch(code.replace(/\/\/# .*/g, ""), /for development/);
      }
    }
  }
});

test("CSS modules keep their meaning with a query or an import type", async (t) => {
  const root = await workspace(t);
  const dir = await scaffold(root, provider);
  const css = ".panel { color: red }";
  await writeFile(join(dir, "panel.module.css"), css);
  const build = async (code) => {
    await writeFile(join(dir, "renderer.ts"), code);
    await compile(dir);
    const file = pathToFileURL(join(dir, "dist/renderer.js"));
    return import(`${file}?${Math.random()}`);
  };
  const sheet = () => readFile(join(dir, "dist/style.css"), "utf8");
  for (const suffix of ["", "?inline", "?url=/a/b", "#part"]) {
    const { default: names } = await build(
      `export { default } from "./panel.module.css${suffix}";`,
    );
    assert.match(names.panel, /^p[0-9a-f]{10}_panel_panel$/, suffix);
    assert.ok((await sheet()).includes(`.${names.panel}{`), suffix);
  }
  const text = 'import text from "./panel.module.css" with { type: "text" };';
  const alone = await build(`${text} export { text };`);
  assert.equal(alone.text, css);
  assert.deepEqual(await readdir(join(dir, "dist")), ["renderer.js"]);
  const both = await build(
    `${text} import names from "./panel.module.css"; export { text, names };`,
  );
  assert.equal(both.text, css);
  assert.match(both.names.panel, /^p[0-9a-f]{10}_/);
  assert.equal((await sheet()).match(/red/g).length, 1);
});

test("exports.d.ts may mention files but not import them", async (t) => {
  const root = await workspace(t);
  const dir = await scaffold(root, provider);
  const pack = async (text) => {
    await writeFile(join(dir, "exports.d.ts"), text);
    return packagePlugin(dir, join(dir, "catalog"));
  };
  for (const text of [
    `/** import type { X } from "./types/${provider}"; */\nexport type X = string;`,
    '// import "./types"\nexport type X = "./a" | \'from "./b"\' | `from "./c"`;',
    'export type X = { from: "./a"; import: ".." };',
    '/// <reference types="node" />\nimport type { Json } from "@hashieh-ext/api";\nexport type X = Json;',
    'export type X = string;\n/* /// <reference path="./other.d.ts" /> */',
  ]) {
    await pack(text);
  }
  for (const text of [
    '/// <reference path="./other.d.ts" />\nexport type X = string;',
    "// Types\n///<reference path='other.d.ts'/>\nexport type X = string;",
    'import type { A } from ".";\nexport type X = A;',
    "export * from '..';",
    'export type X = import("./other").X;',
    'export type X = import(/* it\'s */ "./other").X;',
    'import other = require("../other");\nexport type X = other.X;',
    'import /* "x" */ "./other";',
    'export type X = "a";\nexport type { Y } from\n  "./other";',
  ]) {
    await assert.rejects(pack(text), /is published alone/, text);
  }
});

test("CSS that a renderer imports is applied before style.css", async (t) => {
  const root = await workspace(t);
  const dir = await scaffold(root, provider);
  const styles = () => readFile(join(dir, "dist/style.css"), "utf8");
  const renderer = (...imports) =>
    writeFile(
      join(dir, "renderer.ts"),
      imports.map((name) => `import "./${name}";\n`).join("") +
        "export const activate = () => {};",
    );
  const own = "/* mine */\n.panel { color: blue }\n";
  await writeFile(join(dir, "style.css"), own);
  await renderer();
  await compile(dir);
  assert.equal(await styles(), own);
  await writeFile(
    join(dir, "panel.css"),
    ".panel { color: red; background: url(./dot.png) }",
  );
  await writeFile(join(dir, "dot.png"), "png");
  await renderer("panel.css");
  await writeFile(
    join(dir, "style.css"),
    `@import "https://fonts.example.org/a.css";\n${own}`,
  );
  await compile(dir);
  assert.deepEqual((await readdir(join(dir, "dist"))).sort(), [
    "renderer.js",
    "style.css",
  ]);
  const css = await styles();
  assert.match(css, /^@import"https:\/\/fonts\.example\.org\/a\.css";/);
  assert.match(css, /url\("?data:image\/png/);
  assert.match(css, /color:red[^]*color:(?:blue|#00f)/);
  await renderer("style.css", "panel.css");
  await compile(dir);
  assert.equal((await styles()).match(/blue|#00f/g).length, 1);
  await rm(join(dir, "style.css"));
  await renderer("panel.css");
  await compile(dir);
  assert.match(await styles(), /red/);
  await writeFile(join(dir, "worker.ts"), 'import "./panel.css";');
  await assert.rejects(compile(dir), /worker\.ts imports CSS/);
});

test("development builds can be debugged and releases stay small", async (t) => {
  const root = await workspace(t);
  const dir = await scaffold(root, provider);
  await writeFile(
    join(dir, "renderer.ts"),
    "export function activate(context: unknown) {\n  const longName = context;\n  return longName;\n}\n",
  );
  await mkdir(join(dir, "workers"));
  await writeFile(join(dir, "workers/count.ts"), "export const count = 1;");
  const read = (name) => readFile(join(dir, "dist", name), "utf8");
  const mapOf = (code) => {
    const [, data] = code.match(/sourceMappingURL=data:[^,]+,(\S+)/);
    return JSON.parse(Buffer.from(data, "base64"));
  };
  await compile(dir);
  const release = await read("renderer.js");
  assert.doesNotMatch(release, /longName|sourceMappingURL|sourceURL/);
  await compile(dir, { development: true });
  const code = await read("renderer.js");
  assert.match(code, /const longName = context;/);
  assert.match(
    code,
    /sourceURL=affine-plugin:\/\/org\.example\.provider\/dist\/renderer\.js/,
  );
  const { sources, sourcesContent } = mapOf(code);
  assert.deepEqual(sources, ["../renderer.ts"]);
  assert.match(sourcesContent[0], /context: unknown/);
  assert.deepEqual(mapOf(await read("workers/count.js")).sources, [
    "../../workers/count.ts",
  ]);
  succeed(plugin(dir, "build", "--sourcemap"));
  const mapped = await read("renderer.js");
  assert.doesNotMatch(mapped.replace(/\/\/# .*/g, ""), /longName/);
  assert.deepEqual(mapOf(mapped).sources, ["../renderer.ts"]);
  await compile(dir);
  assert.equal(await read("renderer.js"), release);
});

test("warnings from the bundler reach the author", async (t) => {
  const root = await workspace(t);
  const dir = await scaffold(root, provider);
  await writeFile(
    join(dir, "renderer.ts"),
    'export const isText = (value: unknown) => typeof value === "strnig";',
  );
  for (const command of ["build", "pack", "catalog"]) {
    const { stderr } = succeed(plugin(dir, command));
    assert.match(stderr, /WARNING[^]*strnig[^]*renderer\.ts/, command);
    await rm(join(dir, "catalog"), { recursive: true, force: true });
  }
});

test("all builds a folder named flashcards like any other", async (t) => {
  const root = await workspace(t);
  await mkdir(join(root, "plugins"));
  const dir = await scaffold(root, provider, "plugins/flashcards");
  const notices = "Notices of another author";
  succeed(plugin(root, "all"));
  assert.ok(!(await readdir(dir)).includes("THIRD-PARTY.txt"));
  await writeFile(join(dir, "THIRD-PARTY.txt"), notices);
  succeed(plugin(root, "all", "--out", "release"));
  for (const file of [dir, join(root, "release", provider)]) {
    assert.equal(
      await readFile(join(file, "THIRD-PARTY.txt"), "utf8"),
      notices,
    );
  }
});

test("changed files need a higher version than in the last catalog", async (t) => {
  const root = await workspace(t);
  await mkdir(join(root, "plugins"));
  const dir = await scaffold(root, provider, "plugins/one");
  const index = join(root, "catalog/index.json");
  succeed(plugin(root, "all"));
  // The same files are no new release.
  assert.doesNotMatch(succeed(plugin(root, "all")).stderr, /differs/);
  const before = await readFile(index, "utf8");
  await writeFile(join(dir, "renderer.ts"), "export const activate = () => 2;");
  fail(plugin(root, "all"), /provider 1\.0\.0 differs[^]*--allow-same-version/);
  assert.equal(await readFile(index, "utf8"), before);
  await change(dir, { version: "0.9.0" });
  fail(plugin(root, "all"), /0\.9\.0 differs from 1\.0\.0/);
  const { stderr } = succeed(plugin(root, "catalog", "plugins/one"));
  assert.match(stderr, /Warning: .*0\.9\.0 differs from 1\.0\.0/);
  await writeFile(join(dir, "renderer.ts"), "export const activate = () => 3;");
  const allowed = plugin(root, "all", "--allow-same-version");
  assert.match(succeed(allowed).stderr, /Warning: .*differs/);
  await change(dir, { version: "1.0.1" });
  assert.doesNotMatch(succeed(plugin(root, "all")).stderr, /differs/);
});

test("a new release keeps the list of revoked ones", async (t) => {
  const root = await workspace(t);
  const dir = await scaffold(root, provider);
  const index = join(root, "catalog/index.json");
  const read = async () => JSON.parse(await readFile(index, "utf8"));
  succeed(plugin(root, "catalog", dir));
  const [entry] = await read();
  assert.equal("revoked" in entry, false);
  const revoked = [entry.files["dist/renderer.js"]];
  await writeFile(index, JSON.stringify([{ ...entry, revoked }]));
  await change(dir, { version: "1.0.1" });
  succeed(plugin(root, "catalog", dir));
  const [next] = await read();
  assert.equal(next.version, "1.0.1");
  assert.deepEqual(next.revoked, revoked);
});

test("doctor and types need only the package of a dependency", async (t) => {
  const root = await workspace(t);
  const dir = await scaffold(root, provider);
  const other = await scaffold(root, consumer);
  await change(other, { dependencies: { [provider]: "^1" } });
  await writeFile(
    join(dir, "exports.d.ts"),
    'import type { Json } from "@hashieh-ext/api";\nexport type Greeter = { greet(name: string): Json };\n',
  );
  succeed(plugin(dir, "catalog"));
  await rm(join(dir, "catalog/revision.json"), { force: true });
  await cp(join(dir, "catalog"), join(root, "published"), { recursive: true });
  // The author of the consumer has no source of the provider.
  await rm(dir, { recursive: true });
  fail(plugin(other, "doctor"), /requires org\.example\.provider[^]*--with/);
  const { stdout } = succeed(
    plugin(other, "doctor", "--catalog", "../published"),
  );
  assert.match(stdout, /org\.example\.provider@1\.0\.0/);
  for (const path of ["index.json", provider, provider + ".zip"]) {
    succeed(plugin(other, "doctor", "--with", "../published/" + path));
  }
  await change(other, { dependencies: { [provider]: "^2" } });
  fail(
    plugin(other, "doctor", "--catalog", "../published"),
    /provider@\^2; 1\.0\.0/,
  );
  // Other packages in a catalog are not this author's concern.
  await change(other, { dependencies: undefined });
  const alone = succeed(plugin(other, "doctor", "--catalog", "../published"));
  assert.doesNotMatch(alone.stdout, /provider/);
  fail(plugin(other, "doctor", "../published/" + provider), /--with/);

  succeed(plugin(other, "types", "../published"));
  const types = join(other, "types", provider + ".d.ts");
  assert.match(await readFile(types, "utf8"), /Greeter/);
  await writeFile(
    join(other, "renderer.ts"),
    `import type { PluginContext } from "@hashieh-ext/api";
import type { Greeter } from "./types/${provider}";
export const activate = (ctx: PluginContext) =>
  ctx.plugins.exports<Greeter>("${provider}").greet("text");
// @ts-expect-error The provider wants text.
export const wrong = (greeter: Greeter) => greeter.greet(1);
`,
  );
  await mkdir(join(other, "node_modules/@hashieh-ext"), { recursive: true });
  await symlink(
    resolve("packages/api"),
    join(other, "node_modules/@hashieh-ext/api"),
  );
  const checked = run(other, resolve("node_modules/typescript/bin/tsc"));
  assert.equal(checked.stdout, "");
  await writeFile(join(other, "exports.d.ts"), 'export * from "./renderer";');
  await assert.rejects(
    packagePlugin(other, join(other, "catalog")),
    /exports\.d\.ts is published alone/,
  );
});
