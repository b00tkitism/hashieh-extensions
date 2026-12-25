import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pressesOn, takenBy } from "../packages/cli/shortcuts.mjs";
import {
  affineShortcuts,
  unknownShortcuts,
} from "../scripts/affine-shortcuts.mjs";

const root = join(import.meta.dirname, "..");
const affine = process.env.AFFINE_CHECKOUT ?? join(root, "../affine");
const defaults = ["plugins", "addons", "examples", "packages/cli/templates"]
  .flatMap((folder) =>
    readdirSync(join(root, folder)).map((name) =>
      join(root, folder, name, "affine-plugin.json"),
    ),
  )
  .filter((file) => existsSync(file))
  .flatMap((file) => {
    const { id, contributes } = JSON.parse(readFileSync(file, "utf8"));
    return (contributes?.commands ?? [])
      .filter((command) => command.keybinding)
      .map(({ id: name, keybinding }) => ({ id, name, keybinding }));
  });

test("no plugin has a default key that AFFiNE, a browser or the system uses", () => {
  assert(defaults.length > 4, "the manifests were found");
  for (const { name, keybinding } of defaults) {
    assert.equal(takenBy(keybinding), undefined, `${name}: ${keybinding}`);
  }
});

test("no two plugins have the same default key", () => {
  for (const apple of [false, true]) {
    const seen = new Map();
    for (const { name, keybinding } of defaults) {
      const [first] = pressesOn(keybinding, apple);
      assert(!seen.has(first), `${name} and ${seen.get(first)}: ${keybinding}`);
      seen.set(first, name);
    }
  }
});

test("a key that is taken is found however it is written", () => {
  for (const keybinding of [
    "$mod+Shift+R",
    "Shift+Control+KeyR",
    "Meta+Shift+r",
    "$mod+Slash",
    "Alt+Digit1",
    "$mod+k g",
  ]) {
    assert.equal(takenBy(keybinding)?.owner, "AFFiNE", keybinding);
  }
  // Command comes along on a Mac, where Option alone types.
  assert.deepEqual(takenBy("Alt+KeyW"), {
    owner: "the browser or the system",
    on: "Apple devices",
  });
  // Option turns "Close Window" into "Close All Windows".
  assert.equal(takenBy("Alt+Shift+W")?.on, "Apple devices");
  for (const free of ["Alt+Shift+KeyR", "$mod+Alt+Slash", "g i", "F2"]) {
    assert.equal(takenBy(free), undefined, free);
  }
});

test(
  "the list has every shortcut in the source of AFFiNE",
  { skip: !existsSync(affine) && "needs the AFFiNE checkout" },
  async () => {
    const found = await affineShortcuts(affine);
    // From a keymap of the editor, and from a command.
    assert(found.has("$mod+Shift+R") && found.has("$mod+K"));
    assert.deepEqual(await unknownShortcuts(affine), []);
  },
);
