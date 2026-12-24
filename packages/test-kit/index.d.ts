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
  /** Supply a new instance for each editor or restart. */
  create(): PluginModule;
}
export interface TestEditor extends Disposable {
  readonly name: string;
  readonly context: PluginContext;
  readonly doc: DocHandle;
  readonly exports: unknown;
  readonly tools: TestTools;
  readonly permissions: TestPermissions;
  /** Explicit approval of the fixture revision. Requires a reachable catalog. */
  install(release: TestRelease, options?: { corrupt?: boolean }): Promise<void>;
  /** Recreate the host while retaining this profile's storage and document. */
  restart(): Promise<void>;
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
}
export interface TestWorkspace extends Disposable {
  /** Each editor has its own IndexedDB, localStorage and Yjs document. */
  editor(name: string): Promise<TestEditor>;
  /** Deliver queued writes and resolve the online sync barriers. */
  sync(): Promise<void>;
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
/** Development only. Requires an installed checkout of the matching AFFiNE fork. */
export function createWorkspace(options: {
  checkout: string;
  paragraphs?: Record<string, string>;
  ai?: TestAI;
  http?: TestHTTP;
}): Promise<TestWorkspace>;
