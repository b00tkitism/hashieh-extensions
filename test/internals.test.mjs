import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { compile } from "../packages/cli/build.mjs";

const manifest = {
  id: "org.example.internals",
  name: "Internals fixture",
  version: "1.0.0",
  sdkVersion: "1.0.0",
  tier: "internals",
  engines: { affine: "~0.27.5" },
  main: "dist/renderer.js",
  platforms: ["web"],
};
const renderer = `
import type { ConfigureHost, InternalsContext } from "@affine-ext/internals";
import { PluginError, type PluginErrorCode } from "@affine-ext/api";
import { LifeCycleWatcher } from "@blocksuite/affine/std";

class Watcher extends LifeCycleWatcher {
  static override key = "org.example.internals";
}
export function configure(host: ConfigureHost) {
  host.editor.registerView(["page"], () => [Watcher]);
}
export function activate(context: InternalsContext) {
  const { Text } = context.modules["@blocksuite/affine/store"];
  context.log.info(new Text("Hello").length, context.env.supports("errors"));
  // @ts-expect-error Upstream types reach the author instead of any.
  new Text("Hello").missing;
  // @ts-expect-error Schemas are registered during configure only.
  context.editor.registerSchema;
  return {
    code(error: unknown): PluginErrorCode | string {
      return error instanceof PluginError ? error.code : "unknown";
    },
  };
}
`;

// Nothing in this repository uses the internals tier. Compile a plugin outside
// it, from the packed files an author installs.
test(
  "an independent internals plugin compiles and builds from packed packages",
  { timeout: 180000 },
  async (t) => {
    const root = await mkdtemp(join(tmpdir(), "affine-internals-"));
    t.after(() => rm(root, { recursive: true, force: true }));
    const modules = join(root, "node_modules");
    const run = (cwd, command, args) => {
      try {
        return execFileSync(command, args, { cwd, encoding: "utf8" });
      } catch (error) {
        throw new Error(`${command} failed\n${error.stdout}\n${error.stderr}`);
      }
    };
    await mkdir(join(modules, "@affine-ext"), { recursive: true });
    for (const name of ["api", "internals"]) {
      const [{ filename }] = JSON.parse(
        run(resolve("packages", name), "npm", [
          "pack",
          "--offline",
          "--ignore-scripts",
          "--json",
          "--pack-destination",
          root,
        ]),
      );
      run(root, "tar", ["-xzf", filename]);
      run(root, "mv", ["package", join(modules, "@affine-ext", name)]);
    }
    // Third-party packages come from the lockfile, without a network install.
    for (const name of await readdir("node_modules")) {
      if (!name.startsWith(".") && name !== "@affine-ext") {
        await symlink(resolve("node_modules", name), join(modules, name));
      }
    }
    const nested = resolve("packages/internals/node_modules");
    for (const name of await readdir(nested).catch(() => [])) {
      await mkdir(join(modules, "@affine-ext/internals/node_modules"), {
        recursive: true,
      });
      await symlink(
        join(nested, name),
        join(modules, "@affine-ext/internals/node_modules", name),
      );
    }
    const plugin = join(root, "plugin");
    await mkdir(plugin);
    await writeFile(
      join(plugin, "affine-plugin.json"),
      JSON.stringify(manifest),
    );
    await writeFile(join(plugin, "renderer.ts"), renderer);
    await writeFile(
      join(plugin, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          target: "ES2022",
          module: "ESNext",
          moduleResolution: "bundler",
          lib: ["ESNext", "DOM", "DOM.Iterable"],
          types: [],
          strict: true,
          skipLibCheck: true,
          noEmit: true,
        },
        include: ["renderer.ts"],
      }),
    );
    run(plugin, process.execPath, [resolve("node_modules/typescript/bin/tsc")]);
    await compile(plugin);
    const built = await readFile(join(plugin, "dist/renderer.js"), "utf8");
    assert(built.includes('modules["@blocksuite/affine/std"]'));
    assert(!built.includes("react"), "Only mounts need React");
  },
);
