import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { zipSync } from "fflate";

import { keepReleases, readIndexedPackage } from "../packages/cli/catalog.mjs";
import { diagnose } from "../packages/cli/doctor.mjs";
import { validateManifest } from "../packages/cli/manifest.mjs";

const { base } = JSON.parse(
  await readFile(new URL("./fixtures/manifests.json", import.meta.url), "utf8"),
);
const current = {
  ...base,
  sdkVersion: "1.1.0",
  requiredFeatures: ["rich-tables", "future-api-2"],
};

test("a known manifest with unknown feature names stays readable to the CLI and doctor reports all requirements", () => {
  validateManifest(current);
  const assessment = diagnose([current]);
  assert.deepEqual(assessment.errors, []);
  assert.match(assessment.report.join("\n"), /rich-tables, future-api-2/);
  assert.throws(
    () => validateManifest({ ...current, sdkVersion: "1.0.0" }),
    /sdkVersion/,
  );
  for (const requiredFeatures of [
    null,
    [],
    "a",
    ["a", "a"],
    ["a--b"],
    ["a".repeat(65)],
    Array.from({ length: 129 }, (_, index) => "f" + index),
  ]) {
    assert.throws(
      () => validateManifest({ ...current, requiredFeatures }),
      /requiredFeatures/,
    );
  }
  validateManifest({
    ...current,
    requiredFeatures: Array.from({ length: 128 }, (_, index) => "f" + index),
  });
});

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
async function stage(root, manifest) {
  const { id, main, version, requiredFeatures } = manifest;
  const bytes = {
    "affine-plugin.json": Buffer.from(JSON.stringify(manifest)),
    [main]: Buffer.from("export {};"),
  };
  await mkdir(join(root, id, "dist"), { recursive: true });
  for (const [name, body] of Object.entries(bytes))
    await writeFile(join(root, id, name), body);
  const zip = zipSync(bytes);
  await writeFile(join(root, id + ".zip"), zip);
  return {
    id,
    version,
    requiredFeatures,
    sha256: sha(bytes[main]),
    zipSha256: sha(zip),
    files: Object.fromEntries(
      Object.entries(bytes).map(([name, value]) => [name, sha(value)]),
    ),
  };
}

test("both current and retained catalog descriptors must match the features in the verified manifests", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "compatibility-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const out = join(dir, "existing");
  const next = join(dir, "revision");
  const first = await stage(out, current);
  const later = await stage(next, {
    ...current,
    version: "2.0.0",
    requiredFeatures: ["shared-text"],
  });
  keepReleases({
    out,
    stage: next,
    previous: [first],
    entries: [later],
    keep: 1,
  });
  assert.deepEqual(later.requiredFeatures, ["shared-text"]);
  assert.deepEqual(
    later.releases[0].requiredFeatures,
    current.requiredFeatures,
  );
  later.releases[0].requiredFeatures.reverse();
  readIndexedPackage(next, later);
  for (const bad of [[], null, ["unrelated"], undefined, "shared-text"]) {
    for (const entry of [
      { ...later, requiredFeatures: bad },
      { ...later, releases: [{ ...later.releases[0], requiredFeatures: bad }] },
    ]) {
      assert.throws(() => readIndexedPackage(next, entry), /disagrees/);
    }
  }
});
