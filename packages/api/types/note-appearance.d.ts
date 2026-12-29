import type { Workspace } from "./common.js";

/** Only colors in the native note icon picker. */
export type NoteIconColor =
  | "red"
  | "orange"
  | "yellow"
  | "green"
  | "teal"
  | "blue"
  | "purple"
  | "magenta"
  | "grey";

export type NoteIcon =
  | { type: "emoji"; unicode: string }
  | { type: "affine-icon"; name: string; color: NoteIconColor };

export interface NoteAppearance {
  id: string;
  /** Opaque until the next native appearance edit, reload or account change. */
  version: string;
  /** A future or unrecognized icon is left intact unless explicitly replaced. */
  icon: NoteIcon | { type: "unsupported" } | null;
  /** Null follows the reader's own default. */
  pageWidth: "standard" | "fullWidth" | null;
  whiteboardTheme: "system" | "light" | "dark";
}

export interface NoteAppearancePatch {
  icon?: NoteIcon | null;
  pageWidth?: NoteAppearance["pageWidth"];
  whiteboardTheme?: NoteAppearance["whiteboardTheme"];
}

/** Personal display settings for this device or the editor's synced account.
 * They apply across workspaces. No custom font names are returned. */
export interface EditorPreferences {
  version: string;
  scope: "device" | "account";
  fontFamily: "Sans" | "Serif" | "Mono" | "Custom";
  fontSize: number;
  displayAddIconOption: boolean;
  displayDocInfo: boolean;
  displayBiDirectionalLink: boolean;
  codeBlockLineNumbers: boolean;
  /** A shared note width takes priority over this personal default. */
  fullWidthLayout: boolean;
  /** New whiteboards start with the system theme (auto), the app's current
   * theme at creation (specified), or a fixed light or dark theme. */
  edgelessDefaultTheme: "auto" | "specified" | "light" | "dark";
}

/** One host-reviewed setting at a time. Font size must be an integer from 12 to 24.
 * Choosing or setting a custom font is reserved for the app. */
export type EditorPreferenceChange =
  | { setting: "fontSize"; value: number }
  | { setting: "fontFamily"; value: "Sans" | "Serif" | "Mono" }
  | { setting: "edgelessDefaultTheme"; value: EditorPreferences["edgelessDefaultTheme"] }
  | {
      setting: "displayAddIconOption" | "displayDocInfo" | "displayBiDirectionalLink" |
        "codeBlockLineNumbers" | "fullWidthLayout";
      value: boolean;
    };

export interface AppearanceSettings {
  /** The native palette for named icons. Requires notes.read in an open workspace. */
  icons(): Promise<{ names: string[]; colors: NoteIconColor[] }>;
  /** Requires notes.read and env.supports("note-appearance"). */
  get(ws: Workspace, id: string, options?: { signal?: AbortSignal }): Promise<NoteAppearance>;
  /** Shared with readers of the note. Additionally requires workspace.write. */
  update(
    ws: Workspace,
    expected: Pick<NoteAppearance, "id" | "version">,
    patch: NoteAppearancePatch,
    options?: { signal?: AbortSignal },
  ): Promise<NoteAppearance>;
  /** Requires appearance.read and env.supports("editor-preferences"). */
  preferences(ws: Workspace, options?: { signal?: AbortSignal }): Promise<EditorPreferences>;
  /** Also requires appearance.manage. The host asks for fresh approval each time. */
  requestPreference(
    ws: Workspace,
    expected: Pick<EditorPreferences, "version">,
    change: EditorPreferenceChange,
    options?: { signal?: AbortSignal },
  ): Promise<EditorPreferences | "cancelled">;
}
