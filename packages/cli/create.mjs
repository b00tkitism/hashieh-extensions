#!/usr/bin/env node
import { mkdir, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { run } from "./run.mjs";

const usage = `Usage: create-affine-plugin <org.example.name> [folder]

Create a plugin with a sample command. The folder defaults to the ID and must
not exist yet.`;

await run("create-affine-plugin", usage, async () => {
  const { validId } = await import("./manifest.mjs");
  return ([id, folder = id, ...rest]) => {
    if (!validId(id) || rest.length || folder.startsWith("-")) {
      throw Error(`Expected a plugin ID such as org.example.name\n\n${usage}`);
    }
    return create(id, folder);
  };
});

async function create(id, folder) {
  const dir = resolve(folder);
  await mkdir(dir);
  const write = (file, value) =>
    writeFile(
      join(dir, file),
      typeof value === "string" ? value : JSON.stringify(value, null, 2) + "\n",
      { flag: "wx" },
    );
  await write("package.json", {
    name: id,
    version: "1.0.0",
    private: true,
    type: "module",
    scripts: {
      build: "affine-plugin build",
      dev: "affine-plugin dev",
      doctor: "affine-plugin doctor",
      typecheck: "tsc && tsc -p tsconfig.test.json",
      test: "affine-plugin build && node --test",
      pack: "affine-plugin pack",
      release: "affine-plugin catalog --out release",
    },
    devDependencies: {
      "@affine-ext/api": "1.0.0",
      "@affine-ext/test-kit": "1.0.0",
      "@types/node": "^22.18.0",
      "create-affine-plugin": "1.0.0",
      "happy-dom": "^21.0.0",
      typescript: "^5.9.3",
    },
  });
  await write(
    ".gitignore",
    [
      "node_modules/",
      "dist/",
      "catalog/",
      "release/",
      ".affine-dev/",
      ".dist-lock/",
      ".build-lock/",
      "",
    ].join("\n"),
  );
  await write("tsconfig.json", {
    compilerOptions: {
      target: "ES2023",
      module: "ESNext",
      moduleResolution: "bundler",
      strict: true,
      noEmit: true,
      jsx: "react-jsx",
      // The plugin runs in the app, not in Node.
      types: [],
    },
    include: ["*.ts", "*.tsx"],
    exclude: ["*.test.ts"],
  });
  await write("tsconfig.test.json", {
    extends: "./tsconfig.json",
    compilerOptions: { types: ["node"] },
    include: ["*.test.ts"],
    exclude: [],
  });
  await write("affine-plugin.json", {
    $schema: "./node_modules/@affine-ext/api/affine-plugin.schema.json",
    id,
    name: id,
    version: "1.0.0",
    sdkVersion: "1.0.0",
    tier: "stable",
    platforms: ["web", "desktop", "mobile"],
    main: "dist/renderer.js",
    activation: ["onCommand:" + id + ".hello"],
    contributes: {
      commands: [
        {
          id: id + ".hello",
          title: "Hello from " + id,
          editor: { surfaces: ["slash", "more", "mobile"], aliases: ["hello"] },
        },
      ],
    },
  });
  await write(
    "renderer.ts",
    `import type { PluginContext } from "@affine-ext/api";

export function activate(ctx: PluginContext) {
  ctx.commands.register("${id}.hello", () => {
    const selection = ctx.selection.getAll();
    const text = selection.map((item) => item.selected).join("\\n");
    if (!text) {
      ctx.ui.notify("Hello from ${id}");
      return;
    }
    ctx.ui.openPanel("Selected text", (body, panel) => {
      const preview = ctx.ui.controls.textarea("Selection", text);
      preview.readOnly = true;
      const copy = ctx.ui.controls.button("Copy", {
        kind: "primary",
        async onClick() {
          try {
            await ctx.clipboard.writeText(text);
            panel.close();
          } catch {
            if (!panel.signal.aborted) {
              preview.select();
              ctx.ui.notify("Use the system Copy action");
            }
          }
        },
      });
      body.append(preview, copy);
      return { dispose: () => body.replaceChildren() };
    });
  });
}
`,
  );
  await write(
    "renderer.test.ts",
    `// Runs the built plugin against the real extension host, without the app.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createWorkspace, releaseFromDirectory } from "@affine-ext/test-kit";

test("Hello shows the selected text", async (t) => {
  const lab = await createWorkspace({
    dom: true,
    paragraphs: { first: "Copy me" },
  });
  t.after(() => lab.dispose());
  const editor = await lab.editor("A");
  await editor.install(await releaseFromDirectory(import.meta.dirname));
  editor.select({ id: "first", offset: 0, length: 4 });
  await editor.runCommand("${id}.hello", "more");
  const [panel] = editor.ui.panels();
  assert.equal(panel.title, "Selected text");
  assert.equal(panel.element.querySelector("textarea")?.value, "Copy");
});
`,
  );
  console.log(`Created ${dir}`);
}
