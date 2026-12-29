# Copy native content to the clipboard

Use `ctx.env.supports("clipboard-transfer")` to check for reviewed copying. AFFiNE shows the note, the selected block IDs and count, a text excerpt, referenced notes and block IDs, link destinations and file details. Approval replaces the system clipboard. Other apps can read the copy. The extension receives `"copied"` or `"cancelled"`.

Both calls require `clipboard.copy` and `notes.read`. A live selection also requires `editor.observe`. Copying images or file attachments requires `storage`. They work for readers who have permission to copy. On a cloud workspace the host checks the source note's copy permission and the visibility of referenced notes before review and again before releasing the content. Published pages do not support these calls.

## Copy the current selection

Run this from a command while a page is active. The selection can be a text range spanning several lines, one image, or one or more complete blocks. A caret alone, a table cell, a title or a whiteboard selection cannot be copied this way.

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function copySelection(ctx: PluginContext, signal: AbortSignal) {
  const ws = ctx.workspaces.current;
  if (!ws?.activeDocId || ws.shared ||
      !ctx.env.supports("clipboard-transfer") ||
      !ctx.permissions.has("clipboard.copy") ||
      !ctx.permissions.has("editor.observe") ||
      !ctx.permissions.has("notes.read")) return;

  return ctx.clipboard.requestCopySelection(ws, ws.activeDocId, { signal });
}
```

The host captures the range before the first asynchronous check. The review describes that captured content. A text range omits unselected text, captions and descendants outside the range. A complete block includes its descendants, including folded children.

## Copy specific blocks

A note can be closed. Supply distinct block IDs from the same note in the order you want them pasted. Omit a child if you already supplied its ancestor.

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function copyWithFile(
  ctx: PluginContext, docId: string, paragraph: string, attachment: string,
  signal: AbortSignal,
) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.shared ||
      !ctx.env.supports("clipboard-transfer") ||
      !ctx.permissions.has("clipboard.copy") ||
      !ctx.permissions.has("notes.read") ||
      !ctx.permissions.has("storage")) return;

  return ctx.clipboard.requestCopyBlocks(ws, docId, [paragraph, attachment], {
    signal,
  });
}
```

## What pastes

Have the user paste normally in the destination. AFFiNE writes a native snapshot inside the HTML clipboard format and a plain-text alternative. Native paste can preserve paragraphs, lists, code, dividers, equations, images, file attachments, supported marks, formulas, footnotes and note or block references. References keep their target IDs. Copying grants no access to the target. For a footnote pointing to a file, also select its attachment block.

The reviewed copy excludes extension records, custom marks, author metadata, comment IDs and cached website previews. Unsupported block kinds and user mentions fail the request. Ordinary text fields receive the text alternative. Applications and browsers may remove HTML metadata, which also removes the native snapshot and embedded files. The existing paste and drop interceptors still receive normal user events.

## Limits and recovery

- Choose at most 64 blocks including descendants, up to 16 levels below each selected root, 16 distinct referenced notes, up to 16 target block IDs per referenced note, 16 distinct URLs and eight file blocks. The combined size of unique files may be up to 1 MiB. The host checks file contents against the source keys and refuses an incomplete copy. It checks known sizes first. If an image lacks a reliable size, the app may have to download it before enforcing the 1 MiB clipboard limit.
- Each source line can have up to 65,536 UTF-16 units. The transfer supports up to 131,072 units of text including labels and link targets, 4,096 runs and 524,288 units of serialized snapshot data before adding files. Select less content after a `limit` error.
- Local copies work offline with downloaded files. Reconnect for `offline` and download missing content for `not_downloaded`. Nothing is queued. A `permission_denied` error can also come from the browser or device.
- A changed source, revoked grant, account or workspace switch, extension stop or caller cancellation can interrupt an operation. Read the current selection again after `stale` and start a fresh review. Every request needs separate approval. The host cannot retract data once the system accepts it.
- Large transfers use a cancellable app worker. On an older host, or if rich clipboard writes or the required worker are `unavailable`, offer the editor's normal Copy action. Avoid automatically retrying a sensitive copy or silently substituting plain text.
