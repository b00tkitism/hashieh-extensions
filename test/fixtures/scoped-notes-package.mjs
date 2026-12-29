import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

export async function scopedPackage(
  builder = createRequire(
    new URL("../../packages/cli/package.json", import.meta.url),
  )("esbuild"),
  cross = false,
) {
  const bytes = await readFile(
    new URL(
      cross
        ? "./cross-workspace-notes-manifest.json"
        : "./scoped-notes-manifest.json",
      import.meta.url,
    ),
    "utf8",
  );
  const manifest = JSON.parse(bytes);
  const { outputFiles } = await builder.build({
    entryPoints: [fileURLToPath(new URL("./scoped-notes.ts", import.meta.url))],
    write: false,
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    legalComments: "none",
  });
  return {
    manifest,
    files: {
      "affine-plugin.json": bytes,
      [manifest.main]: outputFiles[0].text,
    },
  };
}
