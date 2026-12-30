import type { Disposable, Workspace } from "./common.js";
import type { StructuredReference } from "./native-previews.js";

/** Where a match is, counted in UTF-16 units like `string.slice`. */
export interface SearchHighlight {
  /** `title` counts in `title`, `content` in `blockContent`. */
  field: "title" | "content";
  start: number;
  end: number;
}

/**
 * One note. Every string is plain text exactly as someone wrote it, so it can
 * contain anything that looks like markup. Show it with `textContent`, and
 * build the marks from `highlights`.
 */
export interface SearchHit {
  docId: string;
  title: string;
  /** Higher is better. Compare it only within one query. 0 from a server. */
  score: number;
  /** The block of `blockContent`. Missing if only the title matches. */
  blockId?: string;
  /**
   * An excerpt of about 50 characters around the first match, with `...` where
   * it was cut. For a database row that matches because of the note it links
   * to, this is the title of that note.
   */
  blockContent?: string;
  highlights?: SearchHighlight[];
}

export interface SearchOptions {
  /**
   * `local`, the default, asks the index on this device and works offline.
   * `remote` asks the server's index, if the workspace has one. It does not
   * contain text from content providers, stops after 10,000 notes, and fails
   * with `unavailable` while the server cannot be reached.
   * `combined` requires `combined-search` and notes.read. It merges direct
   * title and content hits in this client, including local provider text.
   * The remote index receives the query and filters, never local snippets.
   * Local workspaces use the device alone. Cloud workspaces must be online.
   * Database rows matched only via another note's title are excluded.
   */
  prefer?: "local" | "remote" | "combined";
  /** Notes per page, 1 to 200 (1 to 100 for combined). Default 50. */
  limit?: number;
  /** From the previous page, with the same text and options. */
  cursor?: string;
  /**
   * Search only these notes. A server gets at most 40 of them, or fewer with
   * many `flavours`. A longer list is applied on this device to all matching
   * notes, which can take dozens of requests.
   */
  docIds?: string[];
  /**
   * Match only blocks of these types. `affine:page` is the title. At most 80
   * with `remote`; more fail with `invalid`.
   */
  flavours?: string[];
  /** Cancels the work in the index too, for example on the next keystroke. */
  signal?: AbortSignal;
}

export interface SearchPage {
  items: SearchHit[];
  /** A combined search could start only one of the two indexes. Show the
   * partial results as such. Start over to try both indexes again. */
  unavailable?: "local" | "remote";
  /** Pass it to get the next page. Missing on the last one. */
  cursor?: string;
  /**
   * This device is still indexing, so notes can be missing. Say that instead
   * of "no results", and search again after `onDidChangeIndex`.
   */
  indexing: boolean;
}

export interface SemanticSearchOptions {
  /** From 1 to 20. The default is 10. */
  limit?: number;
  signal?: AbortSignal;
}

/** A passage of a note. One note can have several. All strings are plain text. */
export interface SemanticSearchHit {
  docId: string;
  /** Missing if the server does not know the block. */
  blockId?: string;
  title: string;
  excerpt: string;
  /** Higher is better. Compare it only within one search. */
  score: number;
}

export interface ContentRequest {
  workspace: string;
  docId: string;
  blockId: string;
  flavour: string;
  /** The file of an image or attachment. */
  blobId?: string;
  /**
   * Aborts when the note changes, the plugin stops, or this call has taken 10
   * seconds. Pass it to everything you await.
   */
  signal: AbortSignal;
}

/**
 * Makes text searchable that AFFiNE does not find itself, such as the content
 * of your own blocks or the text in a file.
 *
 * ```ts
 * const cards = ctx.search.registerContentProvider({
 *   id: "cards",
 *   version: 1,
 *   flavours: ["org.example.study:card"],
 *   async provide({ docId, blockId, signal }) {
 *     const ws = ctx.workspaces.current;
 *     const blocks =
 *       ws && (await ctx.docs.readBlocks(ws, docId, [blockId], { signal }));
 *     return String(blocks?.[0]?.props.answer ?? "");
 *   },
 * });
 * // The answer is in the note, so editing it is enough. Text from elsewhere
 * // needs a call when it changes: cards.invalidate([docId]);
 * ```
 */
export interface ContentProvider {
  /** Unique within your plugin, and the same in each release. */
  id: string;
  /**
   * Notes that did not change are not asked for again, not even after a
   * restart, as long as the providers of all plugins have the same versions.
   * Raise it when `provide` gives other text for the same note. That reads the
   * whole workspace again once.
   */
  version: number;
  /**
   * The block types you have text for. Always name them: without a list the
   * function runs for every block that AFFiNE indexes, and never for custom
   * blocks or those without text of their own, such as `affine:callout`.
   * Changing the list has the same effect as a new version.
   */
  flavours?: string[];
  /**
   * Text to add to this block, or an empty string. At most 4 calls of a plugin
   * run at once in each window. The index keeps the first 100,000 characters.
   *
   * If it rejects or takes longer than 10 seconds, the note is indexed without
   * the text and asked for again at the next start. The first problem is
   * logged and `diagnostics.snapshot().searchProviders` counts all of them, so
   * return an empty string when there is nothing to add.
   */
  provide(request: ContentRequest): string | Promise<string>;
}

export interface ContentRegistration extends Disposable {
  /**
   * The text for these notes is different now, although the notes did not
   * change: a download finished, or you keep it in `ctx.storage`. Only they
   * are read again. Without a list, all notes of the open workspace are.
   */
  invalidate(docIds?: string[]): void;
}

/** A filter or button in an extension's own section of global search.
 * IDs are stable ASCII letters, numbers, dots, dashes, colons or underscores.
 * Labels are plain text in the user's language. */
export interface ResultChoice {
  id: string;
  label: string;
}

export interface GlobalSearchRequest {
  workspace: string;
  query: string;
  /** Absent when the user selected all results. */
  filter?: string;
  limit: number;
  cursor?: string;
  /** Forward to asynchronous work. The host stops waiting after five seconds. */
  signal: AbortSignal;
}

export interface GlobalSearchResult {
  /** Structured rows use GlobalSearchReference and host-resolved text. */
  reference?: never;
  id: string;
  /** Change this whenever the underlying record or what a button does changes. */
  version: string;
  title: string;
  preview?: string;
  /** Include every note the result or its preview derives from. The host
   * checks notes.read and removes the entire result if any note is hidden. */
  docIds?: string[];
  /** Up to four explicit buttons. The host never invokes a default action. */
  actions?: ResultChoice[];
}

/** Check env.supports("record-references-live"). Needs records.read in
 * addition to search.provide. The host resolves current display text and
 * removes the page on an access change. Use static labels for actions. */
export interface GlobalSearchReference
  extends Omit<GlobalSearchResult, "title" | "preview" | "reference"> {
  /** Exact revision returned by the current records.query or records.get. */
  version: string;
  reference: StructuredReference;
  title?: never;
  preview?: never;
}

export interface GlobalSearchPage {
  items: (GlobalSearchResult | GlobalSearchReference)[];
  nextCursor?: string;
}

export interface GlobalSearchAction {
  workspace: string;
  resultId: string;
  version: string;
  actionId: string;
  signal: AbortSignal;
}

export interface ResultProvider {
  id: string;
  label: string;
  filters?: ResultChoice[];
  /** Return stable IDs and ordering. The host asks again before an action.
   * Keep this read-only and observe cancellation. */
  provide(request: GlobalSearchRequest): GlobalSearchPage | Promise<GlobalSearchPage>;
  /** Required for action buttons. Check version against current data again
   * before writing. Sensitive operations still need their own approval. */
  run?(choice: GlobalSearchAction): void | Promise<void>;
}

export interface ResultRegistration extends Disposable {
  /** Stop pending searches and refresh this source in active search views. */
  invalidate(): void;
}

/**
 * Search uses the same index as AFFiNE's own quick search. An edit reaches it
 * after a moment. `supports("search-index")` covers pages, `docs.references`,
 * `onDidChangeIndex` and named content providers.
 */
export interface Search {
  /** Requires search.provide and env.supports("global-search"). Only the
   * native global search invokes providers. Other extensions cannot. */
  registerResultProvider(provider: ResultProvider): ResultRegistration;
  /**
   * Notes that contain the text, best first, and then notes with a database
   * row that links to a note with a matching title. Leaves out notes in Trash
   * and notes that the server refused to this account. A page is only shorter
   * than `limit` if it is the last one or notes disappeared meanwhile. If the
   * index changes between two pages, a note can repeat or be missed.
   */
  query(
    ws: Workspace,
    text: string,
    options?: SearchOptions,
  ): Promise<SearchPage>;
  /**
   * Notes that mean something like the text, best first, also if they use other
   * words. The server compares the text with its AI, so this needs `ai.generate`,
   * a connection and a server that has indexed the workspace for AI. Otherwise
   * it rejects with an `AIError`, mostly `unavailable`. Use `query` then.
   *
   * It finds only notes that this account can read. A new edit takes a while to
   * be found, and text from content providers never is. It takes one of the
   * places for running AI requests. Check `env.supports("semantic-search")`.
   */
  semantic(
    ws: Workspace,
    text: string,
    options?: SemanticSearchOptions,
  ): Promise<SemanticSearchHit[]>;
  /**
   * Fires at most once a second while notes are being indexed, and when that
   * ends. Repeat a query or `docs.references` then. `docs.onDidChange` is too
   * early for that, because it reports an edit before it is indexed.
   */
  onDidChangeIndex(
    ws: Workspace,
    fn: (state: { indexing: boolean }) => void,
  ): Disposable;
  /**
   * Register it in `activate`. If your plugin starts without a provider that
   * it had before, its text is removed from the index. The same happens when
   * the user disables the plugin.
   *
   * Passing only the function is short for a provider for all blocks, whose
   * version is that of your plugin.
   */
  registerContentProvider(
    provider: ContentProvider | ContentProvider["provide"],
  ): ContentRegistration;
}

export interface Reference {
  /** The note and block that contain the link. */
  docId: string;
  blockId: string;
  targetDocId: string;
  /** Set if the link leads to a block. One link can name several blocks, which
   * are then separate items. */
  targetBlockId?: string;
  /**
   * `link` in text, also in a database row's title. `card` and `embed` are
   * linked and synced notes. `cell` is a link in a table or in another column
   * of a database; `blockId` is then the table or database.
   */
  kind: "link" | "card" | "embed" | "cell";
}

export interface ReferenceQuery {
  /** Only links in this note. */
  from?: string;
  /** Only links to this note: its backlinks. */
  to?: string;
  /** Only links to this block of the note in `to`. */
  blockId?: string;
  /** From 1 to 1000. The default is 200. */
  limit?: number;
  cursor?: string;
  signal?: AbortSignal;
}

export interface ReferencePage {
  items: Reference[];
  /** Missing on the last page. */
  cursor?: string;
  /** False while this device is indexing or could not read some notes, so
   * references can be missing. */
  complete: boolean;
}

export interface DocReferences {
  /**
   * Links between notes, from AFFiNE's index and without reading any note.
   * With an empty query, all links in the workspace.
   *
   * A block that links to the same place twice counts once. Links to notes
   * that do not exist, are in Trash or were refused to this account are left
   * out, and so are links in those notes. Pasted web addresses, `[[text]]` and
   * the references that plugins define are ordinary text here.
   */
  references(ws: Workspace, query?: ReferenceQuery): Promise<ReferencePage>;
}
