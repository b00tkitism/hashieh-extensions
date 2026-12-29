# Export a page or import an AFFiNE archive

Use `ctx.transfer` in SDK 1.1.0 when the host advertises
`native-transfer`. Start a request from a user action. The host shows the
extension, workspace, account, page titles and IDs, file count and warnings.
The user can review and dismiss the request with touch or the keyboard.
The host owns the picker, file data, destination and print dialog.
On a host without this feature, offer the app’s import and export menus.
The existing Markdown, HTML and snapshot converters remain available separately.

## Choose a format

An export requires `notes.read`, `notes.export` and permission to read and
copy the source and linked pages. This works for a read-only member who
can copy. Exporting a page with attachments or retained extension files
also requires `storage`.

```ts
import type {
  NativeExportFormat,
  NativeTransferOptions,
  PluginContext,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export async function exportNote(
  ctx: PluginContext,
  ws: WorkspaceInfo,
  docId: string,
  format: NativeExportFormat,
  options: NativeTransferOptions,
) {
  if (
    !ctx.env.supports("native-transfer") ||
    !ctx.permissions.has("notes.export") ||
    !ctx.permissions.has("notes.read")
  ) return;
  const result = await ctx.transfer.exportPage(ws, docId, { ...options, format });
  if (result.status === "cancelled") return;
  return { status: result.status, warnings: result.warnings };
}
```

| Format | Output and warnings |
| --- | --- |
| `png` | One image of the page, with `visual-layout`. |
| `pdf` | One raster page. `rasterized-pdf` means text cannot be selected. Includes `visual-layout`. |
| `print` | Opens the system print dialog with `visual-layout`. Unavailable in the Android and iOS apps. |
| `archive` | A native `.bs.zip` snapshot of this page and its files. `page-archive` means linked pages, server discussions and workspace settings are outside this export. |

`visual-layout` means the host uses the native HTML conversion and rebuilds
a printable page in isolation. Lists, completed tasks and text formatting
are included. Live widgets, canvas layouts, custom blocks and attached file
previews can differ or be omitted. The host loads only local approved files.
Use an archive to keep editable blocks. `extension-records` warns that
data attached to those blocks by extensions travels with the archive.

A browser download or print dialog returns `started`. The host cannot tell
whether the user finished saving or printing afterwards. The Android and
iOS apps use their native file saver for PDF, PNG and archives. A saver
that confirms a write returns `saved`. The platform controls the final
file name and destination.

## Import new notes

Call `importArchive` directly from a click, key or touch handler. The app
opens its ZIP picker during that gesture. The host checks the archive
and shows the exact new page IDs before creating anything. Declare
`notes.import` and `workspace.write`. Importing files also needs `storage`.
References to existing pages outside the archive require `notes.read`
and access to those pages. In the cloud, the user must be allowed to
create documents.

```ts
import type { PluginContext, WorkspaceInfo } from "@hashieh-ext/api";

export async function importNotes(
  ctx: PluginContext,
  ws: WorkspaceInfo,
  signal: AbortSignal,
  showProgress: (completed: number, total: number) => void,
) {
  if (
    !ctx.env.supports("native-transfer") ||
    !ctx.permissions.has("notes.import") ||
    !ctx.permissions.has("workspace.write")
  ) return;
  const result = await ctx.transfer.importArchive(ws, {
    signal,
    onProgress({ completed, total }) {
      showProgress(completed, total);
    },
  });
  if (result.status === "imported") return result.docIds;
}
```

An AFFiNE archive can contain several `.snapshot.json` pages, assets and
the native media type manifest. The host checks file integrity, creates
fresh IDs and updates links between imported notes and their referenced
blocks. Existing pages stay in place. `workspace-data-skipped` reports
ignored workspace-wide data. A failed or unsupported page prevents the
batch from being imported. An `imported` result confirms a local save.
Cloud workspaces synchronize those new notes through the app.

## Cancel or retry

The progress callback reports `phase`, `completed` and `total` in steps.
A dismissed review or picker returns `cancelled`. Aborting the signal
rejects the request. Before dispatch, changing accounts, leaving the
workspace, revoking a grant or disabling the extension ends the request.
Reinstalling an extension cannot reuse an old approval. Each new import
creates fresh copies and always needs its own review.

Local workspaces work offline with downloaded files. In the cloud, the
host rechecks live membership and copy or creation rights. Reconnect on
`offline`. Wait on `busy` when another transfer runs or access keeps
changing. Review again on `stale` if the source changed. Download missing
attachments on `not_downloaded`. A shared publishing view or missing grant
refuses the request. `unavailable` covers unsupported content or a missing
platform feature. `invalid` covers damaged or incompatible input.

After a save, download or print request has reached the operating system,
cancellation cannot undo it. After a timeout, interruption or crash, check
the destination and workspace before retrying. An interrupted approved
import can leave verified files in storage even if the notes were never
created. Reimporting reuses matching bytes. The host leaves shared files
alone so another note can keep using them. The app’s unused-files view
can identify unreferenced files.

The host reports `limit` for oversized input. It accepts regular
single-volume ZIP files with stored or deflated entries. The archive and
its uncompressed contents are each limited to 32 MiB, with up to 8 MiB per
entry, 32 notes, 128 files, 4,096 blocks and 64 nested block levels.
A request can check up to 32 existing pages. PNG and PDF rendering
supports up to 16,000 pixels per side and 16,777,216 pixels overall.
