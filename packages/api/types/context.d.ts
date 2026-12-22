import type { AI } from "./ai.js";
import type { Assets } from "./assets.js";
import type { CanvasAccess } from "./canvas.js";
import type { Commands, SelectionAccess } from "./commands.js";
import type { Disposable, Platform } from "./common.js";
import type { AppearanceUI, Controls } from "./controls.js";
import type { Docs, Workspaces } from "./docs.js";
import type { EditorUI } from "./editor.js";
import type { ClipboardAccess, Files } from "./files.js";
import type { Network } from "./net.js";
import type { PanelUI } from "./panels.js";
import type { PluginServices } from "./plugins.js";
import type { Search } from "./search.js";
import type { PluginStorage, Settings } from "./storage.js";
import type { Diagnostics, Tasks, Workers } from "./tasks.js";
import type { Slots } from "./views.js";

export interface PluginUI extends AppearanceUI, PanelUI, EditorUI {
  controls: Controls;
  slots: Slots;
  createSandbox(): Disposable & {
    frame: HTMLIFrameElement;
    port: MessagePort;
  };
}
/** Passed to activate(). */
export interface PluginContext extends Assets, Workers {
  plugin: { id: string; version: string };
  readonly ai: AI;
  readonly signal: AbortSignal;
  readonly env: Readonly<{
    platform: Platform;
    affineVersion: string;
    sdkVersion: "1.0.0";
  }>;
  log: Console;
  canvas: CanvasAccess;
  tasks: Tasks;
  diagnostics: Diagnostics;
  subscriptions: Disposable[];
  onDispose(fn: () => void): Disposable;
  clipboard: ClipboardAccess;
  files: Files;
  commands: Commands;
  selection: SelectionAccess;
  settings: Settings;
  storage: PluginStorage;
  workspaces: Workspaces;
  docs: Docs;
  search: Search;
  ui: PluginUI;
  net: Network;
  plugins: PluginServices;
}
