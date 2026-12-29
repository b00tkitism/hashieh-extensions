# Work with native whiteboard elements

Check `ctx.env.supports("native-canvas-elements")` before using these kinds. On an older host, leave the original content intact and let the user edit it in AFFiNE.

Use `doc.canvas` on a loaded note. For the mounted Edgeless view, `ctx.canvas.current()` also exposes the content methods, viewport and selection. Check that the view still shows the intended document and workspace. Respect `readonly` and `readonlyReason`, including `mobile-editing-disabled`. A shared link or a lock on the element or its group can prevent a change. Ordinary edits require `workspace.write` and edit access to that note.

| Kind | What the extension can change |
| --- | --- |
| `highlighter` | Points, stroke color and width, angle and placement. Each point has x, y and optional pressure between 0 and 1. Use 1 to 100,000 points. The native highlighter cannot be a connector endpoint. |
| `edgeless-text` | Position, size, angle, wrapping, text color and alignment. The text box contains real paragraph or equation blocks. |
| `attachment` | Position, size, angle, file name and caption. The host derives media type and size from the stored bytes. The original source stays fixed. |
| `embed` | Position, size, angle, grouping and locks. Use `ctx.nativeEmbeds` to inspect, insert or change the source with the user's approval. |

Use `query` with `kinds` and a small `limit` when the board is large. Read `element(id)` before changing an item. Pass that result to `updateElement` as `expected` to check for conflicting changes. Bounds use canvas coordinates in the order `[x, y, width, height]`. When updating a stroke, supply either new points or new bounds. Changing its bounds transforms the existing stroke.

## Add a text box and a highlight

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function markHeading(ctx: PluginContext, docId: string) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.shared || !ctx.env.supports("native-canvas-elements") ||
      !ctx.permissions.has("workspace.write")) return;

  await ctx.docs.edit(ws, docId, doc => {
    const canvas = doc.canvas;
    canvas.insertElement(doc, {
      kind: "edgeless-text",
      bounds: [20, 40, 260, 100],
      text: "Next steps\nگام‌های بعدی",
      wrap: true,
      style: { color: "#142d46", textAlign: "right" },
    });
    const id = canvas.insertElement(doc, {
      kind: "highlighter",
      points: [[80, 120, 0.3], [240, 120, 0.6]],
      style: { stroke: "#ffc400", strokeWidth: 12 },
    });
    const expected = canvas.element(id);
    if (expected?.kind === "highlighter") {
      canvas.updateElement(doc, id, {
        kind: "highlighter", style: { strokeWidth: 16 },
      }, expected);
    }
  });
}
```

An initial `text` can contain up to 16,384 UTF-16 units and 256 lines, one paragraph per line. To start with an equation, supply `latex` instead, up to 10,000 units. On read, `children` contains the block IDs in order. Change a plain paragraph with `doc.setText`, or update an equation with `doc.updateBlock(childId, { latex: expression }, previousBlock)`. Avoid overwriting a formatted paragraph with plain text when you need to preserve its marks.

## Place a file

Reading attachment metadata through the canvas requires `notes.read`. Without that grant, or for an unrecognized attachment, `element` returns `unsupported` with the available placement. Inserting a file also requires `storage` and `workspace.write`. Store the file or read its bytes with `ctx.storage.blobs.get(key)` in this workspace session before editing. A key found on another block cannot prove that the file exists. An empty media type falls back to `application/octet-stream`.

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function attachSummary(
  ctx: PluginContext, docId: string, file: Blob,
) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.shared || !ctx.env.supports("native-canvas-elements") ||
      !ctx.permissions.has("workspace.write") ||
      !ctx.permissions.has("notes.read") ||
      !ctx.permissions.has("storage")) return;

  const sourceId = await ctx.storage.blobs.put(file);
  await ctx.docs.edit(ws, docId, doc => {
    doc.canvas.insertElement(doc, {
      kind: "attachment", bounds: [300, 180, 400, 90],
      name: "Summary.pdf", caption: "Meeting notes", sourceId,
    });
  });
}
```

Use a plain file name up to 1,000 units, without path separators or control characters. Captions allow up to 10,000 units. Uploading bytes and placing the attachment are separate steps. If placement fails, keep the file key and inspect the document before retrying.

Images continue to use `storeImage`, `insertImage`, `updateImage`, `replaceImageSource` and `removeImage`. Read their details with `doc.image(id)`. Generic canvas reads return `unsupported` for images and unknown native kinds, so their geometry remains visible.

## Ask the user to add or change a card

The host checks `notes.read` and access to the board and any referenced notes. Changes need `workspace.write`. For websites they also need `embeds.external`, since a preview can contact the provider. On cloud workspaces these checks require a connection. Cards linking to notes must target a different readable note in this workspace.

```ts
import type { CanvasEmbed, PluginContext } from "@hashieh-ext/api";

export async function addLink(
  ctx: PluginContext, docId: string, pageId: string, signal: AbortSignal,
) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.shared || !ctx.env.supports("native-canvas-elements") ||
      !ctx.permissions.has("notes.read") ||
      !ctx.permissions.has("workspace.write")) return;

  const block: CanvasEmbed = {
    flavour: "affine:embed-linked-doc",
    props: { pageId, caption: "Read the plan" },
  };
  const result = await ctx.nativeEmbeds.requestCanvasInsert(ws, docId, {
    bounds: [40, 180, 360, 140], block,
  }, { signal });
  if (result.status === "cancelled") return;
  return ctx.nativeEmbeds.getCanvas(ws, docId, result.blockId, { signal });
}
```

Call these asynchronous methods outside a document transaction. The review shows the destination, placement, flavour, source and caption. The user can approve with a tap or keyboard, or close the dialog to return `cancelled`. An approved update keeps the existing block ID. Use the version the user saw when presenting a change.

```ts
import type { CanvasEmbedState, PluginContext } from "@hashieh-ext/api";

export async function changeLink(
  ctx: PluginContext, docId: string, previous: CanvasEmbedState,
  pageId: string, signal: AbortSignal,
) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.shared || !ctx.env.supports("native-canvas-elements") ||
      !ctx.permissions.has("notes.read") ||
      !ctx.permissions.has("workspace.write") ||
      previous.block.flavour !== "affine:embed-linked-doc") return;

  const { blockId, version } = previous;
  return ctx.nativeEmbeds.requestCanvasUpdate(ws, docId, {
    blockId, version,
    block: { flavour: previous.block.flavour, props: { pageId } },
  }, { signal });
}
```

Keep the same flavour. Omit a caption or style to keep it. Pass `caption: null` to remove a caption. A bookmark takes a canonical HTTPS `url` up to 2,048 characters and a public host name. Keep credentials and private links out of the URL. Linked notes take `pageId`. For synced notes, GitHub, YouTube, Figma, Loom, supported iframe providers and inert HTML, follow the [native embed source rules](access.md#live-notes-and-other-embeds).

The host preserves scoped note links, document aliases, citations and other unrecognized sources by leaving their source editing to AFFiNE. A card listed under two parents after a concurrent move must have one clear location before editing. If access changes, a card moves or a version becomes `stale`, stop and reload before offering a new review. A saved change may still be pending sync. If the connection drops after approval, check the board before asking again.

## Verification

The host tests `canvas-supported.test.mjs` and `canvas-highlighter.test.mjs` cover native storage, grants, concurrent changes and undo. `test/integration/canvas-elements.mjs` checks placement, approval, cancellation, stale versions and native rendering against a running application.
