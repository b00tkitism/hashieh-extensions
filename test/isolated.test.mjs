import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { packageCatalog } from "../packages/cli/build.mjs";
import { readIndexedPackage } from "../packages/cli/catalog.mjs";
import { diagnose, inspectSource } from "../packages/cli/doctor.mjs";
import {
  checkIsolatedPackage,
  validateIsolatedProgram,
} from "../packages/cli/isolated.mjs";
import { validateManifest } from "../packages/cli/manifest.mjs";
import { isolatedPackage } from "./fixtures/isolated-package.mjs";

const { manifest, files } = isolatedPackage();
const program = JSON.parse(files[manifest.main]);
const [command] = program.commands;
const bytes = (value) => Buffer.from(JSON.stringify(value));

async function source(t) {
  const root = await mkdtemp(join(tmpdir(), "isolated-program-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = join(root, "source");
  const out = join(root, "staged");
  await mkdir(dir);
  await writeFile(join(dir, "affine-plugin.json"), files["affine-plugin.json"]);
  await writeFile(join(dir, "program.json"), files[manifest.main]);
  return { dir, out };
}

test("restrict an isolated manifest to declared commands and at most private storage", () => {
  validateManifest(manifest);
  const assessment = diagnose([manifest]);
  assert.deepEqual(assessment.errors, []);
  assert.match(assessment.report.join("\n"), /bounded JSON program/);
  for (const changes of [
    { main: "dist/renderer.js" },
    { tier: "stable" },
    { sdkVersion: "1.0.0" },
    { capabilities: ["notes.read"] },
    { optionalCapabilities: ["storage"] },
    { requiredFeatures: ["mobile-actions"] },
    { hosts: ["example.org"] },
    { activation: ["onDoc"] },
    { dependencies: { "org.example.helper": "*" } },
    { contributes: { commands: [] } },
    {
      contributes: {
        commands: [{ id: command.id, title: "Count", icon: "star" }],
      },
    },
    { contributes: { commands: [{ id: command.id, title: "Count\u202e" }] } },
  ])
    assert.throws(() => validateManifest({ ...manifest, ...changes }));
});

test("isolated programs have bounded typed inputs and can only propose an update to a key they read", () => {
  validateIsolatedProgram(manifest, bytes(program));
  for (const changed of [
    { ...command, id: command.id + ".other" },
    { ...command, result: { from: "unavailable" } },
    { ...command, result: 512.5 },
    { ...command, result: "x".repeat(513) },
    { ...command, result: "\u2067" },
    { ...command, save: { key: "other", value: true } },
    { ...command, steps: [...command.steps, command.steps[0]] },
    {
      ...command,
      steps: Array.from({ length: 17 }, (_, index) => ({
        op: "platform",
        as: "p" + index,
      })),
    },
    { ...command, steps: [{ op: "unknown", as: "other" }] },
    { ...command, steps: [{ op: "platform", as: "p", other: "data" }] },
  ])
    assert.throws(
      () =>
        validateIsolatedProgram(
          manifest,
          bytes({ ...program, commands: [changed] }),
        ),
      /isolated/i,
    );
  assert.throws(
    () =>
      validateIsolatedProgram(
        { ...manifest, capabilities: [] },
        bytes(program),
      ),
    /storage/,
  );
  assert.throws(
    () => validateIsolatedProgram(manifest, new Uint8Array([0xff])),
    /UTF-8/,
  );
  assert.throws(
    () => validateIsolatedProgram(manifest, Buffer.alloc(32 * 1024 + 1)),
    /oversized/,
  );
  const readOnly = { ...manifest, capabilities: [] };
  const onlyPlatform = {
    ...program,
    commands: [
      {
        id: command.id,
        steps: [{ op: "platform", as: "host" }],
        result: { from: "host" },
      },
    ],
  };
  validateManifest(readOnly);
  validateIsolatedProgram(readOnly, bytes(onlyPlatform));
  assert.throws(
    () => validateIsolatedProgram(manifest, bytes(onlyPlatform)),
    /storage/,
  );
});

test("package an isolated source as two exact data files and verify its ZIP without a renderer", async (t) => {
  const { dir, out } = await source(t);
  assert.equal(inspectSource(dir).renderer, join(dir, "program.json"));
  await packageCatalog([dir], out);
  const [entry] = JSON.parse(await readFile(join(out, "index.json"), "utf8"));
  assert.equal(entry.id, manifest.id);
  assert.deepEqual(entry.requiredFeatures, ["isolated-execution"]);
  assert.equal(entry.sha256, entry.files[manifest.main]);
  assert.deepEqual(Object.keys(entry.files).sort(), Object.keys(files).sort());
  const read = readIndexedPackage(out, entry);
  assert.deepEqual(read.manifest, manifest);
  assert.equal(read.bytes.get(manifest.main).toString(), files[manifest.main]);
  const extra = new Map(read.bytes);
  extra.set("dist/renderer.js", Buffer.alloc(0));
  assert.throws(() => checkIsolatedPackage(manifest, extra), /exactly/);
  assert.throws(
    () => checkIsolatedPackage({ ...manifest, tier: "stable" }, read.bytes),
    /reserved/,
  );
  await writeFile(
    join(out, manifest.id, manifest.main),
    files[manifest.main] + " ",
  );
  assert.throws(() => readIndexedPackage(out, entry), /Integrity mismatch/);
});

test("a renderer file or malformed replacement cannot be published with an isolated manifest", async (t) => {
  const { dir, out } = await source(t);
  await writeFile(join(dir, "renderer.ts"), "");
  await assert.rejects(packageCatalog([dir], out), /Unexpected file/);
  await rm(join(dir, "renderer.ts"));
  await writeFile(join(dir, "program.json"), "{}");
  await assert.rejects(packageCatalog([dir], out), /Invalid isolated program/);
});
