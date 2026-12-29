import type {
  AIAvailability,
  AIChatRequest,
  AIErrorCode,
  AIQuota,
  AIRequest,
  AITool,
  AIToolDisplay,
  AIUsage,
  Disposable,
  DocHandle,
  Json,
  IsolatedScalar,
  Manifest,
  NoteAccessAction,
  NoteAccessScope,
  Platform,
  PluginContext,
  PluginModule,
  Reference,
  ScopedPluginContext,
  SearchHit,
  SemanticSearchHit,
} from "@hashieh-ext/api";

/** Answers one `stream`, `generate` or `chat`. */
export interface TestAIResponse {
  /** The text, in pieces. A piece with `wait` arrives once that settles. */
  chunks?: (string | { text: string; wait?: Promise<unknown> })[];
  /** For `chat`. Input that does not fit the schema tests `invalid_output`. */
  toolCalls?: { id: string; name: string; input?: unknown }[];
  /** For `chat` with a `responseSchema`. */
  object?: unknown;
  usage?: AIUsage;
  /** Instead of all of the above: what the host gets from its AI adapter. */
  events?: unknown[];
  outcome?: "complete" | "interrupted" | AIErrorCode;
  /** With the outcome `rate_limited`. */
  retryAfterMs?: number;
  wait?: Promise<void>;
}
export interface TestAI {
  /** What the host sent: `prompt` and `context`, or the parts of a chat. */
  readonly calls: readonly (Pick<AIRequest, "prompt" | "context"> &
    Pick<AIChatRequest, "instructions" | "messages" | "tools" | "responseSchema"> & {
      signal: AbortSignal;
      scope: { account: string; workspaceId: string; docId?: string };
    })[];
  enqueue(response: TestAIResponse): void;
  /**
   * The default is `{ available: true }`, an older server without `chat`. Set
   * `chat: true` to test it. Changes reach `ai.onDidChangeAvailability`.
   */
  setAvailability(value: AIAvailability): void;
  /** What `ai.quota()` returns. Undefined at first. */
  setQuota(value: AIQuota | undefined): void;
  /** What `ai.openChat` put into the message box. Nothing of it was sent. */
  readonly drafts: readonly { prompt: string; context: string }[];
  /** `false` makes `ai.openChat` find no chat, as where AI is turned off. */
  setChat(isThere: boolean): void;
  /** For `search.semantic`, which is unavailable until you set them. */
  setSearchHits(value: SemanticSearchHit[] | undefined): void;
}
export function createAI(): TestAI;

export interface TestHTTPResponse {
  /** Answer only a request to this address. Default: any address. */
  url?: string;
  /** Answer only this method. Default: any method. */
  method?: string;
  /** Default: 200. */
  status?: number;
  headers?: Record<string, string>;
  /** Text, bytes, or a value that is sent as JSON. */
  body?: string | Uint8Array<ArrayBuffer> | ReadableStream | Json;
  /** Answer once this settles, for example to test aborts and timeouts. */
  wait?: Promise<unknown>;
  /** `false` fails as a service that does not allow the app's origin does. */
  cors?: boolean;
}
export interface TestHTTPCall {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string;
  signal: AbortSignal;
}
export interface TestHTTP {
  /** Every request that reached the network, redirects included. */
  readonly calls: readonly TestHTTPCall[];
  /** Each response answers one request: the first in line that matches. */
  enqueue(response: TestHTTPResponse): void;
  /**
   * Answers every matching request that has no queued response, such as a
   * service that stays limited. The newest matching route wins.
   */
  respond(
    matcher: string | RegExp | ((call: TestHTTPCall) => boolean),
    response:
      | TestHTTPResponse
      | ((
          request: Request,
          call: TestHTTPCall,
        ) => TestHTTPResponse | Response | Promise<TestHTTPResponse | Response>),
  ): void;
  /** Answers requests without a queued response. For a server of your own on
   * this machine, pass `(request) => fetch(request)`. */
  handle(callback: (request: Request) => Response | Promise<Response>): void;
}
/** Services for `ctx.net.fetch`. Without this, every request fails. */
export function createHTTP(): TestHTTP;

/** The user's side of permissions that a plugin asks for while it runs. */
export interface TestPermissions {
  /** The questions so far, such as "storage" or "net:api.example.org". */
  readonly asked: readonly string[];
  /**
   * The answer to later questions. Default: false. With a promise, a question
   * stays open until it settles, as while the user has not decided.
   */
  answer(allow: boolean | Promise<boolean>): void;
  /**
   * Change a permission of the plugin `id` as the user can in Settings. Without
   * an ID, of the first plugin that runs.
   */
  set(permission: string, allowed: boolean, id?: string): void;
}

export type TestTool = Omit<AITool, "scope" | "run" | "confirm" | "onSettled"> & {
  scope?: "document" | "workspace";
  revision: string;
  owner: { id: string; name: string; version: string };
};
export interface TestProposalState {
  id: string;
  status:
    | "pending"
    | "reviewing"
    | "applying"
    | "applied"
    | "undone"
    | "rejected"
    | "stale"
    | "expired"
    | "failed";
  owner: TestTool["owner"];
  summary: string;
  /** Of a `propose-action` tool, or a request with an action alone. */
  isAction?: boolean;
  /** Missing if it is about several documents, or about none. */
  document?: { id: string; title: string };
  expiresAt: number;
  /** The server did not answer, so nothing has happened. Approve it again. */
  /** "incomplete" has failed, but changed notes first. Undo still works. */
  notice?: "offline" | "timeout" | "undo-failed" | "incomplete";
}
export interface TestDocumentPreview {
  document: { id: string; title: string };
  changes: { type?: string; target: string; label?: string; before: Json; after: Json }[];
}
export interface TestReview {
  readonly id: string;
  readonly preview: Partial<TestDocumentPreview> & {
    summary: string;
    /** Instead of `document` and `changes` if there are several. */
    documents?: TestDocumentPreview[];
    details?: { label: string; value: string }[];
  };
  state(): TestProposalState | undefined;
  approve(): Promise<TestProposalState | undefined>;
  reject(): void;
  /** The Undo button of the dialog. */
  undo(): Promise<TestProposalState | undefined>;
}
export interface TestTools {
  /** `withoutNote` is the page of the chat, which has no note beside it. */
  list(options?: { withoutNote?: boolean }): TestTool[];
  invoke(
    tool: TestTool,
    input: Json,
    options?: {
      signal?: AbortSignal;
      requestId?: string;
      withoutNote?: boolean;
      /** Gets the `display` of the result, which is not part of the answer. */
      onDisplay?(display: AIToolDisplay): void;
    },
  ): Promise<Json>;
  proposal(id: string): TestProposalState | undefined;
  review(id: string): TestReview | undefined;
  /** The open reviews, also those that a plugin asked for with `ctx.ai.review`. */
  reviews(): TestReview[];
  /** As the Stop button: ends running calls. Finished proposals can still be reviewed. */
  cancel(): void;
  /**
   * As if this changed in the editor. "session" is the account or the note, and
   * voids every running call. "document" and "selection" void what `dependsOn`
   * them. All of these, and any other change of the editor, which is the
   * default, void a call that is preparing an edit. A finished proposal stays.
   */
  invalidate(change?: "session" | "document" | "selection" | "editor"): void;
}

export interface TestRelease {
  manifest: Manifest;
  /**
   * Supply a new instance for each editor or restart, instead of running built
   * code. Without it, `files["dist/renderer.js"]` runs, with the shared modules
   * of the host.
   */
  create?(): PluginModule;
  /** Factory for a notes.scoped release. Mutually exclusive with create(). */
  createScoped?(): {
    activate(context: ScopedPluginContext): unknown;
  };
  /**
   * The other files of the package by their path, as a server lists them:
   * settings schema, texts, assets and workers. See `releaseFromDirectory`.
   */
  files?: Record<string, string | Uint8Array>;
}
/**
 * The built plugin in a folder, after `hashieh-plugin build`, or in a packed
 * one: its manifest and every file of the package.
 */
export function releaseFromDirectory(directory: string): Promise<
  Required<Pick<TestRelease, "manifest">> & { files: Record<string, Uint8Array> }
>;

/** A test harness can decide a host confirmation. No part of this hook
 * or its answer is supplied to an isolated program. */
export interface TestIsolatedReview {
  id: string;
  packageDigest: string;
  command: string;
  output: IsolatedScalar;
  write?: { key: string; previous: IsolatedScalar | null; value: IsolatedScalar };
}

/** Synthetic trusted answers for notes.scoped. The host still checks rights. */
export interface TestNoteReview {
  /** IDs from the native picker. Omit to dismiss it. Current and workspace
   * scopes do not show a picker and go directly to approve(). */
  selection?: readonly string[];
  approve(question: {
    pluginId: string;
    workspaceId: string;
    scope: NoteAccessScope;
    actions: NoteAccessAction[];
    target?: { id: string; label: string };
    notes: Array<{ id: string; label: string }>;
    sample: boolean;
    signal: AbortSignal;
  }): boolean | Promise<boolean>;
}

/** One installed plugin of an editor, as Settings shows it. */
export interface TestPlugin {
  readonly id: string;
  readonly manifest: Manifest;
  readonly status:
    | "active"
    | "enabled"
    | "disabled"
    | "blocked"
    | "failed"
    | "activating"
    | "pending reload"
    | "crashed";
  /** Why it does not run. */
  readonly reason: string | undefined;
  /** Requires an active general renderer. */
  readonly context: PluginContext;
  /** Requires an active notes.scoped renderer. No general note handles. */
  readonly scopedContext: ScopedPluginContext;
  /** Requires dom: true. Revoked on disposal, plugin stop or restart.
   * Without a registered answer note requests are dismissed. */
  reviewNotes(review: TestNoteReview): Disposable;
  /** Requires dom: true and worker: "threads". The package must contain
   * only a manifest and files["dist/program.json"], without create(). */
  runIsolated(
    command: string,
    review: (question: TestIsolatedReview) => boolean | Promise<boolean>,
  ): Promise<void>;
  readonly exports: unknown;
  /** Turn it on. Rejects with the reason if it cannot run. */
  enable(): Promise<void>;
  /** Turn it off, with every plugin that requires it. */
  disable(): Promise<void>;
  /** Uninstall it, and delete its data on this device. */
  remove(): Promise<void>;
  /** Go back to the release before the last install. */
  rollback(): Promise<void>;
}

/** What happens to the notes of one editor, by note ID. */
export interface TestDocs {
  /** Move to the Trash, as the user does. */
  trash(id: string): void;
  restore(id: string): void;
  /** The content of a "missing" or "partial" note arrives from the server. */
  deliver(id: string): void;
  /** As `setReadable`, for one note. */
  setReadable(id: string, value: boolean): void;
  setWritable(id: string, value: boolean): void;
}

/** One slot or view of a plugin on the test page. */
export interface TestMount extends Disposable {
  /** Holds what the plugin drew. */
  readonly element: HTMLElement;
  /** A view's title: the one in the manifest, or what it set. */
  readonly title: string;
  /** A view's parameters, also after its `setParams`. */
  readonly params: Record<string, string>;
  /**
   * Change some props, such as `docId` when the user goes to another note. The
   * view's `update` gets them all; without one it is mounted again. Throws
   * what the mount threw.
   */
  update(props: Record<string, unknown>): void;
  /** What `view.visible` says, and what `onDidChangeVisibility` reports. */
  setVisible(visible: boolean): void;
}
/** A detached copy of the proposed change shown by the app's review. */
export interface TestChange {
  readonly kind: string;
  readonly plugin: { id: string; name: string };
  readonly workspace: { id: string; name: string };
  readonly account?: { id: string; name: string };
  readonly [field: string]: unknown;
}

export interface TestClient {
  /** Synthetic signed-in ID, 1–128 ASCII letters, digits, dot, dash or underscore. "local" is reserved. */
  account?: string;
  /** Platform offered to catalog and host. Defaults to web. No native OS services are simulated. */
  platform?: Platform;
  /** Features that this editor reports as unsupported through env.supports(). */
  unsupported?: readonly string[];
  /** Override app change reviews for this editor. Only literal true accepts. */
  reviewChange?: (proposal: TestChange) => boolean | Promise<boolean>;
}

export interface TestEditor extends Disposable {
  readonly name: string;
  /** Session ID, "local" by default or "test-account" when the AI fixture is enabled. */
  readonly account: string;
  readonly platform: Platform;
  /** Of the first installed plugin. See `plugin(id)`. */
  readonly context: PluginContext;
  /** Requires an active notes.scoped renderer. No general note handles. */
  readonly scopedContext: ScopedPluginContext;
  /** The current note. Throws if the first renderer uses notes.scoped. */
  readonly doc: DocHandle;
  readonly exports: unknown;
  plugin(id: string): TestPlugin;
  readonly tools: TestTools;
  readonly permissions: TestPermissions;
  readonly docs: TestDocs;
  /** The ID of the note that the editor shows. */
  readonly docId: string;
  /** Show another note, as a click on its link does. */
  navigate(docId: string): Promise<void>;
  /**
   * Explicit approval of these fixture revisions. A plugin and the ones it
   * requires can come in one call, in any order. Requires a reachable catalog.
   * With `enable: false` the server only lists them, and `plugin(id).enable()`
   * approves one later.
   */
  install(
    release: TestRelease | TestRelease[],
    options?: { corrupt?: boolean; enable?: boolean },
  ): Promise<void>;
  /** Recreate the host while retaining this profile's storage and notes. */
  restart(): Promise<void>;
  /** `plugin(id).rollback()` of the plugin that has an earlier release. */
  rollback(): Promise<void>;
  undo(): void;
  redo(): void;
  setOnline(value: boolean): void;
  /**
   * Let this device ("local") or the server refuse what this editor changes,
   * until you call it again without a code. The changes are kept, and
   * `watchDelivery` reports a PluginError with this code.
   */
  failDelivery(
    stage: "local" | "server",
    code?: "quota" | "permission_denied" | "limit" | "unavailable",
  ): void;
  setReadable(value: boolean): void;
  setWritable(value: boolean): void;
  /**
   * Select blocks, or text in them: a block ID, `{ id, offset, length }`, or
   * several. An empty list clears the selection. Needs `dom: true`.
   */
  select(targets: TestSelection | TestSelection[]): void;
  /**
   * Run a command as the user does from this surface, on the current
   * selection. Rejects if it is not offered there. Surfaces other than
   * "palette" need `dom: true`.
   */
  runCommand(
    id: string,
    surface?: "palette" | "slash" | "more" | "toolbar" | "mobile" | "shortcut",
  ): Promise<unknown>;
  /** The panels, dialogs and notices that the host shows. Needs `dom: true`. */
  /**
   * Show a slot or view that an installed plugin registered, by the ID of its
   * manifest entry or a slot's name, as the app does when the user opens it:
   * it activates the plugin first. Needs `dom: true`. The host's own rules apply: `update` keeps the elements,
   * and disabling the plugin disposes the view. A slot beside a note gets
   * `docId` and `workspaceId`, a view its `params`, `workspaceId` and `view`;
   * `props` adds or replaces them.
   */
  mount(id: string, props?: Record<string, unknown>): Promise<TestMount>;
  readonly ui: TestUI;
  /** With `canvas: true`, what a user does on the canvas of the note. */
  readonly canvas: TestCanvas;
  /** The device of this editor, as a full or failing one behaves. */
  readonly storage: TestDeviceStorage;
  /** The server refuses sync with this message, until called without one. */
  failSync(message?: string): void;
}
export interface TestCanvas {
  /** Select elements and blocks of the canvas. */
  select(ids: string | string[]): void;
  readonly selected: string[];
  /** Lock or unlock, as the user does from the toolbar. */
  lock(id: string, locked?: boolean): void;
  /** Leave for a page without an editor. `navigate` comes back. */
  navigateAway(): void;
  /**
   * A stroke in canvas coordinates: down at the first point, a move to each
   * next one, then up. The canvas tool of the plugin gets it as from the app.
   * `end: "cancel"` is what a browser sends when it takes a touch over.
   */
  pointer(stroke: {
    type?: "mouse" | "touch" | "pen";
    points: [x: number, y: number][];
    pressure?: number;
    pointerId?: number;
    end?: "up" | "cancel" | "none";
    shiftKey?: boolean;
    ctrlKey?: boolean;
    altKey?: boolean;
    metaKey?: boolean;
  }): void;
}
export interface TestDeviceStorage {
  /** The most bytes this device may keep, or `undefined` for no limit. */
  setQuota(bytes: number | undefined): void;
  /**
   * Fail local writes or reads, or file transfers, until `recover()`. The
   * default code is "unavailable".
   */
  fail(
    kind: "write" | "read" | "upload" | "download",
    code?: "quota" | "permission_denied" | "limit" | "unavailable",
  ): void;
  /** End every `fail`. */
  recover(): void;
  /**
   * The browser drops what this device stored, with whatever had not reached
   * the server; the plugins start again and `sync()` brings the notes back.
   */
  evict(): Promise<void>;
  /** Bytes that this device keeps. */
  used(): number;
}

export type TestSelection =
  | string
  | { id: string; offset?: number; length?: number; kind?: "block" | "text" };

/**
 * One dialog or panel. Controls are found by their accessible name, also in open
 * shadow roots. `click` and `fill` throw for a control that a person cannot use.
 */
export interface TestPanel {
  readonly element: HTMLElement;
  readonly title: string;
  /** What a person can read in it. */
  readonly text: string;
  readonly open: boolean;
  click(name: string): void;
  fill(name: string, value: string | number | boolean | File | File[]): void;
  close(): void;
}
export interface TestUI {
  readonly body: HTMLElement;
  /** Open ones, the newest last. */
  panels(): TestPanel[];
  notices(): { element: HTMLElement; text: string; click(name: string): void }[];
  /**
   * Answer the file chooser that `ctx.files.pick`, `pickDirectory` or a file
   * field opened; it waits for one. No files stands for Cancel.
   */
  chooseFiles(files?: File | File[]): Promise<void>;
  /** Press a button, option or checkbox of the newest dialog, else anywhere. */
  click(name: string): void;
  /**
   * Type into a field of the newest dialog, else anywhere, set a checkbox to
   * `true` or `false`, choose an option by its value or text, or choose files.
   * The field gets the focus.
   */
  fill(name: string, value: string | number | boolean | File | File[]): void;
  /**
   * Press a key where the focus is, or in the newest dialog. If no handler
   * prevents it, Enter submits the form of a field or presses the button that has
   * the focus, Space presses a button or checkbox, and Escape closes a modal
   * dialog. Text is not typed. Throws if the focus is in another editor: press or
   * fill something in this one first. A letter, a digit and a named key such as
   * `Enter` send their `code` too. Pass that of another key yourself.
   */
  press(key: string, modifiers?: { code?: string; ctrlKey?: boolean; shiftKey?: boolean; altKey?: boolean; metaKey?: boolean }): void;
  /** Resolves with the first truthy result, or nonempty list, of `check`. */
  waitFor<T>(check: () => T, options?: { timeout?: number }): Promise<NonNullable<T>>;
}

/** A block of a test note. */
export interface TestBlock {
  flavour: string;
  id?: string;
  /** A string `text` becomes rich text. */
  props?: Record<string, Json>;
  children?: TestBlock[];
}
export interface TestNote {
  title?: string;
  /** Paragraphs by block ID, in this order. */
  paragraphs?: Record<string, string>;
  /** More blocks, after the paragraphs, in the note of the page. */
  blocks?: TestBlock[];
  /**
   * "open" (the default): loaded. "closed": on the device, not loaded.
   * "missing": listed, but its content is not on the device yet. "partial":
   * only part of it is. `docs.deliver(id)` brings the rest.
   */
  state?: "open" | "closed" | "missing" | "partial";
  trashed?: boolean;
  /** Default: true. */
  readable?: boolean;
  writable?: boolean;
}

/**
 * Answers for `ctx.search`. Without them it fails with `unavailable`. The host
 * still leaves out notes in Trash and refused notes.
 */
export interface TestSearch {
  readonly calls: readonly (
    | { text: string; options: object }
    | { references: object }
  )[];
  respond(
    items: SearchHit[] | ((text: string, options: object) => SearchHit[] | Promise<SearchHit[]>),
  ): void;
  references(
    items: Reference[] | ((query: object) => Reference[] | Promise<Reference[]>),
  ): void;
  /** As while the index is built; `onDidChangeIndex` hears about it. */
  setIndexing(value: boolean): void;
}

export interface TestWorkspace extends Disposable {
  readonly search: TestSearch;
  /** Each editor has a separate device. Same explicit account IDs share
   * private user data. Without an explicit ID, equal names share it. */
  editor(name: string, client?: TestClient): Promise<TestEditor>;
  /** Deliver queued writes and resolve the online sync barriers. The same
   * Yjs update packet can be sent 1–16 times in each direction. */
  sync(options?: { copies?: number }): Promise<void>;
  /** The shared modules of plugins: `yjs`, `lit`, `react` and the others. */
  readonly modules: Readonly<Record<string, any>>;
  /** What `ctx.net.fetch` reaches. `options.http`, or a new fixture. */
  readonly http: TestHTTP;
  readonly ai: TestAI | undefined;
  /** The AFFiNE version and script hashes of the host under test. */
  readonly host: {
    readonly affine: string;
    readonly yjs: string;
    readonly sha256: Readonly<Record<string, string>>;
  };
}
/**
 * Fails if a plugin holds more each time `action` runs, for example opening
 * and closing a view, and names what was left by the kinds in
 * `diagnostics.snapshot().resources`, or `task:<name>` for tasks that do not
 * end. It runs `action` once to warm up, then `cycles` more times, 10 by
 * default. Then it waits for tasks until none has ended for 2 seconds. Works
 * with any plugin context.
 */
export function expectNoLeaks(
  plugin: PluginContext | TestEditor | TestPlugin,
  action: () => unknown,
  options?: { cycles?: number },
): Promise<void>;
/**
 * A server and its editors, run by the host of this package.
 */
export function createWorkspace(options?: {
  /** Run the host of a BetterAFFiNE checkout instead, to develop the host. */
  checkout?: string;
  /** The paragraphs of the note `doc`, by block ID. */
  paragraphs?: Record<string, string>;
  /** Notes by ID. `doc` is shown first, if it is open. */
  docs?: Record<string, TestNote>;
  ai?: TestAI;
  http?: TestHTTP;
  /**
   * A page from happy-dom (add it to your devDependencies): the app's note
   * services, the editor's selection, panels and notices. Nothing is drawn.
   * The internals tier needs it, for `ctx.services` and `ctx.framework`.
   */
  dom?: boolean;
  /**
   * As `dom`, and the app's own surface: elements, frames, connectors, locks,
   * canvas tools and Undo, on a canvas of 1440 by 900. Nothing is drawn.
   */
  canvas?: boolean;
  /**
   * Run `ctx.createWorker` in node:worker_threads. A worker has messages,
   * transfers, errors and `terminate()`, and no DOM or `importScripts`.
   */
  worker?: "threads";
}): Promise<TestWorkspace>;

/** One scheduled occurrence. Retries and duplicates retain the same key. */
export interface TestDelivery {
  readonly schedule: string;
  readonly key: string;
  readonly scheduledAt: number;
  readonly now: number;
  readonly elapsed: number;
  /** Starts at 1. Duplicating an attempt preserves its number. */
  readonly attempt: number;
  readonly duplicate: boolean;
  /** Aborted when the schedule or its timeline is disposed. */
  readonly signal: AbortSignal;
}

export type TestHandler = (delivery: TestDelivery) => void | Promise<void>;

export interface TestSchedule {
  /** Wall-clock instant in milliseconds since the Unix epoch. */
  at: number;
  /** Positive interval in milliseconds. Omit for a one-time event. */
  every?: number;
  /** When several slots are due, deliver all, just the latest, or only
   * an occurrence due exactly now. Defaults to all. */
  missed?: "all" | "latest" | "skip";
  /** After each failed attempt, wait this many elapsed milliseconds.
   * Up to 32 entries. An exhausted failure rejects advance(). */
  retryDelays?: readonly number[];
}

/** Explicit input for test handlers. Never patches global clocks or timers. */
export interface TestTimeline extends Disposable {
  /** Wall-clock milliseconds since the epoch. */
  readonly now: number;
  /** Monotonic milliseconds since creation. */
  readonly elapsed: number;
  /** Up to 256 named schedules. Dispose a registration to cancel its retries
   * and disable all replays, including one-time events that already ran. */
  schedule(
    id: string,
    options: TestSchedule,
    run: TestHandler,
  ): Disposable & { readonly signal: AbortSignal };
  /** Await all due deliveries in order, moving both clocks forward.
   * Omitting ms delivers what is due now. Up to 10,000 attempts per call. */
  advance(ms?: number): Promise<readonly TestDelivery[]>;
  /** Move both clocks without waking a handler. */
  sleep(ms: number): void;
  /** Adjust wall time only. Does not rewind an existing schedule. */
  setTime(now: number): void;
  /** Redeliver one issued attempt to its handler or a second consumer,
   * without changing the schedule or starting a retry. */
  duplicate(delivery: TestDelivery, run?: TestHandler): Promise<TestDelivery>;
}

/** Starts at midnight 1 January 2026 UTC by default. Give nonnegative
 * integral milliseconds for all instants and durations. */
export function createTimeline(options?: { now?: number }): TestTimeline;
