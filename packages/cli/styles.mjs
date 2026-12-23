import { build } from "esbuild";
import { createHash } from "node:crypto";
import { cp, readFile, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

export const usesModules = (files) =>
  files.some((file) => file.endsWith(".module.css"));

/**
 * The page is shared with other plugins, and esbuild names the classes and
 * animations of a CSS module after its file. Load each module under a file
 * name that contains a hash of the plugin ID.
 */
export function scopeModules(id) {
  const hash = createHash("sha256").update(id).digest("hex").slice(0, 10);
  const prefix = `p${hash}-`;
  const nested = Symbol("nested");
  return {
    name: "affine-css-modules",
    setup(builder) {
      // A package can export a module under any name, so resolve everything.
      builder.onResolve({ filter: /.*/ }, async ({ path, ...options }) => {
        if (options.kind === "entry-point" || options.pluginData === nested) {
          return;
        }
        const found = await builder.resolve(path, {
          ...options,
          pluginData: nested,
        });
        if (
          found.errors.length ||
          found.external ||
          found.namespace !== "file" ||
          !usesModules([found.path])
        ) {
          return;
        }
        return {
          path: join(dirname(found.path), prefix + basename(found.path)),
          pluginData: { file: found.path },
          sideEffects: found.sideEffects,
        };
      });
      builder.onLoad(
        { filter: /\.module\.css$/ },
        async ({ pluginData: { file } }) => ({
          contents: await readFile(file),
          loader: "local-css",
          resolveDir: dirname(file),
        }),
      );
    },
  };
}

/**
 * The app applies only dist/style.css. Put the CSS that the renderer imports
 * first, so that the plugin's own style.css can override it.
 */
export async function writeStyles(dir, dist, opts, imported, own) {
  if (!imported) {
    if (own) {
      await cp(join(dir, "style.css"), join(dist, "style.css"));
    }
    return;
  }
  let css = imported;
  if (own) {
    // Joining the text would disable an @import in the second part.
    const parts = { imported, own: await readFile(join(dir, "style.css")) };
    const { outputFiles } = await build({
      ...opts,
      write: false,
      sourcemap: false,
      stdin: { contents: '@import "imported"; @import "own";', loader: "css" },
      plugins: [
        {
          name: "join-styles",
          setup(builder) {
            builder.onResolve({ filter: /.*/ }, ({ path, kind, importer }) =>
              importer === "<stdin>"
                ? { path, namespace: "styles" }
                : kind === "import-rule" || kind === "url-token"
                  ? { path, external: true }
                  : undefined,
            );
            builder.onLoad(
              { filter: /.*/, namespace: "styles" },
              ({ path }) => ({ contents: parts[path], loader: "css" }),
            );
          },
        },
      ],
    });
    css = outputFiles[0].contents;
  }
  await writeFile(join(dist, "style.css"), css);
}
