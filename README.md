# AFFiNE extension SDK

Requires Node 22.24 or newer. Start with `npm ci`, `npm run typecheck`, `npm test` and `npm run build`. The catalog contains the plugin folders, individual ZIPs and an `index.json` with SHA-256 values for each ZIP, renderer and packaged file. Install dependencies before dependent plugins on desktop.

Packaging sorts entries and fixes ZIP timestamps for reproducible checksums. Include any bundled dependencies' notices in `THIRD-PARTY.txt` at the plugin root. The catalog build generates the FSRS notice from the installed package. Use a dedicated output folder: rebuilding the full catalog removes obsolete entries listed in its previous index. When upgrading an existing checkout, remove the generated `plugins/block-index/assets/wa-sqlite.wasm` and `plugins/block-index/THIRD-PARTY.txt` before building.

The CLI stages packages and checks existing ZIPs against their expanded files before replacing them. `pack` refuses to overwrite an indexed plugin. Rebuild that catalog with `npm run build` or use a separate output directory. Keep development feeds separate from production catalogs and keep all outputs outside the plugin's `dist/` and `assets/`.

The CLI validates the manifest before compiling. It builds the renderer, worker, styles and optional Node declarations together, then replaces the plugin's generated `dist/` directory. A failed compile preserves the previous `dist/`. Before replacing a catalog, the CLI checks each staged manifest, file and ZIP against the index, including packages copied from a separate build.

Each plugin source and each output directory allow one build at a time. If a build is interrupted and `.dist-lock/` in the plugin source or `.build-lock/` in the output remains, stop other builds and move the lock directory aside. Check `previous/` for backups before rebuilding into an empty output directory. Keep the backups until you have verified the replacement.

Each catalog can contain up to 256 plugins and a 2 MiB index. Each plugin can contain up to 4,096 files, with a 256 KiB manifest, 32 MiB per other file and 128 MiB each for the expanded package and ZIP. Use letters, digits, underscores, hyphens and non-leading dots in file names. `index.json` and `revision.json` are reserved catalog names.

## Optional plugins and marketplace

Run `npm run market:build` to build the five app packages plus **Excalidraw whiteboards** and **Knowledge graph** for the [self-hosted marketplace](marketplace/README.md). These two independent plugins live in `addons/`. Their desktop ZIPs are `marketplace/catalog/ir.abnoos.excalidraw.zip` and `marketplace/catalog/ir.abnoos.graph.zip`. The default `catalog/` still contains only the five app packages.

On BetterAFFiNE V6 or later, open **Settings → Plugins → Add plugin** on desktop, web, mobile web or Android. Paste the full HTTPS catalog URL (for example `https://extensions.example.org/web/plugins/`), choose **Save and reload**, then review and enable the desired plugin. On desktop you can also choose a local ZIP and verify its SHA-256. A bundled, locally installed or deployment-provided plugin takes precedence over a catalog entry with the same ID.

### Excalidraw whiteboards

1. Switch a document to **Edgeless**. On mobile, turn on **Settings → Experimental features → Enable Edgeless Editing** and leave read-only mode.
2. Choose **Whiteboards** in the sidebar or the mobile **Plugins** sheet, or press `Alt+Shift+E`. Each document has its own list. Use **New whiteboard** or **Import drawing**, give the board a name, draw in Excalidraw and choose **Save board**.
3. Click or tap a preview with the selection tool to edit that board. Drag to move it. Shift-click to select it and drag a corner to resize it. **Locate** centers the canvas on a board. **Save a copy** creates another independent board. Use the normal Edgeless delete action to remove a board.

Each board is a native image on the document's surface. Its PNG contains the editable Excalidraw scene, including embedded images. Disabling or uninstalling the plugin leaves the previews in place. Reinstalling restores editing. Avoid replacing a board with a flattened screenshot or an optimized PNG that strips metadata.

**Export** downloads an `.excalidraw` file in browsers that support downloads. Import accepts Excalidraw JSON or a PNG with an embedded scene. The file and the expanded scene must each fit in 12 MiB, with up to 10,000 elements. External embeds are unsupported. Saving requires a nonempty drawing and write access. A board changed elsewhere while open must be reopened or saved as a copy. Edits are saved as whole drawings; simultaneous offline changes to the same board do not merge shape by shape.

The plugin uses the official `@excalidraw/excalidraw` editor, packaged fonts and local workspace blobs. There is no remote editor service. The editor runs in a same-origin document so its styles, keyboard handlers and React portals stay together. It has the same trust requirements as other renderer plugins. The plugin uses the 0.27.5 editor internals and requires `storage` and `workspace.write`. Its staged marketplace build compresses the editor into individually verified assets for mobile downloads. Use `npm run market:build` to include those assets.

### Knowledge graph

Open **Graph** from the sidebar or the mobile Plugins sheet, type `/graph` in a note, or press `Alt+Shift+G`. Click a node to open its document. Drag the background to pan, drag a node to move it, and pinch or scroll to zoom. Hover a node to see its immediate connections. With the canvas focused, use arrow keys and Enter to navigate, `+` and `−` to zoom, and `0` to fit.

Search by title or `#tag` and combine words. **Current + neighbors** includes incoming and outgoing links. **Linked only** and **Unlinked only** use connections in the full workspace. Arrows show link direction. Repeated links between the same two documents count once per direction.

BetterAFFiNE V8 and later exclude notes in Trash from plugin document lists, reads and search results. Restoring a note brings its graph connections back. Graph 1.0.2 also discards stale scan results when the list changes. Earlier hosts include trashed notes without exposing the trash flag, so update the client as well as the plugin.

The graph reads native AFFiNE mentions and embeds, workspace document URLs, unique `[[titles]]`, block and annotation references and synced copies. It ignores code blocks, missing targets and ambiguous titles or block IDs. It uses stable API 1.2 with no write, storage, network or native capabilities. No scan runs at startup. The first open reads local snapshots and may load text-bearing documents into memory for rich-text marks. Four reads run at a time; large workspaces can take time. A worker computes positions. Closing the panel stops scheduling reads and terminates the worker. The plugin tracks changed notes until workspace close. Use Refresh after syncing unavailable documents.

## Create a command

```sh
node packages/cli/create.mjs org.example.hello ./hello
node packages/cli/build.mjs pack ./hello
```

Install `catalog/org.example.hello.zip` in Plugins settings on desktop. Run **Hello from org.example.hello** from the command palette. Before the packages are published use the local CLI paths above; the scaffold's npm scripts expect `create-affine-plugin` and `@affine-ext/api` in the configured registry. Use `renderer.ts` or `renderer.tsx` for UI code, `worker.ts` for an optional module worker and `node.ts` for desktop RPC. The scaffold includes `npm run typecheck`, `npm run build`, `npm run dev` and `npm run pack`.

For local development, set `AFFINE_PLUGIN_OUTPUT` to an **isolated** directory mapped to `/plugins/` on a debug web build served from `localhost` or `127.0.0.1`. Run `node packages/cli/build.mjs dev ./hello` and open the app with `?plugins=dev`. Each successful build refreshes the single-entry catalog and writes `revision.json`; the host reloads when that file changes. Keep this directory separate from the team catalog.

In production, enable a network plugin in **Settings → Plugins** after reviewing its source URL, ID, permissions and fingerprint. Enable its dependencies first. Web and mobile web check `/api/auth/session` before applying account preferences. Changing the source URL or any listed file requires fresh approval, including updates that keep the same version. Network plugins run as trusted renderer code on all clients. Desktop Node access requires a separate local installation and an explicitly enabled build.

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
| Run a desktop utility process | `node` and a `node` entry in the manifest |

Capabilities guard calls through the SDK. Only install trusted plugins: renderer code runs in the app, and a utility process has the current OS user's privileges. For untrusted HTML, `ctx.ui.createSandbox()` supplies an isolated frame and a message port. Dispose it when the panel closes.

### Optional desktop code

The five bundled plugins, Knowledge graph and Excalidraw work without Node. Block index 2 uses local snapshots and needs no database, worker or utility process. Desktop utility processes require a host built with `AFFINE_ENABLE_PLUGIN_NODE=true`. Check `ctx.node` even on desktop.

For desktop-only functionality, export functions from `node.ts` and call them with `ctx.node.call`. Check `ctx.node` before offering the action on other platforms. Add `import type {} from "@affine-ext/api/node"` to type the utility process globals. Use `ctx.node.emit` and `globalThis.onPluginEvent` to send events to the utility process, `globalThis.emitPluginEvent` and `ctx.node.onEvent` for replies. Each plugin shares one utility process across windows. Use `globalThis.pluginClientId()` during a request to partition state and `globalThis.onPluginDisconnect` for cleanup. The CLI writes `dist/node.d.ts` and `dist/rpc.d.ts`. Use `PluginContext<typeof import('./node')>` in the renderer.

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

The five independent ZIPs in `catalog/` are included when the application is built with `AFFINE_PLUGIN_CATALOG`. Open **Settings → Plugins** to search by command, filter by status or expand a plugin for permissions and dependencies. For a desktop build without a catalog, install **Block index** and **PDF annotations** first. **Linked blocks** registers editor schemas and requires a reload when enabled. Included plugins update with the app. User-installed plugins can be removed from their details.

### Start in a note

- **Remember part of a sentence.** In `The capital of France is Paris.`, select `Paris` and click the card icon in the selection toolbar. Review shows `The capital of France is […].` and leaves the original paragraph intact. Click the card marker in the margin to edit, reset or remove the card.
- **Make a question and answer.** Type `/flash` in a paragraph, or press `Alt+Shift+C`. An existing paragraph supplies the answer. In an empty paragraph the form accepts both fields and writes the answer into the note. For an outline, put the question in the parent and indent the answers below it. Creating a card on that parent uses the current child text at review time.
- **Study.** Open **Flashcards** in the sidebar. Switch between **Workspace** and **This document**. Use **Space** to reveal, then **1–4** to grade Again, Hard, Good or Easy and advance. Each choice shows its next interval. **Go to block** opens the note. **Manage** searches the deck and handles missing sources or changed cloze text.
- **Trash and Restore.** Flashcards 1.4.2 on BetterAFFiNE V8 or later hides cards from trashed notes in the due count, reviews and **Manage**. Restore the note to bring back its cards with their original schedules. You can still remove a card whose block was deleted from a visible note.
- **Connect notes.** Type `/ref` for an inline link or `/embed` for a live copy immediately below a block. Search by text or paste a copied reference. Press Enter for the first result, or use the arrow keys. Click a link or synced copy to jump to the source. Use `/prop` or selection toolbar **More → Properties and backlinks** to see incoming links and add text, numeric or JSON values.
- **Follow a topic.** Click `#research` or type `/tags` and choose a tag. **Pin to dashboard** keeps a device-local shortcut with four previews. **Embed** inserts a live list of up to twelve matching blocks in an editable note. Click a result to go to its source.
- **On mobile**, tap a paragraph or select text, then open **Plugins**. The first actions apply to that block. Tap **Hide answer** for a selection or **Make flashcard** for the whole paragraph. The command palette and the mobile **Plugin commands** disclosure provide additional entry points.

Editor actions come from the manifest and disappear when their plugin is disabled. Only **Linked blocks** uses the internals tier, for custom schemas and views. Flashcards, PDF annotations, Block tools and Block index use the stable contract independently of the editor implementation.

| Plugin | Available operations |
|---|---|
| `ir.abnoos.block-index` | On-demand lookups, tag counts, backlinks and change subscriptions. Requires host API 1.2. |
| `ir.abnoos.workbench` | **Edit block properties** accepts JSON including nested objects on any block. **Inspect block properties and backlinks** shows incoming references, lets you edit or delete properties, and copies a block reference. **Browse block tags** groups inline tags and can pin a topic to **Dashboard**. Requires Block index 2.1 or later in the 2.x series. |
| `ir.abnoos.annotations` | Open a PDF, tap **Highlight**, drag a rectangle and enter a note. Tap the rectangle to edit, delete or copy its reference. |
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
