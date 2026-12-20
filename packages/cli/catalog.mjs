import { createHash } from "node:crypto";
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { join, sep } from "node:path";
import { unzipSync } from "fflate";
import { packagePath, validId, validateManifest } from "./manifest.mjs";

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
  const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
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
  const settings = manifest.contributes?.settings?.$ref;
  if (
    manifest.id !== id ||
    manifest.version !== version ||
    !bytes.has(manifest.main) ||
    entry.sha256 !== files[manifest.main] ||
    (manifest.node && !bytes.has(manifest.node)) ||
    (settings && !bytes.has(settings.replace(/^\.\//, "")))
  ) {
    throw Error(`Manifest disagrees with catalog: ${id}`);
  }
  const zip = readBounded(join(root, id + ".zip"), limits.package);
  if (sha(zip) !== zipSha256) {
    throw Error(`ZIP integrity mismatch: ${id}`);
  }
  verifyArchive(id, zip, bytes);
  return { entry, manifest, bytes, zip };
}

// Desktop receives the ZIP, while web and Android load individual files.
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
