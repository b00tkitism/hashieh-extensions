// The kit was called "@affine-ext" before its first publication. Nothing that a
// plugin author reads, installs or runs may still say so.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";

const root = resolve(import.meta.dirname, "..");
const old =
  /@affine-ext|affine-ext-|affine-plugin|AFFINE_EXT|AFFINE_PLUGIN|\.affine-dev/;

/** What keeps its name, because hosts, signatures or built plugins need it. */
const allowed = [
  // The manifest and its schema.
  /affine-plugin\.(?:schema\.)?json/g,
  // The address of a plugin's source in the developer tools.
  /affine-plugin:(?:\/\/|;)/g,
  // The first word of the text that a publisher signs.
  /"affine-plugin-signature"/g,
  // Where a built plugin finds the shared modules.
  /__AFFINE_EXT_/g,
  // The host's own package, which the build refuses to pack.
  /@(?:\(\?:affine\|)?affine-ext\\\/host/g,
  // The elements that defineElement makes.
  /`affine-ext-view-/g,
  // `types` translates packages that were built under the first name.
  /replaceAll\("@affine-ext\/", "@hashieh-ext\/"\)/g,
];

function leftovers(name, text) {
  return text.split("\n").flatMap((line, index) => {
    const rest = allowed.reduce((now, known) => now.replace(known, ""), line);
    return old.test(rest) ? [`${name}:${index + 1}: ${line.trim()}`] : [];
  });
}

async function read(path) {
  const files = [];
  const skipped = /(?:^|\/)(?:node_modules|dist|catalog|data)(?:\/|$)/;
  for (const entry of await readdir(join(root, path), {
    recursive: true,
    withFileTypes: true,
  })) {
    const file = join(entry.parentPath, entry.name).slice(root.length + 1);
    if (entry.isFile() && !skipped.test(file) && !/\.(?:png|zip)$/.test(file)) {
      files.push([file, await readFile(join(root, file), "utf8")]);
    }
  }
  return files;
}

test("nothing that authors see has the kit's first name", async () => {
  const found = [];
  for (const file of ["README.md", "AI.md", "package-lock.json"]) {
    found.push(...leftovers(file, await readFile(join(root, file), "utf8")));
  }
  const shown = ["docs", "packages", "examples", "plugins", "addons", "shared", "marketplace"];
  for (const folder of shown) {
    const files = await read(folder);
    assert(files.length > 3, `${folder} was not read`);
    for (const [file, text] of files) {
      // Tests of the marketplace are not shown to anybody.
      if (!file.startsWith("marketplace/test/")) {
        found.push(...leftovers(file, text));
      }
    }
  }
  assert.deepEqual(found, []);
});

test("a leftover of the first name is found", () => {
  for (const text of [
    'import { x } from "@affine-ext/api";',
    "Run affine-plugin build",
    "npm create affine-plugin org.example.hello",
    "color: var(--affine-ext-text)",
    "AFFINE_PLUGIN_KEY_PASSPHRASE",
    ".affine-dev/",
    '"$schema": "./node_modules/@affine-ext/api/affine-plugin.schema.json"',
  ]) {
    assert.equal(leftovers("text", text).length, 1, text);
  }
  assert.deepEqual(leftovers("text", 'Missing affine-plugin.json in "x"'), []);
});

test("the packages and their commands have the new names", async () => {
  const names = {};
  const bins = [];
  for (const folder of await readdir(join(root, "packages"))) {
    const pkg = JSON.parse(
      await readFile(join(root, "packages", folder, "package.json"), "utf8"),
    );
    names[folder] = pkg.name;
    bins.push(...Object.keys(pkg.bin ?? {}));
  }
  assert.deepEqual(names, {
    api: "@hashieh-ext/api",
    cli: "create-hashieh-plugin",
    internals: "@hashieh-ext/internals",
    "test-kit": "@hashieh-ext/test-kit",
  });
  assert.deepEqual(bins.sort(), ["create-hashieh-plugin", "hashieh-plugin"]);
});

test("types of a package from before the new name fit the new kit", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "kit-names-"));
  t.after(() => rm(dir, { recursive: true }));
  const run = (cwd, file, ...args) =>
    execFileSync(process.execPath, [join(root, "packages/cli", file), ...args], {
      cwd,
      encoding: "utf8",
    });
  run(dir, "create.mjs", "org.example.before", "before");
  const created = await readdir(join(dir, "before"));
  for (const file of created) {
    const text = await readFile(join(dir, "before", file), "utf8");
    assert.deepEqual(leftovers(file, text), []);
  }
  const types = (scope) =>
    `import type { Json } from "${scope}/api";\ndeclare module '${scope}/api' {}\nexport type X = Json;\n`;
  await writeFile(join(dir, "before/exports.d.ts"), types("@affine-ext"));
  run(join(dir, "before"), "bin.mjs", "pack");
  for (const from of ["org.example.before", "org.example.before.zip"]) {
    run(dir, "bin.mjs", "types", join("before/catalog", from), "--out", from + "-types");
    assert.equal(
      await readFile(join(dir, from + "-types", "org.example.before.d.ts"), "utf8"),
      types("@hashieh-ext"),
    );
  }
});
