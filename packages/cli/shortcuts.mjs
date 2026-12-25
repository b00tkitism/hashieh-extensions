// The host reads a keybinding as tinykeys does: it compares the last part with
// event.key in any case, and with event.code exactly. It ignores what it does
// not know: a wrong name is a shortcut that never runs.
const modifiers = ["$mod", "Shift", "Alt", "Control", "Meta"];
// Browsers report the state of these too, though few shortcuts use them.
const locks = ["AltGraph", "CapsLock", "NumLock", "ScrollLock"];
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

const words = (text) => text.trim().split(/\s+/);
const range = (prefix, from, to) =>
  Array.from({ length: to - from + 1 }, (_, i) => prefix + (from + i));
// https://www.w3.org/TR/uievents-key/ and https://www.w3.org/TR/uievents-code/,
// without the keys of television remote controls.
const both = [
  ...range("F", 1, 24),
  ...words(`
    Again ArrowDown ArrowLeft ArrowRight ArrowUp AudioVolumeDown
    AudioVolumeMute AudioVolumeUp Backspace BrowserBack BrowserFavorites
    BrowserForward BrowserHome BrowserRefresh BrowserSearch BrowserStop
    CapsLock ContextMenu Convert Copy Cut Delete Eject End Enter Escape Find
    Fn FnLock Help Hiragana Home Hyper Insert KanaMode Katakana LaunchMail
    MediaFastForward MediaPause MediaPlay MediaPlayPause MediaRecord
    MediaRewind MediaStop MediaTrackNext MediaTrackPrevious NonConvert NumLock
    Open PageDown PageUp Paste Pause Power PrintScreen Props ScrollLock Select
    Super Tab Undo WakeUp
  `),
];
/** Named values of event.key. */
export const keys = new Set([
  ...both,
  ...range("F", 25, 35),
  ...range("Soft", 1, 8),
  ...words(`
    Accept AllCandidates Alphanumeric Alt AltGraph AppSwitch Attn
    AudioBalanceLeft AudioBalanceRight AudioBassBoostDown AudioBassBoostToggle
    AudioBassBoostUp AudioFaderFront AudioFaderRear AudioSurroundModeNext
    AudioTrebleDown AudioTrebleUp BrightnessDown BrightnessUp Call Camera
    CameraFocus Cancel ChannelDown ChannelUp Clear Close CodeInput Compose
    Control CrSel Dead Eisu EndCall EraseEof ExSel Execute FinalMode GoBack
    GoHome GroupFirst GroupLast GroupNext GroupPrevious HangulMode HanjaMode
    Hankaku HeadsetHook Hibernate HiraganaKatakana JunjaMode KanjiMode Key11
    Key12 LastNumberRedial LaunchApplication1 LaunchApplication2
    LaunchCalendar LaunchContacts LaunchMediaPlayer LaunchMusicPlayer
    LaunchPhone LaunchScreenSaver LaunchSpreadsheet LaunchWebBrowser
    LaunchWebCam LaunchWordProcessor LogOff MailForward MailReply MailSend
    MannerMode MediaClose Meta MicrophoneToggle MicrophoneVolumeDown
    MicrophoneVolumeMute MicrophoneVolumeUp ModeChange New NextCandidate
    Notification Play PowerOff PreviousCandidate Print Process Redo Romaji
    Save Shift SingleCandidate SpeechCorrectionList SpeechInputToggle
    SpellCheck Standby Symbol SymbolLock VoiceDial Zenkaku ZenkakuHankaku
    ZoomIn ZoomOut
  `),
]);
/** Values of event.code. */
export const codes = new Set([
  ...both,
  ...[..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].map((letter) => "Key" + letter),
  ...range("Digit", 0, 9),
  ...range("Numpad", 0, 9),
  ...range("Lang", 1, 5),
  ...words(`
    Abort AltLeft AltRight Backquote Backslash BracketLeft BracketRight Comma
    ControlLeft ControlRight Equal IntlBackslash IntlRo IntlYen LaunchApp1
    LaunchApp2 MediaSelect MetaLeft MetaRight Minus NumpadAdd NumpadBackspace
    NumpadClear NumpadClearEntry NumpadComma NumpadDecimal NumpadDivide
    NumpadEnter NumpadEqual NumpadHash NumpadMemoryAdd NumpadMemoryClear
    NumpadMemoryRecall NumpadMemoryStore NumpadMemorySubtract NumpadMultiply
    NumpadParenLeft NumpadParenRight NumpadStar NumpadSubtract Period Quote
    Resume Semicolon ShiftLeft ShiftRight Slash Sleep Space Suspend Turbo
  `),
]);
// Keys that type a character, also with Option on macOS.
const character =
  /^(?:.|(?:Key|Digit|Bracket|Intl).+|Numpad(?:\d|Add|Comma|Decimal|Divide|Equal|Multiply|Subtract)|Backquote|Minus|Equal|Backslash|Semicolon|Quote|Comma|Period|Slash|Space)$/u;
const lowerKeys = new Set([...keys].map((key) => key.toLowerCase()));
const isKey = (key) =>
  /^\S$/u.test(key) || codes.has(key) || lowerKeys.has(key.toLowerCase());

function hint(key) {
  const code = [...codes].find(
    (name) => name.toLowerCase() === key.toLowerCase(),
  );
  return code ? ` Did you mean "${code}"?` : "";
}

// A modifier is already held when its own press arrives. The host overlooks
// that only if the last part is its exact event.key, such as "Shift".
const ownModifier = (key) =>
  modifiers
    .slice(1)
    .find(
      (name) =>
        key !== name &&
        (key.toLowerCase() === name.toLowerCase() ||
          key === `${name}Left` ||
          key === `${name}Right`),
    );

/**
 * Problems in one keybinding, such as "$mod+Shift+KeyY" or "g KeyI". Presses
 * in a sequence are separated by one space.
 */
export function checkShortcut(keybinding) {
  const errors = [];
  const warnings = [];
  for (const press of keybinding.trim().split(" ")) {
    const held = press.split(/\b\+/);
    const key = held.pop();
    for (const name of held) {
      if (![...modifiers, ...locks].includes(name)) {
        const known =
          aliases.get(name.toLowerCase()) ??
          modifiers.find((item) => item.toLowerCase() === name.toLowerCase());
        errors.push(
          `Unknown modifier "${name}". Use ${known ?? modifiers.join(", ")}`,
        );
      }
    }
    if (new Set(held).size !== held.length) {
      warnings.push(`Repeated modifier in "${press}"`);
    }
    if (
      (held.includes("AltGraph") || key.toLowerCase() === "altgraph") &&
      !held.includes("Alt")
    ) {
      warnings.push(
        `AltGraph counts as Control+Alt on Windows and as Alt on macOS, so "${press}" does not match there`,
      );
    }
    if (!isKey(key)) {
      errors.push(
        key
          ? `Unknown key "${key}". Use a character, a KeyboardEvent.key or a KeyboardEvent.code such as "KeyK".${hint(key)}`
          : `Missing key in "${keybinding}"`,
      );
      continue;
    }
    const own = ownModifier(key);
    if (own && !held.includes(own)) {
      const write = [own, `${own}+${key}`]
        .slice(0, codes.has(key) ? 2 : 1)
        .map((end) => `"${[...held, end].join("+")}"`)
        .join(" or ");
      if (held.includes("$mod") && ["Control", "Meta"].includes(own)) {
        warnings.push(
          `"${press}" runs ${own === "Meta" ? "only" : "not"} on Apple devices, where $mod is Meta. Write ${write}`,
        );
      } else if (key === "AltRight") {
        warnings.push(
          `"${press}" runs only where that key is AltGr. Write ${write}`,
        );
      } else {
        errors.push(
          `"${press}" never runs, because ${own} counts as held once it is pressed. Write ${write}`,
        );
      }
    }
    if (held.includes("Shift") && /^\d$/.test(key)) {
      warnings.push(`Shift changes the character. Use "Digit${key}"`);
    }
    if (held.includes("Alt") && /^[^a-z\d]$/iu.test(key)) {
      warnings.push(
        `Option changes the character on macOS, so "${press}" never matches there. Use a KeyboardEvent.code such as "Slash"`,
      );
    }
    if (
      held.includes("Alt") &&
      character.test(key) &&
      !held.some((name) => ["$mod", "Control", "Meta"].includes(name))
    ) {
      const name = key.replace(/^(?:Key|Digit)/, "").toUpperCase();
      warnings.push(
        `Option+${name} types a character on macOS, so there the shortcut needs Command too. Add $mod to have the same one everywhere`,
      );
    }
  }
  return { errors, warnings };
}

const list = (text) => words(text).map((name) => name.replaceAll("Mod+", "$mod+"));
/**
 * Keys that are taken where a plugin's shortcut would be used. AFFiNE's come
 * first there, and a browser may never pass its own on.
 * `scripts/affine-shortcuts.mjs` finds what is missing here after an upgrade.
 */
const taken = {
  AFFiNE: {
    all: list(`
      Mod+A Mod+B Mod+E Mod+F Mod+G Mod+I Mod+K Mod+N Mod+S Mod+U Mod+Y Mod+Z
      Mod+C Mod+V Mod+X Mod+Shift+V
      Mod+/ Mod+, Mod+[ Mod+] Mod+- Mod+= Mod++ Mod+Enter Mod+Backspace
      Mod+Shift+C Mod+Shift+D Mod+Shift+E Mod+Shift+G Mod+Shift+L Mod+Shift+R
      Mod+Shift+S Mod+Shift+Z Mod+Alt+C Mod+Alt+D
      ${[0, 1, 2, 3, 4, 5, 6, 8, 9].map((n) => `Mod+Alt+${n} Mod+Shift+${n}`).join(" ")}
      Mod+Shift+ArrowUp Mod+Shift+ArrowDown Mod+Alt+ArrowUp Mod+Alt+ArrowDown
      Control+D Control+Y Alt+0 Alt+1 Alt+2 Alt+S
      Mod+R Mod+T Mod+W Mod+Shift+T Control+Tab Control+Shift+Tab
    `),
    apple: list(`Mod+Alt+[ Mod+Alt+]`),
  },
  "the browser or the system": {
    all: list(`
      F1 F3 F5 F6 F7 F11 F12 Mod+D Mod+H Mod+J Mod+L Mod+M Mod+O Mod+P Mod+Q
      Mod+0 Mod+1 Mod+2 Mod+3 Mod+4 Mod+5 Mod+6 Mod+7 Mod+8 Mod+9
      Mod+Shift+A Mod+Shift+B Mod+Shift+I Mod+Shift+J Mod+Shift+K Mod+Shift+M
      Mod+Shift+N Mod+Shift+O Mod+Shift+P Mod+Shift+Q Mod+Shift+W
      Mod+Shift+Delete
    `),
    other: list(`
      Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+Home Alt+D Alt+E Alt+F
      Alt+Tab Alt+Shift+Tab Alt+Escape Alt+Space Alt+F4 Alt+Enter
      Alt+Shift+A Alt+Shift+B Alt+Shift+I Alt+Shift+T
      Control+Alt+Delete Control+Alt+T Control+Alt+L
      Control+Shift+Escape Control+Escape Control+F4 Control+F5
    `),
    apple: list(`
      Mod+Alt+B Mod+Alt+F Mod+Alt+H Mod+Alt+I Mod+Alt+J Mod+Alt+L Mod+Alt+M
      Mod+Alt+R Mod+Alt+U Mod+Alt+W Mod+Alt+Escape Mod+Alt+Shift+Q
      Mod+Alt+Shift+V Mod+Alt+Shift+W Mod+Shift+3 Mod+Shift+4 Mod+Shift+5 Mod+Shift+/ Mod+Tab
      Mod+Space Control+Space Control+ArrowUp Control+ArrowDown
      Control+ArrowLeft Control+ArrowRight Mod+Control+F Mod+Control+Q
      Mod+Control+Space
    `),
  },
};
const signs = {
  Backquote: "`",
  Backslash: "\\",
  BracketLeft: "[",
  BracketRight: "]",
  Comma: ",",
  Equal: "=",
  Minus: "-",
  Period: ".",
  Quote: "'",
  Semicolon: ";",
  Slash: "/",
};

/** One text for all ways to write a press on one kind of device. */
function pressOf(press, apple) {
  const held = press.split(/\b\+/);
  const key = held.pop();
  const name = key.replace(/^(?:Key|Digit)(?=.$)/, "");
  const mod = apple ? "Meta" : "Control";
  return [
    ...new Set(held.map((item) => (item === "$mod" ? mod : item))),
    (signs[name] ?? name).toUpperCase(),
  ]
    .sort()
    .join("+");
}

/** The presses of a shortcut as they are on such a device. */
export function pressesOn(keybinding, apple) {
  return words(keybinding).map((press) => {
    const held = press.split(/\b\+/);
    // The host adds Command, because Option alone types a character.
    const typesText =
      apple &&
      character.test(held.pop()) &&
      held.includes("Alt") &&
      !held.some((name) => ["$mod", "Control", "Meta"].includes(name));
    return pressOf(typesText ? `$mod+${press}` : press, apple);
  });
}

/** Who has the keys of this shortcut already, on any device. */
export function takenBy(keybinding) {
  for (const [owner, { all, apple = [], other = [] }] of Object.entries(
    taken,
  )) {
    for (const isApple of [false, true]) {
      const [first] = pressesOn(keybinding, isApple);
      const found = [...all, ...(isApple ? apple : other)].some(
        (item) => pressOf(item, isApple) === first,
      );
      if (found) {
        return { owner, on: isApple ? "Apple devices" : "Windows and Linux" };
      }
    }
  }
  return undefined;
}
