import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { unzipSync, zipSync } from "fflate";
import { compile, packagePlugin } from "../packages/cli/build.mjs";
import { findPackages } from "../packages/cli/catalog.mjs";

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
  const { AFFINE_PLUGIN_OUTPUT: _, ...env } = process.env;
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
  return {
    /** Wait for text printed after the last match. */
    async until(pattern) {
      const signal = AbortSignal.timeout(30000);
      for (;;) {
        const found = output.slice(from).match(pattern);
        if (found) {
          from += found.index + found[0].length;
          return found;
        }
        await once(child, "output", { signal }).catch(() => {
          throw Error(`Expected ${pattern} in:\n${output}`);
        });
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
  assert.equal(succeed(plugin(root, "--version")).stdout, "1.0.0\n");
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

test("a new plugin can run dev, pack and release in any order", async (t) => {
  const root = await workspace(t);
  const dir = await scaffold(root, provider);
  const { scripts } = JSON.parse(await readFile(join(dir, "package.json")));
  const script = (name) => {
    const [command, ...args] = scripts[name].split(" ");
    assert.equal(command, "affine-plugin");
    return succeed(plugin(dir, ...args));
  };
  assert.equal(scripts.dev, "affine-plugin dev");
  for (let round = 0; round < 2; round++) {
    const dev = startDev(t, dir);
    await dev.until(/Rebuilt org\.example\.provider/);
    assert.equal(await dev.stop(), 0);
    script("pack");
    script("release");
    script("doctor");
  }
  assert.deepEqual(await listed(join(dir, "release")), [provider]);
  assert.deepEqual(await listed(join(dir, ".affine-dev")), [provider]);
  assert.deepEqual((await readdir(join(dir, "catalog"))).sort(), [
    provider,
    provider + ".zip",
  ]);
  const ignored = (await readFile(join(dir, ".gitignore"), "utf8")).split("\n");
  for (const name of await readdir(dir)) {
    const source = /^(?:renderer\.ts|\.gitignore|.*\.json)$/.test(name);
    assert.equal(ignored.includes(name + "/"), !source, name);
  }
  // The message names a way out that works.
  fail(plugin(dir, "pack", "--out", ".affine-dev"), /development.*--out/);
  fail(plugin(dir, "catalog", "--out", ".affine-dev"), /development.*--out/);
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
  await assert.rejects(listed(join(other, ".affine-dev")), { code: "ENOENT" });
  const zip = join(dir, "catalog", provider + ".zip");
  const packed = startDev(t, other, "--with", zip);
  await packed.until(/Rebuilt org\.example\.consumer with org\.example\.prov/);
  const feed = join(other, ".affine-dev");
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
    const file = join(dir, ".affine-dev", provider, "dist/renderer.js");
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

test("doctor and types need only the package of a dependency", async (t) => {
  const root = await workspace(t);
  const dir = await scaffold(root, provider);
  const other = await scaffold(root, consumer);
  await change(other, { dependencies: { [provider]: "^1" } });
  await writeFile(
    join(dir, "exports.d.ts"),
    'import type { Json } from "@affine-ext/api";\nexport type Greeter = { greet(name: string): Json };\n',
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
    `import type { PluginContext } from "@affine-ext/api";
import type { Greeter } from "./types/${provider}";
export const activate = (ctx: PluginContext) =>
  ctx.plugins.exports<Greeter>("${provider}").greet("text");
// @ts-expect-error The provider wants text.
export const wrong = (greeter: Greeter) => greeter.greet(1);
`,
  );
  await mkdir(join(other, "node_modules/@affine-ext"), { recursive: true });
  await symlink(
    resolve("packages/api"),
    join(other, "node_modules/@affine-ext/api"),
  );
  const checked = run(other, resolve("node_modules/typescript/bin/tsc"));
  assert.equal(checked.stdout, "");
  await writeFile(join(other, "exports.d.ts"), 'export * from "./renderer";');
  await assert.rejects(
    packagePlugin(other, join(other, "catalog")),
    /exports\.d\.ts is published alone/,
  );
});
