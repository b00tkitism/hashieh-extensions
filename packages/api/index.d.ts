import type { ComponentType } from "react";
export type Json =
  | null
  | boolean
  | number
  | string
  | Json[]
  | { [key: string]: Json };
export interface Disposable {
  dispose(): void;
}
export interface Panel extends Disposable {
  readonly signal: AbortSignal;
  close(): void;
  focus(): void;
  setTitle(title: string): void;
  onKeyDown(callback: (event: KeyboardEvent) => void): Disposable;
}
export interface ControlAction {
  label: string;
  detail?: string;
  disabled?: boolean;
  onClick(): unknown;
}
export interface Appearance {
  theme: "light" | "dark";
  locale: string;
  direction: "rtl" | "ltr";
  reducedMotion: boolean;
  coarsePointer: boolean;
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
export type Capability =
  | "workspace.write"
  | "storage"
  | "net"
  | "ai.generate"
  | "ai.tools";
export type AIErrorCode =
  | "cancelled"
  | "offline"
  | "unavailable"
  | "permission_denied"
  | "quota"
  | "timeout"
  | "transport"
  | "provider"
  | "invalid_request"
  | "limit_exceeded"
  | "stale_context"
  | "busy"
  | "tool_unavailable"
  | "invalid_schema"
  | "duplicate_request"
  | "stale_proposal"
  | "conflict"
  | "tool_failed";
export interface AIError extends Error {
  readonly name: "AIError";
  readonly code: AIErrorCode;
}
export type AIAvailability =
  | { available: true }
  | { available: false; reason: AIErrorCode };
export interface AIRequest {
  prompt: string;
  context: readonly { label: string; text: string }[];
  signal?: AbortSignal;
  timeoutMs?: number;
  maxOutputChars?: number;
}
export interface AI {
  availability(): Promise<AIAvailability>;
  stream(request: AIRequest): AsyncIterableIterator<string>;
  generate(request: AIRequest): Promise<string>;
  registerTool(tool: AITool): Disposable;
}
export type AIToolSchema = { description?: string } & (
  | { oneOf: AIToolSchema[] }
  | { type: "string"; maxLength: number; minLength?: number; enum?: string[] }
  | { type: "number" | "integer"; minimum?: number; maximum?: number }
  | { type: "boolean" | "null" }
  | { type: "array"; items: AIToolSchema; maxItems: number; minItems?: number }
  | {
      type: "object";
      properties: Record<string, AIToolSchema>;
      required: string[];
      additionalProperties: false;
    }
);
export interface AIToolContext {
  readonly signal: AbortSignal;
  readonly workspaceId: string;
  readonly docId: string;
}
export type AIEditPlan = {
  summary: string;
  operations: AIEditOperation[];
};
export type AICanvasReference =
  | { key: string; position?: [number, number] }
  | { id: string; position?: [number, number] };
export type AIEditOperation =
  | {
      type: "text.replace";
      blockId: string;
      start: number;
      expected: string;
      replacement: string;
    }
  | {
      type: "canvas.shape";
      key: string;
      shape: "rect" | "ellipse" | "diamond" | "triangle";
      bounds: [number, number, number, number];
      text?: string;
      filled?: boolean;
    }
  | {
      type: "canvas.connector";
      key: string;
      source: AICanvasReference;
      target: AICanvasReference;
      mode?: "straight" | "orthogonal" | "curve";
    };
export interface AITool {
  id: string;
  description: string;
  kind: "read" | "propose-edit";
  editor?: "page" | "edgeless";
  inputSchema: AIToolSchema;
  outputSchema: AIToolSchema;
  run(input: Json, context: AIToolContext): Json | Promise<Json>;
}
export interface Manifest {
  id: string;
  name: string;
  description?: string;
  changelog?: string;
  icon?: string;
  version: string;
  sdkVersion: "1.0.0";
  engines?: { affine: string };
  tier: "stable" | "internals";
  main: "dist/renderer.js";
  platforms: Platform[];
  capabilities?: Capability[];
  activation?: (
    | "onStartup"
    | "onDoc"
    | "onWorkspace"
    | `on${"Block" | "Slot" | "Command"}:${string}`
  )[];
  dependencies?: Record<string, string>;
  /** Observed only while active. Does not install or activate the provider. */
  optionalDependencies?: Record<string, string>;
  contributes?: {
    commands?: Command[];
    slots?: { id: string; slot: string; title: string }[];
    settings?: { $ref: string };
    blockFlavours?: string[];
    /** Use plugin.id.field names for new attributes. */
    inlineAttributes?: string[];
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
export type LocalValue = Json | ArrayBuffer;
export interface LocalSnapshot {
  revision: string;
  value: LocalValue;
}
export type LocalChange = {
  key: string;
  /** null requires absence, a revision requires a match, omitted means unconditional. */
  expected?: string | null;
} & ({ value: LocalValue } | { delete: true });
export interface LocalCollection {
  keys(): Promise<string[]>;
  get(key: string): Promise<LocalSnapshot | undefined>;
  history(key: string): Promise<LocalSnapshot[]>;
  /** All changes commit together. Returns one new revision per put and null per deletion. */
  commit(changes: LocalChange[]): Promise<(string | null)[]>;
}
export interface LocalWriter extends Disposable {
  /** Accepted batches finish in their original scope, including during teardown. */
  commit(changes: LocalChange[]): Promise<void>;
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
/** Local plugin transactions observed since this subscription began. */
export interface Delivery {
  pending: number;
  completed: number;
  /** Oldest write to AFFiNE's persistence and sync barrier, not a peer render. */
  lastBatchMs: number | null;
  error: string | null;
}
export interface DocumentSync {
  ready: boolean;
  loaded: boolean;
  updating: boolean;
  synced: boolean;
  syncing: boolean;
  syncRetrying: boolean;
  syncErrorMessage: string | null;
}
export type ScanResult =
  | { id: string; status: "ready"; blocks: Block[] }
  | { id: string; status: "missing" | "changed" }
  | { id: string; status: "error"; message: string };
export interface TextEdit {
  id: string;
  start: number;
  expected: string;
  replacement: string;
}
export interface Peer {
  id: string;
  name: string;
  data: Record<string, Json>;
}
export interface PresenceUpdate {
  peers: Peer[];
  /** Previous peers absent without an explicit leave. */
  disconnected: string[];
}
export type CustomProperties = Record<string, string | number | boolean>;
export interface CustomBlock {
  flavour: string;
  /** Plain text for stock AFFiNE, export and disabled views. */
  text: string;
  props: CustomProperties;
}
/** Only available inside synchronous configure(). Views may mount before activation. */
export interface ConfigureHost {
  registerBlock(spec: {
    flavour: string;
    version: number;
    /** Flat scalar schema. The text fallback is supplied by the host. */
    defaults: CustomProperties;
    /** Keep original stored names/types across a rename or type
     * change. Both transforms must be pure, synchronous and lossless. The
     * host checks both directions before writing. No writes on view mount. */
    storage?: {
      defaults: CustomProperties;
      decode(stored: Readonly<CustomProperties>): CustomProperties;
      encode(current: Readonly<CustomProperties>): CustomProperties;
    };
    mount: Mount<
      CustomBlock & { id: string; docId: string; readonly: boolean }
    >;
  }): void;
  registerInline(
    spec: { name: string } & (
      | { mark: string }
      | {
          fields?: string[];
          /** Only complete tokens, prefix + value + suffix, become interactive. */
          prefix: string;
          suffix: string;
          mount: Mount<Record<string, string>>;
        }
    ),
  ): void;
}
export interface DocHandle {
  /** Detached native image metadata. Undefined for missing or invalid geometry. */
  image(id: string): Omit<CanvasImage, "size"> | undefined;
  id: string;
  readonly canWrite: boolean;
  blocks(): Block[];
  block(id: string): Block | undefined;
  transact(fn: () => void): void;
  setText(block: string, text: string): void;
  textRuns(block: string): TextRun[];
  replaceText(block: string, start: number, length: number, text: string): void;
  /** Inside transact. All offsets refer to the original text. */
  applyTextEdits(edits: TextEdit[]): void;
  formatText(
    block: string,
    start: number,
    length: number,
    style: TextStyle,
  ): void;
  parent(id: string): string | undefined;
  /** Structural edits use the active document's native editor. Call inside transact. */
  insertBlock(parent: string, block: NewBlock, before?: string): string;
  /** Inserts a readable paragraph and its custom child in one transaction. */
  insertCustomBlock(block: CustomBlock, after?: string): string;
  /** Current logical fields of a registered, plugin-owned block. */
  customBlock(id: string): CustomBlock | undefined;
  /** Preserve an independently edited fallback paragraph. Pass the snapshot
   * from customBlock() to reject a stale edit. */
  updateCustomBlock(
    id: string,
    block: CustomBlock,
    expected?: CustomBlock,
  ): void;
  insertInline(
    id: string,
    offset: number,
    text: string,
    attributes: Record<string, string>,
  ): void;
  updateBlock(id: string, patch: NonNullable<NewBlock["props"]>): void;
  moveBlock(id: string, parent: string, before?: string): void;
  deleteBlock(id: string, options?: { recursive?: boolean }): void;
  /** Independent keys even for concurrent first writes. */
  records(
    id: string,
  ): StorageMap & { keys(): string[]; entries(): Record<string, Json> };
  /** A reset invalidates all keys, for example after restoring a snapshot. */
  watchRecords(
    id: string,
    callback: (event: {
      keys: string[];
      local: boolean;
      reset: boolean;
    }) => void,
  ): Disposable;
  /** Counts nonempty writes, coalesces waits and retries sync failures. */
  watchDelivery(callback: (state: Delivery) => void): Disposable;
  watchSync(callback: (state: DocumentSync) => void): Disposable;
  presence: {
    peers(blockId: string): Peer[];
    /** One publishing session per plugin in the active document. The host
     * renews idle presence. blockId, session and __affinePulse are reserved. */
    join(
      blockId: string,
      callback: (event: PresenceUpdate) => void,
    ): Disposable & {
      /** False when the publisher has lost ownership or closed. */
      readonly active: boolean;
      update(data: Record<string, Json>): void;
    };
  };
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
export interface ProviderStatus {
  status: "missing" | "inactive" | "incompatible" | "available";
  version?: string;
}
export interface Timing {
  name: string;
  count: number;
  errors: number;
  medianMs: number;
  p95Ms: number;
}
export type CanvasPoint = [x: number, y: number];
export type CanvasBounds = [
  x: number,
  y: number,
  width: number,
  height: number,
];
export interface CanvasImage {
  caption: string;
  sourceId: string;
  size: number;
  bounds: CanvasBounds;
}
export interface CanvasViewport {
  center: CanvasPoint;
  zoom: number;
  width: number;
  height: number;
}
/** Position is relative to the shape, in [0,1]. Omit for automatic routing. */
export interface CanvasEndpoint {
  id: string;
  position?: CanvasPoint;
}
export type CanvasElement =
  | {
      kind: "shape";
      shape: "rect" | "ellipse" | "diamond" | "triangle";
      bounds: CanvasBounds;
      text?: string;
      filled?: boolean;
    }
  | {
      kind: "connector";
      source: CanvasEndpoint;
      target: CanvasEndpoint;
      mode?: "straight" | "orthogonal" | "curve";
    }
  | { kind: "frame"; bounds: CanvasBounds; title?: string };
/** Bound to one mounted Edgeless view. Navigation disposes its resources. */
export interface Canvas {
  readonly docId: string;
  readonly workspaceId: string;
  readonly active: boolean;
  readonly readonly: boolean;
  readonly suspended: boolean;
  viewport(): CanvasViewport;
  setViewport(center: CanvasPoint, zoom: number): void;
  onViewportChange(fn: (view: CanvasViewport) => void): Disposable;
  selection(): string[];
  select(ids: string[]): void;
  onSelectionChange(fn: (ids: string[]) => void): Disposable;
  /** Unmodified click or tap on an unlocked element with the selection tool. */
  onActivate(fn: (id: string) => void, flavour?: string): Disposable;
  outlineImages(captionPrefix: string): Disposable;
  /** Mount a sibling overlay. --affine-canvas-inset-top tracks the header. */
  mount(element: HTMLElement): Disposable;
  suspendInput(): Disposable;
  blocks(flavour?: string): string[];
  contains(id: string): boolean;
  /** Native shapes, shape-to-shape connectors and frames. */
  elements(kind?: CanvasElement["kind"]): string[];
  element(id: string): CanvasElement | undefined;
  /** Requires doc.transact. Omitted labels and fill stay unchanged on update. */
  insertElement(doc: DocHandle, input: CanvasElement): string;
  updateElement(doc: DocHandle, id: string, input: CanvasElement): void;
  /** Disconnect attached connectors first. Populated frames are protected. */
  removeElement(doc: DocHandle, id: string): void;
  locked(id: string): boolean;
  /** Axis-aligned outer bounds of elements, including rotated objects. */
  bounds(): { id: string; x: number; y: number; w: number; h: number }[];
  /** Store image bytes before starting a document transaction. */
  storeImage(doc: DocHandle, image: Blob): Promise<string>;
  /** Image mutations require doc.transact and share its Undo boundary. */
  insertImage(doc: DocHandle, image: CanvasImage): string;
  updateImage(doc: DocHandle, id: string, image: CanvasImage): void;
  replaceImageSource(doc: DocHandle, id: string, sourceId: string): void;
  removeImage(doc: DocHandle, id: string): void;
}
export interface PluginContext {
  plugin: { id: string; version: string };
  readonly ai: AI;
  readonly signal: AbortSignal;
  readonly env: Readonly<{
    platform: Platform;
    affineVersion: string;
    sdkVersion: "1.0.0";
  }>;
  log: Console;
  canvas: {
    current(): Canvas | undefined;
    /** Switch the active view and wait for its canvas. Rejects on navigation. */
    open(options?: { signal?: AbortSignal }): Promise<Canvas>;
    /** Fires when the canvas mounts, unmounts or changes writability. */
    onDidChange(fn: (canvas?: Canvas) => void): Disposable;
  };
  tasks: {
    /** Idle, cooperative tasks. Use createWorker for CPU-heavy computation. */
    run<T>(
      name: string,
      fn: (signal: AbortSignal) => T | Promise<T>,
      options?: { signal?: AbortSignal },
    ): Promise<T>;
  };
  diagnostics: {
    measure<T>(name: string, fn: () => T | Promise<T>): Promise<T>;
    snapshot(): {
      running: number;
      queued: number;
      subscriptions: number;
      timings: Timing[];
    };
  };
  subscriptions: Disposable[];
  onDispose(fn: () => void): Disposable;
  assetUrl(path: string): string;
  createWorker(path: string): Worker;
  clipboard: {
    readText(): Promise<string>;
    writeText(text: string): Promise<void>;
  };
  files: {
    /** Invoke during a user gesture. Cancellation returns an empty list. */
    pick(options?: {
      accept?: string[];
      multiple?: boolean;
      signal?: AbortSignal;
    }): Promise<File[]>;
    /** Request a browser download or Android Save as. Rejects on bridge errors.
     * Resolution does not prove a file was written; the user may cancel. */
    save(name: string, data: Blob): Promise<void>;
    share(
      name: string,
      data: Blob,
    ): Promise<"shared" | "cancelled" | "unsupported">;
  };
  commands: {
    has(id: string): boolean;
    list(): Command[];
    available(
      surface: Surface,
    ): { id: string; title: string; aliases: string[]; icon?: string }[];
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
    /** Includes the endpoints and intervening blocks of a multi-block range. */
    getAll(): Selection[];
    isCurrent(expected: Selection[]): boolean;
    onDidChangeAll(fn: (targets: Selection[]) => void): Disposable;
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
    local: {
      /** Total origin usage and quota, when reported by the browser. */
      estimate(): Promise<{ usage?: number; quota?: number }>;
      /**
       * Write-only access to a version 1 collection without history. On dispose,
       * workspace close or plugin shutdown, synchronously capture a final batch
       * once. Return undefined when clean. Await commit for acknowledgement;
       * browsers cannot guarantee async writes after process termination.
       */
      writer(
        name: string,
        onClose: () => LocalChange[] | undefined,
      ): LocalWriter;
      /** Device-local, scoped to this plugin, account and workspace. */
      open(
        name: string,
        options?: {
          version?: number;
          /** Prior versions per key, 0 to 20. Deleting a key also removes its history. */
          history?: number;
          /** Synchronous, atomic upgrade. Prior-format history is discarded on success. */
          migrate?: (
            key: string,
            value: LocalValue,
            previousVersion: number,
          ) => LocalValue;
        },
      ): Promise<LocalCollection>;
    };
    device: ObservableStorage;
    workspace: ObservableStorage;
    blobs: {
      watch(key: string, callback: (state: BlobState) => void): Disposable;
      retry(key: string): Promise<void>;
      listLocal(): Promise<{ key: string; size: number; mime: string }[]>;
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
    canRead(
      ws: Workspace,
      id: string,
      options?: { signal?: AbortSignal },
    ): Promise<boolean>;
    title(ws: Workspace, id: string): string | undefined;
    current(): Promise<DocHandle | undefined>;
    open(ws: Workspace, id: string, blockId?: string): void;
    onDidChangeActive(fn: (ws: Workspace | undefined) => void): Disposable;
    /** V8 hosts exclude Trash. Trash and restore invalidate the document
     * via onDidChange; reacquire handles after a restore. */
    list(ws: Workspace): string[];
    scan(
      ws: Workspace,
      options?: {
        ids?: string[];
        textRuns?: boolean;
        concurrency?: number;
        signal?: AbortSignal;
      },
    ): AsyncIterable<ScanResult>;
    /** Detached, local snapshots without opening a closed document. Missing or
     * incomplete local data returns undefined. Empty Change lists invalidate
     * all snapshots for that document. */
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
    appearance(): Appearance;
    onAppearanceChange(callback: (appearance: Appearance) => void): Disposable;
    /** Close the host panel or mobile sheet containing a plugin mount. */
    dismiss(element: HTMLElement): boolean;
    controls: {
      /** Keyboard-enabled menu trigger. The host manages focus and dismissal. */
      menu(label: string, actions: ControlAction[]): HTMLButtonElement;
      toolbar(label: string, actions: ControlAction[]): HTMLDivElement;
      searchableList(
        label: string,
        actions: ControlAction[],
        empty: string,
      ): HTMLDivElement;
      /** Auto-fit columns collapse to the width of the containing pane. */
      layout(
        children: HTMLElement[],
        options?: { minColumnWidth?: number },
      ): HTMLDivElement;
      field(
        label: string,
        options?: {
          value?: string;
          type?: "text" | "search" | "number" | "url";
        },
      ): HTMLInputElement;
      textarea(label: string, value?: string): HTMLTextAreaElement;
      button(
        label: string,
        options?: {
          kind?: "default" | "primary" | "danger";
          submit?: boolean;
          onClick?: () => unknown;
        },
      ): HTMLButtonElement;
    };
    /** Offsets in one logical line of rich text. No document or history writes. */
    decorateText(options: {
      ranges(text: string): Iterable<{ start: number; end: number }>;
      tone?: "accent" | "warning" | "success";
      click?(text: string): void;
    }): Disposable;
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
      mount: (el: HTMLElement, panel: Panel) => Disposable,
      options?: {
        /** Anchor to an active block on desktop; fall back to a centered dialog. */
        blockId?: string;
        width?: number;
        sheet?: boolean;
      },
    ): Panel;
    injectStyle(css: string): Disposable;
    createSandbox(): Disposable & {
      frame: HTMLIFrameElement;
      port: MessagePort;
    };
  };
  net: { fetch(url: string, init?: RequestInit): Promise<Response> };
  plugins: {
    exports<T>(id: string): T;
    status(id: string): ProviderStatus;
    onDidChange(id: string, fn: (provider: ProviderStatus) => void): Disposable;
    call<T extends Json = Json>(
      id: string,
      method: string,
      ...args: Json[]
    ): Promise<T>;
  };
}
