import { mkdir, readdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { compile, explain, packageCatalog, packagePlugin } from "./build.mjs";
import { findPackages, typesFile } from "./catalog.mjs";
import { develop } from "./dev.mjs";
import { doctor } from "./doctor.mjs";

const out = { type: "string" };
const sourcemap = { type: "boolean" };
const commands = {
  build: {
    options: { sourcemap },
    single: true,
    run: ([folder = "."], options) => compile(folder, options),
  },
  dev: {
    options: { out, with: { type: "string", multiple: true } },
    single: true,
    run: ([folder = "."], { with: extras = [], out }) =>
      develop({
        folder: resolve(folder),
        extras: extras.map((path) => resolve(path)),
        out: resolve(out ?? process.env.AFFINE_PLUGIN_OUTPUT ?? ".affine-dev"),
      }),
  },
  pack: {
    options: { out, sourcemap },
    single: true,
    async run([folder = "."], { out = "catalog", ...options }) {
      console.log(await packagePlugin(resolve(folder), resolve(out), options));
    },
  },
  catalog: {
    options: { out, sourcemap },
    async run(paths, { out = "catalog", ...options }) {
      const inputs = paths.length ? paths : ["."];
      await packageCatalog(inputs, resolve(out), options);
    },
  },
  all: {
    options: { out, sourcemap },
    none: true,
    async run(_, { out = "catalog", ...options }) {
      const root = resolve("plugins");
      const folders = (await readdir(root, { withFileTypes: true }))
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort()
        .map((name) => join(root, name));
      await packageCatalog(folders, resolve(out), { ...options, source: true });
    },
  },
  types: {
    options: { out },
    async run(paths, { out = "types" }) {
      if (!paths.length) {
        throw Error("Name a package, for example: affine-plugin types a.zip");
      }
      await writeTypes(paths, resolve(out));
    },
  },
};

async function writeTypes(paths, out) {
  const found = paths.flatMap(findPackages).flatMap(({ id, read }) => {
    const types = read().files.get(typesFile);
    return types ? [{ id, types }] : [];
  });
  if (!found.length) {
    throw Error(`No ${typesFile} in ${paths.join(", ")}`);
  }
  await mkdir(out, { recursive: true });
  for (const { id, types } of found) {
    const file = join(out, id + ".d.ts");
    await writeFile(file, types);
    console.log(file);
  }
}

export async function main([name = "build", ...args]) {
  // Doctor reads its own options, because scripts call it directly.
  if (name === "doctor") {
    doctor(args);
    return;
  }
  if (!Object.hasOwn(commands, name)) {
    throw Error(
      `Unknown command "${name}". Expected ${[...Object.keys(commands), "doctor"].join(", ")}. See affine-plugin --help`,
    );
  }
  const command = commands[name];
  const { positionals, values } = parseArgs({
    args,
    options: command.options,
    allowPositionals: true,
  });
  const most = command.none ? 0 : command.single ? 1 : Infinity;
  if (positionals.length > most) {
    throw Error(`Unexpected argument for ${name}: ${positionals[most]}`);
  }
  try {
    await command.run(positionals, values);
  } catch (error) {
    throw await explain(error);
  }
}
