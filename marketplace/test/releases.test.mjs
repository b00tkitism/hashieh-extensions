import assert from "node:assert/strict";
import { createHash, createPublicKey, randomBytes, verify } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { packageCatalog } from "../../packages/cli/build.mjs";
import {
  readIndexedPackage,
  signedMessage,
} from "../../packages/cli/catalog.mjs";
import { pendingFields } from "../../packages/cli/manifest.mjs";
import { generateKey, signCatalogs } from "../../packages/cli/sign.mjs";
import { marketplace } from "../server.mjs";

const id = "org.example.releases";
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");

async function setup(t) {
  const dir = await mkdtemp(join(tmpdir(), "releases-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  t.mock.method(console, "log", () => {});
  const warnings = t.mock.method(console, "warn", () => {});
  const source = join(dir, "plugin");
  const out = join(dir, "catalog");
  await mkdir(source);
  const publish = async (version, changes = {}, options = {}) => {
    await writeFile(
      join(source, "affine-plugin.json"),
      JSON.stringify({
        id,
        name: "Releases",
        version,
        sdkVersion: "1.0.0",
        tier: "stable",
        main: "dist/renderer.js",
        platforms: ["web"],
        ...changes,
      }),
    );
    await writeFile(
      join(source, "renderer.ts"),
      `export const version = ${JSON.stringify(version)}`,
    );
    await packageCatalog([source], out, options);
  };
  const entry = () =>
    JSON.parse(readFileSync(join(out, "index.json"), "utf8"))[0];
  const versions = () => (entry().releases ?? []).map((r) => r.version);
  return { dir, out, publish, entry, versions, warnings };
}

test("a catalog keeps earlier releases once it is asked to", async (t) => {
  const { out, publish, entry, versions } = await setup(t);
  await publish("1.0.0");
  await publish("1.1.0");
  // Nothing changes for a catalog that never asked.
  assert.equal(entry().releases, undefined);
  assert.equal(entry().sdkVersion, undefined);
  assert.ok(!existsSync(join(out, "releases")));

  await publish("2.0.0", { engines: { affine: ">=0.28.0" } }, { keep: 5 });
  assert.deepEqual(versions(), ["1.1.0"]);
  const [old] = entry().releases;
  assert.equal(old.path, `releases/${id}/1.1.0/`);
  assert.equal(old.sdkVersion, "1.0.0");
  assert.deepEqual(old.platforms, ["web"]);
  // Hosts choose by these.
  assert.deepEqual(entry().engines, { affine: ">=0.28.0" });
  assert.equal(entry().sdkVersion, "1.0.0");
  const bytes = readFileSync(join(out, old.path, "dist/renderer.js"));
  assert.equal(sha(bytes), old.files["dist/renderer.js"]);
  readIndexedPackage(out, entry());

  await publish("2.1.0");
  assert.deepEqual(versions(), ["2.0.0", "1.1.0"]);
  assert.ok(existsSync(join(out, `releases/${id}/1.1.0/dist/renderer.js`)));
  await publish("2.2.0", {}, { keep: 1 });
  assert.deepEqual(versions(), ["2.1.0"]);
  assert.ok(!existsSync(join(out, `releases/${id}/1.1.0`)));
  await publish("2.3.0", {}, { keep: 0 });
  assert.equal(entry().releases, undefined);
  assert.ok(!existsSync(join(out, "releases")));
});

test("at most five earlier releases are kept", async (t) => {
  const { out, publish, entry, versions } = await setup(t);
  await publish("1.0.0");
  for (let minor = 1; minor <= 6; minor++) {
    await publish(`1.${minor}.0`, {}, { keep: 5 });
  }
  assert.deepEqual(versions(), ["1.5.0", "1.4.0", "1.3.0", "1.2.0", "1.1.0"]);
  const six = entry();
  six.releases.push({ ...six.releases[0], version: "0.9.0" });
  assert.throws(() => readIndexedPackage(out, six), /more than 5/);
});

test("publishing an older version again takes the newer one back", async (t) => {
  const { publish, versions, warnings } = await setup(t);
  await publish("1.0.0");
  await publish("2.0.0", {}, { keep: 5 });
  await publish("1.0.1");
  assert.deepEqual(versions(), ["1.0.0"]);
  assert.match(
    String(warnings.mock.calls.at(-1).arguments),
    /not keeping .* 2\.0\.0/,
  );
});

test("an unrelated releases folder is not replaced", async (t) => {
  const { out, publish } = await setup(t);
  await publish("1.0.0");
  await mkdir(join(out, "releases"));
  await assert.rejects(publish("1.1.0", {}, { keep: 1 }), /collision/);
});

test("the marketplace serves earlier releases after a publication", async (t) => {
  const { dir, out, publish, entry } = await setup(t);
  await publish("1.0.0");
  const old = entry().files["dist/renderer.js"];
  await publish("1.1.0", {}, { keep: 5 });
  const data = join(dir, "data");
  await mkdir(data);
  await writeFile(
    join(data, "selection.json"),
    JSON.stringify({ web: { [id]: "enabled" } }),
  );
  const app = marketplace({
    token: randomBytes(32).toString("hex"),
    data,
    roots: [out],
  });
  await new Promise((resolve) => app.listen(0, "127.0.0.1", resolve));
  t.after(() => app.close());
  const get = (path) =>
    fetch(`http://127.0.0.1:${app.address().port}/web/plugins/${path}`);
  // Where a tab with the old index asks, and where the new index points.
  for (const path of [
    `${id}/dist/renderer.js?sha256=${old}`,
    `releases/${id}/1.0.0/dist/renderer.js?sha256=${old}`,
    `releases/${id}/1.0.0/dist/renderer.js`,
  ]) {
    const response = await get(path);
    assert.equal(response.status, 200, path);
    assert.equal(sha(Buffer.from(await response.arrayBuffer())), old);
  }
  const current = await get(`${id}/dist/renderer.js`);
  assert.notEqual(sha(Buffer.from(await current.arrayBuffer())), old);
  for (const path of [
    `releases/${id}/9.0.0/dist/renderer.js`,
    `${id}/dist/renderer.js?sha256=${"0".repeat(64)}`,
    `releases/${id}/1.0.0/../../../../index.json`,
  ]) {
    assert.equal((await get(path)).status, 404, path);
  }
  const [served] = await (await get("index.json")).json();
  assert.equal(served.releases[0].version, "1.0.0");
});

async function newKey(dir, name = "publisher.pem") {
  const file = join(dir, name);
  let printed = "";
  const log = console.log;
  console.log = (text) => (printed += text + "\n");
  try {
    await generateKey(file);
  } finally {
    console.log = log;
  }
  return { file, publisherKey: /"publisherKey": "(.{44})"/.exec(printed)[1] };
}

test("signed releases are verified and keep their signature", async (t) => {
  const { dir, out, publish, entry } = await setup(t);
  const { file, publisherKey } = await newKey(dir);
  assert.equal(statSync(file).mode & 0o777, 0o600);
  await assert.rejects(generateKey(file), /EEXIST/);

  await publish("1.0.0", { publisherKey });
  await signCatalogs([out], { key: file });
  const { signature, files, version } = entry();
  const x = Buffer.from(publisherKey, "base64").toString("base64url");
  const key = createPublicKey({
    key: { kty: "OKP", crv: "Ed25519", x },
    format: "jwk",
  });
  // The format that hosts check.
  const message = JSON.stringify([
    "affine-plugin-signature",
    1,
    id,
    version,
    Object.keys(files)
      .sort()
      .map((name) => [name, files[name]]),
  ]);
  assert.equal(signedMessage(id, version, files).toString(), message);
  assert.ok(
    verify(null, Buffer.from(message), key, Buffer.from(signature, "base64")),
  );
  // Rebuilding the same bytes keeps the signature.
  await publish("1.0.0", { publisherKey });
  assert.equal(entry().signature, signature);

  // A new release is unsigned until it is signed; the old one stays signed.
  const requiredFeatures = ["rich-tables", "future-api-2"];
  await publish("1.1.0", { publisherKey, sdkVersion: "1.1.0", requiredFeatures }, { keep: 5 });
  assert.equal(entry().signature, undefined);
  assert.equal(entry().releases[0].signature, signature);
  await signCatalogs([join(out, "index.json")], { key: file });
  assert.ok(entry().signature);
  assert.equal(entry().releases[0].signature, signature);
  readIndexedPackage(out, entry());

  // Beside a notice for old apps, each release still has its own signature.
  const data = join(dir, "data");
  await mkdir(data);
  await writeFile(
    join(data, "selection.json"),
    JSON.stringify({ web: { [id]: "enabled" } }),
  );
  const app = marketplace({
    token: randomBytes(32).toString("hex"),
    data,
    roots: [out],
    noticeForOldApps: true,
  });
  await new Promise((resolve) => app.listen(0, "127.0.0.1", resolve));
  t.after(() => app.close());
  const index = `http://127.0.0.1:${app.address().port}/web/plugins/index.json`;
  const [listed] = await (await fetch(index)).json();
  assert.equal(listed.signature, undefined);
  assert.deepEqual(listed.releases[0].requiredFeatures, requiredFeatures);
  assert.equal(listed.releases[1].requiredFeatures, undefined);
  assert.deepEqual(
    listed.releases.map((release) => [release.version, release.signature]),
    [
      ["1.1.0", entry().signature],
      ["1.0.0", signature],
    ],
  );

  const forged = entry();
  forged.signature = forged.releases[0].signature;
  assert.throws(() => readIndexedPackage(out, forged), /does not match/);
});

test("signing needs the key that the manifest names", async (t) => {
  const { dir, out, publish } = await setup(t);
  const { file } = await newKey(dir);
  const other = await newKey(dir, "other.pem");
  await publish("1.0.0", { publisherKey: other.publisherKey });
  await assert.rejects(signCatalogs([out], { key: file }), /Nothing to sign/);
  await assert.rejects(signCatalogs([dir], { key: file }), /is not a catalog/);
  const garbage = join(dir, "garbage.pem");
  await writeFile(garbage, "not a key");
  await assert.rejects(
    signCatalogs([out], { key: garbage }),
    /Cannot read a private key/,
  );
});

test("publisher metadata is no longer reported as ignored", () => {
  assert.deepEqual(
    pendingFields({
      author: { name: "A" },
      homepage: "https://example.org",
      repository: "https://example.org",
      license: "MIT",
      publisherKey: "A".repeat(43) + "=",
      contributes: { commands: [], views: [] },
    }),
    [],
  );
});
