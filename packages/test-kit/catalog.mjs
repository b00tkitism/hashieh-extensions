// Releases as a plugin server would list them, and the built packages behind
// them. The host's own catalog reader checks every byte.
import { createHash } from "node:crypto";
import { readdir, readFile, stat } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";

export const server = "https://catalog.example.test";
export const root = server + "/plugins/";
export const renderer = "dist/renderer.js";
const manifestFile = "affine-plugin.json";

export const digest = (bytes) =>
  createHash("sha256").update(bytes).digest("hex");

function toBytes(file, contents) {
  if (typeof contents === "string") return Buffer.from(contents);
  if (contents instanceof Uint8Array) return Buffer.from(contents);
  throw new TypeError(`Expected text or bytes for ${file}`);
}

/**
 * A release as the fixture server lists and serves it. Built code reads the
 * shared modules of the host from the global named `shared`.
 */
export function publish({ manifest, create, createScoped, files = {} }, shared) {
  const scoped = manifest.capabilities?.includes("notes.scoped");
  if (createScoped && (!scoped || create))
    throw new Error("createScoped() requires notes.scoped and no create()");
  if (create && scoped)
    throw new Error("Use createScoped() for a notes.scoped release");
  const factory = createScoped ?? create;
  const served = {
    [manifestFile]: Buffer.from(JSON.stringify(manifest)),
  };
  for (const [file, contents] of Object.entries(files)) {
    if (file === manifestFile) {
      throw new Error(
        "The manifest of a release is its `manifest`, not a file",
      );
    }
    served[file] = toBytes(file, contents);
  }
  const isolated = manifest.tier === "isolated";
  if (isolated) {
    if (factory || !served["dist/program.json"] || Object.keys(served).length !== 2)
      throw new Error("An isolated release only accepts files['dist/program.json']");
  } else if (factory) {
    // Unique, so that the host's integrity check names this factory.
    served[renderer] = Buffer.from(`// Test fixture ${crypto.randomUUID()}`);
  } else if (!served[renderer]) {
    throw new Error("A release needs create() or files['dist/renderer.js']");
  }
  const entry = {
    id: manifest.id,
    ...(manifest.requiredFeatures && { requiredFeatures: manifest.requiredFeatures }),
    files: Object.fromEntries(
      Object.entries(served).map(([file, bytes]) => [file, digest(bytes)]),
    ),
  };
  return {
    id: manifest.id,
    entry,
    files: served,
    hash: entry.files[manifest.main],
    create: isolated ? undefined : factory ?? importer(served[renderer], shared),
  };
}

// Every load gets its own instance of the module, as after a restart.
const importer = (bytes, shared) => async () => {
  // Several hosts can be alive in one process, each with modules of its own.
  const code = String(bytes).replaceAll("globalThis.__AFFINE_EXT__", shared);
  const source = `${code}\n// ${crypto.randomUUID()}`;
  return import(
    "data:text/javascript;base64," + Buffer.from(source).toString("base64")
  );
};

async function walk(folder, found = []) {
  let entries;
  try {
    entries = await readdir(folder, { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT") return found;
    throw error;
  }
  for (const entry of entries) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) await walk(path, found);
    else if (entry.isFile()) found.push(path);
  }
  return found;
}

/** Every text in the manifest that could name a file of the package. */
function* mentioned(value) {
  if (typeof value === "string") yield value;
  else if (value && typeof value === "object") {
    for (const item of Object.values(value)) yield* mentioned(item);
  }
}

/**
 * A built plugin: its folder after `hashieh-plugin build`, or a packed one. Its
 * real code runs, with the shared modules of the host.
 */
export async function releaseFromDirectory(directory) {
  const base = resolve(directory);
  const manifest = JSON.parse(await readFile(join(base, manifestFile), "utf8"));
  const found = new Set(await walk(join(base, "dist")));
  for (const folder of ["assets", "locales"]) {
    for (const path of await walk(join(base, folder))) found.add(path);
  }
  for (const name of [...mentioned(manifest), "THIRD-PARTY.txt"]) {
    const path = resolve(base, name);
    const inside = relative(base, path);
    if (!inside || inside.startsWith("..") || isAbsolute(inside)) continue;
    const file = await stat(path).catch(() => undefined);
    if (file?.isFile()) found.add(path);
  }
  found.delete(join(base, manifestFile));
  const files = {};
  for (const path of [...found].sort()) {
    files[relative(base, path).split(sep).join("/")] = await readFile(path);
  }
  if (!files[manifest.main]) {
    throw new Error(`No ${manifest.main} in ${base}. Build the plugin first.`);
  }
  return { manifest, files };
}
