// What `npm publish` would send for each package of the SDK.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const packages = ["api", "cli", "internals", "test-kit"];
const folder = (name) => join(import.meta.dirname, "..", "packages", name);
const read = async (name) =>
  JSON.parse(await readFile(join(folder(name), "package.json"), "utf8"));

test("every package says what it is and ships its README", async (t) => {
  const cache = await mkdtemp(join(tmpdir(), "affine-pack-"));
  t.after(() => rm(cache, { recursive: true, force: true }));
  const licenses = new Set();
  for (const name of packages) {
    const manifest = await read(name);
    for (const field of ["name", "version", "description", "files"]) {
      assert(manifest[field]?.length, `${name}: ${field}`);
    }
    assert.match(manifest.engines?.node ?? "", /22/, `${name}: engines.node`);
    assert.match(manifest.scripts?.prepublishOnly ?? "", /publish-check/, name);
    const [packed] = JSON.parse(
      execFileSync("npm", ["pack", "--dry-run", "--json"], {
        cwd: folder(name),
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        env: {
          ...process.env,
          npm_config_cache: cache,
          npm_config_update_notifier: "false",
        },
      }),
    );
    const files = packed.files.map((file) => file.path);
    assert(files.includes("README.md"), `${name}: README.md`);
    assert.deepEqual(
      files.filter((path) => /(^|\/)(node_modules|test)\//.test(path)),
      [],
      name,
    );
    // The owner of the SDK chooses the licence. Once one is named, every
    // package names the same one and ships its text.
    licenses.add(manifest.license);
    if (manifest.license) {
      assert(files.includes("LICENSE"), `${name}: LICENSE`);
    }
  }
  assert.equal(licenses.size, 1, "the packages name different licences");
});

test("publishing is refused until a package has a licence and a source", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "affine-publish-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const check = () =>
    execFileSync(process.execPath, ["scripts/publish-check.mjs", dir], {
      encoding: "utf8",
      stdio: "pipe",
    });
  const manifest = {
    name: "fixture",
    description: "A fixture",
    engines: { node: ">=22.18" },
    files: ["index.js"],
  };
  await writeFile(join(dir, "package.json"), JSON.stringify(manifest));
  await writeFile(join(dir, "README.md"), "# Fixture\n");
  assert.throws(check, /"license" field[^]*LICENSE file[^]*"repository" field/);
  await writeFile(join(dir, "LICENSE"), "text\n");
  await writeFile(
    join(dir, "package.json"),
    JSON.stringify({
      ...manifest,
      license: "MIT",
      repository: "https://example.org/sdk",
    }),
  );
  check();
});
