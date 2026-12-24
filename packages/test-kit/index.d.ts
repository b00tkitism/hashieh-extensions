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
  Manifest,
  Json,
  PluginContext,
  PluginModule,
  SemanticSearchHit,
} from "@affine-ext/api";

/** Answers one `stream`, `generate` or `chat`. */
export interface TestAIResponse {
  /** The text, in pieces. */
  chunks?: string[];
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
  /** The answer to later questions. Default: false. */
  answer(allow: boolean): void;
  /** Change a permission as the user can in Settings. */
  set(permission: string, allowed: boolean): void;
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
  /**
   * The other files of the package by their path, as a server lists them:
   * settings schema, texts, assets and workers. See `releaseFromDirectory`.
   */
  files?: Record<string, string | Uint8Array>;
}
/**
 * The built plugin in a folder, after `affine-plugin build`, or in a packed
 * one: its manifest and every file of the package.
 */
export function releaseFromDirectory(directory: string): Promise<
  Required<Pick<TestRelease, "manifest">> & { files: Record<string, Uint8Array> }
>;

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
  /** Throws if it does not run. */
  readonly context: PluginContext;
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

export interface TestEditor extends Disposable {
  readonly name: string;
  /** Of the first installed plugin. See `plugin(id)`. */
  readonly context: PluginContext;
  /** The note that the editor shows, as that plugin sees it. */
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
  readonly ui: TestUI;
}

export type TestSelection =
  | string
  | { id: string; offset?: number; length?: number; kind?: "block" | "text" };

/** One dialog or panel. Controls are found by their accessible name. */
export interface TestPanel {
  readonly element: HTMLElement;
  readonly title: string;
  readonly text: string;
  readonly open: boolean;
  click(name: string): void;
  fill(name: string, value: string | number | boolean): void;
  close(): void;
}
export interface TestUI {
  readonly body: HTMLElement;
  /** Open ones, the newest last. */
  panels(): TestPanel[];
  notices(): { element: HTMLElement; text: string; click(name: string): void }[];
  /** In the newest dialog, else anywhere in the editor. */
  click(name: string): void;
  fill(name: string, value: string | number | boolean): void;
  press(key: string, modifiers?: { ctrlKey?: boolean; shiftKey?: boolean; altKey?: boolean; metaKey?: boolean }): void;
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

export interface TestWorkspace extends Disposable {
  /** Each editor has its own IndexedDB, localStorage and notes. */
  editor(name: string): Promise<TestEditor>;
  /** Deliver queued writes and resolve the online sync barriers. */
  sync(): Promise<void>;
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
  context: PluginContext,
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
   */
  dom?: boolean;
}): Promise<TestWorkspace>;
