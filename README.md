# AFFiNE extension SDK

Requires Node 22.24 or newer. Start with `npm ci`, `npm run typecheck`, `npm test` and `npm run build`. The catalog contains the plugin folders, individual ZIPs and an `index.json` with SHA-256 values for each ZIP, renderer and packaged file. Install dependencies before dependent plugins on desktop.

Packaging sorts entries and fixes ZIP timestamps for reproducible checksums. Include any bundled dependencies' notices in `THIRD-PARTY.txt` at the plugin root. The catalog build generates these files for the SQLite, OCR and FSRS examples from the installed packages. Review licensing and attribution, including bundled model data and native libraries, before publishing.

## Create a command

```sh
node packages/cli/create.mjs org.example.hello ./hello
node packages/cli/build.mjs pack ./hello
```

Install `catalog/org.example.hello.zip` in Plugins settings on desktop. Run **Hello from org.example.hello** from the command palette. Before the packages are published use the local CLI paths above; the scaffold's npm scripts expect `create-affine-plugin` and `@affine-ext/api` in the configured registry. Use `renderer.ts` or `renderer.tsx` for UI code, `worker.ts` for an optional module worker and `node.ts` for desktop RPC. The scaffold includes `npm run typecheck`, `npm run build`, `npm run dev` and `npm run pack`.

For local development, set `AFFINE_PLUGIN_OUTPUT` to an **isolated** directory mapped to `/plugins/` on a localhost web build. Run `node packages/cli/build.mjs dev ./hello` and open the app with `?plugins=dev`. Each successful build refreshes the single-entry catalog and writes `revision.json`; the host reloads when that file changes. Keep this directory separate from the team catalog.

## Contracts

`packages/api/index.d.ts` is the stable contract. Version 1 introduces the API. Additive changes are minor; deprecate for at least one minor before removing in a major. Keep a compatibility adapter for the preceding released major. The SDK provides React and Lit slot mounts. Declare every command, slot, platform, dependency and requested capability. Return a disposable from every mount. Use `DocHandle.transact` for writes. Store private data under `doc.ext(blockId)` or the plugin's workspace or device storage. Only the device cache is removed on uninstall.

Internals plugins declare `engines.affine` and register schemas and services in synchronous `configure`. Use `editor.registerSchema` for schemas that also need to work in AFFiNE ZIP transfers. The compiler rewrites shared imports to the host table. `npm run upgrade -- /path/to/affine` checks the compiler's table against the built fork, regenerates `packages/internals/generated/modules.d.ts`, and typechecks internals entries against actual upstream declarations. This extra upgrade check requires a typechecked fork; normal builds run independently.

Optional `node.ts` exports functions for `ctx.node.call`. Add `import type {} from "@affine-ext/api/node"` to type the utility process globals. Use `ctx.node.emit` and `globalThis.onPluginEvent` to send events to the utility process, `globalThis.emitPluginEvent` and `ctx.node.onEvent` for replies. Each plugin shares one utility process across windows. Use `globalThis.pluginClientId()` during a request to partition state and `globalThis.onPluginDisconnect` for cleanup. The CLI writes `dist/node.d.ts` and `dist/rpc.d.ts`. Use `PluginContext<typeof import('./node')>` in the renderer. The block index uses native SQLite or a wa-sqlite worker. OCR uses the system `tesseract` executable on desktop and falls back to bundled Tesseract.js, WebAssembly and English data.

## Plugins

The seven independent ZIPs in `catalog/` provide the following features. Install **Block index** and **PDF annotations** first on desktop. **Linked blocks** registers editor schemas, so reload the app after enabling it. For web and Android use the catalog staging step in the fork. Commands are available from the desktop/web palette and under **Plugins → Plugin commands** on mobile.

| Plugin | Available operations |
|---|---|
| `ir.abnoos.block-index` | Live, in-memory SQLite projection of the current workspace, backlinks and change subscriptions. `blocks(doc,id,flavour,text,props,children,tags)`; JSON fields are encoded as strings. Each query returns up to 500 rows. |
| `ir.abnoos.workbench` | **Edit block properties** accepts JSON including nested objects on any block. **Inspect block properties and backlinks** shows incoming references, lets you edit or delete properties, and copies a block reference. **Browse block tags** groups inline tags. **Query blocks with SQL** can pin named results to **Open live dashboard**. Requires the index. |
| `ir.abnoos.annotations` | Open a PDF, tap **Highlight**, drag a rectangle and enter a note. Tap the rectangle to edit, delete or copy its reference. |
| `ir.abnoos.linked` | **Tag block** appends an inline `#tag`. **Transclude a block** shows a live text view of the source subtree. **Insert dynamic block or annotation reference** accepts the copied `((block))` or `((block#anchor))` label. **Insert live SQL query** embeds updating results. Requires the index and annotations. |
| `ir.abnoos.flashcards` | **Turn block into flashcard** uses a text block as the answer. **Review due cards** schedules the next review using FSRS and your Again, Hard, Good or Easy grade. **Manage flashcards** edits questions, resets schedules or removes cards while retaining the source. |
| `ir.abnoos.ocr` | **Recognize text in this document’s images** processes the active document locally and provides the text to AFFiNE search. **View recognized image text** displays the results for copying. Bundled recognition uses English. |
| `ir.abnoos.customize` | In Plugins settings, save **Custom CSS** to apply it immediately. **Run custom script in sandbox** runs the saved JavaScript on demand and displays DOM output, `console.log` messages and errors in an isolated frame. |

### Paragraph tags

Type or paste `Buy coffee #errands` in a paragraph. **Browse tags** shows the number of blocks with each tag. Select a tag to see the matching paragraphs, or filter by part of its name. Repeating the same tag in a paragraph counts once. Use **Tag block** from the command palette to tag another block.

Start tags at a word boundary after whitespace or at the beginning of a line. Letters, combining marks, numbers, underscores, hyphens and slashes work, including `#پژوهش` and `#work/design`. URL fragments and annotation IDs are ignored. Modern browsers and Android WebView use CSS Custom Highlights to color existing and edited text without changing document data or undo history. On older engines without this API, automatic indexing still works and **Tag block** provides a visible inline mark.

### Live dashboard example

Run this in **Query blocks with SQL**, then choose **Pin to dashboard** and give it a name. The result refreshes as matching blocks change. Pins belong to the current workspace on this device. Choose **Open query** to edit the SQL, or **Unpin** to remove a result. For a dashboard shared inside a document, use **Insert live SQL query** instead.

```sql
SELECT b.doc, b.id, b.text
FROM blocks AS b, json_each(b.tags) AS tag
WHERE tag.value = 'research'
ORDER BY b.doc, b.id
```

Use one `SELECT` without a trailing semicolon. The index includes plain-text tags as well as the inline tag style. `props` contains the source block's native properties; a plugin's `DocHandle.ext` values are private to that plugin.

Install only trusted renderers and native code. Treat SQL and snippets as user-authored code: long computations can exhaust worker resources. Scripts inside the example iframe cannot read the host DOM.
