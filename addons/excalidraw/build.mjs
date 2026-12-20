import { build } from "esbuild";
import { zlibSync } from "fflate";
import { readFileSync } from "node:fs";
import {
  cp,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { packagePlugin } from "../../packages/cli/build.mjs";
import { editorAssets } from "./assets.ts";

const source = import.meta.dirname;
const fonts = {
  name: "offline-excalidraw-fonts",
  setup(builder) {
    // Excalidraw's production JS stores dynamic FontFace URLs as strings.
    // Embed them just as esbuild does for CSS. Use native fallback glyphs
    // for CJK and the optional server-side Liberation font.
    builder.onLoad(
      { filter: /\/@excalidraw\/excalidraw\/dist\/prod\/chunk-.*\.js$/ },
      async ({ path }) => {
        const js = await readFile(path, "utf8");
        const contents = js.replace(
          /"(\.\/fonts\/([\w-]+)\/[\w.-]+\.woff2)"/g,
          (_, file, family) => {
            if (family === "Xiaolai" || family === "Liberation") {
              return '"local:"';
            }
            const bytes = readFileSync(join(dirname(path), file));
            return `"data:font/woff2;base64,${bytes.toString("base64")}"`;
          },
        );
        return { contents };
      },
    );
  },
};

async function notices(inputs) {
  const packages = new Set();
  for (const input of Object.keys(inputs)) {
    const root = input.match(/^.*node_modules\/(?:@[^/]+\/)?[^/]+/);
    if (root) {
      packages.add(root[0]);
    }
  }
  const text = [await readFile(join(source, "NOTICE.txt"), "utf8")];
  for (const dir of [...packages].sort()) {
    const pkg = JSON.parse(await readFile(join(dir, "package.json")));
    text.push(
      `${pkg.name} ${pkg.version} (${pkg.license ?? "see package license"})`,
    );
    const files = (await readdir(dir)).sort();
    for (const file of files.filter((name) =>
      /^(license|licence|notice)(\.(md|txt))?$/i.test(name),
    )) {
      text.push(await readFile(join(dir, file), "utf8"));
    }
  }
  return text.join("\n\n");
}

export async function buildEditor(dir) {
  const { metafile } = await build({
    entryPoints: [join(source, "editor.tsx")],
    outfile: join(dir, "assets/editor.js"),
    format: "esm",
    target: "es2022",
    jsx: "automatic",
    loader: { ".woff2": "dataurl" },
    conditions: ["production"],
    define: { "process.env.NODE_ENV": '"production"' },
    bundle: true,
    minify: true,
    metafile: true,
    plugins: [fonts],
  });
  for (const output of Object.values(metafile.outputs)) {
    if (output.imports.some(({ path }) => !path.startsWith("data:"))) {
      throw Error("The whiteboard editor must be self-contained.");
    }
  }
  const script = join(dir, "assets/editor.js");
  const bytes = zlibSync(await readFile(script), { level: 9 });
  const size = Math.ceil(bytes.length / editorAssets.length);
  if (size > 256 * 1024) {
    throw Error("Excalidraw exceeds the mobile download budget.");
  }
  for (const [index, path] of editorAssets.entries()) {
    await writeFile(
      join(dir, path),
      bytes.subarray(index * size, (index + 1) * size),
    );
  }
  await rm(script);
  await writeFile(join(dir, "THIRD-PARTY.txt"), await notices(metafile.inputs));
}

export async function packageBoards(out) {
  // Keep the generated frame assets inside the catalog's private staging
  // directory. A failed or concurrent build cannot mix editor versions.
  const stage = await mkdtemp(resolve(out, "whiteboard-"));
  try {
    for (const file of await readdir(source)) {
      if (
        file.endsWith(".ts") ||
        ["affine-plugin.json", "style.css"].includes(file)
      ) {
        await cp(join(source, file), join(stage, file));
      }
    }
    await buildEditor(stage);
    return await packagePlugin(stage, out);
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}
