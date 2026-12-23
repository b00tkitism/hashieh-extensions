// The host passes a keybinding to tinykeys, which compares the last part with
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
const lowerKeys = new Set([...keys].map((key) => key.toLowerCase()));
const isKey = (key) =>
  /^\S$/u.test(key) || codes.has(key) || lowerKeys.has(key.toLowerCase());

function hint(key) {
  const code = [...codes].find(
    (name) => name.toLowerCase() === key.toLowerCase(),
  );
  return code ? ` Did you mean "${code}"?` : "";
}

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
    if (held.includes("AltGraph") && !held.includes("Alt")) {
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
