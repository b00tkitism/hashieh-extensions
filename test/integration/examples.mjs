// Every example of examples/ that is no part of the marketplace, as an author
// runs it: doctor, typecheck, build, its own test in the packed kit, catalog.
//
//   node test/integration/examples.mjs ../affine [name...]
import { cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { authorFolder, checkPlugin, sdk } from "./authoring.mjs";

export const examples = [
  "assistant",
  "board",
  "editor",
  "internals",
  "lit-panel",
  "react-panel",
];

const [checkout = "../affine", ...only] = process.argv.slice(2);
const root = await mkdtemp(join(tmpdir(), "affine-examples-"));
const config = (types, include, exclude) => ({
  compilerOptions: {
    target: "ES2023",
    module: "ESNext",
    moduleResolution: "bundler",
    lib: ["ESNext", "DOM", "DOM.Iterable"],
    strict: true,
    skipLibCheck: true,
    noEmit: true,
    jsx: "react-jsx",
    types,
  },
  include,
  exclude,
});
try {
  await authorFolder(root, resolve(checkout));
  await writeFile(join(root, "package.json"), '{ "type": "module" }\n');
  for (const name of only.length ? only : examples) {
    const dir = join(root, name);
    await cp(join(sdk, "examples", name), dir, {
      recursive: true,
      filter: (path) => !path.endsWith("dist"),
    });
    const sources = ["*.ts", "*.tsx"];
    await writeFile(
      join(dir, "tsconfig.json"),
      JSON.stringify(config([], sources, ["*.test.ts"])),
    );
    await writeFile(
      join(dir, "tsconfig.test.json"),
      JSON.stringify(config(["node"], ["*.test.ts"], [])),
    );
    checkPlugin(dir);
    console.log(`Example ${name}: checked and tested.`);
  }
} finally {
  await rm(root, { recursive: true, force: true });
}
