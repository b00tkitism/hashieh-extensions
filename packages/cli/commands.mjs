import { mkdir, readdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { compile, explain, packageCatalog, packagePlugin } from "./build.mjs";
import { findPackages, maxReleases, typesFile } from "./catalog.mjs";
import { develop } from "./dev.mjs";
import { doctor } from "./doctor.mjs";
import { serve } from "./serve.mjs";
import { generateKey, signCatalogs } from "./sign.mjs";

const out = { type: "string" };
const sourcemap = { type: "boolean" };
const keep = { type: "string" };

function releaseCount(value) {
  if (value === undefined) {
    return undefined;
  }
  const count = Number(value);
  if (!/^\d+$/.test(value) || count > maxReleases) {
    throw Error(`--keep takes a number from 0 to ${maxReleases}`);
  }
  return count;
}
/** Watch and rebuild, and with `--serve` also send the result to AFFiNE. */
async function dev(
  [folder = "."],
  { with: extras = [], out, serve: serving, port, host },
  signal,
) {
  if (!serving && (port !== undefined || host !== undefined)) {
    throw Error("--port and --host belong to --serve");
  }
  if (port !== undefined && !(/^\d+$/.test(port) && Number(port) <= 65535)) {
    throw Error("--port takes a number from 0 to 65535");
  }
  const options = {
    signal,
    folder: resolve(folder),
    extras: extras.map((path) => resolve(path)),
    out: resolve(out ?? process.env.HASHIEH_PLUGIN_OUTPUT ?? ".hashieh-dev"),
  };
  if (!serving) {
    return develop(options);
  }
  // Before the first build, so that a port in use ends the command at once.
  const server = await serve({
    out: options.out,
    port: port === undefined ? undefined : Number(port),
    host,
  });
  signal.addEventListener("abort", server.close);
  try {
    await develop({ ...options, published: server.update });
  } catch (error) {
    server.close();
    throw error;
  }
  if (!signal.aborted) {
    console.log(
      `Developer mode address: ${server.url}\nIn AFFiNE, open Settings, Plugins, Add plugin, Developer mode and paste it.`,
    );
  }
}

const commands = {
  build: {
    options: { sourcemap },
    single: true,
    run: ([folder = "."], options, signal) =>
      compile(folder, { ...options, signal }),
  },
  dev: {
    options: {
      out,
      with: { type: "string", multiple: true },
      serve: { type: "boolean" },
      port: { type: "string" },
      host: { type: "string" },
    },
    single: true,
    endless: true,
    run: dev,
  },
  pack: {
    options: { out, sourcemap },
    single: true,
    async run([folder = "."], { out = "catalog", ...options }, signal) {
      console.log(
        await packagePlugin(resolve(folder), resolve(out), {
          ...options,
          signal,
        }),
      );
    },
  },
  catalog: {
    options: { out, sourcemap, keep },
    async run(paths, { out = "catalog", keep, ...options }, signal) {
      const inputs = paths.length ? paths : ["."];
      await packageCatalog(inputs, resolve(out), {
        ...options,
        keep: releaseCount(keep),
        signal,
      });
    },
  },
  all: {
    options: {
      out,
      sourcemap,
      keep,
      "allow-same-version": { type: "boolean" },
    },
    none: true,
    async run(
      _,
      {
        out = "catalog",
        "allow-same-version": sameVersion = false,
        keep,
        ...options
      },
      signal,
    ) {
      const root = resolve("plugins");
      const folders = (await readdir(root, { withFileTypes: true }))
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort()
        .map((name) => join(root, name));
      await packageCatalog(folders, resolve(out), {
        ...options,
        signal,
        source: true,
        sameVersion,
        keep: releaseCount(keep),
      });
    },
  },
  sign: {
    options: { key: { type: "string" } },
    run(paths, { key }, signal) {
      if (!key) {
        throw Error("Pass the private key with --key <file>");
      }
      return signCatalogs(paths.length ? paths : ["catalog"], { key, signal });
    },
  },
  keygen: {
    options: {},
    single: true,
    run([file]) {
      if (!file) {
        throw Error("Name the new key file, for example: publisher.pem");
      }
      return generateKey(resolve(file));
    },
  },
  types: {
    options: { out },
    async run(paths, { out = "types" }) {
      if (!paths.length) {
        throw Error("Name a package, for example: hashieh-plugin types a.zip");
      }
      await writeTypes(paths, resolve(out));
    },
  },
};

/** Packages built under the kit's first name import their types from it. */
const currentNames = (types) =>
  new TextDecoder().decode(types).replaceAll("@affine-ext/", "@hashieh-ext/");

async function writeTypes(paths, out) {
  const found = paths.flatMap(findPackages).flatMap(({ id, read }) => {
    const types = read().files.get(typesFile);
    return types ? [{ id, types: currentNames(types) }] : [];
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

function endWith(name) {
  process.removeAllListeners(name);
  process.kill(process.pid, name);
}

/**
 * Let a command remove its locks when it is asked to end. Then end with the
 * same signal, so that a script does not go on with the next command.
 */
async function interruptible(command, work) {
  const stop = new AbortController();
  let received;
  let since;
  // A terminal sends SIGHUP when it is closed.
  for (const name of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    process.on(name, () => {
      if (!received) {
        received = name;
        since = Date.now();
        stop.abort();
      } else if (Date.now() - since > 1000) {
        // Not npm, which repeats the signal at once. The user insists.
        endWith(name);
      }
    });
  }
  try {
    await work(stop.signal);
  } catch (error) {
    if (!received) {
      throw error;
    }
  }
  if (received && !command.endless) {
    endWith(received);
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
      `Unknown command "${name}". Expected ${[...Object.keys(commands), "doctor"].join(", ")}. See hashieh-plugin --help`,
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
    await interruptible(command, (signal) =>
      command.run(positionals, values, signal),
    );
  } catch (error) {
    throw await explain(error);
  }
}
