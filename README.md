# AFFiNE extension SDK 1.1.0

New projects use `"sdkVersion": "1.1.0"`. The host also loads 1.0.0. Use the same exact version of `@hashieh-ext/api`, `create-hashieh-plugin` and `@hashieh-ext/test-kit`. The host checks this field before loading code. The plugin's own `version` changes with each release. Version ranges apply to dependencies and `engines.affine` only. See [errors and versions](docs/errors-and-versions.md) for later SDK releases, feature checks and error codes, and [shared modules](docs/shared-modules.md) for the versions of React, Lit, Yjs and Zod that the app supplies.

[Shared record capabilities](docs/record-platform.md) maps feature checks, methods and permissions for scoped data, runtime policies, approvals, jobs, delivery, synchronization, reporting, temporary offline access and submission endpoints.

[Record platform follow-up](docs/record-followup.md) covers the 13 additional contracts, including delegated roles, runtime choices, reviewed moves, controlled trigger chains and offline access on supported devices.

[Workspace access, history, sharing and confirmed deletion](docs/access.md) covers historical previews, comparisons and confirmed restores, roles, pending invitations, membership changes, invitation links, note permissions, policy switches, publishing and asking the user to permanently delete a specific note in Trash.

[AI generation and tools](AI.md) has explicit consent, bounded and cancellable streams, tools for AFFiNE chat and edits that the user reviews.

Hashieh loads renderer plugins and browser workers. The deployment team selects the packages when building the clients. Everyone gets the supported packages when they open the updated app. Save open work and export local drafts before changing clients.

Requires Node 22.24 or newer. Start with `npm ci`, `npm run typecheck`, `npm test` and `npm run build`. The catalog contains the plugin folders, individual ZIPs and an `index.json` with SHA-256 values for each ZIP, renderer and packaged file. Include all required dependencies in the deployment catalog.

Packaging sorts entries and fixes ZIP timestamps for reproducible checksums. Include any bundled dependencies' notices in `THIRD-PARTY.txt` at the plugin root. `npm run build` also writes the FSRS notice of Flashcards from the installed package. Use a dedicated output folder: rebuilding the full catalog removes obsolete entries listed in its previous index. When upgrading an existing checkout, remove the generated `plugins/block-index/assets/wa-sqlite.wasm` and `plugins/block-index/THIRD-PARTY.txt` before building.

The CLI stages packages and checks existing ZIPs against their expanded files before replacing them. `pack` refuses to overwrite an indexed plugin. Rebuild that catalog with `npm run build` or use a separate output directory. Keep development feeds separate from production catalogs and keep all outputs outside the plugin's `dist/` and `assets/`.

The CLI validates the manifest before compiling. It builds the renderer, worker and styles together, then replaces the plugin's generated `dist/` directory. A failed compile preserves the previous `dist/`. Before replacing a catalog, the CLI checks each staged manifest, file and ZIP against the index, including packages copied from a separate build.

Each plugin source and each output directory allow one build at a time. Another build waits for up to a minute. If a build is interrupted and `.dist-lock/` in the plugin source or `.build-lock/` in the output remains, stop other builds and move the lock directory aside. Check `previous/` for backups before rebuilding into an empty output directory. Keep the backups until you have verified the replacement.

Each catalog can contain up to 256 plugins and a 2 MiB index. Each plugin can contain up to 4,096 files, with a 256 KiB manifest, 32 MiB per other file and 128 MiB each for the expanded package and ZIP. When testing a remote catalog in a development build, the server must start answering each file within 3.5 seconds and keep sending data at least every 5 seconds. Each file may take 60 seconds plus one second per 16 KiB, so large files work on slow connections without splitting. Use letters, digits, underscores, hyphens and non-leading dots in file names. `index.json` and `revision.json` are reserved catalog names.

## Build a deployment

Run `npm run market:build` after `npm ci` in this checkout. `catalog/` contains the five packages from `plugins/`. `marketplace/catalog/` also includes **Excalidraw whiteboards** and **Knowledge graph** from `addons/`. The latter directory supplies all seven packages to the Hashieh clients. The [marketplace service](marketplace/README.md) is optional for local authoring.

In the matching fork checkout, unset `AFFINE_DEVELOPMENT_PLUGINS` and set `AFFINE_DEPLOYMENT_PLUGINS` to the absolute path of the reviewed `marketplace/catalog` directory. Keep it set while building web, mobile web, desktop and native assets. Follow `tools/extensions/README.md` in the fork and run `node tools/extensions/verify-deployment.mjs "$AFFINE_DEPLOYMENT_PLUGINS" <output-directory>` on every built client. Missing the path produces an empty host. Rebuild and distribute the clients when the selected packages change. Check the [combined size limits and withdrawal steps](docs/publishing.md#deployment-builds) before releasing.

The deployment has no Plugins page in Settings and asks for no catalog address or installation. To review permissions, open **Review access** from the command palette or the mobile **Plugins** sheet. Account, workspace and action-specific checks still apply. The host checks platform support before starting each package.

### Authoring with a development build

For the remote catalog and local CLI examples below, build the test client with `AFFINE_DEVELOPMENT_PLUGINS=true` and `AFFINE_DEPLOYMENT_PLUGINS` unset. Only this build offers **Settings → Plugins**. Use **Add plugin** to select a trusted HTTPS catalog, save and reload. Install dependencies first and check each version, fingerprint and permission request. **Check for updates** lets you review changes before accepting an update. **Roll back** restores the previously verified code when it is available. Export unsaved drawings before downgrading or removing a package.

### Excalidraw whiteboards

1. In a document, click **+** beside **Whiteboards** or press `Alt+Shift+X` (`⌥⇧⌘X` on a Mac). On an Edgeless canvas, click **+ Whiteboard**. The host opens Edgeless in the active document. In split view, focus the intended document first. On phones, leave read-only mode and tap **Plugins → +** beside **Whiteboards**.
2. Draw right away. The title is optional. The first drawing appears on this canvas after a two-second pause or when you choose **Leave**. To place an empty whiteboard, choose **Save board** before drawing. **Leave** on an untouched new board cancels creation. Click or tap a preview with the selection tool to reopen it. Drag to move it, Shift-click to resize it, or use the normal Edgeless delete action to remove it. On desktop, **Expand board** makes room for drawing without leaving the document.
3. Use the arrow beside **+ Whiteboard**, the **Whiteboards** sidebar entry or `Alt+Shift+E` for this document’s previews, **Import drawing**, **Locate**, **History** and local recovery drafts. Inside the editor, **… → Save a copy** creates another independent board.

**Live by default:** Open a whiteboard to draw together. In a shared workspace, opening the board shares your presence, pointer and drawing edits with other editors on the same board. Browsing the board list or locating a preview does not start a session. A new board starts sharing as soon as its first preview is placed, without closing the editor.

**Autosave:** Strokes save to the document as you draw. The same editor works offline and AFFiNE syncs when the connection returns. Imports, local recovery drafts and history copies wait for an explicit **Save board** before publication. Use **Repair sync** for older previews marked as needing repair.

While several people are drawing, the thumbnail can be behind. The last connected editor updates the canvas preview after two seconds of inactivity or immediately on **Leave**. A lost connection can defer the preview so two disconnected editors don't replace each other's work. After a minute, **Leave** asks whether to save the preview without waiting. **Save board** (`Ctrl+S` or `⌘S`) updates the preview explicitly and closes the editor. Everybody else who has the board open goes on drawing with the saved version. Someone with Excalidraw whiteboards 1.7.1 or older open cannot do that, so **Save board** then leaves the preview to whoever leaves last. If your drawing cannot reach the others, for example because the board was locked or deleted, the editor says **Not shared**. Use **Save a copy** to keep it. Check **Whiteboards → Synced** for confirmation of the preview upload.

**Recover work:** Unsaved edits are periodically saved on this device for this account and document. Open **Whiteboards → Recover draft** after navigation or a crash. If you may no longer edit the document, the same place offers **Export draft**. If you lose access to it while you draw, the app asks at once whether to export your drawing. Choosing **Discard changes** removes that draft. After independent offline saves, reopen the board to review combined changes. **History → Open copy** preserves each original version. Keep local data until sync is confirmed.

Each board is a native image on the document's surface. Its PNG contains the editable Excalidraw scene, including embedded images. If a later deployment omits the package, the previews remain. Opening the document with a compatible build restores editing. Avoid replacing a board with a flattened screenshot or an optimized PNG that strips metadata.

**Recover a board saved with 1.0.0:** Keep the original device's local data. On that device, open the document in Edgeless with a build that includes Excalidraw whiteboards 1.0.1 or later. In **Whiteboards**, choose **Repair sync** beside each affected board. This checks the original editable PNG and queues those same bytes for native sync without changing the layout. Leave the device online while AFFiNE uploads it. Reopen the document on the other device. A device that only received the empty block cannot recover the drawing by itself.

**… → Export** downloads an `.excalidraw` file in clients that support downloads. Import accepts Excalidraw JSON or a PNG with an embedded scene. The file and expanded scene must each fit in 24 MiB, with up to 20,000 elements. External embeds are unsupported. Saving requires write access. Empty drawings are supported, including clearing a board and restoring its earlier contents through History. If the combined revision exceeds 28 MiB, save a copy.

Whiteboards 1.6 uses the stable canvas, presence and local storage APIs and requires `storage` and `workspace.write`. It reads older local drafts during recovery. The official `@excalidraw/excalidraw` editor runs in a same-origin document with packaged fonts and local workspace blobs. It has the same trust requirements as other renderer plugins. Use `npm run market:build` to include the compressed, individually verified editor assets for mobile downloads.

After building the marketplace, run `CHROME_BIN=/path/to/chrome node --test test/browser/excalidraw.mjs` to check the packaged editor at phone width. Omit `CHROME_BIN` if the matching Playwright Chromium browser is already installed.

### Knowledge graph

Open **Graph** from the sidebar or the mobile Plugins sheet, type `/graph` in a note, or press `Alt+Shift+G`. Click a node to open its document. Drag the background to pan, drag a node to move it, and pinch or scroll to zoom. Hover a node to see its immediate connections. With the canvas focused, use arrow keys and Enter to navigate, `+` and `−` to zoom, and `0` to fit.

Choose **List view** to browse the same results by title, with each note’s total number of connected documents. Press ↓ in the search field to move into the results, then Enter to open a document.

Search by title or `#tag` and combine words. **Around this note** includes incoming and outgoing links. **Linked only** and **Unlinked only** use connections in the full workspace. Arrows show link direction. Repeated links between the same two documents count once per direction.

BetterAFFiNE excludes notes in Trash from plugin document lists, reads and search results. Restoring a note brings its graph connections back. Graph 1.0.2 also discards stale scan results when the list changes. Earlier hosts include trashed notes without exposing the trash flag, so update the client as well as the plugin.

The graph reads native AFFiNE mentions and embeds, workspace document URLs, unique `[[titles]]`, block and annotation references and synced copies. It ignores code blocks, missing targets and ambiguous titles or block IDs. Links that AFFiNE has indexed appear at once, including those in table and database cells; reading the notes adds tags, titles and the other references. It uses the stable SDK with no write, storage, network or native capabilities. No scan runs at startup. The first open streams rich local snapshots four at a time without opening closed documents. A worker computes positions. Closing the panel cancels the scan and terminates the worker. The plugin tracks changed notes until workspace close. A note that keeps changing during three reads appears unavailable. Use **Refresh** after syncing.

## Create and install a command

From the SDK checkout after `npm ci`, use a fresh directory for this example. The `all` command builds the plugins in the current directory's `plugins/` folder and writes an indexed catalog next to it.

```sh
mkdir -p hello-example/plugins
cd hello-example
node ../packages/cli/create.mjs org.example.hello plugins/hello
node ../packages/cli/bin.mjs doctor plugins/hello --platform web
../node_modules/.bin/tsc -p plugins/hello
node ../packages/cli/bin.mjs all
```

Use a [development build](#authoring-with-a-development-build) for this example.

1. Serve the contents of `hello-example/catalog/` over HTTPS at a dedicated path such as `https://extensions.example.org/hello/plugins/`. Allow cross-origin GETs without credentials. Verify that `index.json` at this URL contains just `org.example.hello`.
2. In **Settings → Plugins → Add plugin**, enter that catalog URL, save and reload. Install `org.example.hello` and confirm its origin and checksum.
3. Select text in a paragraph and choose **More → Hello from org.example.hello**. Check the preview and choose **Copy**. With an empty selection the command shows a greeting.

Use the local CLI paths above until `create-hashieh-plugin` and `@hashieh-ext/api` are available in your configured registry. The scaffold's npm scripts use those packages. `pack` produces one ZIP and the expanded files; it leaves `index.json` untouched. Use `catalog` or `all` to publish an indexed catalog. [Create, test and publish a plugin](docs/command-line.md) describes every command, the files of a plugin, debugging and plugins that depend on others. Use `renderer.ts` or `renderer.tsx` for UI code and `worker.ts` for an optional module worker.

For development, stay in `hello-example/` and run `node ../packages/cli/bin.mjs dev plugins/hello --serve`. Paste the printed address under **Settings → Plugins → Add plugin → Developer mode**. Each successful build then replaces the running plugin, and asks again only for more access. Add `--with <folder|zip|catalog>` for each plugin that yours requires. See [developer mode](docs/command-line.md#developer-mode) for Android and other devices. Return to the SDK root for the upgrade checks below.

Review the source URL, ID, permissions and fingerprint. Web and mobile web check `/api/auth/session` before applying account preferences. Changing the source URL or any listed file requires fresh approval, including updates that keep the same version. Network plugins run as trusted renderer code on all clients.

## Guides

Start at [docs/index.md](docs/index.md). It leads to the guides for the manifest,
[the editor](docs/editor.md), [AI](AI.md), [debugging](docs/debugging.md) and
[publishing](docs/publishing.md). `npm test` compiles every code snippet in them.

## Examples

Small plugins to read and copy. None of them is in the marketplace. Each has a
test against the real host, and `npm run test:examples -- ../affine` runs them as
an author would, from the packed SDK.

| Example | What it shows |
| --- | --- |
| [board](examples/board/renderer.ts) | Note metadata and properties, saved views for everyone, live updates, read-only members |
| [assistant](examples/assistant/renderer.ts) | A streamed answer with Stop, a message for every AI error, a read tool and a proposed edit |
| [editor](examples/editor/renderer.ts) | Text replacement, a completion list, highlighting, a key, a block that holds lines |
| [react-panel](examples/react-panel/renderer.tsx) | A React panel beside a note that keeps its state between notes |
| [lit-panel](examples/lit-panel/renderer.ts) | A Lit page with its own elements, safe to turn off and on |
| [internals](examples/internals/renderer.ts) | A block with its own schema and view, and AFFiNE's services, for one AFFiNE version |

## Contracts

[`packages/api/index.d.ts`](packages/api/index.d.ts) is the stable contract. The SDK provides React and Lit slot mounts. Declare every command, slot, platform, dependency and requested capability. [The manifest guide](docs/manifest.md) lists the slots with their props, the rules for IDs, activation events and shortcuts. Return a disposable from every mount. Give it an `update`, or use `mountReact` or `mountLit`, and the view keeps its focus, scroll position and typed text when its props change. [`mount.d.ts`](packages/api/types/mount.d.ts) has the contract. Pass `mountLit` a class, not a global tag name, or the plugin fails when someone turns it off and on. Use `DocHandle.transact` for writes. In a development build, uninstall clears plugin device preferences, secrets and SDK local collections. Synced block, workspace, user and blob data remain, because other members and devices may use them. **Workspace data…** in the details of a plugin that is off shows what it keeps in the workspace, and deletes that after a confirmation. It needs write access and leaves the text of notes, custom blocks and the files themselves. To offer a reset of your own, use `storage.workspace.clear()` and `storage.user.clear()`.

**Files.** Hold every file you store, or AFFiNE will delete it as unused:

```ts
const key = await ctx.storage.blobs.put(file, { ref: { doc: docId, block: blockId } });
```

`put` resolves when the file is safe on this device, before it is uploaded. Use `watch` for the upload, or `waitForUpload` when another device needs the file at once. Use `retain` and `release` when the file moves to another block, in the same `transact` as the change to your records, and `list` to see what your plugin holds. After a while the server deletes a file that nothing holds. If you hold one again later, call `retry` to make sure that the server has it. [`blobs.d.ts`](packages/api/types/blobs.d.ts) has the exact rules. Plugins from before `retain` keep a file by writing its key in a record, in shared text, in workspace storage or in a property of their block.

**Credentials.** Keep tokens and API keys in `ctx.secrets`, and sign people in with `ctx.auth.authorize`. `storage.workspace`, workspace settings and records sync to every member of the workspace, so a token there is shared with them. [Credentials and sign-in](docs/credentials.md) has a complete OAuth example.

**Network.** `ctx.net.fetch` reaches the servers in the manifest's `hosts`, without CORS on desktop and Android. [Network and permissions](docs/network.md) covers polling, retries, sockets and webhooks, and [tasks-sync](examples/tasks-sync) is a complete example.

**Backups.** A snapshot ZIP contains the page with its plugin records and the files held for its blocks. It does not include files that only a key in a record refers to. On export, people can add the data that plugins keep for the whole workspace, with the files held for `'workspace'`. On import, AFFiNE asks before it adds that data, and keeps values that already exist. Pages and blocks get new IDs, and the host replaces the old IDs (of 10 or more characters) wherever they occur in the keys and strings of workspace values. Device data is never part of a ZIP.

### Building a collaborative editor

- **Controls.** [Quick diagram](examples/diagram/renderer.ts) uses `ctx.ui.controls` to build a searchable list, a keyboard toolbar, a menu and an adaptive grid. Use the menu trigger inside the owning panel. The host dismisses the menu on outside interaction or teardown. Give each control a short accessible label. Return a disposable from the panel mount.
- **Edgeless.** The same example inserts two shapes and attaches a connector in one Undo step. `canvas.element(id)` returns detached values for shapes, text, connectors, groups, drawings, mind maps, notes, frames and your own elements. Anything else is `unsupported`, which you can still move and connect. New elements join the frame under them, and a new frame takes in what lies inside it; read or set `children` to control that. Updates write only the fields you pass. Pass `{connectors: "remove"}` or `{contents: "keep"}` to `canvas.removeElements` when a removal needs a choice. Pass `doc` from the same plugin and document to mutations inside `doc.transact`. Check `canvas.active`, permissions and locks again after awaiting user input. If the callback throws, text, records and canvas elements all return to what they were.
- **Collaboration.** `doc.presence.watch` follows who is at a block and works for people who can only read. `doc.presence.join` also lists you there; pass `{ role: "viewer" }` for someone who only looks. Call `session.update` as often as the pointer moves: the host sends about 30 updates per second and always the last one. `session.signal` aborts with the reason when a session ends, for example `permission`. People who lost their connection are in `disconnected` with the time in `since`, until they return or you call `session.forget(id)`. Names and `data` come from other people's devices and nobody has checked them, so validate them, show them as text and never decide by them who may do something. [Live counter](examples/live-counter/counter.ts) is a small complete example with names, delivery status, offline changes and lost permission.
- **Delivery.** `doc.watchDelivery` follows this plugin's own changes, including Undo of them, from this device to the server. Show `status`: `saving`, `syncing`, `offline` (it continues by itself) or `failed`, where `error.code` says why, such as `quota` for a full disk or `permission_denied`. The changes are kept in every case, but offer an export when the status is `failed`. `savedLocally` and `lastLocalMs` describe this device, `completed` and `lastBatchMs` the server, including retries. Before closing a view, `await doc.whenSynced({ stage: "local", signal })` waits until everything is saved on this device, and `stage: "server"` until the server has it. Neither confirms that another device has shown the edit. `storage.workspace` and `storage.user` have the same two methods.
- **Block upgrades.** Declare `storage.defaults` with the original field names and types. Use pure, synchronous `decode` and `encode` functions to translate complete records. Both directions must preserve all values, including defaults. Opening the document leaves existing records untouched. Pass `{ expected: doc.customBlock(id) }` to `updateCustomBlock` to reject a stale snapshot. If a stored field has the wrong type, `readCustomBlock` tells what is wrong, and `{ replaceInvalid: true }` repairs it after you asked the user. [The counter test](test/integration/kit.mjs) changes a number to a string, rejects `"0043"` as lossy, and checks edits by another plugin revision before rollback.
- **Author tests.** The [test kit](packages/test-kit/README.md) runs isolated profiles and revision factories against the checkout. The [browser consumer](test/integration/native.mjs) installs tarballs outside both repositories. The diagram and test kit stay out of the marketplace.

### Look like the app

Build controls with `ctx.ui.controls` and style your own elements with these variables. They follow the theme of the app, in every place where a plugin can draw, and are part of SDK 1.0.0. The type `ThemeToken` names them.

| Variable | For |
| --- | --- |
| `--hashieh-ext-surface` | The background of panels, menus and cards |
| `--hashieh-ext-subtle` | A quieter background, to set a part off |
| `--hashieh-ext-text` | Text |
| `--hashieh-ext-muted` | Secondary text and icons |
| `--hashieh-ext-line` | Borders and dividers |
| `--hashieh-ext-hover` | The background under the pointer and of a chosen row |
| `--hashieh-ext-accent` | The main action, links and focus outlines |
| `--hashieh-ext-on-accent` | Text on the accent or danger colour |
| `--hashieh-ext-danger` | Errors and actions that delete |
| `--hashieh-ext-radius` | The corners of controls |
| `--hashieh-ext-font` | The font of the app |

```css
.my-card {
  background: var(--hashieh-ext-surface);
  border: 1px solid var(--hashieh-ext-line);
  border-radius: var(--hashieh-ext-radius);
}
```

The class names that the host gives its own elements are private and can change with any release. So can AFFiNE's `--affine-*` variables. Use your own class names, and `ctx.ui.appearance()` when a drawing needs to know the theme.

### Rehearse an AFFiNE upgrade

From this directory, run `python3 -B ../affine/packages/frontend/plugin-host/upgrade.py` with Python 3.10+ and a clean, full checkout of the fork's release branch. It resolves upstream `canary` to a commit and moves the fork there in a temporary clone, as three commits: host, seams and distribution. The published history stays as it is. With `--look` it only lists the files that conflict. When a person has to decide, it keeps the clone, and the decision is saved for the next time. Review every overlapping upstream path and the final JSON report. The default run leaves the checkout and branches unchanged. `tools/extensions/README.md` of the fork is the runbook: release tags, keeping a candidate branch, how to resolve a conflict, and the checks that run on a pushed candidate.

The SDK builds independently. For a release, use a trusted, typechecked fork with dependencies installed and declarations emitted:

```sh
node packages/cli/build.mjs doctor plugins/* addons/* --platform android --affine 0.27.5
npm run upgrade -- ../affine
node ../affine/packages/frontend/plugin-host/test/sdk-contract.mjs .
npm run test:host -- ../affine
npm run test:kit -- ../affine
npm run typecheck
npm test
npm run market:build
node --test marketplace/test/*.test.mjs test/browser/excalidraw.mjs
```

After building `@affine/web` with `PUBLIC_PATH=/`, `AFFINE_DEVELOPMENT_PLUGINS=true` and no deployment catalog in the candidate checkout and installing its Playwright browsers, run `npm run test:native -- ../affine` and `npm run test:native -- ../affine --webkit`. These tests use an isolated npm installation. A local run expects a populated npm cache; CI may fetch missing dependencies. `npm run test:shared -- ../affine` checks the shared modules and the internals tier in the web build, and with `--mobile` in the build of `@affine/mobile`.

`doctor` checks source manifests, slot names, activation events, shortcuts, the files a manifest names, the exact SDK version, platforms, required dependencies, cycles and command IDs that two plugins share. It works offline without executing renderers or changing `dist`. Missing optional providers and fields without effect yet produce warnings. The upgrade check imports host version and limit definitions, compares the shared modules and their versions with the ranges that the SDK promises, checks both source directories and compares generated declarations **without writing**. Review any upstream differences before adding `--write` to regenerate the declarations. `--bump` also changes the engine ranges for internals plugins. Review the diff and rerun the read-only check.

The contract check compares SDK methods with actual runtime objects. The [consumer fixture](test/integration/host.mjs) uses the fork’s own host and Yjs instance with disposable workspaces and IndexedDB. Internals plugins must declare `engines.affine`. They receive the stable adapters below as well as [the raw ones](docs/shared-modules.md#the-internals-tier). The compiler rewrites shared imports to the host table so editor services and data types keep their identity.

### Which capabilities do I need?

| What the plugin does | Manifest `capabilities` |
|---|---|
| Read local block snapshots, inspect selections or present commands | None |
| Ask AFFiNE AI (`ctx.ai.stream`, `generate`, `chat`, `ctx.search.semantic`) | `ai.generate` |
| Add a tool to AFFiNE chat (`ctx.ai.registerTool`) | `ai.tools`, and `workspace.write` for a `propose-edit` tool |
| Show changes for the user to review (`ctx.ai.review`) | `workspace.write` if it changes notes |
| Edit a note or `doc.records(blockId)` inside `doc.transact` | `workspace.write` |
| Read or write `storage.device`, `storage.user` or `storage.local`, read workspace values or fetch a stored blob | `storage` |
| Write a synced workspace value or store a blob | `storage` and `workspace.write` |
| Contact a server with `ctx.net` | `net`, and its name in `hosts` |
| Make a journal note (`ctx.journals.ensure`) or change `ctx.folders` and `ctx.collections` | `workspace.write` |
| Read journals, folders, collections or the current user (`ctx.user`) | None |
| List the other members of a workspace with `ctx.workspaces.members` | `members.read` |
| Read comments with `ctx.comments.list` or `watch` | `comments.read` |
| Add, change, resolve or remove comments | `comments.write` |

List what only some people need in `optionalCapabilities`, and ask with `ctx.permissions.request`.

Capabilities guard calls through the SDK. Only include trusted packages. Renderer code runs in the app with access to the page. `ctx.ui.createSandbox({ html })` is an optional helper for displaying untrusted HTML inside a plugin. The document receives a `{type: "connect"}` message with a port for talking to the plugin. Dispose it when the panel closes.

### Synced block records

Use `doc.records(blockId)` for JSON fields. Each key merges independently, including simultaneous first writes on disconnected devices. Group changes in `doc.transact`. Pass `{undo: "none"}` for background writes, so that they never use up the user's Undo steps, or `{undo: "merge", mergeKey}` for a gesture that is saved many times. Concurrent writes to the same key resolve to one value. Text that several people edit belongs in `doc.sharedText(blockId, key)`, which merges it character by character. For a list, keep one key for each item, with its position as a field. For votes or counters, keep one key for each writer and combine them when you read. Use distinct revision keys when you need to retain both versions, as [PDF highlights](plugins/annotations/marks.ts) do. `doc.watchRecords` reports changed keys and whether the transaction was local. On `reset`, reread the block. The subscription continues if the block is deleted and comes back with Undo. Dispose the subscription when the view closes.

### A contextual command

To add a word count to the selection menu, use this declaration in `contributes.commands` and register its handler in `activate`. The ID starts with the last segment of the plugin ID, here `org.example.words`. Running the command activates the plugin.

```json
{
  "id": "words.count",
  "title": "Count selected words",
  "editor": { "surfaces": ["more", "mobile"], "selection": "text" }
}
```

```ts
import type { PluginContext, Selection } from "@hashieh-ext/api";

export function activate(ctx: PluginContext) {
  ctx.commands.register("words.count", arg => {
    const at = (arg as Selection | undefined) ?? ctx.selection.get();
    const words = at?.selected.trim().match(/\S+/gu);
    ctx.ui.notify(words ? `${words.length} words` : "Select some text first");
  });
}
```

The editor supplies a plain snapshot. A palette or keyboard invocation has no argument when nothing or several blocks are selected. It follows the same `flavours`, `selection` and `write` rules as the menus. `selection.get()` returns a single target; `getAll()` includes the intervening blocks in a multi-block text range. `offset` and `length` are UTF-16 units. `offset: -1, length: 0` selects the whole block. `kind` tells text, blocks, images, table cells and canvas blocks apart. Subscribe with `onDidChange`, restore with `set`, and place your own interface with `rects`. Use the same command on `slash`, `mobile`, and either `toolbar` or `more`. `aliases` aid discovery. Restrict it by `flavours`, `selection` or `write`. Set `multiple` to get all selected blocks as a list. `commands.present` can synchronously return a shorter label, a state with `active`, `disabled` or a menu of `items`, `false` to hide, or `undefined` for the default. It only works while the plugin is active, so add `onDoc` to `activation`. `commands.list()` and `has(id)` expose available commands. For a margin button, call `ui.registerBlockMarkers(commandId)` once, then `.set(docId, blockIds)` for each open note when its data changes. Every pane that shows the note has them.

### Editing safely

Request `workspace.write` and set `editor.write` for editing commands. Recheck the target with `selection.isValid` after any asynchronous prompt. It notices edits by others and works for hovered blocks, images, canvas blocks and markers. `isCurrent` also asks whether the user still has the same thing selected. For example, to bold the current selection:

```ts
import type { PluginContext, Selection } from "@hashieh-ext/api";

async function emphasize(ctx: PluginContext, at: Selection) {
  const doc = await ctx.docs.current();
  if (!doc?.canWrite || doc.id !== at.doc || at.offset < 0 ||
      !at.length || !ctx.selection.isValid([at])) {
    return;
  }
  doc.transact(() => doc.formatText(at.id, at.offset, at.length, { bold: true }));
}
```

`textRuns` returns detached text and formatting. `replaceText` edits a range. `parent`, `insertBlock`, `updateBlock`, `moveBlock` and `deleteBlock` use block IDs. They work in open and closed notes, under a note, paragraph or list. `moveBlock` and `deleteBlock` also take the custom blocks of your plugin. Omit `before` to append. Removing a subtree requires `{recursive: true}`. `transact` callbacks are synchronous and cannot nest. If one throws, none of its writes stay, and Undo keeps no trace of it.

Use `docs.title(ws, id)` for labels, `docs.open(ws, id, target)` for navigation and `docs.onDidChangeActive` to refresh panels. `ui.openPanel(title, mount, {blockId, width: 400})` follows a block when space permits and adapts to narrow screens. Return a disposable from `mount`. `ctx.signal` aborts when the plugin stops. `ctx.env` reports the platform and versions. `settings.set` validates the declared schema. With `storage`, `storage.device` stays on this device, `storage.user` follows one account to its other devices, and `storage.workspace` belongs to all members. All three have `entries()`, `onDidChange((keys, {local}) => …)`, `canWrite`, `clear()` and `transact(() => …)`, which makes several changes one event and one update. Notifications, also of settings, include changes from other windows. Use `search.query` for typed results and `search.registerContentProvider` for derived content. See [the complete types](packages/api/index.d.ts) for overloads, events and return values.

`await ctx.docs.create(ws, {title, blocks, tags, properties})` makes a complete note without opening it, also offline. `duplicate`, `trash` and `restore` work like the app's own commands. A plugin can [ask for permanent deletion](docs/access.md#permanent-deletion) with a fresh host confirmation each time. `docs.meta(ws, ids?)` gives titles, tags, properties, dates and favorites of all notes or the ones you name, and `docs.updateMeta(ws, id, patch, expected?)` changes them in closed notes too. Pass `{add, remove}` for tags so that a tag somebody else adds at the same time stays. `ctx.tags` and `ctx.properties` manage the definitions. See [the metadata types](packages/api/types/doc-metadata.d.ts) and [the lifecycle types](packages/api/types/doc-lifecycle.d.ts).

`docs.open(ws, id, {blockId, at: "beside", mode: "edgeless"})` chooses where and how a note opens. Make and read addresses with `docs.link(ws, {doc, block})` and `docs.parseLink(url)` instead of building them.

`workspaces.list()` names every workspace of the account, with its `name` and `kind`. Only the one with `open: true` can be used. Work in it stops when the user opens another, so continue in `workspaces.onDidOpen`.

For read-only work across notes, use `await ctx.docs.readBlocks(ws, docId, ids?)`. This returns detached snapshots of all blocks or only the specified IDs. It prefers current edits in an open note. For a closed note it decodes a temporary local snapshot and releases it immediately. Missing or incomplete local data returns `undefined`, so never take it for a deletion; on a `DocHandle`, check `ready` before you treat a block as gone. Ask for `{records: true}` to get your own records with each block, and for `flavours` to get only some kinds of blocks. Read `block.custom` for the fields of your own block types, because `block.props` holds them as stored. Use `docs.onDidChange` to invalidate cached entries, for closed notes too; an event with all three ID lists empty invalidates the entire document. `kind` tells content from metadata, Trash or access. `source` and `self` say who made the change: act only on `"user"` in input rules, and skip `self` to ignore your own writes. `transfers` maps the blocks of a paste, a copy, an import or a type change to their originals. See [the change types](packages/api/types/changes.d.ts). To change a note in the background, use `docs.edit(ws, docId, doc => …)`: it loads the note, runs the callback as one transaction, waits until the result is stored, frees the note and returns an `undo()`. Use `docs.get` when you need a handle for longer, and call `dispose()` on it afterwards.

To index a whole workspace, use `docs.scan`. Each result has a `version`: save it with your index in `storage.local`, and pass the saved versions as `since` on the next start to read only the notes that changed. [Block index](plugins/block-index/saved.ts) does this. See [the types for reading](packages/api/types/doc-reads.d.ts).

Plugins can read the notes stored on this device, except those the server refused to the current account. Those fail with `permission_denied`, or `denied` in a scan. Rights that nobody has looked up yet do not block a local read, so call `docs.canRead` before content leaves the device. `docs.access(ws, docId)` tells `denied` apart from `unknown`, for example offline. A handle can become read-only, or writable once the server answers: follow `doc.onDidChangeWritable(writable => …)` instead of reading `canWrite` once. See [the access types](packages/api/types/access.d.ts).

### Stable patterns in the seven plugins

- **Commands and editing:** `commands.available("mobile")` filters by the current target. `selection.onDidChangeAll` gives detached snapshots including intervening blocks. After awaiting a prompt, recheck `selection.isValid(targets)`. Within a transaction, `applyTextEdits([{id, start, expected, replacement}])` checks the entire batch against the original text before writing. Overlaps and split surrogate pairs are rejected.
- **Search:** `search.query(ws, text, {limit, docIds, flavours, signal})` returns a page. Titles and excerpts are plain text, with the matches in `highlights`, so set them as text and never as HTML. `indexing` tells you that results can still be missing. `search.registerContentProvider({id, version, flavours, provide})` makes the text in your blocks searchable. Raise `version` when the text changes for every note, and call `invalidate(docIds)` when it changes for some.
- **Links and backlinks:** `docs.references(ws, {to: docId})` reads AFFiNE's index instead of every note. Follow `cursor` for more, and check `complete` before you report that a note has no links. [Graph](addons/knowledge-graph/model.ts) combines it with a scan for tags and `[[titles]]`.
- **Local scans:** `for await (const result of ctx.docs.scan(ws, {textRuns: true, signal}))` yields `ready`, `changed`, `missing`, `denied` or `error`. Only `ready` contains blocks. Concurrency defaults to four and accepts 1–8. Reconcile the current document list because IDs already in Trash are omitted. See [Graph](addons/knowledge-graph/model.ts) and [Block index](plugins/block-index/renderer.ts).
- **Large workspaces:** Measured in the web app, with notes of 20 lines in IndexedDB while someone types. Reading all notes with `docs.scan` took 2 s for 1,000 notes, 10 s for 5,000 and 20 s for 10,000, and 5, 24 and 77 s with the processor slowed down four times, like a phone. Typing stayed as fast as without the scan, memory grew by up to about 100 MB until the scan ended, and a cancelled scan stopped within a millisecond. No task blocked the page for more than 50 ms, or 0.3 s when slowed down. A note with 10,000 blocks and 5,000 records opened in 0.4 s, and a change to one block took 10 ms. Adding thousands of blocks at once is slow, so divide a long import into several edits. The host’s `packages/frontend/plugin-host/test/scale.mjs` repeats this and fails above its limits. No real phone was measured.
- **Local collections:** `await ctx.storage.local.open("drafts", {history: 2})` scopes JSON and `ArrayBuffer` values to this plugin, account and workspace. On desktop and mobile apps that is the account of the workspace’s server, and local workspaces keep their data apart from every account. The data moves along when a local workspace becomes a cloud workspace and is deleted with the workspace. Commit multiple keys atomically. Use `expected: null` for creation or the last read revision to prevent lost updates. Read lists with `entries({prefix, after, limit})` in one transaction, and listen to `onDidChange` for other windows. `storage.local.collections()` and `drop(name)` find and delete what is no longer needed.
- **Local formats:** Increment `version` with a synchronous `migrate` function. The converted records start without history. If the user rolls the plugin back within 30 days, the older version finds its records as it left them. Use the same version in every `open` and `writer`.
- **Local journals:** For large write-only snapshots, [Whiteboards](addons/excalidraw/drafts.ts) uses `storage.local.writer(name, capture, options)`. `capture` synchronously returns what is not committed yet, once, or `undefined` if clean. The host also calls it when the page is hidden, reloads or closes, and the writer then stays open. Await `commit` for acknowledgement. If the host cannot save a captured batch, it tells the user and offers to try again or save a file. A process killed during a write can lose that write. Call `storage.local.persist()` when a draft exists nowhere else.
- **Unsaved work:** Hold `ctx.ui.unsavedWork("Drawing “Plan”")` while something is saved nowhere, and dispose it afterwards. The app then asks before its page or window closes or reloads and before your plugin is disabled or removed. For fields in a panel, name a draft instead: `ctx.ui.openPanel(title, mount, {draft: "note:" + block.id})`. Text that was not saved is then back when that panel opens again, also after a reload, until you call `panel.close()` or `ui.dismiss()`.
- **Services:** Name every plugin you work with in the manifest. `plugins.exports` gives the live object of one in `dependencies`. For one in `optionalDependencies`, `plugins.status` says whether it runs and why not, `plugins.activate` starts it if the user has enabled it, and `plugins.invoke(id, method, args, {signal, timeoutMs})` calls it with copies of JSON values, `ArrayBuffer` and Blobs. A call ends when either plugin stops: check `error.provider` and `error.code`. Offer methods with `plugins.provide`, which also tells you who calls, and announce changes with `plugins.emit`, which others hear with `plugins.on`. A provider acts with its own permissions, so offer only what every plugin may do. Optional services never trigger installation. Publish [types for them](docs/command-line.md#depend-on-another-plugin). See [the types](packages/api/types/plugins.d.ts), [Live counter](examples/live-counter/renderer.ts) and [Linked blocks](plugins/linked-blocks/renderer.ts).
- **Editor extensions:** Declare owned `blockFlavours` and `inlineAttributes`, then register `registerBlock` and `registerInline` synchronously in `configure(host: ConfigureHost)`. Views can mount before `activate`. Use scalar defaults, a disposable mount and portable text for `insertCustomBlock`. The host selects, moves, copies and deletes the block as it does native ones, and shows your commands in its toolbar if their `editor.flavours` name it. A failed view shows the text with a Retry button. Development builds also show the error under Settings → Plugins. `setInline` adds, changes or removes your marks and token fields on existing text, and the view of a token knows its block and range. `ui.decorateText` highlights ranges without changing text or history. A block with `children` holds lines of the note, and one with `editableText` shows its text for editing in place. `registerEmbed` shows links to a site in a frame, and `registerFileViewer` shows attached files; both also belong in `configure(host)`. Check `supported` on its result: some browsers cannot draw them.
- **Typing, keys and pasting:** `ctx.editor` has text replacements (`registerInputRule`), suggestions at the caret (`registerCompletion`), pastes and drops (`onTransfer`), keys (`onKeyDown`) and modes such as those of Vim (`setInputMode`). Each has a `priority` for when several plugins want the same input. Do not listen on `document` for these: your listener would also get dialogs, other notes and text that an input method composes. See [the editor types](packages/api/types/editor.d.ts).
- **Canvas and collaboration:** `await ctx.canvas.open({signal})` targets the active editor. Check `canvas.active`, permissions and locks before writing native images inside `doc.transact`. Use `doc.watchRecords` for changed keys, `doc.watchSync` for document sync and `doc.presence.join` for transient cursor data. Dispose the session when leaving the board; `session.signal` tells you when the host ended it. See [canvas operations](addons/excalidraw/canvas.ts) and [live drawing](addons/excalidraw/live.ts).
- **On the canvas:** `doc.canvas` reads and changes a canvas that is not on screen. `ctx.canvas.registerTool` adds a tool to the toolbar and gives it the pointer with pressure, while two fingers still move the canvas. To make a block an element that the user can move, resize and connect, set `canvas` in `registerBlock` and insert it with `kind: "custom"`; without your plugin, AFFiNE shows its text in a note. `canvas.render` returns a PNG, SVG or PDF of any part, and `canvas.present` shows frames. See `types/canvas-extensions.d.ts`.
- **UI:** `ui.controls` supplies fields, text areas and buttons that look the same in panels, sidebars, settings and blocks. A field is named for screen readers only, so put it in `controls.formField` for a visible label, a description and an announced error. `ui.sortable` reorders cards and rows by mouse, finger and keyboard. Call it once for each list, and draw the items with keys (`key={id}` in React, `repeat` in Lit): the focus then stays with its item. Without keys it leaves an item whose element shows another one, so that no key deletes the wrong item. If `onMove` saves or asks before it draws, return its promise, and ask with `ui.confirm` or a dialog, so that the focus still finds the moved item. Keep the ID of an item for as long as it is shown: if a server gives it another one, store that separately. To focus an item yourself, for example after Undo or a shortcut that moves it to another list, give it `tabindex="0"` and call `focus()` after you have drawn. `controls.virtualList` shows a list of any length. Give it a `key` when its items can move, and `refresh` when its rows have controls: without `refresh`, a row changes only after the user has left it. A panel’s `signal` aborts when it closes. Use `panel.onKeyDown` for local shortcuts, `panel.onBeforeClose` to ask before the user discards a draft, and `ui.onAppearanceChange` for theme and direction. `openPanel` takes `presentation: "popover"` for help next to the text while the user types, and `"fullscreen"` for large editors. `ui.notify` can carry an action such as Undo, and stays when its panel closes. `ui.quickPick` accepts items with values and a search function. See [the panel types](packages/api/types/panels.d.ts). Invoke `files.pick`, `files.share`, `files.save` and clipboard operations from a user gesture. Handle cancellation and unsupported sharing separately. Never put a time limit on them or on `auth.authorize`, because a person may take as long as they like in a dialog. `await ctx.files.save(name, blob)` returns `saved` or `cancelled` in the Android and iOS apps. It returns `started` when nobody can confirm that a file was stored: for a download in a browser or on the desktop, and in the iOS app for anything in the share sheet other than **Save to Files**. Delete an original only after `saved`. For repeated backups to one file, use `files.openForWrite`. The browser can empty an existing file as soon as the user picks it, so ask for a new file and tell the user if the first `write` fails. After that, a write that fails or is cancelled keeps the content of the last successful one. It returns `unsupported` in Firefox, Safari and the mobile apps, so fall back to `save`. `files.pickDirectory` imports a folder with its paths. `clipboard.read` and `clipboard.write` handle HTML and pictures as well as text. [The file types](packages/api/types/files.d.ts) list the limits per platform.
- **Performance:** Run short work with `tasks.run(name, async (signal, task) => …, {signal, timeoutMs})`, and in loops call `if (task.shouldYield()) await task.yield()`. Checking the signal alone never lets typing or a cancellation through. Each plugin gets two concurrent jobs and up to 64 queued; add `priority: "user"` when someone waits for the result. A cancelled job keeps its slot until its function settles. Use `createWorker` for computation and `worker.call(method, args)` with `serveWorker` from `@hashieh-ext/api/worker`. The CLI builds `worker.ts` and `workers/*.ts`. Terminate workers when their view closes. See [Graph](addons/knowledge-graph/worker.ts).
- **Background work:** `tasks.every(name, {minutes, requiresOnline}, fn)` repeats work in one window per workspace, catches up after the app was closed and backs off on failures. Nothing runs while the app is closed. Every device runs its own schedule, so send idempotency keys. Use `tasks.exclusive(name, fn)` around work that a command can also start.
- **Finding leaks and slow code:** `diagnostics.measure`, `measureSync` and `start` record counts, errors and up to 128 recent durations per series. Use fixed operation names without document content. The host also times your commands, listeners, slots, panels and services. Inspect `diagnostics.snapshot()` or open **Settings → Plugins → Details → Performance** in a development build. The `resources` field counts what is registered by kind, and `stalled` counts cancelled jobs that did not stop. In tests, use `expectNoLeaks` from the test kit. See [the task types](packages/api/types/tasks.d.ts).

## Plugins

Include **Block index** with **Linked blocks** and **Block tools**. Linked blocks registers editor schemas at startup. PDF annotations is optional. **Excalidraw whiteboards** and **Knowledge graph** each work independently. To inspect specific packages, use **Review access** in the app.

### Start in a note

- **Remember part of a sentence.** In `The capital of France is Paris.`, select `Paris` and click the card icon in the selection toolbar. Review shows `The capital of France is […].` and leaves the original paragraph intact. Click the card marker in the margin to edit, reset or remove the card.
- **Make a question and answer.** Type `/flash` in a paragraph, or press `Alt+Shift+C`. An existing paragraph supplies the answer. In an empty paragraph the form accepts both fields and writes the answer into the note. For an outline, put the question in the parent and indent the answers below it. Creating a card on that parent uses the current child text at review time.
- **Draft with AI.** Choose **Draft flashcard with AI** from slash commands or mobile Plugins. Review the exact source before Generate, stop or retry as needed, then edit both fields. Only **Save card** creates a card and schedule; Discard changes nothing. Source text and existing schedules stay intact. This requires separately approved AI generation and configured AFFiNE AI; normal flashcards do not. See [AI integration](AI.md) for current qualification limits.
- **Study.** Open **Flashcards** in the sidebar, or press `Alt+Shift+R` (`⌥⇧⌘R` on a Mac). Switch between **Workspace** and **This document**. Use **Space** to reveal, then **1–4** to grade Again, Hard, Good or Easy and advance. Each choice shows its next interval. **Go to block** opens the note. **Manage** searches the deck, handles changed cloze text, and says how many cards wait for their question.
- **Trash and Restore.** Flashcards hides cards from trashed notes in the due count, reviews and **Manage**. Restore the note to bring back its cards with their original schedules. Nothing that you learned is deleted by itself: a card whose line or question is gone is not asked, and Undo, or a version from the page history, brings it back as it was. A card stays with its line when that becomes a list or a heading.
- **Moving cards.** A card lives in the line that its text went to last. Once you have pasted the text elsewhere, the line that it was cut out of has the card again only when that text is back. Until then, new text there is a new answer. So you can cut a card and paste it elsewhere, let two cards change places, or write something else in the old line. A copy of a line has no card as long as the original is there.
- **Together.** The question of a card is in its note, and its place in the deck is shared data of the workspace. If only one of them arrives, because of lost rights or a closed browser, the note decides: a question gets its card back while someone who may edit both has the note open, and a card without a question waits for it unseen. If two people make a card from the same line at the same time, one is shown, and the dialog of the card shows both until someone keeps one of them. The other is removed then, and Undo in the note brings it back.
- **Connect notes.** Type `/ref` for an inline link or `/embed` for a live copy immediately below a block. Search by text or paste a copied reference. Press Enter for the first result, or use the arrow keys. Click a link or synced copy to jump to the source. Use `/prop` or selection toolbar **More → Properties and backlinks** to see incoming links and add text, numeric or JSON values.
- **Follow a topic.** Click `#research` or type `/tags` and choose a tag. **Pin to dashboard** keeps a device-local shortcut with four previews. **Embed** inserts a live list of up to twelve matching blocks in an editable note. Click a result to go to its source.
- **On mobile**, tap a paragraph or select text, then open **Plugins**. The first actions apply to that block. Tap **Hide answer** for a selection or **Make flashcard** for the whole paragraph. The command palette and the mobile **Plugin commands** disclosure provide additional entry points.

All seven plugins use the stable SDK 1.0.0 contract. Editor actions come from the manifest and disappear when their plugin is disabled.

| Plugin | Available operations |
|---|---|
| `ir.abnoos.block-index` | On-demand lookups, tag counts, backlinks and change subscriptions. |
| `ir.abnoos.workbench` | **Edit block properties** accepts JSON including nested objects on any block. **Inspect block properties and backlinks** shows incoming references, lets you edit or delete properties, and copies a block reference. **Browse block tags** groups inline tags and can pin a topic to **Dashboard**. Requires Block index 2.1 or later in the 2.x series. |
| `ir.abnoos.annotations` | Open a PDF, tap **Highlight**, drag a rectangle, choose a color and enter a note. Press `Ctrl+Enter` or `⌘Enter` to save. Tap the rectangle to edit, delete or copy its reference. |
| `ir.abnoos.linked` | **Tag block** appends an inline `#tag`. **Transclude a block** shows a live text view of the source subtree. **Insert dynamic block or annotation reference** accepts the copied `((block))` or `((block#anchor))` label. **Embed tagged blocks** follows one tag. Requires Block index. Without PDF annotations, citations keep their original tokens. |
| `ir.abnoos.flashcards` | **Turn block into flashcard** uses a text block as the answer. **Review due cards** schedules the next review using FSRS and your Again, Hard, Good or Easy grade. **Manage flashcards** edits questions, resets schedules or removes cards while retaining the source. |

### Paragraph tags

Type or paste `Buy coffee #errands` in a paragraph. Click the highlighted tag to see matching paragraphs. **Dashboard → Browse tags** shows the number of blocks with each tag and lets you filter by name. Repeating the same tag in a paragraph counts once. Use `/tag` to insert a tag from a prompt.

Start tags at a word boundary after whitespace or at the beginning of a line. Letters, combining marks, numbers, underscores, hyphens and slashes work, including `#پژوهش` and `#work/design`. URL fragments and annotation IDs are ignored. Modern browsers and Android WebView use CSS Custom Highlights to color existing and edited text without changing document data or undo history. On older engines without this API, automatic indexing still works and **Tag block** provides a visible inline mark.

### Block index 2

Declare `"ir.abnoos.block-index": "^2.1.0"` as a dependency. Its types are in the package: run `hashieh-plugin types` on the ZIP, or see [`exports.d.ts`](plugins/block-index/exports.d.ts). The exports are `get(blockId, docId?)`, `blocks(docId)`, `search(text, excludeId?)`, `tags()`, `tagged(tag, limit?, offset?)`, `backlinks(blockId, limit?, offset?, docId?)` and `onDidChange(callback)`. The default page size is 50. Pass a known document ID for a direct lookup. Text search uses the current and recent notes plus AFFiNE's local search. Pasting an AFFiNE block URL selects the note specified in the URL within the current workspace.

Use `backlinks(blockId, 50, 0, docId)` to inspect a particular note. This checks the destination of inline links, PDF citations and synced copies before pagination. Plain tokens without a destination count only when a single locally indexed note owns the block. Omitting `docId` preserves the index-wide lookup.

Activation reads no documents. The first workspace-wide tag or backlink request, or resolving a reference with no known source, scans local snapshots four at a time. Only IDs, tag membership and references are retained until the workspace closes. The first scan can take time on a large workspace. Results reflect locally available notes, and edits invalidate the affected IDs. No worker or native database is required by these plugins.

`ctx.docs.readBlocks(ws, docId, ids, { textRuns: true })` requests detached rich text, including native mentions, without loading closed notes. Pass `undefined` for `ids` to read the entire note.

Version 2 removes the SQL interface. Update Linked blocks and Block tools together with the index. Old embedded queries keep their readable fallback and never execute; old dashboard pins are left untouched in separate device storage. Install only trusted renderers and native code.
