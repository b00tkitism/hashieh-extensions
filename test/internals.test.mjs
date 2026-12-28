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
  contributes: { inlineAttributes: ["internalsMention"] },
};
const renderer = `
import type { ConfigureHost, InternalsContext } from "@hashieh-ext/internals";
import { PluginError, type PluginErrorCode } from "@hashieh-ext/api";
import { Service } from "@toeverything/infra";
import { LifeCycleWatcher } from "@blocksuite/affine/std";
import { BaseTool } from "@blocksuite/affine/std/gfx";

class PerPage extends Service {}
class Needs extends Service {
  constructor(readonly page: PerPage) {
    super();
  }
}
class Watcher extends LifeCycleWatcher {
  static override key = "org.example.internals";
}
class Stamp extends BaseTool {
  static override toolName = "org.example.stamp";
}
export function configure(host: ConfigureHost) {
  host.registerInline({ name: "internalsMention", mark: "mark" });
  host.editor.registerView(["page"], () => [Watcher]);
  host.editor.registerView(["edgeless"], () => [Stamp]);
  const { WorkspaceScope, DocScope } = host.framework.scopes;
  const { TagService } = host.services;
  class Tags extends TagService {}
  host.framework.configure((draft) => {
    draft.scope(WorkspaceScope).override(TagService, Tags, []);
    draft.scope(WorkspaceScope).scope(DocScope).service(PerPage);
    // @ts-expect-error A service is not a scope.
    draft.scope(TagService);
  });
}
export function activate(context: InternalsContext) {
  const { Text } = context.modules["@blocksuite/affine/store"];
  const { TagService } = context.services;
  const tags = context.framework.get(TagService).tagList.tags$.value;
  tags.map((tag): string => tag.value$.value);
  // Also the type of a service whose constructor takes others.
  const page: PerPage = context.framework.get(Needs).page;
  // @ts-expect-error A service is typed by its class.
  context.framework.get(TagService).folderTree;
  // @ts-expect-error Blocks are registered during configure only.
  context.registerBlock;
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
    await mkdir(join(modules, "@hashieh-ext"), { recursive: true });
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
      run(root, "mv", ["package", join(modules, "@hashieh-ext", name)]);
    }
    // Third-party packages come from the lockfile, without a network install.
    for (const name of await readdir("node_modules")) {
      if (!name.startsWith(".") && name !== "@hashieh-ext") {
        await symlink(resolve("node_modules", name), join(modules, name));
      }
    }
    const nested = resolve("packages/internals/node_modules");
    for (const name of await readdir(nested).catch(() => [])) {
      await mkdir(join(modules, "@hashieh-ext/internals/node_modules"), {
        recursive: true,
      });
      await symlink(
        join(nested, name),
        join(modules, "@hashieh-ext/internals/node_modules", name),
      );
    }
    const plugin = join(root, "plugin");
    await mkdir(plugin);
    await writeFile(
      join(plugin, "affine-plugin.json"),
      JSON.stringify(manifest),
    );
    await writeFile(join(plugin, "renderer.ts"), renderer);
    const guide = await readFile("docs/shared-modules.md", "utf8");
    const examples = [...guide.matchAll(/```ts\n([\s\S]*?)```/g)];
    assert.equal(examples.length, 3);
    for (const [index, [, code]] of examples.entries()) {
      await writeFile(join(plugin, `example-${index}.ts`), code);
    }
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
        include: ["*.ts"],
      }),
    );
    run(plugin, process.execPath, [resolve("node_modules/typescript/bin/tsc")]);
    await compile(plugin);
    const built = await readFile(join(plugin, "dist/renderer.js"), "utf8");
    assert(built.includes('modules["@blocksuite/affine/std"]'));
    assert(built.includes('modules["@blocksuite/affine/std/gfx"]'));
    assert(!built.includes("react"), "Only mounts need React");
  },
);
