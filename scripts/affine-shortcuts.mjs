import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { takenBy } from "../packages/cli/shortcuts.mjs";

const folders = [
  "blocksuite/affine",
  "blocksuite/framework/std/src",
  "packages/frontend/core/src",
];
const skipped = new Set(["node_modules", "dist", "__tests__"]);
const quoted = (body) => new RegExp(`(["'\`])(${body})\\1`, "g");
// "Mod-Shift-r" in keymaps of the editor, "$mod+Shift+c" in commands.
const editorKey = quoted("(?:(?:Mod|Control|Ctrl|Alt|Meta|Cmd|Shift)-)+[^\\s\"'`$]+");
const commandKey = quoted("(?:(?:\\$mod|Control|Alt|Meta|Shift)\\+)+[^\\s\"'`$]+");
const names = { Mod: "$mod", Ctrl: "Control", Cmd: "Meta" };

async function* sources(folder) {
  const entries = await readdir(folder, { withFileTypes: true }).catch(
    (error) => {
      if (error.code === "ENOENT") {
        return [];
      }
      throw error;
    },
  );
  for (const entry of entries) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) {
      if (!skipped.has(entry.name)) {
        yield* sources(path);
      }
    } else if (
      /\.tsx?$/.test(entry.name) &&
      !/\.(?:d|spec|test)\.tsx?$/.test(entry.name)
    ) {
      yield path;
    }
  }
}

/** Shortcuts in the source of AFFiNE, with the files that name them. */
export async function affineShortcuts(affine) {
  const found = new Map();
  for (const folder of folders) {
    for await (const path of sources(join(affine, folder))) {
      const text = await readFile(path, "utf8");
      const editor = [...text.matchAll(editorKey)].map(([, , key]) =>
        key
          .split(/-(?!$)/)
          .map((part, i, all) => {
            const name = part[0].toUpperCase() + part.slice(1).toLowerCase();
            return i === all.length - 1 ? part : (names[name] ?? name);
          })
          .join("+"),
      );
      const commands = [...text.matchAll(commandKey)].map(([, , key]) => key);
      for (const key of [...editor, ...commands]) {
        // Shift alone types, or moves the selection.
        if (/\$mod|Control|Alt|Meta/.test(key)) {
          found.set(key, path);
        }
      }
    }
  }
  return found;
}

/** Those that plugins are not warned about yet. */
export async function unknownShortcuts(affine) {
  return [...(await affineShortcuts(affine))]
    .filter(([key]) => takenBy(key)?.owner !== "AFFiNE")
    .map(([key, path]) => `${key} (${path})`);
}
