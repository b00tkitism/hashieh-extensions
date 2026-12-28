import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { test } from "node:test";

// The classes and variables that the host gives its own elements are private
// and can change with any release. Shipped plugins and examples, which authors
// copy, use ctx.ui.controls and the --hashieh-ext-* variables instead.
const root = resolve(import.meta.dirname, "..");
const privateNames =
  /(?<![\w-])(?:ext-(?:accept|actions|button|close|content|danger|empty|field|footer|heading|layout|menu|message|options|picker|toolbar|view)(?![\w-])|affine-ext-(?:panel|sheet)|--ext-[a-z])/g;

test("plugins and examples use no private class or variable of the host", async () => {
  const found = [];
  for (const folder of ["addons", "examples", "plugins", "shared"]) {
    for (const file of await readdir(join(root, folder), { recursive: true })) {
      if (
        !/\.(?:css|html|js|ts|tsx)$/.test(file) ||
        /(?:^|\/)(?:dist|node_modules)\//.test(file)
      ) {
        continue;
      }
      const text = await readFile(join(root, folder, file), "utf8");
      const names = [...new Set(text.match(privateNames))];
      if (names.length) {
        found.push(`${folder}/${file}: ${names.join(", ")}`);
      }
    }
  }
  assert.deepEqual(found.sort(), []);
});
