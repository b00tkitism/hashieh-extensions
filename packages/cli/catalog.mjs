import { createHash, createPublicKey, verify } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  opendirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, sep } from "node:path";
import { unzipSync } from "fflate";
import semver from "semver";
import {checkIsolatedPackage} from "./isolated.mjs";
import {
  packagePath,
  referencedFiles,
  validId,
  validateManifest,
} from "./manifest.mjs";

export { validId };

// Keep the standalone CLI and marketplace compatible with the host's limits.
export const limits = {
  plugins: 256,
  index: 2 * 1024 * 1024,
  files: 4096,
  manifest: 256 * 1024,
  asset: 32 * 1024 * 1024,
  package: 128 * 1024 * 1024,
};

/** How many releases besides the current one a catalog entry can list. */
export const maxReleases = 5;

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");

/**
 * The bytes that a publisher signs. Keep this equal to `signedMessage` in the
 * host's signature.ts.
 */
export function signedMessage(id, version, files) {
  const sorted = Object.keys(files)
    .sort()
    .map((file) => [file, files[file]]);
  return Buffer.from(
    JSON.stringify(["affine-plugin-signature", 1, id, version, sorted]),
  );
}

/** Throw unless a signature, if there is one, matches the manifest's key. */
export function verifySignature({ id, version, publisherKey }, entry) {
  const { files, signature } = entry;
  if (signature === undefined) {
    return;
  }
  const x = Buffer.from(publisherKey ?? "", "base64").toString("base64url");
  if (
    !publisherKey ||
    typeof signature !== "string" ||
    !verify(
      null,
      signedMessage(id, version, files),
      createPublicKey({
        key: { kty: "OKP", crv: "Ed25519", x },
        format: "jwk",
      }),
      Buffer.from(signature, "base64"),
    )
  ) {
    throw Error(
      `Publisher signature of ${id} ${version} does not match its files. Sign the catalog again`,
    );
  }
}

export function releasesOf({ id, releases = [] }) {
  if (!Array.isArray(releases) || releases.length > maxReleases) {
    throw Error(`${id} lists more than ${maxReleases} other releases`);
  }
  return releases;
}

/** Where a catalog keeps the files of an earlier release, below its root. */
export const releaseFolder = (id, version) =>
  `releases/${id}/${version.replace(/[^\w.-]/g, "_")}/`;

function sameRequiredFeatures(manifest, release) {
  const expected = manifest.requiredFeatures;
  const listed = release.requiredFeatures;
  if (!expected) return listed === undefined;
  return Array.isArray(listed) && listed.length === expected.length &&
    expected.every((name) => listed.includes(name));
}

/** Read a release from `dir` and check it against what the catalog says. */
function readReleaseFiles(dir, id, release) {
  const { version, files } = release;
  if (!files || typeof files !== "object" || Array.isArray(files)) {
    throw Error(`Missing file digests: ${id}`);
  }
  const bytes = readPackage(dir, Object.keys(files));
  for (const [file, body] of bytes) {
    if (sha(body) !== files[file]) {
      throw Error(`Integrity mismatch: ${id}/${file}`);
    }
  }
  if (!bytes.has("affine-plugin.json")) {
    throw Error(`Missing manifest: ${id}`);
  }
  const manifest = JSON.parse(bytes.get("affine-plugin.json"));
  validateManifest(manifest);
  checkIsolatedPackage(manifest, bytes);
  if (
    manifest.id !== id ||
    manifest.version !== version ||
    !sameRequiredFeatures(manifest, release) ||
    !bytes.has(manifest.main) ||
    (release.sha256 !== undefined && release.sha256 !== files[manifest.main]) ||
    referencedFiles(manifest).some((name) => !bytes.has(name))
  ) {
    throw Error(`Manifest disagrees with catalog: ${id}`);
  }
  verifySignature(manifest, release);
  return { manifest, bytes };
}

/** One entry of `releases` in the catalog at `root`, checked. */
export function readRelease(root, id, release) {
  const { version, sdkVersion, path } = release ?? {};
  if (!semver.valid(version) || path !== releaseFolder(id, version)) {
    throw Error(`Invalid release of ${id}`);
  }
  const { manifest, bytes } = readReleaseFiles(join(root, path), id, release);
  if (manifest.sdkVersion !== sdkVersion) {
    throw Error(`Manifest disagrees with catalog: ${id} ${version}`);
  }
  return { entry: release, manifest, bytes };
}

/**
 * Keep earlier releases of a catalog that is replaced, so that clients which
 * cannot run the new ones, or which still hold the old index, find their files.
 * Changes `entries` and writes their releases below `stage`. An entry can bring
 * releases that are staged already.
 */
export function keepReleases({ out, stage, previous, entries, keep }) {
  for (const entry of entries) {
    const old = previous.find(({ id }) => id === entry.id);
    const { id, version } = entry;
    const current = JSON.parse(
      readBounded(join(stage, id, "affine-plugin.json"), limits.manifest),
    );
    // A rebuild of the same bytes is still signed.
    if (
      !entry.signature &&
      old?.signature &&
      JSON.stringify(signedMessage(id, version, entry.files)) ===
        JSON.stringify(signedMessage(id, old.version, old.files))
    ) {
      entry.signature = old.signature;
    }
    const cap = keep ?? (entry.releases || old?.releases ? maxReleases : 0);
    const revoked = new Set(entry.revoked ?? old?.revoked ?? []);
    const candidates = releasesOf(entry).map((release) => ({
      release,
      dir: join(stage, release.path),
    }));
    if (old) {
      candidates.push({ release: old, dir: join(out, id) });
      for (const release of releasesOf(old)) {
        candidates.push({ release, dir: join(out, release.path) });
      }
    }
    const found = new Map();
    for (const { release, dir } of candidates) {
      const other = release.version;
      if (
        !semver.valid(other) ||
        other === version ||
        found.has(other) ||
        Object.values(release.files ?? {}).some((hash) => revoked.has(hash))
      ) {
        continue;
      }
      // Publishing an older version again takes the newer one back.
      if (semver.gt(other, version)) {
        console.warn(
          `Warning: not keeping ${id} ${other}, which is newer than ${version}`,
        );
        continue;
      }
      found.set(other, { release, dir });
    }
    const kept = [];
    const newestFirst = [...found.keys()].sort(semver.rcompare);
    for (const other of newestFirst.slice(0, cap)) {
      const { release, dir } = found.get(other);
      const path = releaseFolder(id, other);
      let read;
      try {
        read = readReleaseFiles(dir, id, release);
      } catch (error) {
        console.warn(`Warning: not keeping ${id} ${other}: ${error.message}`);
        continue;
      }
      if (dir !== join(stage, path)) {
        for (const [name, body] of read.bytes) {
          const file = join(stage, path, name);
          mkdirSync(dirname(file), { recursive: true });
          writeFileSync(file, body);
        }
      }
      const { sdkVersion, engines, platforms, requiredFeatures } = read.manifest;
      const { sha256, files, signature } = release;
      kept.push({
        version: other,
        sdkVersion,
        engines,
        platforms,
        requiredFeatures,
        sha256,
        files,
        signature,
        path,
      });
    }
    delete entry.releases;
    if (current.requiredFeatures) entry.requiredFeatures = current.requiredFeatures;
    else delete entry.requiredFeatures;
    if (kept.length) {
      // Hosts choose a release by these.
      const { sdkVersion, engines, platforms } = current;
      Object.assign(entry, { sdkVersion, engines, platforms, releases: kept });
    } else if (old?.releases?.length) {
      console.warn(`Warning: ${id} keeps no earlier releases`);
    }
  }
}

/** Optional types of a plugin's exports, for the authors of other plugins. */
export const typesFile = "exports.d.ts";

/**
 * Find a reference to another file in TypeScript declarations. Skips comments,
 * which can show how to import the types, and text that is itself a type.
 */
export function localReference(source) {
  const token =
    /(\/\/[^\n\r]*|\/\*[^]*?(?:\*\/|$))|"((?:\\[^]|[^"\\\n\r])*)"|'((?:\\[^]|[^'\\\n\r])*)'|`(?:\\[^]|[^`\\])*`/g;
  let started = false;
  let before = "";
  let end = 0;
  for (const match of source.matchAll(token)) {
    const [text, comment, double, single] = match;
    before = (before + source.slice(end, match.index)).trimEnd().slice(-20);
    started ||= before !== "";
    end = match.index + text.length;
    if (comment) {
      // TypeScript reads these only above the first statement.
      const [, path] =
        /^\/\/\/\s*<reference\s[^>]*?\bpath\s*=\s*["']([^"']*)/.exec(text) ??
        [];
      if (path && !started) {
        return path;
      }
      before += " ";
      continue;
    }
    const path = double ?? single;
    if (
      path !== undefined &&
      /^(?:\.{0,2}\/|\.{1,2}$)/.test(path) &&
      /(?:^|[^.\w$])(?:from|import|module|(?:import|require)\s*\()\s*$/.test(
        before,
      )
    ) {
      return path;
    }
    before = '""';
    started = true;
  }
  return undefined;
}

export function encodeCatalog(entries, pretty = false) {
  if (entries.length > limits.plugins) {
    throw Error("Too many plugins");
  }
  const json = pretty
    ? JSON.stringify(entries, null, 2) + "\n"
    : JSON.stringify(entries);
  if (Buffer.byteLength(json) > limits.index) {
    throw Error("Plugin catalog too large");
  }
  return json;
}

export function readBounded(file, limit) {
  const info = lstatSync(file);
  if (!info.isFile()) {
    throw Error(`Expected a regular file: ${file}`);
  }
  if (info.size > limit) {
    throw Error(`Plugin resource too large: ${file}`);
  }
  const bytes = readFileSync(file);
  if (bytes.length !== info.size) {
    throw Error(`Plugin file changed while reading: ${file}`);
  }
  return bytes;
}

/** Every file in these folders, added to `names` and sorted. */
export function collectFiles(dir, folders, names = new Set()) {
  let directories = 0;
  function collect(folder) {
    if (++directories > limits.files) {
      throw Error("Too many plugin directories");
    }
    const entries = opendirSync(join(dir, folder));
    try {
      for (let entry; (entry = entries.readSync()); ) {
        const name = folder ? `${folder}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
          collect(name);
        } else if (entry.isFile()) {
          names.add(name);
          if (names.size > limits.files) {
            throw Error("Too many files in plugin");
          }
        } else {
          throw Error(`Unsupported package file: ${name}`);
        }
      }
    } finally {
      entries.closeSync();
    }
  }
  for (const folder of folders) {
    collect(folder);
  }
  return [...names].sort();
}

export function readPackage(dir, names, generated = dir) {
  if (names.length > limits.files) {
    throw Error("Too many files in plugin");
  }
  if (!lstatSync(dir).isDirectory()) {
    throw Error(`Expected a plugin directory: ${dir}`);
  }
  const root = realpathSync(dir);
  const files = new Map();
  let remaining = limits.package;
  for (const name of names) {
    if (!packagePath.test(name)) {
      throw Error(`Invalid package path: ${name}`);
    }
    const file = join(name.startsWith("dist/") ? generated : dir, name);
    if (!realpathSync(file).startsWith(root + sep)) {
      throw Error(`File outside plugin directory: ${name}`);
    }
    const max = name === "affine-plugin.json" ? limits.manifest : limits.asset;
    const bytes = readBounded(file, Math.min(remaining, max));
    remaining -= bytes.length;
    files.set(name, bytes);
  }
  return files;
}

// Publication and marketplace startup must agree on the exact bytes that
// clients will receive, including packages copied from another catalog.
export function readIndexedPackage(root, entry) {
  const { id, files, version, zipSha256 } = entry;
  if (!validId(id)) {
    throw Error(`Invalid plugin: ${id}`);
  }
  if (!files || typeof files !== "object" || Array.isArray(files)) {
    throw Error(`Missing file digests: ${id}`);
  }
  const bytes = readPackage(join(root, id), Object.keys(files));
  for (const [file, body] of bytes) {
    if (sha(body) !== files[file]) {
      throw Error(`Integrity mismatch: ${id}/${file}`);
    }
  }
  if (!bytes.has("affine-plugin.json")) {
    throw Error(`Missing manifest: ${id}`);
  }
  const manifest = JSON.parse(bytes.get("affine-plugin.json"));
  validateManifest(manifest);
  checkIsolatedPackage(manifest, bytes);
  if (
    manifest.id !== id ||
    manifest.version !== version ||
    !sameRequiredFeatures(manifest, entry) ||
    !bytes.has(manifest.main) ||
    entry.sha256 !== files[manifest.main] ||
    referencedFiles(manifest).some((name) => !bytes.has(name))
  ) {
    throw Error(`Manifest disagrees with catalog: ${id}`);
  }
  const zip = readBounded(join(root, id + ".zip"), limits.package);
  if (sha(zip) !== zipSha256) {
    throw Error(`ZIP integrity mismatch: ${id}`);
  }
  verifyArchive(id, zip, bytes);
  verifySignature(manifest, entry);
  const releases = releasesOf(entry).map((release) =>
    readRelease(root, id, release),
  );
  return { entry, manifest, bytes, zip, releases };
}

// The marketplace offers a ZIP download of the files served to every client.
// Check each entry's size against the verified package before decompression.
export function verifyArchive(id, zip, files) {
  const seen = new Set();
  const mismatch = `ZIP contents disagree with catalog: ${id}`;
  const archive = unzipSync(zip, {
    filter({ name, originalSize }) {
      if (seen.has(name) || seen.size >= limits.files) {
        throw Error(mismatch);
      }
      seen.add(name);
      if (name.endsWith("/")) {
        return false;
      }
      if (files.get(name)?.length !== originalSize) {
        throw Error(`${mismatch}/${name}`);
      }
      return true;
    },
  });
  for (const [name, bytes] of files) {
    if (!Object.hasOwn(archive, name) || !bytes.equals(archive[name])) {
      throw Error(`${mismatch}/${name}`);
    }
  }
}

function checkPackage(files, from) {
  const text = files.get("affine-plugin.json");
  if (!text) {
    throw Error(`Missing affine-plugin.json in ${from}`);
  }
  const manifest = JSON.parse(text);
  validateManifest(manifest);
  checkIsolatedPackage(manifest, files);
  for (const name of [manifest.main, ...referencedFiles(manifest)]) {
    if (!files.has(name)) {
      throw Error(`Missing ${name} in ${from}`);
    }
  }
  return { manifest, files };
}

// Anyone can have made this ZIP. Check the names and declared sizes before
// decompressing anything.
function readZip(file) {
  const zip = readBounded(file, limits.package);
  const seen = new Set();
  let remaining = limits.package;
  let archive;
  try {
    archive = unzipSync(zip, {
      filter({ name, originalSize }) {
        if (seen.has(name) || seen.size >= limits.files) {
          throw Error("Repeated or too many files");
        }
        seen.add(name);
        if (name.endsWith("/")) {
          return false;
        }
        if (!packagePath.test(name)) {
          throw Error(`Invalid package path: ${name}`);
        }
        const max =
          name === "affine-plugin.json" ? limits.manifest : limits.asset;
        remaining -= originalSize;
        if (originalSize > max || remaining < 0) {
          throw Error(`Plugin resource too large: ${name}`);
        }
        return true;
      },
    });
  } catch (error) {
    throw Error(`Cannot read ${file}: ${error.message}`, { cause: error });
  }
  const files = new Map(
    Object.keys(archive)
      .sort()
      .map((name) => [name, Buffer.from(archive[name])]),
  );
  return { ...checkPackage(files, file), zip };
}

export const isSource = (path) =>
  existsSync(join(path, "affine-plugin.json")) &&
  (["renderer.ts", "renderer.tsx", "program.json"].some((name) =>
    existsSync(join(path, name)),
  ) ||
    (!existsSync(join(path, "dist/renderer.js")) && !existsSync(join(path, "dist/program.json"))));

/**
 * Find packages that are already built: a ZIP, an unpacked package, or every
 * package in a catalog, given as its folder or its index.json. `read` checks
 * one package and returns its manifest, its files and any existing ZIP.
 */
export function findPackages(path) {
  const info = statSync(path, { throwIfNoEntry: false });
  if (!info) {
    throw Error(`No such file or folder: ${path}`);
  }
  if (info.isFile() && basename(path) !== "index.json") {
    const found = readZip(path);
    return [{ id: found.manifest.id, read: () => found }];
  }
  if (info.isDirectory() && existsSync(join(path, "affine-plugin.json"))) {
    if (isSource(path)) {
      throw Error(`${path} contains a plugin's source, not a built package`);
    }
    const files = readPackage(path, collectFiles(path, [""]));
    const found = checkPackage(files, path);
    return [{ id: found.manifest.id, read: () => found }];
  }
  const root = info.isDirectory() ? path : dirname(path);
  const index = join(root, "index.json");
  if (!existsSync(index)) {
    throw Error(`No plugin or catalog in ${path}`);
  }
  const entries = JSON.parse(readBounded(index, limits.index));
  if (!Array.isArray(entries) || entries.length > limits.plugins) {
    throw Error(`Expected a plugin catalog: ${index}`);
  }
  return entries
    .filter((entry) => entry?.enabled !== false)
    .map((entry) => ({
      id: entry?.id,
      read() {
        const { manifest, bytes, zip } = readIndexedPackage(root, entry);
        return { manifest, files: bytes, zip, signature: entry.signature };
      },
    }));
}
