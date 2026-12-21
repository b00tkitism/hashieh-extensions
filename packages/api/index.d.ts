import type { ComponentType } from "react";
export type Json =
  null | boolean | number | string | Json[] | { [key: string]: Json };
export interface Disposable {
  dispose(): void;
}
export interface Workspace {
  id: string;
  activeDocId?: string;
}
export type Platform = "web" | "mobile" | "desktop" | "android" | "ios";
export type Surface = "toolbar" | "more" | "slash" | "mobile";
export type Selection = {
  workspace: string;
  doc: string;
  id: string;
  flavour: string;
  /** UTF-16 code units. -1 denotes a whole-block selection. */
  offset: number;
  length: number;
  selected: string;
  writable: boolean;
};
export interface Command {
  id: string;
  title: string;
  keybinding?: string;
  /** SVG path data, 24 by 24 view box. */
  icon?: string;
  editor?: {
    surfaces: Surface[];
    title?: string;
    aliases?: string[];
    flavours?: string[];
    selection?: "text" | "caret" | "block";
    write?: boolean;
  };
}
export type Capability = "workspace.write" | "storage" | "node" | "net";
export interface Manifest {
  id: string;
  name: string;
  description?: string;
  changelog?: string;
  icon?: string;
  version: string;
  apiVersion: string;
  engines?: { affine: string };
  tier: "stable" | "internals";
  main: "dist/renderer.js";
  node?: "dist/node.js";
  platforms: Platform[];
  capabilities?: Capability[];
  activation?: (
    | "onStartup"
    | "onDoc"
    | "onWorkspace"
    | `on${"Block" | "Slot" | "Command"}:${string}`
  )[];
  dependencies?: Record<string, string>;
  contributes?: {
    commands?: Command[];
    slots?: { id: string; slot: string; title: string }[];
    settings?: { $ref: string };
    blockFlavours?: string[];
  };
}
export type TextStyle = {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  code?: boolean;
  link?: string | null;
};
export type NewBlock = { text?: string } & (
  | {
      flavour: "affine:paragraph";
      props?: {
        type?: "text" | "quote" | "h1" | "h2" | "h3" | "h4" | "h5" | "h6";
      };
    }
  | {
      flavour: "affine:list";
      props?: {
        type?: "todo" | "bulleted" | "numbered" | "toggle";
        checked?: boolean;
      };
    }
  | { flavour: "affine:code"; props?: { language?: string } }
);
export interface TextRun {
  insert: Json;
  attributes?: Record<string, Json>;
}
export interface Block {
  id: string;
  flavour: string;
  text: string;
  /** Present on rich snapshots when the host supports the textRuns option. */
  textRuns?: TextRun[];
  children: string[];
  props: Record<string, Json>;
}
export interface Change {
  docId: string;
  added: string[];
  changed: string[];
  removed: string[];
  origin?: string;
}
export interface StorageMap {
  get(key: string): Json | undefined;
  set(key: string, value: Json): void;
  delete(key: string): void;
}
export interface ObservableStorage extends StorageMap {
  entries(): Record<string, Json>;
  onDidChange(fn: (keys: string[]) => void): Disposable;
}
export interface BlobState {
  confirmed?: boolean;
  needUpload: boolean;
  needDownload: boolean;
  downloading: boolean;
  uploading: boolean;
  overSize: boolean;
  errorMessage?: string | null;
  retryAt?: number;
}
export interface DocHandle {
  id: string;
  readonly canWrite: boolean;
  blocks(): Block[];
  block(id: string): Block | undefined;
  transact(fn: () => void): void;
  setText(block: string, text: string): void;
  textRuns(block: string): TextRun[];
  replaceText(block: string, start: number, length: number, text: string): void;
  formatText(
    block: string,
    start: number,
    length: number,
    style: TextStyle,
  ): void;
  parent(id: string): string | undefined;
  /** Structural edits use the active document's native editor. Call inside transact. */
  insertBlock(parent: string, block: NewBlock, before?: string): string;
  updateBlock(id: string, patch: NonNullable<NewBlock["props"]>): void;
  moveBlock(id: string, parent: string, before?: string): void;
  deleteBlock(id: string, options?: { recursive?: boolean }): void;
  ext(id: string): StorageMap & { entries(): Record<string, Json> };
  /** Independent keys even for concurrent first writes. Available since host V10. */
  records?(id: string): StorageMap & { keys(): string[]; entries(): Record<string, Json> };
  onDidChange(fn: (event: Change) => void): Disposable;
}
export type Mount<Props = Record<string, unknown>> = (
  el: HTMLElement,
  props: Props,
) => Disposable;
export function mountReact<Props extends object>(
  component: ComponentType<Props>,
): Mount<Props>;
export function mountLit<Props extends object>(tag: string): Mount<Props>;
export type NodeAPI<T> = {
  call<K extends keyof T>(
    name: K,
    ...args: T[K] extends (...args: infer A) => unknown ? A : never
  ): Promise<T[K] extends (...args: never[]) => infer R ? Awaited<R> : never>;
  onEvent(name: string, fn: (...args: Json[]) => void): Disposable;
  emit(name: string, ...args: Json[]): Promise<void>;
};
export interface PluginContext<
  Node = Record<string, (...args: Json[]) => Json>,
> {
  plugin: { id: string; version: string };
  readonly signal: AbortSignal;
  readonly env: Readonly<{
    platform: Platform;
    affineVersion: string;
    apiVersion: string;
  }>;
  log: Console;
  subscriptions: Disposable[];
  onDispose(fn: () => void): Disposable;
  assetUrl(path: string): string;
  createWorker(path: string): Worker;
  commands: {
    has(id: string): boolean;
    list(): Command[];
    present(
      id: string,
      fn: (
        selection: Selection,
        surface: Surface,
      ) => string | false | undefined,
    ): Disposable;
    register(id: string, fn: (...args: Json[]) => unknown): Disposable;
    execute(id: string, ...args: Json[]): Promise<unknown>;
  };
  selection: {
    get(): Selection | undefined;
    /** One entry per block selection or the two endpoints of a multi-block text range. */
    getAll(): Selection[];
    set(
      at: Pick<Selection, "workspace" | "doc" | "id" | "offset" | "length">,
    ): void;
    onDidChange(fn: (at: Selection | undefined) => void): Disposable;
  };
  settings: {
    get(key: string, scope?: "user" | "workspace"): Json | undefined;
    set(key: string, value: Json, scope?: "user" | "workspace"): void;
    onDidChange(
      key: string,
      fn: (value: Json | undefined) => void,
      scope?: "user" | "workspace",
    ): Disposable;
  };
  storage: {
    device: ObservableStorage;
    workspace: ObservableStorage;
    blobs: {
      watch?(key: string, callback: (state: BlobState) => void): Disposable;
      retry?(key: string): Promise<void>;
      listLocal?(): Promise<{ key: string; size: number; mime: string }[]>;
      get(key: string): Promise<Blob | undefined>;
      put(value: Blob): Promise<string>;
    };
  };
  workspaces: {
    readonly current?: Workspace;
    list(): Workspace[];
    onDidOpen(fn: (ws: Workspace) => void): Disposable;
    onDidClose(fn: (ws: Workspace) => void): Disposable;
  };
  docs: {
    title(ws: Workspace, id: string): string | undefined;
    current(): Promise<DocHandle | undefined>;
    open(ws: Workspace, id: string, blockId?: string): void;
    onDidChangeActive(fn: (ws: Workspace | undefined) => void): Disposable;
    /** V8 hosts exclude Trash. Trash and restore invalidate the document
     * via onDidChange; reacquire handles after a restore. */
    list(ws: Workspace): string[];
    /** Detached, local snapshots without opening a closed document. Missing or
     * incomplete local data returns undefined. Empty Change lists invalidate
     * all snapshots for that document. Older hosts ignore textRuns. */
    readBlocks(
      ws: Workspace,
      id: string,
      ids?: string[],
      options?: { textRuns?: boolean },
    ): Promise<Block[] | undefined>;
    get(ws: Workspace, id: string): Promise<DocHandle>;
    onDidChange(ws: Workspace, fn: (event: Change) => void): Disposable;
  };
  search: {
    query(
      ws: Workspace,
      text: string,
      options?: { prefer?: "local" | "remote" },
    ): Promise<
      {
        docId: string;
        title: string;
        score: number;
        blockId?: string;
        blockContent?: string;
      }[]
    >;
    registerContentProvider(
      fn: (req: {
        workspace: string;
        docId: string;
        blockId: string;
        blobId?: string;
      }) => string | Promise<string>,
    ): Disposable;
  };
  ui: {
    registerBlockMarkers(
      command: string,
    ): Disposable & { set(docId: string, blockIds: string[]): void };
    slots: {
      register<Props = Record<string, unknown>>(
        slot: string,
        mount: Mount<Props>,
      ): Disposable;
    };
    notify(message: string): void;
    confirm(message: string): Promise<boolean>;
    input(label: string, initial?: string): Promise<string | null>;
    quickPick(options: string[]): Promise<string | undefined>;
    openPanel(
      title: string,
      mount: (el: HTMLElement) => Disposable,
      options?: {
        /** Anchor to an active block on desktop; fall back to a centered dialog. */
        blockId?: string;
        width?: number;
      },
    ): Disposable;
    injectStyle(css: string): Disposable;
    createSandbox(): Disposable & {
      frame: HTMLIFrameElement;
      port: MessagePort;
    };
  };
  net: { fetch(url: string, init?: RequestInit): Promise<Response> };
  node?: NodeAPI<Node>;
  plugins: { exports<T>(id: string): T };
}
