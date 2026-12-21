# AFFiNE extension SDK

Requires Node 22.24 or newer. Start with `npm ci`, `npm run typecheck`, `npm test` and `npm run build`. The catalog contains the plugin folders, individual ZIPs and an `index.json` with SHA-256 values for each ZIP, renderer and packaged file. Install dependencies before dependent plugins on desktop.

Packaging sorts entries and fixes ZIP timestamps for reproducible checksums. Include any bundled dependencies' notices in `THIRD-PARTY.txt` at the plugin root. The catalog build generates the FSRS notice from the installed package. Use a dedicated output folder: rebuilding the full catalog removes obsolete entries listed in its previous index. When upgrading an existing checkout, remove the generated `plugins/block-index/assets/wa-sqlite.wasm` and `plugins/block-index/THIRD-PARTY.txt` before building.

The CLI stages packages and checks existing ZIPs against their expanded files before replacing them. `pack` refuses to overwrite an indexed plugin. Rebuild that catalog with `npm run build` or use a separate output directory. Keep development feeds separate from production catalogs and keep all outputs outside the plugin's `dist/` and `assets/`.

The CLI validates the manifest before compiling. It builds the renderer, worker, styles and optional Node declarations together, then replaces the plugin's generated `dist/` directory. A failed compile preserves the previous `dist/`. Before replacing a catalog, the CLI checks each staged manifest, file and ZIP against the index, including packages copied from a separate build.

Each plugin source and each output directory allow one build at a time. If a build is interrupted and `.dist-lock/` in the plugin source or `.build-lock/` in the output remains, stop other builds and move the lock directory aside. Check `previous/` for backups before rebuilding into an empty output directory. Keep the backups until you have verified the replacement.

Each catalog can contain up to 256 plugins and a 2 MiB index. Each plugin can contain up to 4,096 files, with a 256 KiB manifest, 32 MiB per other file and 128 MiB each for the expanded package and ZIP. Use letters, digits, underscores, hyphens and non-leading dots in file names. `index.json` and `revision.json` are reserved catalog names.

## Optional plugins and marketplace

Run `npm run market:build` to build all seven plugins for the [self-hosted marketplace](marketplace/README.md). `catalog/` contains the five plugins from `plugins/`. `marketplace/catalog/` also includes **Excalidraw whiteboards** and **Knowledge graph** from `addons/`. The ZIPs are publication artifacts.

BetterAFFiNE V10 ships with no plugins. On desktop, web, mobile web or Android, open **Settings → Plugins → Add plugin**. Paste the full HTTPS catalog URL (for example `https://extensions.example.org/web/plugins/`), choose **Save and reload**, then return to Plugins. Under **Available from server**, choose **Install** and review the permission prompt for each plugin. Install dependencies first. Earlier desktop folders and bundled plugins are ignored. Document data survives the upgrade.

Already installed? Save open work before reloading. When V10 detects a changed package on startup, the plugin waits for approval. Open **Settings → Plugins**, review the changelog, choose **Update** and confirm the server and checksum. Canceling leaves the update disabled. After updating, use **Roll back** to return to the previous verified version on this device while that update is still listed.

### Excalidraw whiteboards

1. In a document, click **+** beside **Whiteboards** or press `Alt+Shift+W`. On an Edgeless canvas, click **+ Whiteboard**. The plugin switches Page to Edgeless automatically when it can identify a single mode switch. In split view, switch the intended document to Edgeless first. On phones, enable **Settings → Experimental features → Enable Edgeless Editing**, leave read-only mode and tap **Plugins → +** beside **Whiteboards**.
2. Draw right away. The title is optional. The first drawing appears on this canvas after a two-second pause or when you choose **Leave**. To place an empty whiteboard, choose **Save board** before drawing. **Leave** on an untouched new board cancels creation. Click or tap a preview with the selection tool to reopen it. Drag to move it, Shift-click to resize it, or use the normal Edgeless delete action to remove it. On desktop, **Expand board** makes room for drawing without leaving the document.
3. Use the arrow beside **+ Whiteboard**, the **Whiteboards** sidebar entry or `Alt+Shift+E` for this document’s previews, **Import drawing**, **Locate**, **History** and local recovery drafts. Inside the editor, **… → Save a copy** creates another independent board.

**Live by default (1.4.0):** Open a whiteboard to draw together. In a shared workspace, opening the board shares your presence, pointer and drawing edits with other editors on the same board. Browsing the board list or locating a preview does not start a session. A new board starts sharing as soon as its first preview is placed, without closing the editor.

**Autosave:** Strokes save to the document as you draw. The same editor works offline and AFFiNE syncs when the connection returns. Imports, local recovery drafts and history copies wait for an explicit **Save board** before publication. Use **Repair sync** for older previews marked as needing repair.

While several people are drawing, the thumbnail can be behind. The last connected editor updates the canvas preview after two seconds of inactivity or immediately on **Leave**. A lost connection can defer the preview so two disconnected editors don't replace each other's work. **Save board** (`Ctrl+S` or `⌘S`) updates the preview explicitly and closes the editor. If a peer already saved a newer version, reopen it or use **Save a copy**. Check **Whiteboards → Synced** for confirmation of the preview upload.

**Recover work:** Unsaved edits are periodically saved on this device for this account and document. Open **Whiteboards → Recover draft** after navigation or a crash. Choosing **Discard changes** removes that draft. After independent offline saves, reopen the board to review combined changes. **History → Open copy** preserves each original version. Keep local data until sync is confirmed.

Each board is a native image on the document's surface. Its PNG contains the editable Excalidraw scene, including embedded images. Disabling or uninstalling the plugin leaves the previews in place. Reinstalling restores editing. Avoid replacing a board with a flattened screenshot or an optimized PNG that strips metadata.

**Recover a board saved with 1.0.0:** Keep the original device's local data. On that device, reload BetterAFFiNE, install Excalidraw whiteboards 1.0.1 or later from the catalog, and open the document in Edgeless. In **Whiteboards**, choose **Repair sync** beside each affected board. This checks the original editable PNG and queues those same bytes for native sync without changing the layout. Leave the device online while AFFiNE uploads it. Reopen the document on the other device. A device that only received the empty block cannot recover the drawing by itself.

**… → Export** downloads an `.excalidraw` file in clients that support downloads. Import accepts Excalidraw JSON or a PNG with an embedded scene. The file and expanded scene must each fit in 24 MiB, with up to 20,000 elements. External embeds are unsupported. Saving requires a nonempty drawing and write access. If the combined revision exceeds 28 MiB, save a copy.

The plugin uses the official `@excalidraw/excalidraw` editor, packaged fonts and local workspace blobs. There is no remote editor service. The editor runs in a same-origin document so its styles, keyboard handlers and React portals stay together. It has the same trust requirements as other renderer plugins. The plugin uses the 0.27.5 editor internals and requires `storage` and `workspace.write`. Its staged marketplace build compresses the editor into individually verified assets for mobile downloads. Use `npm run market:build` to include those assets.

After building the marketplace, run `CHROME_BIN=/path/to/chrome node --test test/browser/excalidraw.mjs` to check the packaged editor at phone width. Omit `CHROME_BIN` if the matching Playwright Chromium browser is already installed.

### Knowledge graph

Open **Graph** from the sidebar or the mobile Plugins sheet, type `/graph` in a note, or press `Alt+Shift+G`. Click a node to open its document. Drag the background to pan, drag a node to move it, and pinch or scroll to zoom. Hover a node to see its immediate connections. With the canvas focused, use arrow keys and Enter to navigate, `+` and `−` to zoom, and `0` to fit.

Choose **List view** to browse the same results by title, with each note’s total number of connected documents. Press ↓ in the search field to move into the results, then Enter to open a document.

Search by title or `#tag` and combine words. **Around this note** includes incoming and outgoing links. **Linked only** and **Unlinked only** use connections in the full workspace. Arrows show link direction. Repeated links between the same two documents count once per direction.

BetterAFFiNE V8 and later exclude notes in Trash from plugin document lists, reads and search results. Restoring a note brings its graph connections back. Graph 1.0.2 also discards stale scan results when the list changes. Earlier hosts include trashed notes without exposing the trash flag, so update the client as well as the plugin.

The graph reads native AFFiNE mentions and embeds, workspace document URLs, unique `[[titles]]`, block and annotation references and synced copies. It ignores code blocks, missing targets and ambiguous titles or block IDs. It uses stable API 1.2 with no write, storage, network or native capabilities. No scan runs at startup. The first open reads local snapshots and may load text-bearing documents into memory for rich-text marks. Four reads run at a time; large workspaces can take time. A worker computes positions. Closing the panel stops scheduling reads and terminates the worker. The plugin tracks changed notes until workspace close. Use Refresh after syncing unavailable documents.

## Create a command

```sh
node packages/cli/create.mjs org.example.hello ./hello
node packages/cli/build.mjs pack ./hello
```

Serve the generated catalog over HTTPS and install `org.example.hello` from Plugins settings. Run **Hello from org.example.hello** from the command palette. Before the packages are published use the local CLI paths above; the scaffold's npm scripts expect `create-affine-plugin` and `@affine-ext/api` in the configured registry. Use `renderer.ts` or `renderer.tsx` for UI code and `worker.ts` for an optional module worker. The scaffold includes `npm run typecheck`, `npm run build`, `npm run dev` and `npm run pack`.

For development, set `AFFINE_PLUGIN_OUTPUT` to a separate directory served over HTTPS. Run `node packages/cli/build.mjs dev ./hello`. Each successful build refreshes the single-entry catalog and writes `revision.json`. Connect that catalog in Settings, then reload and approve changes. V9 uses the same approval flow in debug builds.

Review the source URL, ID, permissions and fingerprint. Web and mobile web check `/api/auth/session` before applying account preferences. Changing the source URL or any listed file requires fresh approval, including updates that keep the same version. Network plugins run as trusted renderer code on all clients.

## Contracts

`packages/api/index.d.ts` is the stable contract. Version 1 introduces the API. Additive changes are minor; deprecate for at least one minor before removing in a major. Keep a compatibility adapter for the preceding released major. The SDK provides React and Lit slot mounts. Declare every command, slot, platform, dependency and requested capability. Return a disposable from every mount. Use `DocHandle.transact` for writes. Store private data under `doc.ext(blockId)` or the plugin's workspace or device storage. Only the device cache is removed on uninstall.

Internals plugins declare `engines.affine` and register schemas and services in synchronous `configure`. Use `editor.registerSchema` for schemas that also need to work in AFFiNE ZIP transfers. The compiler rewrites shared imports to the host table. `npm run upgrade -- /path/to/affine` checks the shared modules and catalog limits against a trusted, typechecked fork. It imports the host's `limits.ts` when present, checks internals plugins against upstream declarations and stages the generated files before replacing the previous declarations. Normal builds run independently.

### Which capabilities do I need?

| What the plugin does | Manifest `capabilities` |
|---|---|
| Read local block snapshots, inspect selections or present commands | None |
| Edit a note or `doc.ext(blockId)` inside `doc.transact` | `workspace.write` |
| Read or write device preferences through `storage.device`, read workspace values or fetch a stored blob | `storage` |
| Write a synced workspace value or store a blob | `storage` and `workspace.write` |
| Call `ctx.net.fetch` | `net` |

Capabilities guard calls through the SDK. Only install trusted plugins: renderer code runs in the app, and a utility process has the current OS user's privileges. For untrusted HTML, `ctx.ui.createSandbox()` supplies an isolated frame and a message port. Dispose it when the panel closes.

### Legacy desktop compatibility

All seven plugins work without Node. V9 runs renderer plugins and browser workers only. `ctx.node` is always undefined. The SDK retains the optional API and build support for older hosts.

### A contextual command in API 1.2

Use `"apiVersion": "^1.2.0"` for new commands. Existing `1.0.0` and `1.1.0` manifests still load. To add a word count to the selection menu, use this declaration in `contributes.commands` and register its handler in `activate`. Add `"onCommand:example.count"` to `activation` to load on first use.

```json
{
  "id": "example.count",
  "title": "Count selected words",
  "editor": { "surfaces": ["more", "mobile"], "selection": "text" }
}
```

```ts
import type { PluginContext, Selection } from "@affine-ext/api";

export function activate(ctx: PluginContext) {
  ctx.commands.register("example.count", arg => {
    const at = (arg as Selection | undefined) ?? ctx.selection.get();
    const words = at?.selected.trim().match(/\S+/gu);
    ctx.ui.notify(words ? `${words.length} words` : "Select some text first");
  });
}
```

The editor supplies a plain snapshot. A palette or keyboard invocation can have no argument. `selection.get()` returns a single target; `getAll()` returns block selections or the endpoints of a text range. `offset` and `length` are UTF-16 units. `offset: -1, length: 0` selects the whole block. Subscribe with `onDidChange` and restore with `set`. Use the same command on `slash`, `mobile`, and either `toolbar` or `more`. `aliases` aid discovery. Restrict it by `flavours`, `selection` or `write`. `commands.present` can synchronously return a shorter label, `false` to hide, or `undefined` for the default. `commands.list()` and `has(id)` expose available commands. For a margin button, call `ui.registerBlockMarkers(commandId)` once, then `.set(docId, blockIds)` when the active document or data changes.

### Editing safely

Request `workspace.write` and set `editor.write` for editing commands. Recheck the target after any asynchronous prompt. For example, to bold the current selection:

```ts
async function emphasize(ctx: PluginContext, at: Selection) {
  const doc = await ctx.docs.current();
  const ws = ctx.workspaces.current;
  if (!doc?.canWrite || ws?.id !== at.workspace || ws.activeDocId !== at.doc ||
      doc.id !== at.doc || at.offset < 0 || !at.length) return;
  const text = doc.block(at.id)?.text;
  if (text?.slice(at.offset, at.offset + at.length) !== at.selected) return;
  doc.transact(() => doc.formatText(at.id, at.offset, at.length, { bold: true }));
}
```

`textRuns` returns detached text and formatting. `replaceText` edits a range. `parent`, `insertBlock`, `updateBlock`, `moveBlock` and `deleteBlock` use block IDs. The active editor supports structural writes on paragraphs, lists and code, under a note, paragraph or list. Omit `before` to append. Removing a subtree requires `{recursive: true}`. Validate all inputs before entering `transact`: callbacks are synchronous, nesting is rejected and Yjs does not roll back prior writes on exceptions.

Use `docs.title(ws, id)` for labels, `docs.open(ws, id, blockId)` for navigation and `docs.onDidChangeActive` to refresh panels. `ui.openPanel(title, mount, {blockId, width: 400})` follows a block when space permits and adapts to narrow screens. Return a disposable from `mount`. `ctx.signal` aborts when the plugin stops. `ctx.env` reports the platform and versions. `settings.set` validates the declared schema. With `storage`, both `storage.device` and `storage.workspace` expose `entries()` and `onDidChange(keys => …)`; device notifications are local to the current context. Use `search.query` for typed results and `search.registerContentProvider` for derived content. See [the complete types](packages/api/index.d.ts) for overloads, events and return values.

For read-only work across notes, use `await ctx.docs.readBlocks(ws, docId, ids?)`. This returns detached snapshots of all blocks or only the specified IDs. It prefers current edits in an open note. For a closed note it decodes a temporary local snapshot and releases it immediately. Missing or incomplete local data returns `undefined`. Use `docs.onDidChange` to invalidate cached entries; an event with all three ID lists empty invalidates the entire document. Use `docs.get` when you need an editable handle.

## Plugins

Open **Settings → Plugins** to search by command, filter by status or expand a plugin for permissions and dependencies. To use the full set, install **Block index** and **PDF annotations** first. **Linked blocks** registers editor schemas and requires a reload when enabled. You can remove a plugin from its details. **Excalidraw whiteboards** and **Knowledge graph** each work independently.

### Start in a note

- **Remember part of a sentence.** In `The capital of France is Paris.`, select `Paris` and click the card icon in the selection toolbar. Review shows `The capital of France is […].` and leaves the original paragraph intact. Click the card marker in the margin to edit, reset or remove the card.
- **Make a question and answer.** Type `/flash` in a paragraph, or press `Alt+Shift+C`. An existing paragraph supplies the answer. In an empty paragraph the form accepts both fields and writes the answer into the note. For an outline, put the question in the parent and indent the answers below it. Creating a card on that parent uses the current child text at review time.
- **Study.** Open **Flashcards** in the sidebar. Switch between **Workspace** and **This document**. Use **Space** to reveal, then **1–4** to grade Again, Hard, Good or Easy and advance. Each choice shows its next interval. **Go to block** opens the note. **Manage** searches the deck and handles missing sources or changed cloze text.
- **Trash and Restore.** Flashcards 1.4.2 on BetterAFFiNE V8 or later hides cards from trashed notes in the due count, reviews and **Manage**. Restore the note to bring back its cards with their original schedules. You can still remove a card whose block was deleted from a visible note.
- **Connect notes.** Type `/ref` for an inline link or `/embed` for a live copy immediately below a block. Search by text or paste a copied reference. Press Enter for the first result, or use the arrow keys. Click a link or synced copy to jump to the source. Use `/prop` or selection toolbar **More → Properties and backlinks** to see incoming links and add text, numeric or JSON values.
- **Follow a topic.** Click `#research` or type `/tags` and choose a tag. **Pin to dashboard** keeps a device-local shortcut with four previews. **Embed** inserts a live list of up to twelve matching blocks in an editable note. Click a result to go to its source.
- **On mobile**, tap a paragraph or select text, then open **Plugins**. The first actions apply to that block. Tap **Hide answer** for a selection or **Make flashcard** for the whole paragraph. The command palette and the mobile **Plugin commands** disclosure provide additional entry points.

Editor actions come from the manifest and disappear when their plugin is disabled. **Linked blocks** uses the internals tier for custom schemas and views, and **Excalidraw whiteboards** for Edgeless integration. Flashcards, PDF annotations, Block tools, Knowledge graph and Block index use the stable contract.

| Plugin | Available operations |
|---|---|
| `ir.abnoos.block-index` | On-demand lookups, tag counts, backlinks and change subscriptions. Requires host API 1.2. |
| `ir.abnoos.workbench` | **Edit block properties** accepts JSON including nested objects on any block. **Inspect block properties and backlinks** shows incoming references, lets you edit or delete properties, and copies a block reference. **Browse block tags** groups inline tags and can pin a topic to **Dashboard**. Requires Block index 2.1 or later in the 2.x series. |
| `ir.abnoos.annotations` | Open a PDF, tap **Highlight**, drag a rectangle, choose a color and enter a note. Press `Ctrl+Enter` or `⌘Enter` to save. Tap the rectangle to edit, delete or copy its reference. |
| `ir.abnoos.linked` | **Tag block** appends an inline `#tag`. **Transclude a block** shows a live text view of the source subtree. **Insert dynamic block or annotation reference** accepts the copied `((block))` or `((block#anchor))` label. **Embed tagged blocks** follows one tag. Requires the index and annotations. |
| `ir.abnoos.flashcards` | **Turn block into flashcard** uses a text block as the answer. **Review due cards** schedules the next review using FSRS and your Again, Hard, Good or Easy grade. **Manage flashcards** edits questions, resets schedules or removes cards while retaining the source. |

### Paragraph tags

Type or paste `Buy coffee #errands` in a paragraph. Click the highlighted tag to see matching paragraphs. **Dashboard → Browse tags** shows the number of blocks with each tag and lets you filter by name. Repeating the same tag in a paragraph counts once. Use `/tag` to insert a tag from a prompt.

Start tags at a word boundary after whitespace or at the beginning of a line. Letters, combining marks, numbers, underscores, hyphens and slashes work, including `#پژوهش` and `#work/design`. URL fragments and annotation IDs are ignored. Modern browsers and Android WebView use CSS Custom Highlights to color existing and edited text without changing document data or undo history. On older engines without this API, automatic indexing still works and **Tag block** provides a visible inline mark.

### Block index 2

Declare `"ir.abnoos.block-index": "^2.1.0"` as a dependency. Its exports are `get(blockId, docId?)`, `blocks(docId)`, `search(text, excludeId?)`, `tags()`, `tagged(tag, limit?, offset?)`, `backlinks(blockId, limit?, offset?, docId?)` and `onDidChange(callback)`. The default page size is 50. Pass a known document ID for a direct lookup. Text search uses the current and recent notes plus AFFiNE's local search. Pasting an AFFiNE block URL selects the note specified in the URL within the current workspace.

Use `backlinks(blockId, 50, 0, docId)` to inspect a particular note. This checks the destination of inline links, PDF citations and synced copies before pagination. Plain tokens without a destination count only when a single locally indexed note owns the block. Omitting `docId` preserves the index-wide lookup.

Activation reads no documents. The first workspace-wide tag or backlink request, or resolving a reference with no known source, scans local snapshots four at a time. Only IDs, tag membership and references are retained until the workspace closes. The first scan can take time on a large workspace. Results reflect locally available notes, and edits invalidate the affected IDs. No worker or native database is required by these plugins.

`ctx.docs.readBlocks(ws, docId, ids, { textRuns: true })` requests detached rich text, including native mentions, without loading closed notes. Pass `undefined` for `ids` to read the entire note. Older 1.2 hosts omit `block.textRuns`; the graph and backlink inspector fall back to `DocHandle.textRuns` on those hosts, which can load notes into memory.

Version 2 removes the SQL interface. Update Linked blocks and Block tools together with the index. Old embedded queries keep their readable fallback and never execute; old dashboard pins are left untouched in separate device storage. Install only trusted renderers and native code.
