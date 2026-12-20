import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { join, sep } from "node:path";
import { unzipSync } from "fflate";

// Keep the standalone CLI and marketplace compatible with the host's limits.
export const limits = {
  plugins: 256,
  index: 2 * 1024 * 1024,
  files: 4096,
  manifest: 256 * 1024,
  asset: 32 * 1024 * 1024,
  package: 128 * 1024 * 1024,
};

export function validId(id) {
  return (
    typeof id === "string" &&
    id.length <= 160 &&
    id !== "index.json" &&
    id !== "revision.json" &&
    /^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+$/.test(id)
  );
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

export function readPackage(dir, names) {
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
    if (!/^(?:[\w-][\w.-]*\/)*[\w-][\w.-]*$/.test(name)) {
      throw Error(`Invalid package path: ${name}`);
    }
    const file = join(root, name);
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
