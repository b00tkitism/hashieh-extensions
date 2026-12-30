# Workspace access, history, sharing and confirmed deletion

Use SDK 1.1.0 and declare only the permissions you use. Each row describes a separate action. A permission allows the extension to ask the host. The account must still have the corresponding right in the current workspace.

| Feature check | Public methods | Extension permissions | Where it works |
| --- | --- | --- | --- |
| `saved-database-views`, `database-sorting`, `database-filters` | [`db.viewSettings`, `updateView`, `copyView`](database-settings.md) | `notes.read`, plus `workspace.write` for changes | Saved database tabs and native settings |
| `database-cells` | [`db.cellInfo`, `editCell`, `systemFields`](database-cells.md) | `notes.read`, plus `workspace.write` to edit or `members.read` for author IDs | Native database rows |
| `database-changes` | [`db.onDidChangeDetails`](database-changes.md) | `notes.read` | Open document handle |
| `native-block-actions` | [`ctx.blockActions.get`, `request`](block-actions.md) | `notes.read`, plus `workspace.write` for changes | Active native page |
| `native-canvas-elements` | [`doc.canvas`, `ctx.nativeEmbeds.getCanvas`, `requestCanvasInsert`, `requestCanvasUpdate`](canvas-elements.md) | `notes.read`, plus `workspace.write` for changes. Some sources require `storage` or `embeds.external` | Whiteboards with access to referenced content |
| `canvas-actions` | [`board.toolState`, `watchTools`, `registerAction`, `render`](canvas-actions.md) | `notes.read` and `editor.observe`, plus `workspace.write` for write actions or `canvas.export` for reviewed exports | Mounted whiteboard |
| `pdf-interaction` | [`ctx.pdf.views`, `reveal`, `annotations`, `annotate`, `removeAnnotation`](pdf.md) | `notes.read` and `pdf.read`, plus `workspace.write` for annotations | PDF viewer and its associated note |
| `attachment-actions` | [`ctx.attachments.get`, `open`, `reveal`, `registerAction`](attachments.md) | `notes.read`, plus `workspace.write` for write commands | Native image or attachment blocks |
| `native-transfer` | [`ctx.transfer.exportPage`, `importArchive`](native-transfer.md) | `notes.read` and `notes.export` for exports, `notes.import` and `workspace.write` for imports, plus `storage` for files | Reviewed page transfers |
| `clipboard-transfer` | [`ctx.clipboard.requestCopySelection`, `requestCopyBlocks`](clipboard-transfer.md) | `notes.read` and `clipboard.copy`, plus `editor.observe` for selections and `storage` for files | Local and connected cloud pages with copy access |
| `editing-contexts` | [`ctx.editor.registerEditingContext`](editing-contexts.md) | `editor.fields` and `notes.read`, plus `workspace.write` for rules or completions | Editable titles and cells |
| `native-block-extras` | [`ctx.ui.registerBlockExtras`](native-block-extras.md) | `notes.read`, plus `workspace.write` for write commands | Native blocks on a specified note |
| `editor-lifecycle` | [`ctx.editor.instances`, `watchInstances`](editor-instances.md) | `editor.observe` and `notes.read` | Mounted editors with current read access |
| `editor-suggestions` | [`ctx.editor.registerSuggestionGroup`](editor-suggestions.md) | `editor.suggest`, `notes.read` and `workspace.write` | The built-in mention and link menus |
| `rich-formatting` | `ctx.inline.get`, `ctx.inline.format` | `notes.read` plus `workspace.write` to edit | Local and connected cloud paragraphs and list items |
| `rich-tables` | `ctx.tables.page`, `cell`, `update` | `notes.read` plus `workspace.write` to edit | [Edit a native table](./rich-tables.md) |
| `inline-objects` | `ctx.inline.get`, `requestInsert`, `requestUpdate` | `notes.read` plus `members.read` for mentions, `workspace.write` for approved edits and `embeds.external` for website changes | Local or connected cloud paragraphs and list items |
| `mention-update` | `ctx.mentions.requestUpdate` | `notes.read`, `members.read`, `mentions.notify`, `workspace.write` | Online, editable note and confirmation |
| `native-blocks` | `ctx.docs.create`, `doc.insertBlock`, `doc.updateBlock` for callouts and equations | `workspace.write` to write and `notes.read` to read | Editable page content |
| `native-embeds` | `ctx.nativeEmbeds.get`, `requestInsert`, `requestUpdate` | `notes.read`, plus `workspace.write` for approved changes and `embeds.external` for website changes | Local or connected cloud pages with access to referenced notes |
| `global-search` | `ctx.search.registerResultProvider` | `search.provide` plus `notes.read` for note-derived results | Main search on this device, with live access in cloud workspaces |
| `record-references-live` | [Structured results](#search-structured-records) and [preview cards](native-previews.md#resolve-a-structured-reference) | `records.read` plus `search.provide` for search or `workbench.navigate` for preview | Records owned by the extension in the current local or connected workspace |
| `combined-search` | `ctx.search.query` with `prefer: "combined"` | `notes.read` | Local index and, when available, the connected workspace’s server index |
| `find-in-page` | `ctx.find.start`, `next`, `previous`, `highlight`, `requestReplace`, `showNative` | `notes.read` plus `workspace.write` to replace | Active page with current access. Native window bar on desktop only |
| `note-backlinks` | `ctx.backlinks.show`, `page`, `open` | `notes.read` | Local notes or connected members with read access to both endpoints |
| `document-outline` | `ctx.outline.page`, `current`, `watchCurrent`, `reveal` | `notes.read` | Page headings with local or current cloud access. Active heading tracking requires page mode |
| `editor-preferences` | `ctx.appearance.preferences`, `requestPreference` | `appearance.read` plus `appearance.manage` for a request | Personal settings across workspaces, with approval each time |
| `note-appearance` | `ctx.appearance.icons`, `get`, `update` | `notes.read` plus `workspace.write` for updates | Shared note appearance requires edit access to the note and workspace |
| `template-defaults` | `ctx.templates.defaults`, `requestDefaults` | `notes.read` and `templates.read`, plus `templates.manage` to request a change | Personal settings for this workspace. The host asks every time |
| `template-application` | `ctx.templates.apply` | `notes.read` and `workspace.write` | Local or signed-in member with permission to create notes |
| `collection-rules` | `ctx.collections.rules`, `preview`, `updateRules` | `notes.read` plus `workspace.write` for updates | Local or signed-in member. Filters involving people or public links need extra grants |
| `property-layout` | `ctx.properties.layout` | `notes.read` | Native order, names, display rules and available filters |
| `property-layout` | `ctx.properties.arrange` | `notes.read` and `workspace.write` | Local or cloud owner or admin |
| `ordered-favorites` | `ctx.favorites.page` | `notes.read` | Local or signed-in cloud member |
| `ordered-favorites` | `ctx.favorites.add`, `move`, `remove` | `notes.read` and `favorites.write` | Personal items, including read-only targets |
| `folder-links` | `ctx.folders.addLink`, `removeLink` | `workspace.write` | Local or signed-in cloud member with editing rights |
| `document-catalog` | `ctx.docs.catalog` | `notes.read` | Local or signed-in cloud member |
| `workspace-roles` | `ctx.access.workspace` | `access.read` | Online, workspace readable |
| `workspace-roles` | `ctx.access.members`, `ctx.access.onDidChangeRoles` | `access.read`, `members.read` | Online, members visible |
| `workspace-policy` | `ctx.access.policy`, `ctx.access.onDidChangePolicy` | `access.read` | Online, settings readable |
| `workspace-policy` | `ctx.access.openPolicySettings` | `access.read` | Online, owner with permission to read and update settings |
| `comment-details` | `ctx.comments.page`, `get`, `open`, `watch` | `comments.read` | Online, comments readable. The panel requires web or desktop |
| `comment-details` | `ctx.comments.create`, `reply`, `edit` | `comments.write`, plus `comments.read` for `edit` and `workspace.write` to add anchors | Online, authorized to post or edit |
| `notification-inbox` | `ctx.inbox.page`, `unread`, `watchUnread`, `open` | `inbox.read` | Online, active member, current access to each target |
| `notification-inbox` | `ctx.inbox.markRead` | `inbox.read`, `inbox.write` | Online, one notification for this account |
| `native-mentions` | `ctx.mentions.requestInsert` | `mentions.notify`, `members.read`, `workspace.write` | Online, editable note and confirmation |
| `native-mentions` | `ctx.mentions.requestComment` | `mentions.notify`, `members.read`, `comments.read`, `comments.write` | Online, comments allowed and confirmation |
| `people-picker` | `ctx.people.search`, `resolve`, `pick` | `members.read` | Online, members visible |
| `page-history` | `ctx.history.list`, `open`, `compare` | `history.read`, `members.read` | Online, active note and its history readable |
| `page-history` | `ctx.history.requestRestore` | Both read permissions, `workspace.write`, `history.restore` | Online, editing and restoring allowed |
| `membership-admin` | `ctx.membership.listPending` | `members.read`, `membership.read` | Online, member management allowed |
| `membership-admin` | `ctx.membership.requestInvite` | Both read permissions and `membership.invite` | Online, invitations allowed |
| `membership-admin` | `ctx.membership.requestApprove`, `requestDismiss`, `requestRemove`, `requestChangeRole` | Both read permissions and `membership.manage` | Online, appropriate member or administrator rights |
| `invitation-links` | `ctx.invitationLinks.get` | `invites.read` | Online, member management allowed |
| `invitation-links` | `ctx.invitationLinks.requestGenerate`, `requestRenew`, `requestRevoke` | `invites.read`, `invites.manage` | Online, member management allowed |
| `invitation-links` | `ctx.invitationLinks.requestCopy` | `invites.read`, `invites.copy` | Online, member management and system clipboard available |
| `document-grants` | `ctx.documentAccess.list`, `onDidChange` | `grants.read`, `members.read` | Online, members and grants visible |
| `document-grants` | `ctx.documentAccess.requestGrant`, `requestChangeRole`, `requestRevoke` | `grants.read`, `members.read`, `grants.manage` | Online, note access management allowed |
| `public-links` | `ctx.publicLinks.get`, `ctx.publicLinks.list` | `links.read` | Online, readable notes |
| `public-links` | `ctx.publicLinks.requestPublish`, `requestChangeMode`, `requestRevoke` | `links.read`, `links.publish` | Online, authorized to publish or revoke |
| `public-links` | `ctx.publicLinks.requestCopy` | `links.read`, `links.copy` | Online, active public note and system clipboard available |
| `permanent-deletion` | `ctx.docs.requestPermanentDeletion` | `docs.delete`, `workspace.write` | Local on this device or online in a synced cloud workspace |

A published page cannot use these operations. The feature check describes the host. A server or device without the required support can still return `unavailable`. Hide that action or point the user to the app. A 1.0.0 manifest cannot request the new permissions, even under `optionalCapabilities`. Older apps will skip a 1.1.0 package.

## Roles and settings

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function inspectWorkspace(ctx: PluginContext, signal: AbortSignal) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.kind !== "cloud" || !ctx.env.supports("workspace-roles") ||
      !ctx.permissions.has("access.read")) return;

  const { role, allowed } = await ctx.access.workspace(ws, { signal });
  const first = allowed.includes("readMembers") && ctx.permissions.has("members.read")
    ? await ctx.access.members(ws, { limit: 20, signal })
    : undefined;
  const policy = ctx.env.supports("workspace-policy") && allowed.includes("readSettings")
    ? await ctx.access.policy(ws, { signal })
    : undefined;
  return { role, allowed, first, policy };
}
```

- `role` is `owner`, `admin`, `collaborator` or `external`. Use the returned [actions](../packages/api/types/access.d.ts) to decide which controls to show. The host checks rights again on use. A role alone cannot authorize an action.
- `members` returns joined members with an ID, display name, role and optional avatar. It omits invitations, email fields and totals. Pass `nextOffset` as `offset` for the next page. Stop when it is absent. The default is 50, with a limit of 1 to 100. Start over after membership changes.
- `policy` reports the workspace switches `publicSharing`, `ai` and `urlPreview` after server defaults. The provider, plan and individual permissions can still limit use. `openPolicySettings` opens the app's own controls. It makes no edits and reports `busy` if settings are already open.
- Subscribe with `ctx.access.onDidChangeRoles(ws, refresh)` or `ctx.access.onDidChangePolicy(ws, refresh)`. The callback has no arguments. Treat a call as a reason to clear old data and read again, including on initial connection, reconnect and access changes. Coalesced callbacks cannot serve as a history of individual changes. Stop displaying old results on a failed read.
- Each listener returns a disposable. Dispose it when the view closes. The host ends it when the workspace, account, permission or extension goes away, or after a terminal connection error. Subscribe again when the new session is ready. Disabling or reinstalling an extension cannot resume an old review.

## Wait for the available notes

Check `document-catalog` and request `notes.read`. A ready result means the app has loaded its note list, metadata, tag definitions, personal favorites and collection rules. The catalog reads those tables without opening the notes. In cloud workspaces it waits for sync and asks the server which active notes this member can read. A published page cannot read the catalog.

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function listAvailable(
  ctx: PluginContext, signal: AbortSignal, after?: string,
) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.shared || !ctx.env.supports("document-catalog") ||
      !ctx.permissions.has("notes.read")) return;

  const page = await ctx.docs.catalog(ws, { after, limit: 25, waitMs: 3000, signal });
  if (page.status === "partial") return { retry: page.reason };
  return {
    titles: page.items.map(note => note.title),
    nextAfter: page.nextAfter,
    empty: !after && page.items.length === 0,
  };
}
```

On first sign-in, loading the device cache may finish before the server sends the workspace’s note list. When that list is missing, creating a note waits up to ten seconds for it before checking current rights. On `timeout` or `offline`, keep the draft. Check the catalog again and let the user retry once it is ready.

With a partial result, keep any draft and show the reason. Retry after loading, sync, reconnection or a storage error clears. Only a **ready** first page with no items means no available notes. Use `waitMs: 0` to sample current readiness once. Local workspaces can answer immediately. In a cloud workspace the app still needs the worker's first response (up to five seconds per sample) and an access check. It samples sync again after the permission check. Aborting stops the call. A change of workspace or account closes it. Revoking the grant stops it with `permission_denied`.

Pages are ordered by note ID and reflect current access on each call. If the note list changes, start again to include new IDs before the cursor. Local pages work offline. A ready cloud page contains only notes already stored on the server. An unsynced draft can appear later. Readiness covers metadata and collection definitions. Individual note bodies, attachments and search indexes have their own load times.

On an older host, keep showing a loading or unsupported state. The earlier `docs.list` includes refused IDs and can be empty during startup. Never use that result as evidence that the workspace is empty.

## Contribute to global search

Request `search.provide` only if you need to receive text people type in the app’s global search. It does not grant note access. Keep the query private. Link pickers, people pickers and queries from other extensions do not call these providers. The app identifies the source beside its results. It shows plain text and runs an action only after the user selects its button.

```ts
import type { PluginContext } from "@hashieh-ext/api";

export function registerLookup(ctx: PluginContext, showHelp: () => void) {
  if (!ctx.env.supports("global-search") ||
      !ctx.permissions.has("search.provide")) return;
  const source = ctx.search.registerResultProvider({
    id: "index",
    label: "Handbook",
    filters: [{ id: "help", label: "Help" }],
    provide({ query, signal }) {
      signal.throwIfAborted();
      if (!"keyboard shortcuts".includes(query.toLowerCase())) return { items: [] };
      return { items: [{
        id: "keys", version: "1", title: "Keyboard shortcuts",
        preview: "Show the shortcuts for this device.",
        actions: [{ id: "show", label: "Show shortcuts" }]
      }] };
    },
    run({ resultId, actionId, version, signal }) {
      signal.throwIfAborted();
      if (resultId === "keys" && actionId === "show" && version === "1") showHelp();
    }
  });
  ctx.subscriptions.push(source);
  return source;
}
```

- A registration belongs to one installation. Use a unique ID for each of up to four sources. Give each source up to 12 filters. The request names the active workspace, query, selected filter if any, optional cursor, page size and cancellation signal. Local workspaces work offline. In cloud workspaces the host checks current membership and fails closed if it cannot verify access.
- Keep `provide` read-only. Cancel asynchronous work when its signal aborts. Return up to 10 results with distinct stable IDs. Include `nextCursor` for another page. A plain result has a title up to 240 characters and an optional plain-text preview up to 2,048 characters. A structured result supplies a reference instead. Each result can offer up to four actions. Use single-line text for each field. Provide a `run` handler for buttons. Localize labels and previews.
- List **every** note used by a result, its title or its preview in `docIds` (up to eight). Declare `notes.read` for these results. The host drops the whole row if any referenced note is hidden, in Trash or unreadable. It watches access while the view is open and rechecks before running an action. No results are stored across searches.
- For plain results change `version` whenever the record or meaning of an action changes. For structured results use the record's exact version. Call `source.invalidate()` when your data or actions change. The host asks for the same page again before running a button and rejects stale choices. Check the version in the underlying store again before writing. Changes requiring approval keep their normal review. The provider has five seconds to answer and an action has 30 seconds. A timeout does not roll back an operation already accepted by a service.
- Switching workspace or account, revoking the permission, disabling the extension or disposing the registration cancels outstanding requests. A changed query cancels the previous page. Register again on activation. Older hosts without the feature can keep using ordinary note search.

## Search structured records

For a prepared, connected `reading` type with a required text field named
`name`, return a [structured reference](native-previews.md#resolve-a-structured-reference)
and the exact opaque version from the current query. Keep source and action
labels independent of protected content. Use a fresh query for each page.

```ts
import type { GlobalSearchReference, PluginContext } from "@hashieh-ext/api";

export function readingSearch(ctx: PluginContext) {
  if (!ctx.env.supports("global-search") ||
      !ctx.env.supports("record-references-live") ||
      !ctx.env.supports("record-query") ||
      !ctx.permissions.has("search.provide") ||
      !ctx.permissions.has("records.read")) return;
  const source = ctx.search.registerResultProvider({
    id: "readings", label: "Readings",
    async provide({ workspace, query, limit, cursor, signal }) {
      const ws = ctx.workspaces.current;
      if (!ws || ws.id !== workspace || ws.kind !== "cloud" || query.length > 256)
        return { items: [] };
      const page = await ctx.records.query(ws, "reading", {
        first: limit, after: cursor, search: { fields: ["name"], text: query },
      }, { signal });
      const items = page.items.map(({ type, id, version }): GlobalSearchReference => ({
        id, version, reference: { kind: "structured", type, id, titleField: "name" },
      }));
      return { items, nextCursor: page.next };
    },
  });
  ctx.subscriptions.push(source);
  return source;
}
```

The host reads each referenced row under the current identity. A structured
result supplies no title or preview of its own. Include `docIds` and request
`notes.read` if a result also depends on notes. The host omits hidden or stale
rows and suppresses the continuation cursor when it filters a page. An
access notice clears an open page and stops pending actions. Revalidation
also runs before dispatch and every 15 seconds while displayed. Shared
results expire with the earliest access deadline or after five minutes.
Call `source.invalidate()` when a change should refresh the ranking or
introduce a new match.

This is a live contribution to global search. It adds no stored text or
suggestions to the native note index. Keep protected values out of ordinary
result text, action labels, note content providers and cached snippets.
Local record types can use the same presentation with an authorized local
lookup. Text filtering through `records.query` needs a server.

## Search local and server text together

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function searchBoth(ctx: PluginContext, query: string, signal: AbortSignal) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.shared || !query.trim() || !ctx.env.supports("combined-search") ||
      !ctx.permissions.has("notes.read")) return;
  const page = await ctx.search.query(ws, query, {
    prefer: "combined", limit: 20, signal
  });
  return { hits: page.items, missingIndex: page.unavailable,
    indexing: page.indexing, next: page.cursor };
}
```

Use `combined` for direct title and block hits including text from local content providers. A database row linked only by another note’s matching title is outside this search. The host merges hits on this device and returns each readable note once. The server receives the search query and applicable filters. Text added by local providers and snippets stay on the device. Local workspaces use the device alone. Cloud workspaces require a live access check, even for device hits.

Pass a nonblank query up to 1,024 characters. Set `limit` to 1–100, default 50. You can restrict results to up to 500 document IDs and 80 block flavours. Follow `cursor` with the same query and filters. A successful continuation consumes its cursor. Each extension can hold eight pending searches, each expiring after two minutes. Narrow a search that reaches 10,000 notes. The index may change between calls. Restart after a `stale` error, an access change or a new search term.

If one index is absent, stalls for five seconds or fails on the first request, show the available hits as partial and name the missing index from `page.unavailable`. Try a fresh search to include both. If neither source works or a continuation loses a source, the call fails with `unavailable`. If `indexing` is true, the device may still be missing results. Retry on index changes. On a host lacking `combined-search`, use the existing `search-index` feature and label its selected source.

## Copy text formatting

Use `ctx.inline.get` on a paragraph or list item. Each run has an offset, length and a style you can apply to another text range. The eight `TextColor` names match the editor's color and highlight menus. Both the desktop toolbar and mobile keyboard toolbar produce these names. Text in a code span follows the app's code styling.

```ts
import type { PluginContext, RichStyle } from "@hashieh-ext/api";

export async function highlightFirstWord(
  ctx: PluginContext, docId: string, blockId: string, signal: AbortSignal,
) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.shared || !ctx.env.supports("rich-formatting") ||
      !ctx.permissions.has("notes.read") ||
      !ctx.permissions.has("workspace.write")) return;

  const state = await ctx.inline.get(ws, docId, blockId, { signal });
  const word = /\S+/u.exec(state.text);
  if (!word) return;
  const style: RichStyle = { color: "blue", background: "yellow", underline: true };
  return ctx.inline.format(ws, docId, {
    blockId, version: state.version, offset: word.index, length: word[0].length, style,
  }, { signal });
}
```

You can copy a style from `state.runs[i].style`. Supply at least one field. An empty style means there are no supported marks to copy. To clear a color, background or link, set that field to `null`. Use `false` to remove bold, italic, underline, strike or code. Omitting a field leaves it in place. Unknown styles, comments and other extensions' marks stay attached to their characters. Only the editor's named colors are accepted. For rich text in a table, see [Edit a native table](./rich-tables.md).

Select a nonempty range outside the spaces at `state.objects` offsets. Use UTF-16 indices without splitting a character. A paragraph or cell can have up to 65,536 UTF-16 units and 4,096 runs. An edit that exceeds the limit fails with `limit` and leaves the text unchanged. A successful `formatted` result includes the block, offset and length. Local saves can still be waiting for sync. A cloud edit needs a current connection and confirmed write access. On `stale`, refresh the paragraph before offering the edit again. Keep the draft if a request is interrupted. When the feature is missing, offer to open the editor and leave the existing marks in place.

## Insert and change inline objects

Use `ctx.inline.get` for one paragraph or list item. Each object occupies one space in `text`. Use the UTF-16 `offset` from `objects` to update that object. An unavailable item may be unfamiliar or restricted. Keep it intact. To insert at a new position, choose a character boundary. Leave text between identical objects.

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function setFormula(
  ctx: PluginContext, docId: string, blockId: string, latex: string, signal: AbortSignal,
) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.shared || !ctx.env.supports("inline-objects") ||
      !ctx.permissions.has("notes.read") ||
      !ctx.permissions.has("workspace.write")) return;

  const state = await ctx.inline.get(ws, docId, blockId, { signal });
  const first = state.objects.find(item => item.object.kind === "formula");
  const object = { kind: "formula", latex } as const;
  const { version } = state;
  if (first?.object.kind === "formula") {
    if (first.object.latex === latex) return;
    return ctx.inline.requestUpdate(ws, docId, {
      blockId, version, offset: first.offset, object,
    }, { signal });
  }
  return ctx.inline.requestInsert(ws, docId, {
    blockId, version, offset: state.text.length, object,
  }, { signal });
}
```

A `reference` takes a readable `pageId`, an optional `blockId` in that note, an optional `title` and an optional `mode` of `page` or `edgeless`. A `footnote` takes a label and a reference to a note, a canonical HTTPS address or an attachment in this note. For example, use `{ kind: "footnote", label: "۱", reference: { type: "doc", docId } }`. Supply only the `blobId` for an attachment reference. The host checks its name. Website footnotes can fetch a preview and require `embeds.external` when setting a URL.

The user reviews each change, including the destination and nearby text. Dismissing it returns `cancelled`. Updates must keep the same object kind. Other formatting stays intact. A successful `inserted` or `updated` result includes the block and offset. A local save can still be waiting for sync. Cloud notes need a live access check. The host never grants access to the target.

A paragraph can have up to 65,536 UTF-16 units and 256 inline objects for this API. A version expires when the text or its formatting changes, even if undone. The host tracks up to 128 recent texts per activation. Access changes and stopping the extension can invalidate versions. Keep the draft on failure. On `stale`, read again and let the user review a new change. On an older host, open the note for native editing.

### Change who a mention notifies

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function changeRecipient(
  ctx: PluginContext, docId: string, blockId: string, offset: number, memberId: string,
) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.kind !== "cloud" || !ctx.env.supports("inline-objects") ||
      !ctx.env.supports("mention-update") || !ctx.permissions.has("notes.read") ||
      !ctx.permissions.has("workspace.write") || !ctx.permissions.has("members.read") ||
      !ctx.permissions.has("mentions.notify")) return;
  const state = await ctx.inline.get(ws, docId, blockId);
  const item = state.objects.find(row => row.offset === offset);
  if (item?.object.kind !== "mention") return;
  return ctx.mentions.requestUpdate(ws, docId, {
    blockId, offset, expectedText: state.text,
    expectedMention: item.object.mention, memberId,
  });
}
```

Use `ctx.mentions.requestInsert` for a new mention. An update checks the original mention and any notification ID. Both people must still be active readers. Pick a different person from yourself and the original recipient. The server requires fresh confirmation. The earlier notification stays in the original recipient's inbox. Only the new recipient gets a new notification. If the connection drops after approval, check the note before asking again. Never retry a notification automatically.

## Callouts and equations

Use `native-blocks` for page content. The app keeps the emoji and color on the callout and the text in its children. Pass `text` for a first paragraph, followed by any paragraphs or lists you include in `children` when creating a note. With neither, the callout gets one empty paragraph. Edit the visible child directly for a text change. Supply a single emoji or choose a built-in `CalloutColor`. A block equation takes a nonblank `latex` string up to 10,000 UTF-16 units.

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function makeExample(ctx: PluginContext) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.shared || !ctx.env.supports("native-blocks") ||
      !ctx.permissions.has("notes.read") ||
      !ctx.permissions.has("workspace.write")) return;

  const id = await ctx.docs.create(ws, {
    title: "Area",
    blocks: [
      {
        flavour: "affine:callout",
        props: { icon: { type: "emoji", unicode: "💡" } },
        text: "Measure the radius first.",
      },
      { flavour: "affine:latex", props: { latex: "r = 3" } },
    ],
  });
  const blocks = await ctx.docs.readBlocks(ws, id);
  const formula = blocks?.find(row => row.flavour === "affine:latex");
  if (formula) {
    await ctx.docs.edit(ws, id, doc => {
      doc.updateBlock(formula.id, { latex: "A = \\pi r^2" }, formula);
    });
  }
  return id;
}
```

You can also use `doc.insertBlock` in a normal edit. For a callout or equation update, pass the block you read as the third argument. The host checks the fields you change and keeps unrelated edits. On `stale`, read the latest block before offering the change again. These use the normal note save and sync path. A saved local edit can still be waiting for sync. If the host lacks the feature, leave existing native content intact and let the user edit it in the app.

## Live notes and other embeds

Use `native-embeds` on a page. Every insert and update opens a host review. The user can see the destination, the old and new sources, and the caption. Closing it returns `cancelled` without changing the note. A synced note follows its source. It grants no additional access to readers of the containing note.

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function offerLiveNote(ctx: PluginContext, targetId: string) {
  const ws = ctx.workspaces.current;
  const id = ws?.activeDocId;
  if (!ws || ws.shared || !id || targetId === id ||
      !ctx.env.supports("native-embeds") ||
      !ctx.permissions.has("notes.read") ||
      !ctx.permissions.has("workspace.write")) return;

  const rows = await ctx.docs.readBlocks(ws, id);
  const parent = rows?.find(row => row.flavour === "affine:note");
  if (!parent) return;
  const result = await ctx.nativeEmbeds.requestInsert(ws, id, {
    parent: parent.id,
    block: { flavour: "affine:embed-synced-doc", props: { pageId: targetId } },
  });
  if (result.status === "inserted") {
    return ctx.nativeEmbeds.get(ws, id, result.blockId);
  }
}
```

Use a note container, paragraph or list as the parent. Pass `before` with an existing child ID to insert there. The default is the end. Use `get` to read a supported embed. For an update, pass its `blockId`, opaque `version` and a new `block` of the same flavour with its source. Omitted captions and styles stay unchanged. Set `caption` to `null` to remove it. Plain captions are limited to 500 UTF-16 units. Each request can take a final `{ signal }` for cancellation.

```ts
import type { PluginContext, WorkspaceInfo } from "@hashieh-ext/api";

export async function changeIssue(ctx: PluginContext, ws: WorkspaceInfo,
                                  note: string, key: string, url: string) {
  if (ws.shared || !ctx.env.supports("native-embeds") ||
      !ctx.permissions.has("notes.read") ||
      !ctx.permissions.has("workspace.write") ||
      !ctx.permissions.has("embeds.external")) return;
  const current = await ctx.nativeEmbeds.get(ws, note, key);
  if (current.block.flavour !== "affine:embed-github") return;
  return ctx.nativeEmbeds.requestUpdate(ws, note, {
    blockId: current.blockId,
    version: current.version,
    block: { flavour: "affine:embed-github", props: { url, style: "list" } },
  });
}
```

| Flavour after `affine:embed-` | Accepted input |
| --- | --- |
| `synced-doc` | `pageId` of another readable note in this workspace. The entire note is shown. |
| `github` | HTTPS issue or pull request on github.com. Optional `horizontal`, `vertical`, `list` or `cube` style. |
| `youtube`, `loom`, `figma` | An HTTPS watch or youtu.be link, a www.loom.com share link, or a www.figma.com file, design, board or prototype link. |
| `iframe` | Supported HTTPS Google Docs or Drive sharing links with `?usp=sharing`, Miro boards, Bilibili videos and Spotify share URLs. |
| `html` | `html` with up to 4,096 UTF-16 units of plain text and balanced lowercase formatting tags such as `<p>`, `<strong>`, `<ul>` and `<li>`. No attributes, scripts, styles, links or external resources. |

Use the canonical `url` for a website. Remove tracking parameters and fragments. The host derives provider identifiers and iframe sources. Website changes require `embeds.external` because readers’ devices or the preview service may contact that site. A saved block can show a loading or retry card if the service is offline.

Cloud workspaces require a live access check on the page and any referenced notes. The host repeats checks on approval. Local notes can be edited offline. On `offline` or `timeout`, keep the draft, reconnect and check whether the save already completed before retrying. Each request needs its own approval. On `stale`, reload the current block and show the user the new choice. Account changes, leaving the workspace, revoking permissions and disabling the extension stop pending work. Discard old versions after any of these events. A write already dispatched can finish saving. Existing native blocks stay readable without the extension.

Handle `read_only` or `permission_denied` by leaving the note alone. Invalid sources and no-op changes return `invalid`. Scoped note embeds, unsupported providers and other uneditable variants return `unavailable`. On an older host, leave the original block in place and use the app’s native controls.

## Find text in the current page

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function reviewOneMatch(ctx: PluginContext, text: string, replacement: string) {
  const ws = ctx.workspaces.current;
  const id = ws?.activeDocId;
  if (!ws || !id || ws.shared || !ctx.env.supports("find-in-page") ||
      !ctx.permissions.has("notes.read")) return;
  const first = await ctx.find.start(ws, id, text);
  if (!first || !ctx.permissions.has("workspace.write")) return;
  return ctx.find.requestReplace(ws, id, first, replacement);
}
```

Search uses literal text in page order, ignoring case unless you pass
`{ matchCase: true }`. It selects the first occurrence in native page text,
including headings, list items and code. Matches stay inside one block.
Database and table cells, whiteboard-only text, titles, embedded files and
inline objects such as mentions are outside the search. Give a single line
of up to 1,024 UTF-16 units without direction overrides or controls.
The limit is four million text units and 50,000 matches per search.

Pass the returned match to `next` or `previous` to wrap through results one
at a time. `highlight` selects a range if its exact expected text is still
there. Find moves focus to the page and scrolls the actual text into view.
Folded sections expand and code previews show source in this view only.
Starting a search immediately cancels older searches and unanswered
replacement reviews in the same editor, even if the new query finds nothing.
A replacement already applied continues saving. Restart after a page edit,
a new account or grant, or a `stale` error. A closed or switched page ends
the operation with `closed`. Use the optional abort signal to cancel.

Each replacement needs a separate review. The host shows the note, location,
text, replacement and surrounding context. An empty replacement deletes that
occurrence. Replacement text inherits the first character's formatting.
Declining returns `"cancelled"`. `"saved"` means the edit reached this device.
The normal workspace sync delivers the change. Local notes can be edited
offline. Cloud notes require a connection to recheck access.
On desktop, `showNative` opens the window's find bar. The user controls it
from there. The extension receives no matches from the rest of the window.
Use `start` for the page on any supported platform.

## Show incoming links

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function showIncoming(ctx: PluginContext, target: string, signal: AbortSignal) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.shared || !ctx.env.supports("note-backlinks") ||
      !ctx.permissions.has("notes.read")) return;
  return ctx.backlinks.show(ws, target, { signal });
}
```

The native panel groups links by source. Opening a database row takes you to
its database. On the whiteboard, navigation follows the containing note.
Escape or dismissal returns `"cancelled"`. Closing the account, losing access,
going offline in a cloud workspace, stopping the extension or aborting the
signal ends the request. Only one panel can be open at a time (`busy`).

For your own list, call `ctx.backlinks.page(ws, target, { limit, after, signal })`
for 1 to 50 entries (default 20). Pass `nextAfter` as `after`. The last 128
continuations are kept during this activation. Restart after `stale`, an
account or workspace change or a change to the index. The device index may
lag edits and omit undownloaded notes. A false `complete` means an empty
result is inconclusive. Retry after indexing. On devices with battery saver,
the host can prioritize up to eight recent saves by this extension and
eight notes suggested by server search. It waits up to 1.5 seconds for
those hints and 1.5 seconds for local indexing. Previews and navigation
always use the device's index and note content.
Other unopened notes may be missing while battery saver is on. Cloud access
is checked on each request and fails offline. Local workspaces work offline.

Previews contain plain source text or the database name. A card or table
may have no text. Discard old results on access changes. Calling
`ctx.backlinks.open(ws, target, item, { signal })` loads just the chosen
source, checks that the reference still exists and follows its current
location. Refresh on `stale`. If the source is missing locally, wait for
download before retrying. Older hosts can omit the panel.

## Follow a document outline

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function showFirstSection(ctx: PluginContext, id: string, signal: AbortSignal) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.shared || !ctx.env.supports("document-outline") ||
      !ctx.permissions.has("notes.read")) return;
  const page = await ctx.outline.page(ws, id, { limit: 25, signal });
  if (!page.items.length) return;
  const section = page.items[0];
  await ctx.outline.reveal(ws, id, section, { signal });
  return ctx.outline.watchCurrent(ws, id, state => {
    // Replace this with a highlight in your own navigation panel.
    if (state.status === "ready") console.log(state.heading?.level);
  }, { signal });
}
```

Call `reveal` from a user action. The host opens the note in page mode. It unfolds enclosing sections in this view without editing anyone's saved folds, even for a reader. The saved `collapsed` and `hidden` flags therefore stay the same after navigation. Once the user toggles the section or the shared fold changes, native folding takes over again.

Headings are listed in page order, including empty headings. Canvas-only notes and database contents are excluded. Each sibling list uses heading levels 1 through 6. A heading under a higher-level heading is one step deeper even if it skips a level. Nested blocks keep their enclosing section. A page contains up to 100 headings. Pass `nextAfter` as `after` to continue. Only the first 1,024 UTF-16 units of a long title appear. `truncated` tells you if text was cut. Extremely large or deeply nested notes may return `limit`.

`current` follows the visible nonempty heading nearest the page's vertical midpoint from above. It returns null before the first heading. `watchCurrent` reports `inactive` outside that page, including in whiteboard mode. Keep its disposable and call `dispose()` when your panel closes. The host also stops when cancelled, when access ends or when the extension stops. Local pages work offline. In a cloud workspace the host checks current membership and note visibility, including after loading a closed note. On `offline` or `not_downloaded`, reconnect and reopen the page. A changed note, account or access grant can make a cursor or reveal request `stale`. Read the outline again and let the user choose a current section. On older hosts, use the app's built-in outline.

## Edit the appearance of a note

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function markPlan(ctx: PluginContext, id: string, signal: AbortSignal) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.shared || !ctx.env.supports("note-appearance") ||
      !ctx.permissions.has("notes.read")) return;
  const before = await ctx.appearance.get(ws, id, { signal });
  if (!ctx.permissions.has("workspace.write")) return before;
  return ctx.appearance.update(ws, before, {
    icon: { type: "emoji", unicode: "📅" },
    pageWidth: "fullWidth",
    whiteboardTheme: "system",
  }, { signal });
}
```

These settings travel with the note. Use a single emoji from the app's picker or a native `{ type: "affine-icon", name, color }` from `await ctx.appearance.icons()`. Leave an unsupported icon alone to preserve it. Passing `icon: null` clears an icon. Page widths are `standard` and `fullWidth`. Use `pageWidth: null` to follow the reader's preference. Whiteboards support `system`, `light` and `dark`. The app stores the icon and the other properties in separate shared tables.

Use `get` again on `stale`. Keep the user's changes for review and send only the edited fields. After a timeout, interruption or storage error, check the current state before retrying. Local edits work offline. In a cloud workspace, reconnect on `offline` and wait for sync on `busy`. A successful edit is saved on this device. When the feature is missing, use the app's note controls.

## Ask to change a personal display setting

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function showDetails(ctx: PluginContext, signal: AbortSignal) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.shared || !ctx.env.supports("editor-preferences") ||
      !ctx.permissions.has("appearance.read")) return;
  const before = await ctx.appearance.preferences(ws, { signal });
  if (before.displayDocInfo || !ctx.permissions.has("appearance.manage")) return before;
  const result = await ctx.appearance.requestPreference(ws, before, {
    setting: "displayDocInfo",
    value: true,
  }, { signal });
  return result === "cancelled" ? before : result;
}
```

These settings apply across workspaces. The app shows the affected device or editor account and the old and new values before each change. You can ask for one change at a time. Neither permission grants access to note content. A read-only workspace member can change their own settings. The host refuses access to an editor account belonging to a different server or user.

The supported choices cover note details, backlinks, the add-icon option, line numbers in code, width by default, fonts, size and the theme for new whiteboards. Font sizes are integers from 12 to 24. A custom font appears as `Custom`. Only the app can set a custom font. The name stays private. A shared note width takes priority over `fullWidthLayout`. New whiteboards you create inherit `edgelessDefaultTheme` as a shared property. Use `auto` to follow the system, `specified` for the app's theme at creation or `dark` or `light` for a fixed choice. Existing notes keep their shared settings.

A `device` setting in a local workspace works offline. An `account` setting requires a connection and confirmation from sync. Cloud workspaces always require current access. On `busy`, wait for the settings to load or sync. On `stale`, read again and let the user review the new choice. An interruption, storage failure or timeout after approval may leave a local change pending. Check the current value after reconnecting before offering to retry. Closing a workspace, changing account, revoking read access or disabling the extension expires its versions. Use the app's editor settings on hosts without this feature.

## Create a note from a template

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function startFrom(ctx: PluginContext, templateId: string, signal: AbortSignal) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.shared || !ctx.env.supports("template-application") ||
      !ctx.permissions.has("notes.read") || !ctx.permissions.has("workspace.write")) return;
  return ctx.templates.apply(ws, templateId, { signal });
}
```

Choose an active note with `template: true` in the catalog. The new note starts untitled. Its content, canvas and properties follow the app's template action. New block IDs keep the corresponding plugin records. The template marker, journal date, original authorship, tags and favorite are left behind. Use the returned ID for subsequent edits. When the feature is missing, let the user choose a template in AFFiNE. Ordinary duplication changes the title and inherits tags.

Local workspaces can apply a template offline. Cloud workspaces require current read and create permissions and a synced template. For `busy` or `not_downloaded`, wait for the template to load. Reconnect on `offline`. On `stale`, let the user review the changed template again. A conversion failure returns `unavailable`. Closing the workspace, revoking permissions or cancelling while preparing the copy stops creation. After creation starts the save can finish even if the caller stops waiting. Every call creates a new note, so check the catalog before retrying an interrupted save.

## Choose personal template defaults

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function choosePage(ctx: PluginContext, id: string, signal: AbortSignal) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.shared || !ctx.env.supports("template-defaults") ||
      !ctx.permissions.has("templates.read") || !ctx.permissions.has("notes.read")) return;
  const before = await ctx.templates.defaults(ws, { signal });
  if (!ctx.permissions.has("templates.manage")) return before;
  return ctx.templates.requestDefaults(ws, before, { page: id, enabled: true }, { signal });
}
```

These choices belong to the current user in this workspace. They can change without permission to edit shared notes. The page and journal selections have a `status` of `set` (with the ID), `none` or `unavailable`. Show an unavailable choice without guessing its title. Select an active template by ID, pass `null` to clear it or omit that field to preserve it. The `enabled` switch controls automatic page templates. A journal uses its own selection first, then the automatic page template if enabled. Explicit calls to `templates.apply` use the named template.

The host shows the current and proposed choices before saving. A dismissal returns `"cancelled"`. If the selection changed, read the current defaults on `stale`, keep the draft and invite the user to review again. Disabling the extension leaves these native settings in place. Local settings work offline. In a cloud workspace, reconnect on `offline` or wait for sync on `busy`. A successful change is saved locally and syncs through the personal settings table. Check again after an interrupted save. Concurrent edits to different fields merge. Simultaneous changes to the same field can still supersede each other during sync. Use the app's settings when `template-defaults` is missing. Update all clients together. Older clients only see their previous selections.

## Preview a collection before saving

A collection contains notes chosen by hand and notes matching all its filters. An empty filter list matches no additional notes. A preview uses the same native matching service as a saved collection and omits trash, empty journals and notes you cannot read. It never writes the proposed rules.

```ts
import type { CollectionFilter, PluginContext } from "@hashieh-ext/api";

export async function previewTag(ctx: PluginContext, id: string, tag: string) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.shared || !ctx.env.supports("collection-rules") ||
      !ctx.permissions.has("notes.read")) return;
  const before = await ctx.collections.rules(ws, id);
  const filters: CollectionFilter[] = [
    { type: "system", key: "tags", method: "include-all", value: tag },
  ];
  const page = await ctx.collections.preview(ws, id, filters);
  return {
    page,
    save: () => ctx.permissions.has("workspace.write")
      ? ctx.collections.updateRules(ws, before, filters)
      : undefined,
  };
}
```

Show the preview before calling `save`. Pass `nextAfter` as `after` on later pages, with a limit of 1–100 note IDs. Changing rules leaves the name and the manual list alone. `stale` means to refresh, compare the user's draft with the current filters and preview again. Keep the draft if access changes or a filter provider fails. A local workspace can work offline. For cloud data, reconnect on `offline` and wait for sync on `busy`. Successful changes are saved on this device before returning and sync in the same way as other collection edits. A concurrent change to the same rule list can still win during sync. When `collection-rules` is missing, disable rule editing and preview. Older clients only see the last filters embedded in the collection record. Update all clients and the server before relying on changes to that collection. A legacy expression that cannot be read safely returns `unavailable` and is left untouched.

Use at most 50 conditions with values of up to 4,096 characters. A property condition has `type: "property"`, the field ID from `properties.layout` and a method from its `operators`. System conditions use `type: "system"` and the native name. Use strings for values.

| Field | Methods and values |
|---|---|
| Tags | `include-all`, `include-any-of`, `not-include-all`, `not-include-any-of` with 1–100 comma-separated tag IDs, or an empty test |
| Text and numbers | `is` and `is-not` for text. For numbers use `=`, `≠`, `>`, `<`, `≥`, `≤`. Both accept an empty test |
| Date, createdAt, updatedAt | `before` or `after` a YYYY-MM-DD day, `between` two comma-separated days, or a supported relative method without a value |
| createdBy and updatedBy | `include` with comma-separated member IDs. Requires `members.read` |
| Checkbox, journal, template | `is` or `is-not` with `true` or `false` |
| docPrimaryMode, pageWidth, edgelessTheme | `is` or `is-not` with page or edgeless, standard or fullWidth, system, light or dark |
| favorite and shared | `is` with `true` or `false`. A shared condition requires `links.read` |
| title and integrationType | `match` with a title search or `is` and `is-not` with `readwise` |

An empty test uses `is-empty` or `is-not-empty` without a value. A removed tag or property can remain in saved rules. Repair it before saving. Unknown native rules and errors from filter providers return `unavailable`. Pass a signal to cancel a pending preview.

## Read and arrange note properties

Use `properties.layout` for the native order of fields, including built-in fields. The name follows the app language unless the workspace supplies a name. The display rule applies to everyone. `operators` lists the native filter methods for that row. A system field such as the creation date keeps its value when you change where it appears.

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function showFirstProperty(ctx: PluginContext) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.shared || !ctx.env.supports("property-layout") ||
      !ctx.permissions.has("notes.read") ||
      !ctx.permissions.has("workspace.write")) return;

  const page = await ctx.properties.layout(ws, { limit: 1 });
  const first = page.items[0];
  if (!first || first.type === "unknown" || first.show === "always-show") return;
  return ctx.properties.arrange(ws, first, { show: "always-show" });
}
```

Pass `nextAfter` as `after` for the next page. Use 1–100 items, with 50 by default. To move a row, pass its current entry and either `before` or `after` with the current neighbor. You can set `show` in the same change. A stale entry or cursor gives `stale`. Refresh and ask the user to check the position. For `conflict`, choose a different position outside a tie or move an unindexed neighbor first. Unknown field types remain readable and cannot be rearranged.

Local layouts work offline. In a cloud workspace the member must be online and synced. `busy` means to wait for sync. A successful edit is saved on this device and syncs normally. Cancellation stops pending work before an edit. Read again if the app closed during saving. Older hosts expose custom definitions through `properties.list` and lack the complete layout.

## Arrange personal favorites

`favorites.page` follows the sidebar order for the current account and workspace. It leaves out missing targets and notes you cannot read. Request 1–100 items at a time (50 by default). Pass `nextAfter` as `after` on the next page. A changed or removed cursor gives `stale`. Start again from the first page after edits.

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function putTagFirst(ctx: PluginContext, tagId: string) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.shared || !ctx.env.supports("ordered-favorites") ||
      !ctx.permissions.has("notes.read") ||
      !ctx.permissions.has("favorites.write")) return;

  const tag = await ctx.favorites.add(ws, { kind: "tag", targetId: tagId });
  const { items: [first] } = await ctx.favorites.page(ws, { limit: 1 });
  if (first && first.version !== tag.version) {
    return ctx.favorites.move(ws, tag, { before: first });
  }
  return tag;
}
```

Add puts a new entry at the front unless you name a neighbor. Repeating an add keeps its position. Passing the full entry to add also checks its revision and cannot recreate a removed item. To change it, pass the current entry and a different neighbor to `move`. The app checks both revisions. A tied position can give `conflict`. Choose a position outside the tie. For `stale`, read the list again before deciding whether to repeat the operation. Use fresh entries after a restart or device change. `remove` only removes a favorite and gives `absent` on a retry while the target remains accessible.

Local changes work offline. A cloud call needs the current account, a connection and fresh access. Wait for sync on `busy`, reconnect on `offline`, and refresh on `not_found`. A successful edit is saved on this device and follows the app's normal sync. Cancellation before the edit stops it. If the caller stops after the edit, allow saving to finish and check the current list before retrying. Other members' favorites and the targets stay unchanged. On older hosts, hide these controls. Per-note flags alone cannot reproduce sidebar order.

## Add sidebar links

Use `folder-links` to place a note, tag or collection in an existing folder. The app stores a folder entry with its own ID. An entry can move without renaming its target. The order follows the sidebar, including entries of other kinds.

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function linkTag(
  ctx: PluginContext, folderId: string, tagId: string, signal: AbortSignal,
) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.shared || !ctx.env.supports("folder-links") ||
      !ctx.permissions.has("workspace.write")) return;

  const target = { kind: "tag", targetId: tagId } as const;
  return ctx.folders.addLink(ws, folderId, target, { signal });
}
```

Use a neighbor's **entry ID** for `before` or `after`. The two options are mutually exclusive. Calling `addLink` again returns the existing ID without moving it. Use `folders.move` to change position. `removeLink` checks the entry, original parent and destination. It returns `removed` or `absent` and cannot delete a folder, note, tag or collection. An entry moved to another folder or linked to another target returns `stale`. Reordering within a folder preserves the link. If adjacent entries have the same ordering key, an insertion between the two returns `conflict`. Refresh the tree before deciding again.

Detach a link only when the user has selected that entry for removal. A link returned by `addLink` may already have existed before the extension ran.

```ts
import type { FolderLink, PluginContext, Workspace } from "@hashieh-ext/api";

export async function detachSelected(
  ctx: PluginContext, ws: Workspace, folderId: string, entry: FolderLink,
) {
  if (!ctx.env.supports("folder-links") || !ctx.permissions.has("workspace.write")) return;
  return ctx.folders.removeLink(ws, folderId, entry);
}
```

Local changes work offline. On a server these calls need a fresh permission check. Once the edit starts it is saved on this device and queued for sync. Cancellation before the edit leaves the folder unchanged. If a timeout or account switch interrupts a response, read the tree again before retrying. Other devices can add their own entries while disconnected.

## Read the workspace inbox

Use `notification-inbox` for saved notifications in the **current workspace**. The account must be an active member. The server checks the note and discussion permissions before returning an entry or counting it. It excludes removed targets, other accounts, other workspaces and administrative requests the user can no longer review. You get a sender ID and the title saved at the time of the notification. A notification never supplies an invitation link, email address, comment body or access grant.

```ts
import type { InboxEntry, PluginContext } from "@hashieh-ext/api";

export async function showUnread(ctx: PluginContext, signal: AbortSignal) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.kind !== "cloud" || !ctx.env.supports("notification-inbox") ||
      !ctx.permissions.has("inbox.read")) return;

  const first = await ctx.inbox.page(ws, { limit: 20, unreadOnly: true, signal });
  return {
    items: first.items,
    next: first.nextAfter && (() => ctx.inbox.page(ws, {
      after: first.nextAfter, limit: 20, unreadOnly: true, signal,
    })),
    async visit(item: InboxEntry) {
      if (!("docId" in item)) return;
      const view = await ctx.inbox.open(ws, item.id, { signal });
      if (ctx.permissions.has("inbox.write"))
        await ctx.inbox.markRead(ws, item.id, { signal });
      return view;
    },
  };
}
```

- `page` returns the newest items first, including read ones by default. Pass `nextAfter` as `after` with the same filter. An absent cursor means the last page. Page sizes range from 1 to 50 and default to 25. Refresh from the start to see new arrivals.
- `unread` reads the visible unread total once. `watchUnread(ws, callback)` sends `{ status: "ready", count }` initially and when the count changes. It refreshes on notification and workspace events, on reconnect and every 30 seconds for changes such as a removed reply. Changes can be combined. Clear old results on `offline`, `unavailable` or `permission_denied`. Dispose the listener on view close and subscribe again after changing account, workspace or permissions, or after a terminal subscription failure.
- A reconnect can close the workspace while the host checks its extension policy. On `ctx.workspaces.onDidClose`, clear previews and counts and dispose the watch. On `onDidOpen`, start a fresh watch if the same view is still open, the workspace and account still match and `inbox.read` is still granted. Do not retain an unread total from a previous session.
- `open` checks the current notification and opens its note or comment thread. It returns `kind: "note"` on a device with no comment panel. An invitation has no note to open and returns `unavailable`. Opening leaves the read flag unchanged.
- `markRead` sets the read flag across devices. A retry or a second device can safely repeat it and receive `{ changed: false }`. A missing or newly inaccessible item returns `not_found`. No offline change is saved for later. If delivery times out, refresh before retrying.
- An older host can still show temporary notices. Hide the inbox controls when the feature, grants or server support are missing.

## Mention one member

Resolve a member with `ctx.people.resolve(ws, memberId)` or let the user pick one. Mentioning someone needs `mentions.notify` and a new confirmation. The recipient must already be an active member who can read the note. For comment mentions they must also be able to read comments. Mentioning yourself is refused. No permission is granted.

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function askForReview(
  ctx: PluginContext,
  docId: string,
  signal: AbortSignal,
) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.kind !== "cloud" || !ctx.env.supports("native-mentions") ||
      !ctx.env.supports("people-picker") ||
      !ctx.permissions.has("members.read") ||
      !ctx.permissions.has("mentions.notify") ||
      !ctx.permissions.has("comments.read") ||
      !ctx.permissions.has("comments.write")) return;

  const member = await ctx.people.pick(ws, { signal });
  if (member.status === "cancelled") return;
  return ctx.mentions.requestComment(ws, docId, {
    memberId: member.id,
    text: " Please review the latest changes.",
    offset: 0,
  }, { signal });
}
```

A new comment starts a thread. Supply a root `threadId` to reply to an open thread. The text may contain up to 4,000 UTF-16 units in 64 lines separated by `\n`. The app shows the message, recipient and any other people the thread will notify. The normal owner and reply rules apply. Requests that would require reviewing more than 50 additional recipients may return `limit`. A successful post returns `{ status: "posted", id, threadId }`.

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function mentionAtEnd(
  ctx: PluginContext, docId: string, blockId: string, memberId: string,
) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.kind !== "cloud" || !ctx.env.supports("native-mentions") ||
      !ctx.permissions.has("workspace.write") ||
      !ctx.permissions.has("members.read") ||
      !ctx.permissions.has("mentions.notify")) return;
  const note = await ctx.docs.get(ws, docId, { requireContent: true });
  try {
    const block = note.blocks().find(b => b.id === blockId);
    if (!block || typeof block.text !== "string") return;
    return await ctx.mentions.requestInsert(ws, docId, {
      memberId, blockId, expectedText: block.text, offset: block.text.length,
    });
  } finally {
    note.dispose();
  }
}
```

The note operation supports downloaded paragraphs and list items up to 65,536 UTF-16 units. Both operations insert one mention at a UTF-16 boundary, like a JavaScript string index. Existing characters stay in place. `mode` chooses the note view for the notification. A successful insertion returns `{ status: "inserted", updatedAt }`. The server writes the note or comment together with the inbox notification. Devices receive the edit through normal sync. Email delivery follows the recipient's settings.

Cancelling returns `{ status: "cancelled" }`. A changed note, thread or audience can return `stale`. Keep the draft and refresh before presenting a new request. An account switch, permission withdrawal or disconnect interrupts review. No offline request is queued. After dispatch, a timeout or cancellation can leave the outcome unknown. Check the note or thread before asking again. On hosts without this feature, leave a draft and offer to open the note. A plain name or an @ sign cannot send a mention.

## Follow a discussion

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function inspectThread(
  ctx: PluginContext,
  docId: string,
  signal: AbortSignal,
) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.kind !== "cloud" || !ctx.env.supports("comment-details") ||
      !ctx.permissions.has("comments.read")) return;

  const page = await ctx.comments.page(ws, docId, { limit: 10, signal });
  const first = page.items[0];
  if (!first) return;
  const replies = await ctx.comments.page(ws, docId, {
    threadId: first.id, limit: 10, signal,
  });
  return { first, replies: replies.items, nextReply: replies.nextAfter };
}
```

On an older host, keep plain-text viewing available if `comments` is supported. Preserve drafts that need rich text. Read root comments and replies separately. Each page is in creation order. Keep the note and thread unchanged when passing `nextAfter` as `after`. The server also limits the size of each page. A stale cursor requires restarting at the first page.

Use `get(ws, docId, id)` for one comment or reply and its thread's current anchors in a downloaded note. Use `open(ws, docId, id)` to show the thread in the app. A reply opens its parent in the thread's page or canvas view. A resolved thread stays visible while highlighted. Press Escape to return to the previous filters. The mobile app has no native comment sidebar. If opening returns `unavailable`, offer a link to the note instead.

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function addReview(
  ctx: PluginContext,
  docId: string,
  blockId: string,
  signal: AbortSignal,
) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.kind !== "cloud" || !ctx.env.supports("comment-details") ||
      !ctx.permissions.has("comments.write") ||
      !ctx.permissions.has("workspace.write")) return;

  return ctx.comments.create(ws, docId, {
    text: { paragraphs: [[
      { kind: "text", text: "Check ", style: { bold: true } },
      { kind: "text", text: "the source", style: { link: "https://example.org/" } },
    ]] },
    anchors: [{ blockId }],
  }, { signal });
}
```

Pass up to 32 non-overlapping anchors. Each names a block, a range in a block or a surface block and an element ID. Text offsets are UTF-16 code units. Marks follow surviving text. A server comment can survive the removal of its target. The server stores the comment before the note synchronizes its marks. After cancellation or a lost response, refresh the thread before retrying a post.

The second argument of the `watch` callback gives changes since the last delivered snapshot. The first is empty. A new reply is `replied`. An edit of a root or a reply is `edited`, with the entry ID and the root ID. Rapid changes can be combined. Moving an anchor does not count as a reply. The whole-note calls `list` and `watch` report `limit` above 100 server pages of up to 100 threads each. Use `page` for larger discussions. Changing account, closing the workspace, withdrawing read permission or stopping the extension ends the watch.

Render `body.paragraphs` as text, styles, external links, native references and existing mentions. A paragraph is a list of spans. A blank line is an empty list. The reader marks unsupported or oversized bodies with `complete: false`. Use the app to edit those. A replacement can contain up to 10,000 characters, 512 paragraphs and 1,024 spans. The serialized spans of a rich comment can use up to 64 KiB. Its native snapshot can use up to 96 KiB. Keep a draft if a large input needs shortening, and reload after a timeout before posting again.

Use `edit(ws, docId, entry.id, entry.updatedAt, nextBody, { signal })` with the exact version the user saw. The server replaces only the snapshot. It keeps existing attachments, the quote and the resolved state. If it returns `stale`, keep the draft, reload the entry and let the user check the differences. A retry with the old version cannot overwrite a successful edit. The plain `update` call refuses to flatten rich text. New mentions require a separate request.

## Find or choose a member

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function chooseMember(
  ctx: PluginContext,
  currentId: string | undefined,
  signal: AbortSignal,
) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.kind !== "cloud" || !ctx.env.supports("people-picker") ||
      !ctx.permissions.has("members.read")) return currentId;

  const choice = await ctx.people.pick(ws, { signal });
  return choice.status === "member" ? choice.id : currentId;
}
```

On an older host, keep the current selection and hide the picker. Dismissing it returns `{ status: "cancelled" }`. Only the host sees the search text entered in this dialog. Arrow keys move through the results, Enter selects and Escape cancels. Touch users can tap a member or use the page buttons.

For your own list, call `people.search(ws, { query, limit, after, signal })`. Search matches the displayed name, never the email field. Keep the query and workspace unchanged when passing `nextAfter` as `after`. The default limit is 20 and the maximum is 50. Each call reads a fresh page. Restart from the beginning to include newly joined members with an earlier ID.

Keep the selected ID with its workspace. Before redisplaying a saved choice, call `people.resolve(ws, id)`. Show a neutral placeholder for `status: "unavailable"`. This protects invited, unknown, disabled and former members. Never substitute someone with a matching name. If the promise rejects, keep the ID and let the user retry. A failed connection or denied read says nothing about whether someone left.

The picker closes on membership or account changes, revocation, disconnect, cancellation and extension stop. A changed result can return `stale`. Let the user reopen the picker. Selection grants no access, sends no notification and writes nothing.

## Page history

Read the saved revisions of one active note with `history.list`. These revisions come from the server. A device's edit counter cannot identify an older version. The host checks that the current account can read both the note and its history. A local workspace or an older server can return `unavailable`.

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function inspectLatest(
  ctx: PluginContext,
  id: string,
  signal: AbortSignal,
) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.kind !== "cloud" || !ctx.env.supports("page-history")) {
    return "unavailable";
  }
  if (!ctx.permissions.has("history.read") ||
      !ctx.permissions.has("members.read")) return "permission_denied";
  const { items } = await ctx.history.list(ws, id, { limit: 1, signal });
  const revision = items[0];
  if (!revision) return "empty";
  return ctx.history.compare(ws, id, revision.timestamp, { signal });
}
```

- `list` omits expired revisions and returns the newest first. Times are Unix milliseconds. Pass `nextBefore` back as `before` until absent. The author is null when no longer visible. Keep names and comparison results out of persistent storage.
- Call `open(ws, id, timestamp, { signal })` from a user action to show the selected version in the read-only editor. The preview has its own temporary document. It does not import the current workspace index, so some references can appear unavailable. Dismissal resolves to `"closed"`. Only one preview can be open at a time. Closing the workspace, stopping the extension or losing access closes the preview.
- `compare` waits for synchronization, then compares the selected version with the current server version. The result lists added, removed, changed and moved blocks by ID. A change to formatting alone can leave both excerpts identical. Each excerpt ends at 4,096 UTF-16 code units or earlier. The comparison covers blocks, including their positions. Separate extension records, attachments and comments are outside the comparison. Pass `nextAfter` back as `after`. Restart on `stale`. Both list and comparison return 20 items by default, at most 50 per call.
- `requestRestore(ws, id, timestamp, { signal })` requires `history.restore`, `workspace.write` and both read permissions. The host asks each time. The prompt names the revision and warns about existing public access. Declining returns `"cancelled"`. The server archives the current note and restores the selected revision together. The result includes `status: "restored"`, `updatedAt` and `archivedAt`. To undo, request a new restore using `archivedAt`. Each restore is subject to the same size limits. After a large restore, a second one can return `limit` until the server compacts pending edits. The backup remains available to read. Backups follow the workspace's current history retention period.
- A restore includes embedded extension records and retains the note ID and access settings. It does not restore workspace settings, membership, separate comments or deleted files. Links and comments aimed at absent blocks may lose their targets. Other clients receive the edit through normal synchronization.
- The host refuses offline requests. A missing or expired revision returns `not_found`. A changed review requires a fresh decision. A timeout or cancellation after dispatch can leave the outcome unknown. Check the note and history before asking again. The server limits each version to 8 MiB for preview, comparison or restore. A comparison supports up to 10,000 blocks per version with bounded nesting and total work. Larger operations may return `limit`. Invalid or unrelated snapshots can return `unavailable`.

## Membership administration

Use `membership.listPending` for pending invitations and requests to join. Use `access.members` for active members. The account must be able to manage members for every method on `membership`. Changing roles and removing an administrator also require the right to manage administrators. Check the actual result even when a previous permissions check succeeded.

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function pending(
  ctx: PluginContext,
  signal: AbortSignal,
  after?: string,
) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.kind !== "cloud" || !ctx.env.supports("membership-admin")) {
    return "unavailable";
  }
  if (!ctx.permissions.has("members.read") ||
      !ctx.permissions.has("membership.read")) return "permission_denied";
  return ctx.membership.listPending(ws, { after, limit: 25, signal });
}
```

Pass `next` as `after` until absent. The limit is 1–50. The cursor identifies a recipient. An item has a stable user `id`, display `name`, requested `role`, `source` (`email` or `link`), `status` and `createdAt` in Unix milliseconds. The list omits addresses, invitation tokens and totals. An unregistered recipient may have an empty name. Use the ID for actions. Only the host shows an unregistered recipient's email during a cancellation.

- Call `requestInvite(ws, address)` with one address. The prompt shows the trimmed, lowercased address. `invited` means the server created the invitation. Mail delivery can still be delayed or fail. Normal invitation limits apply. Invitations and approvals only use available seats. They cannot purchase additional seats. If the workspace is full, manage seats in the app.
- Call `requestApprove(ws, userId)` for a `needs-review` link request. On `approved`, the recipient is a member. An `invited` person accepts their own email invitation. A `waiting-for-seat` entry needs attention in the app.
- Call `requestDismiss(ws, userId)` to decline a request or cancel a pending invitation. `dismissed` cannot remove an active member. `requestRemove(ws, userId)` acts on an active member and returns `removed`. Public links or separate note permissions can still give them access.
- Call `requestChangeRole(ws, userId, "admin")` or pass `"collaborator"`. On `changed`, refresh the member list. The API cannot transfer ownership or change the current account.

Each request accepts a final `{ signal }` argument and asks for fresh approval. Declining returns `cancelled`. A changed recipient, permission or review can cause `stale` or `permission_denied`. A change to pending invitations can invalidate an open invitation prompt, including when a different manager invites someone and cancels. An unavailable seat can cause `limit`. Clear old results on loss of access. Refresh both lists after changes, using `access.onDidChangeRoles` with its separate permissions if needed. Offline requests are refused. On a timeout or cancellation after dispatch, read the current state before asking again. Never automatically repeat an invitation.

## Workspace invitation links

Use `invitationLinks.get(ws, { signal })` to check the current status. An active result includes `expiresAt` in Unix milliseconds. The address and invitation ID stay private to the host. The server requires the right to manage members for every operation. Use `access.workspace` with `access.read` if you want to check `manageMembers` before showing an action. A role label alone cannot tell you whether it is available on this plan.

```ts
import type { InvitationDays, PluginContext } from "@hashieh-ext/api";

export async function offerNewInvitation(
  ctx: PluginContext, days: InvitationDays, signal: AbortSignal
) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.kind !== "cloud" || !ctx.env.supports("invitation-links")) {
    return "unavailable";
  }
  if (!ctx.permissions.has("invites.read") ||
      !ctx.permissions.has("invites.manage")) return "permission_denied";
  const state = await ctx.invitationLinks.get(ws, { signal });
  if (state.active) return "already_active";
  return ctx.invitationLinks.requestGenerate(ws, days, { signal });
}
```

- A workspace has one active invitation link. Use 1, 3, 7 or 30 days, each lasting 24 hours from creation. Anyone with the address can request to join. People with a pending email invitation can join directly. No email is sent when creating a link.
- For an active link, offer `requestRenew(ws, days, { signal })`, `requestCopy(ws, { signal })` and `requestRevoke(ws, { signal })` separately. Renewal replaces the address immediately. Revocation disables it. Both preserve members, open requests and separate email invitations. Copy writes to the system clipboard after confirming the destination server and workspace.
- Each request requires a new host decision and expires after two minutes. Results are `generated`, `renewed`, `copied`, `revoked` or `cancelled`. Declining leaves the current link alone. Refresh on expiry and after a change, timeout or reconnect. A stale or blocked change needs a fresh review. Clipboard failure does not revoke the link. A request never waits offline for later approval. Stop showing old results when a session ends or a permission is withdrawn.

## Document grants

`ctx.documentAccess.list(ws, id, { after, limit, signal })` returns members with access and all direct user grants, including restrictions and unavailable accounts. Use the last page's `nextAfter` as `after`. The default limit is 25 and the maximum is 50. Pages are separate reads. Restart at the beginning when permissions change. This requires permission to sync the workspace, see members, read the note and inspect its grants.

Each person has a stable ID, display name, membership and availability flags. Compare `direct` with `effective.role` and `effective.allowed`. A null direct role means no personal override. A disabled account with a remaining grant has no current rights. `defaults.workspace` is the configured member role. A non-null `defaults.note` overrides it for the note. `defaults.member` and `defaults.public` describe an ordinary member and an anonymous visitor without personal grants. Account restrictions, policy and quotas still apply.

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function offerReaderRole(
  ctx: PluginContext, noteId: string, memberId: string, signal: AbortSignal
) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.kind !== "cloud" || !ctx.env.supports("document-grants")) {
    return "unavailable";
  }
  if (!ctx.permissions.has("members.read") ||
      !ctx.permissions.has("grants.read") ||
      !ctx.permissions.has("grants.manage")) return "permission_denied";
  return ctx.documentAccess.requestGrant(ws, noteId, memberId, "reader", { signal });
}
```

- Call `requestGrant` for an active member with no direct role. Use `requestChangeRole` for an existing grant, including a guest's. Supported roles are `reader`, `commenter`, `editor` and `manager`. Ownership transfers are unavailable.
- Use `requestRevoke(ws, id, userId, { signal })` to remove one direct role. **Removal can give someone more access.** For example, removing a reader override may restore manager access. Check the host's review. It shows the recipient, current and resulting rights, and what an unavailable account could regain. In Trash, grants can only be removed without increasing rights.
- The account needs permission to manage access. Each change needs a separate confirmation and fails on a stale review, timeout or lost connection. A read-only workspace rejects increases with `permission_denied`. Cancel leaves grants intact. After `granted`, `changed`, `revoked` or an uncertain result, reload the list. Never retry a write automatically.
- `onDidChange(ws, id, refresh)` returns a disposable. Clear results and reload on initial connection, reconnect or an invalidation. A deleted note or loss of access ends observation. Clear the view on errors, account or workspace changes, grant withdrawal or shutdown. Subscribe again when authorized. Always look up a duplicate or restored note by its current ID.

## Public links

Use `get` to check the publication setting of one note. Use `list(ws, { limit: 25, after, signal })` for one page in ID order, with at most 50 entries. It returns IDs and display modes only. Pass the last page's `nextAfter` as `after` until absent. Start over if the publication list changes. A workspace policy can prevent sharing even when the publication setting is still on.

```ts
import type { PluginContext, PublicationMode } from "@hashieh-ext/api";

export async function publishSelection(
  ctx: PluginContext, id: string, mode: PublicationMode, signal: AbortSignal
) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.kind !== "cloud" || !ctx.env.supports("public-links")) {
    return "unavailable";
  }
  if (!ctx.permissions.has("links.read") ||
      !ctx.permissions.has("links.publish")) return "permission_denied";

  const state = await ctx.publicLinks.get(ws, id, { signal });
  if (!state.published) {
    return ctx.publicLinks.requestPublish(ws, id, mode, { signal });
  }
  if (state.mode === mode) return "unchanged";
  return ctx.publicLinks.requestChangeMode(ws, id, mode, { signal });
}
```

- The display mode is `page` or `edgeless`. Changing it affects how the same link opens. Anyone with the link can see the published content, including subsequent edits.
- Offer `requestCopy(ws, id, { signal })` and `requestRevoke(ws, id, { signal })` as separate user actions. The host shows the exact address and handles the clipboard. The copy request returns `copied` or `cancelled`. If the browser denies clipboard access it returns an error. A regular note URL alone grants no access.
- The host waits for delivery and shows the note, workspace, account, extension and consequences. Cancel, Escape or dismissing the review leaves publication unchanged. Each approval expires after two minutes. Changes to content, sharing, permissions or the shared note list may return `stale`. Let the user start a new review. Requests on local workspaces are `unavailable`.
- After `published`, `changed` or `revoked`, refresh the state. If the connection drops, the user cancels after dispatch or a timeout occurs, read the current state before offering another action. The host can wait briefly for a connection while reading and reviewing. An approved write never waits for a new connection. A reconnect invalidates the approval. Clear results on account or workspace changes, loss of a permission or extension shutdown.
- Revocation remains possible for a published note in Trash or after new sharing is switched off, subject to the account's rights. Saved copies and other permissions remain. Publishing that same note later can reactivate the address. Always check new or duplicated notes by their own IDs.

## Permanent deletion

Offer this action only for a specific note the user has selected in Trash. A host prompt shows the note, date, workspace, requesting extension and, for cloud notes, the current account and consequences for everyone with access. Cancel has initial focus. Escape, closing the prompt or choosing Cancel leaves Trash unchanged. Each request needs its own decision, even if permission was granted at installation.

```ts
import { PluginError, type PluginContext } from "@hashieh-ext/api";

export async function deleteSelection(ctx: PluginContext, id: string, signal: AbortSignal) {
  const ws = ctx.workspaces.current;
  if (!ws || !ctx.env.supports("permanent-deletion")) return "unavailable";
  if (!ctx.permissions.has("workspace.write") ||
      !ctx.permissions.has("docs.delete")) return "permission_denied";

  try {
    return await ctx.docs.requestPermanentDeletion(ws, id, { signal });
  } catch (error) {
    if (error instanceof PluginError) return error.code;
    throw error;
  }
}
```

On `deleted`, refresh the list and discard your own cached copy. On `cancelled`, leave the user's selection alone. A stale, denied or expired request cannot approve another one. The review lasts at most two minutes.

Local deletion works offline. A single storage transaction updates the workspace list and removes the note. A concurrent change to that list, even for another note, can return `stale`. Check Trash again and ask for a new decision. Only the deleted ID is retained to reject late saves from other workers. In a cloud workspace the host waits for sync. The server checks rights, the Trash entry and the revision at commit. A restore, a change to the note or a change to a shared note list can require another review. Workspaces using a shared list larger than the review limit of 16 MiB may need the app's native controls. No approval is queued offline.

This operation acts on the selected note. Other notes, links pointing at it and independent extension records are not rewritten. Remove obsolete references from your own data only after confirming the outcome. Files follow the app's usual retention rules.

| Result or [error](errors-and-versions.md) | Response |
| --- | --- |
| `stale`, `not_found` | Reload Trash. Offer a fresh review only if the user still wants it. |
| `permission_denied`, `read_only`, `closed`, `disposed` | Clear the selection and stop. |
| `busy` | Wait for the existing dialog to close. |
| `offline`, `unavailable`, `timeout`, or cancellation after dispatch | Check Trash after reconnecting or reopening. Never retry automatically. |

A caller's abort stops waiting. A write already sent can still complete. Use a new signal for each user action. The [test consumer](../test/fixtures/capability-consumer.ts) exercises these methods using only public types.

## راهنمای کوتاه

برای اشاره به یک عضو، ابتدا او را با `people.pick` انتخاب کنید. از `mentions.requestInsert` برای یادداشت و از `mentions.requestComment` برای نظر یا پاسخ استفاده کنید. هر بار کاربر باید ارسال اعلان را تأیید کند. فقط اعضایی که از قبل دسترسی دارند اعلان دریافت می‌کنند. نوشتن نام یا علامت @ به‌تنهایی اعلانی نمی‌فرستد.

با باز کردن پاسخ، برنامه همان گفت‌وگو را در نمای صفحه یا بوم نشان می‌دهد. برای بازگشت به فیلترهای قبلی کلید Escape را بزنید. فهرست کامل و پایش تغییرات برای گفت‌وگوهای بزرگ ممکن است خطای `limit` برگرداند. در این حالت از `comments.page` استفاده کنید. با تغییر حساب یا لغو دسترسی، پایش پایان می‌یابد.

برای خواندن گفت‌وگوها از `comments.page` استفاده کنید و برای دریافت پاسخ‌ها، شناسهٔ گفت‌وگو را در `threadId` بفرستید. در ویرایش، مقدار `updatedAt` نسخه‌ای را بفرستید که کاربر دیده است. اگر خطای `stale` دریافت شد، پیش‌نویس را نگه دارید و نظر تازه را برای مقایسه نمایش دهید.

برای جست‌وجو و انتخاب عضو از `ctx.people` و مجوز `members.read` استفاده کنید. در صورت انصراف، انتخاب قبلی را نگه دارید. اگر وضعیت شناسهٔ ذخیره‌شده `unavailable` است، به جای نام یا تصویر پیشین، «عضو در دسترس نیست» را نشان دهید. قطع ارتباط به معنی خروج عضو نیست.

برای مشاهدهٔ تاریخچه، پیش‌نمایش فقط‌خواندنی و مقایسهٔ نسخه‌ها در فضای کاری ابری، مجوزهای `history.read` و `members.read` لازم‌اند. برای درخواست بازگرداندن نسخه، `workspace.write` و `history.restore` نیز لازم‌اند. کاربر هر بار باید نسخهٔ انتخاب‌شده را تأیید کند. نسخهٔ کنونی در تاریخچه ذخیره می‌شود. مجوزهای یادداشت عوض نمی‌شوند و اگر یادداشت عمومی باشد، محتوای بازگردانده‌شده هم عمومی است.

برای خواندن نقش‌ها و تنظیمات فضای کاری، مجوز `access.read` لازم است. برای دیدن نقش اعضا، مجوز `members.read` هم لازم است. اگر اتصال قطع شد یا دسترسی تغییر کرد، اطلاعات قبلی را پنهان کنید و پس از اتصال دوباره آن‌ها را بخوانید.

برای مشاهدهٔ دعوت‌ها و درخواست‌های عضویت در انتظار، `members.read` و `membership.read` لازم است. دعوت با ایمیل به `membership.invite` نیاز دارد. پذیرش و رد درخواست، لغو دعوت، حذف عضو و تغییر نقش به `membership.manage` نیاز دارند. هر اقدام تأیید جداگانه می‌خواهد. لغو دعوت، عضوی را که قبلاً پیوسته است حذف نمی‌کند.

برای بررسی فعال بودن پیوند دعوت و زمان انقضا، `invites.read` لازم است. ساخت، جایگزینی و لغو پیوند به `invites.manage` و کپی آن به `invites.copy` هم نیاز دارد. مدیر باید هر درخواست را جداگانه تأیید کند. جایگزینی، پیوند قبلی را بلافاصله از کار می‌اندازد. نشانی پیوند دعوت به افزونه داده نمی‌شود.

برای دیدن دسترسی افراد به یادداشت، مجوزهای `members.read` و `grants.read` لازم است. تغییر نقش مستقیم به `grants.manage` و تأیید جداگانه نیاز دارد. حذف نقش مستقیم ممکن است دسترسی بیشتری به شخص بدهد، چون مجوزهای پیش‌فرض دوباره اعمال می‌شوند. پیش از تأیید، نام شخص و دسترسی جدید را بررسی کنید. اگر نتیجه مشخص نیست، فهرست را دوباره بخوانید.

برای دیدن وضعیت انتشار، مجوز `links.read` لازم است. انتشار، تغییر نما و لغو پیوند به `links.publish` و کپی پیوند به `links.copy` هم نیاز دارند. هر بار برنامه نام یادداشت و نشانی عمومی را نشان می‌دهد و تأیید شما را می‌خواهد. تغییر تأییدشده برای اتصال بعدی در صف نمی‌ماند. اگر ارتباط قطع شد، پس از اتصال دوباره وضعیت انتشار را بررسی کنید.

حذف همیشگی فقط برای یک یادداشت در زباله‌دان ممکن است. هر بار، برنامه نام یادداشت و فضای کاری را نشان می‌دهد و تأیید شما را می‌خواهد. با لغو، یادداشت در زباله‌دان می‌ماند. اگر پس از تأیید اتصال قطع شد، ابتدا زباله‌دان را بررسی کنید. درخواست حذف را خودکار تکرار نکنید.
