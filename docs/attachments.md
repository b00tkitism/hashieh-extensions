# Open native attachments and add menu actions

Check `ctx.env.supports("attachment-actions")` and `ctx.permissions.has("notes.read")` before using `ctx.attachments`. The host checks access to the named note each time, including on a menu click. People who can only read the note can still preview files and navigate to their source. Published links do not support this API. Local workspaces can use local files offline. Connect to the server to confirm access to a cloud note.

These methods take the document ID and the ID of an `affine:attachment` or `affine:image` block in that document. Find the block with `ctx.docs.readBlocks`, or use the IDs from a native menu action. A file name or storage key cannot identify a particular occurrence of a file.

## Choose a viewer

`ctx.attachments.get(ws, docId, blockId)` returns `AttachmentInfo` with the workspace, note and block IDs, the block flavour, the media kind, the available viewer, the source mode and an opaque version. File names, media types, byte sizes and captions are optional. The result excludes storage keys, private URLs and bytes.

| `info.viewer` | What `open` does |
| --- | --- |
| `image` | Opens the native image preview for an `affine:image` block. |
| `pdf` | Opens the native PDF viewer for an `application/pdf` attachment. |
| `inline` | Reveals an existing native audio or video player. Playback remains under user control. Citation cards and files larger than the native 2 GiB limit do not have this option. |
| `none` | Returns an `unavailable` error. Use `reveal` to show the file card. This includes images stored as ordinary attachment cards. |

An extension-opened preview is read-only. It omits delete, file download and image clipboard actions. Opening a preview never converts the original block, changes its embed setting or exports a file. Regular previews opened by the app keep their own controls. An open request completes when the native viewer mounts. Rendering a PDF can still take time, and unavailable bytes can leave a loading or error message in the native viewer.

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function inspectAttachment(
  ctx: PluginContext, docId: string, blockId: string, signal: AbortSignal,
) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.shared ||
      !ctx.env.supports("attachment-actions") ||
      !ctx.permissions.has("notes.read")) return;

  const item = await ctx.attachments.get(ws, docId, blockId, { signal });
  const options = { signal, expectedVersion: item.version };
  if (item.viewer === "none") {
    return ctx.attachments.reveal(ws, docId, blockId, options);
  }
  return ctx.attachments.open(ws, docId, blockId, options);
}
```

`reveal` closes the preview and takes the user to the original block. It scrolls the page or centers the whiteboard on the item. For a block inside an Edgeless-only note, the viewport targets that containing note. Changing the viewport does not alter shared content.

## Add a contextual action

Actions can appear in the source block's More menu, the native PDF titlebar or the image preview controls. Which menus are available depends on the platform and selected block. The callback runs only when a person chooses the action. Its input identifies the actual file being viewed, including after moving to the next image.

```ts
import type { AttachmentAction, PluginContext } from "@hashieh-ext/api";

export function offerSource(ctx: PluginContext) {
  if (!ctx.env.supports("attachment-actions") ||
      !ctx.permissions.has("notes.read")) return;

  const action: AttachmentAction = {
    id: "show-source",
    title: ctx.i18n.locale.startsWith("fa") ? "نمایش منبع" : "Show source",
    kinds: ["pdf", "image"],
    async run(info, signal) {
      const ws = ctx.workspaces.current;
      if (!ws || ws.id !== info.workspaceId || signal.aborted) return;
      await ctx.attachments.reveal(ws, info.docId, info.blockId, {
        expectedVersion: info.version, signal,
      });
    },
  };
  return ctx.attachments.registerAction(action);
}
```

Keep the returned registration and call `dispose()` to withdraw the action. An extension can offer up to 16 actions at once. Each ID must be unique within the extension. Start with an ASCII letter and use up to 64 letters, digits, underscores, dots or hyphens in total. The localized plain-text title can contain up to 100 UTF-16 units. Omit `kinds` to include all files, or choose distinct values from `image`, `audio`, `video`, `pdf` and `file`.

Use the supplied signal during an action and finish within ten seconds. The host aborts work when the action is withdrawn, the extension stops, the user revokes the grant or the workspace or account changes. A disabled or missing extension leaves the files readable. Losing `notes.read` removes registered actions. Register them again after the grant is restored.

## Handle changes and interruptions

Pass `expectedVersion` when acting on a displayed result. A file replacement, rename, caption edit, move to another parent or access change can expire the version. An unrelated paragraph edit leaves it valid. A copy of the note has separate block IDs and versions.

On `stale`, reload the metadata and let the user choose again. A missing or ambiguously placed block can return `not_found`. Stop on `permission_denied` or `closed`. After `offline` or `timeout`, let the user reconnect or wait for the file to become available. An older host can still open the source note through `ctx.docs.open` when the user requests it.

## Verification

`test/attachments.test.mjs` in the host exercises authorization, permission changes during navigation, cancellation, action lifetime, placement and duplication. `test/integration/attachments.mjs` uses a separate SDK consumer to check native image and PDF previews, source navigation, keyboard and touch actions, Persian labels and the fallback for a plain file.

## Register an embedded viewer

If your package depends on the selection order, add `file-viewer-selection` to `requiredFeatures` in the manifest. Declare `notes.read` in `capabilities`. Register the viewer synchronously during configure. Use `ctx.env.supports("file-viewer-selection")` in activation when this behavior is optional.

```ts
import type { ConfigureHost } from "@hashieh-ext/api";

export function configure(host: ConfigureHost) {
  host.registerFileViewer({
    name: "plain",
    mimeTypes: ["text/plain"],
    extensions: ["txt"],
    maxBytes: 256 * 1024,
    mount(el, { file, signal }) {
      const pre = document.createElement("pre");
      el.append(pre);
      void file.text().then(text => {
        if (!signal.aborted) pre.textContent = text;
      }).catch(() => {
        if (!signal.aborted) pre.textContent = "Cannot read file";
      });
      return { dispose() { pre.remove(); } };
    },
  });
}
```

This applies to a note attachment's embed view. Native images, PDF, audio and video keep their built-in behavior. Among eligible extensions an exact MIME match wins, ignoring case and parameters. Otherwise the longest matching filename suffix wins. Ties use ascending `extensionId:name` in code-unit order. The selection is independent of installation order. A lost grant, document denial, workspace change or unload retires an open viewer and aborts its signal. Connected documents require a positive read decision before the viewer receives the file. Published snapshots use the native fallback. On loss of access the host shows the filename. Only eligible viewers participate on the next open or explicit retry. Renaming a file updates an existing viewer in place until the next open.

A viewer receives a whole Blob subject to both byte limits. Treat content as untrusted. A suffix or MIME label is a selection hint. Validate contents before parsing, avoid injecting HTML, and cancel outstanding work when the signal aborts. A viewer cannot erase copies retained by code that was previously authorized. The host can stop delivery of a pending read even if the storage engine finishes fetching the file.
