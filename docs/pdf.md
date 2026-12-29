# Work with PDF pages

Use `ctx.pdf` in SDK 1.1.0 when the host supports `pdf-interaction`.
Declare `notes.read` and `pdf.read`. Adding or removing an annotation
also requires `workspace.write` and permission to edit the note.
Cloud workspaces require an online access check. If frequent changes
prevent a consistent check, the host reports `busy` after eight attempts
or ten seconds. Wait for changes to settle and read `views` again.
Shared publishing mode is excluded.

## Find the selected passage

Give `views` the workspace, note ID and ID of an `affine:attachment`
block with MIME type `application/pdf`. It returns the visible viewers
of that attachment. An empty array means the PDF has no visible rendered
page there. A native preview has `kind: "viewer"`. A preview inline in a
note has `kind: "embedded"`. To open a full viewer after a user action,
check `ctx.env.supports("attachment-actions")` and call
`ctx.attachments.open(ws, docId, blockId)`. Wait for a page to render
before asking for its selection.

```ts
import type { PluginContext, WorkspaceInfo } from "@hashieh-ext/api";

export async function markPassage(
  ctx: PluginContext,
  ws: WorkspaceInfo,
  docId: string,
  blockId: string,
  id: string,
  text: string,
  signal: AbortSignal,
) {
  if (
    !ctx.env.supports("pdf-interaction") ||
    !ctx.permissions.has("notes.read") ||
    !ctx.permissions.has("pdf.read") ||
    !ctx.permissions.has("workspace.write")
  ) return;

  const views = await ctx.pdf.views(ws, docId, blockId, { signal });
  const selected = views.find(view => view.selection);
  if (!selected?.selection) return;

  const { viewerId, page, selection } = selected;
  const target = { blockId, viewerId, page };
  const annotation = await ctx.pdf.annotate(
    ws,
    docId,
    { ...target, id, text, region: selection.region, color: "yellow" },
    { signal },
  );
  return { target, annotation };
}
```

A viewer ID belongs to one open instance and one continuous grant for
the extension and account. A split pane can have its own ID for the same
file. Refresh `views` when a viewer reopens or an operation reports
`stale`. Avoid saving viewer IDs in document data.

The full viewer supports standard text selection. Focus a text page and
press Ctrl+A or Command+A to select the page. A single selection must be
wholly within one visible page and at most 4,096 UTF-16 units long.
`view.selection` returns the text and its bounding rectangle or `null`.
A page containing the active selection takes precedence over the page
with the largest visible area.

`textLayer` reports `"loading"`, `"ready"` or `"unavailable"`.
Embedded previews leave text selection to the note editor. Scanned,
copy-restricted, rotated, blank and very dense pages retain bitmap
navigation and annotation. No OCR runs. The viewer can select horizontal
text with usable glyph coordinates and Unicode mappings. Line ordering,
spacing and the selection rectangle are approximate on complex layouts.
Pages above 16,384 characters or 1,024 text runs use the bitmap fallback.

## Navigate and manage notes

Page numbering starts at zero. `width`, `height`, `visible` and all
regions use the same PDF page units as `viewer.pdf.overlay`. The top-left
corner is the origin. A region has `x`, `y`, `width` and `height` and
must have positive dimensions and fit on the page.

```ts
import type { PDFTarget, PluginContext, WorkspaceInfo } from "@hashieh-ext/api";

export async function showPassage(
  ctx: PluginContext,
  ws: WorkspaceInfo,
  docId: string,
  { blockId, viewerId, page }: PDFTarget,
  wantedId: string,
  removeRequested: boolean,
  signal: AbortSignal,
) {
  const target = { blockId, viewerId, page };
  const notes = await ctx.pdf.annotations(ws, docId, target, { signal });
  const annotation = notes.find(note => note.id === wantedId);
  if (!annotation) return;
  await ctx.pdf.reveal(
    ws, docId, { ...target, region: annotation.region }, { signal },
  );
  if (removeRequested) {
    await ctx.pdf.removeAnnotation(
      ws, docId, { blockId, viewerId, annotation }, { signal },
    );
  }
}
```

`reveal` waits up to eight seconds for the requested page after
navigation starts. Omit the region to show the page alone. A region
gets a temporary outline. If the editor cannot scroll the region into
view the request reports `unavailable`. A later request to the same
viewer supersedes an earlier navigation. An abort signal stops pending
work. Scrolling or a completed edit may already have taken effect.

## Persistence and limits

- Annotations are synced extension records on the attachment, scoped
  to its file, page and extension. The PDF bytes stay intact. Other
  devices with the extension can display the marks after a call to
  `views` in the open viewer. Changes follow the note's undo history.
  Replacing the file hides the prior file's marks.
- `annotations` returns the calling extension's notes on a page. A
  visible page shows a highlights menu with the extension ID and plain
  text. The menu supports keyboard and touch. Escape closes it.
- Adding or removing a note requires the specified page in view.
  Choose an ID of 1–64 ASCII letters, digits, dots, underscores or
  hyphens. Use up to 512 UTF-16 units of plain text on one line. The
  available colors are `yellow`, `green`, `blue` and `pink`.
- Retry an identical addition with the same ID. Conflicting content
  returns `conflict`. Removal compares all fields, including `version`.
  It returns `removed` or `absent`. If a replacement has the same ID
  but a different version the request reports `stale`.
- New additions stop at 64 annotations per page or 8,192 records on
  this extension's attachment block. Concurrent edits may exceed those
  limits. To allow recovery the host reads up to 128 annotations per
  page while scanning at most 16,384 records. Exact retries and removals
  work outside that window. After removing a note, read again to see
  any remaining entries.
