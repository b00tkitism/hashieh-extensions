import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

// Flashcards bundles this library, so its package must carry the licence.
const root = resolve(import.meta.dirname, "..");
const library = join(root, "node_modules/ts-fsrs");
const { version, license } = JSON.parse(
  await readFile(join(library, "package.json"), "utf8"),
);
const text = await readFile(join(library, "LICENSE"), "utf8");
await writeFile(
  join(root, "plugins/flashcards/THIRD-PARTY.txt"),
  `ts-fsrs ${version} (${license ?? "MIT"})\n\n${text}\n`,
);
