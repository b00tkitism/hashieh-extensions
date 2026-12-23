// The host passes a keybinding to tinykeys, which ignores what it does not
// know: a wrong name is a shortcut that never runs.
const modifiers = ["$mod", "Shift", "Alt", "Control", "Meta"];
const aliases = new Map([
  ["ctrl", "$mod or Control"],
  ["cmd", "$mod or Meta"],
  ["command", "$mod or Meta"],
  ["mod", "$mod"],
  ["super", "Meta"],
  ["win", "Meta"],
  ["option", "Alt"],
  ["opt", "Alt"],
]);
const named =
  /^(?:Key[A-Z]|Digit\d|Numpad\w+|F(?:[1-9]|1\d|2[0-4])|Arrow(?:Up|Down|Left|Right)|Page(?:Up|Down)|Home|End|Insert|Delete|Backspace|Enter|Tab|Escape|Space|Minus|Equal|BracketLeft|BracketRight|Backslash|IntlBackslash|Semicolon|Quote|Backquote|Comma|Period|Slash|ContextMenu|Shift|Alt|Control|Meta)$/;

/**
 * Problems in one keybinding, such as "$mod+Shift+KeyY" or "g KeyI". Presses
 * in a sequence are separated by one space.
 */
export function checkShortcut(keybinding, { editor = false } = {}) {
  const errors = [];
  const warnings = [];
  for (const press of keybinding.trim().split(" ")) {
    const held = press.split(/\b\+/);
    const key = held.pop();
    for (const name of held) {
      if (!modifiers.includes(name)) {
        const known =
          aliases.get(name.toLowerCase()) ??
          modifiers.find((item) => item.toLowerCase() === name.toLowerCase());
        errors.push(
          `Unknown modifier "${name}". Use ${known ?? modifiers.join(", ")}`,
        );
      }
    }
    if (new Set(held).size !== held.length) {
      errors.push(`Repeated modifier in "${press}"`);
    }
    if (!named.test(key) && !/^\S$/u.test(key)) {
      errors.push(
        key
          ? `Unknown key "${key}". Use a character or a KeyboardEvent.code such as "KeyK"`
          : `Missing key in "${keybinding}"`,
      );
      continue;
    }
    if (held.includes("Shift") && /^\d$/.test(key)) {
      warnings.push(`Shift changes the character. Use "Digit${key}"`);
    }
    if (!held.includes("Alt") || !/^(?:Key)?[A-Z]$/i.test(key)) {
      continue;
    }
    const letter = key.at(-1).toUpperCase();
    if (key.length === 1) {
      warnings.push(
        `Option+${letter} types another character on macOS, so this never matches there. Use "Key${letter}"`,
      );
    } else if (
      editor &&
      !held.some((name) => ["$mod", "Control", "Meta"].includes(name))
    ) {
      warnings.push(
        `Option+${letter} types a character on macOS, so this does not run there while the cursor is in text. Add $mod`,
      );
    }
  }
  return { errors, warnings };
}
