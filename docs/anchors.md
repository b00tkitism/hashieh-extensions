# Persistent anchors

An anchor locates part of a note after the user edits it. Use `ctx.env.supports("persistent-anchors")` on SDK 1.1.0 or later. Each lookup names a workspace, a note and an anchor UUID. The host checks access to that note without searching other documents.

| Call on `ctx.anchors` | Grants | Result |
| --- | --- | --- |
| `create(ws, docId, target, options?)` | `notes.read`, `storage`, `workspace.write` | The anchor ID, after local storage confirms the write |
| `resolve(ws, docId, id, options?)` | `notes.read`, `storage` | An `AnchorResolution`, including the current position when known |
| `remove(ws, docId, id, options?)` | `notes.read`, `storage`, `workspace.write` | `true` if metadata was removed or `false` if absent |

Creating or removing an anchor also requires native permission to update the note. A read-only member can resolve existing anchors. Anchors are extension data synchronized with the note. Changing one leaves the visible document content alone. Other members with the extension and the required access can use them.

## Mark a text selection

Use zero-based UTF-16 offsets into one block's main text. The following example accepts a selected string from your interface. Keep the UUID with your own record so you can resolve it again after restarting or after an interrupted request.

```ts
import type {
  AnchorResolution, PluginContext, WorkspaceInfo,
} from "@hashieh-ext/api";

export async function markSelection(
  ctx: PluginContext,
  ws: WorkspaceInfo,
  docId: string,
  blockId: string,
  offset: number,
  selected: string,
  id: string,
  signal: AbortSignal,
): Promise<AnchorResolution | undefined> {
  if (!ctx.env.supports("persistent-anchors") ||
      !ctx.permissions.has("storage") ||
      !ctx.permissions.has("notes.read") ||
      !ctx.permissions.has("workspace.write") ||
      !selected.length) return;
  await ctx.anchors.create(
    ws, docId,
    { kind: "text", blockId, offset, length: selected.length },
    { id, expectedText: selected, signal },
  );
  return ctx.anchors.resolve(ws, docId, id, { signal });
}
```

Pass a fresh `crypto.randomUUID()` for `id`, or omit `options.id` and let the host allocate it. A duplicate ID in that extension and note yields `conflict`. Before retrying a timed-out creation, resolve the supplied ID to check whether the write took effect. The optional `expectedText` prevents attaching to a selection that changed before authorizing the write. It stays in memory during the operation and is absent from stored anchor metadata.

## Targets

- `{ kind: "text", blockId, offset, length }` follows the first and last included characters through concurrent edits. Insertion inside the range extends it. Insertion immediately before or after it stays outside. Select a positive length without splitting a surrogate pair. Native text can contain up to 65,536 UTF-16 units. Database cells, table cells and a selection spanning several blocks do not have a single block text address.
- `{ kind: "block", blockId }` follows a child block through reordering, reparenting and supported conversions. Select an actual block below the page root.
- `{ kind: "region", elementId, bounds: { x, y, w, h } }` marks a rectangle inside one native canvas element. Supply the element's unrotated canvas coordinates. Width and height must be positive. The host keeps the rectangle proportional when the element moves or resizes. Use the element's native rotation separately when drawing an overlay. Free-floating canvas pixels have no object identity to follow.

## Resolve after edits or transfers

| Status | How to handle it |
| --- | --- |
| `attached` | Use `target` and its native `blockId` carrier. For an embedded shape the carrier can be the surface block. |
| `moved` | Use the returned position. The block changed location, its range or bounds changed, or a supported transfer rebuilt the target. |
| `deleted` | No live target was found in the requested scope. This includes a removed annotation or a deleted range. Undo may restore it. |
| `ambiguous` | Inspect `candidates`, the possible carrier IDs. Ask the user to choose a block or reselect the range. |

The result describes the current state relative to creation. Read again after the note changes, for example from `ctx.docs.onDidChange`. A same-note duplicate can contain two locations with the same anchor ID. Use `{ blockId }` in `resolve` or `remove` to select one. A lookup restricted to the old block can return `deleted` after a move. Omit the restriction to search the current note. Removal refuses multiple locations without a choice.

Native copies, supported paste operations, block conversion, whole-note duplication and template or snapshot transfers carry positional information with the block. Resolve the same UUID in the authorized destination note, using the destination from the transfer event or operation. The source copy stays independent. No backlink to another note is added. A partial selection or a format such as plain text that omits block metadata cannot carry a reliable anchor. Whole-board copies retain regions when the carrier and native element are present.

Entering a new paragraph, list item or callout line moves ranges wholly inside the suffix. A range crossing the split becomes ambiguous. A unique source line joined into another can be remapped. Repeated source text, malformed positions or a rebuilt line with unrelated text may leave only an ambiguous carrier. If choosing that carrier still yields `ambiguous`, request a fresh selection. Retain the old record until its replacement succeeds.

## Availability and limits

Local workspaces work offline. Cloud reads and writes require a current connection to check membership and note visibility. Writes also refresh update permission. Success confirms storage on this device. Use the document's `whenSynced` for delivery to the server. An inaccessible or unloaded note yields an access or availability error, distinct from a missing annotation.

All calls accept `{ signal }`. Cancellation, switching accounts or workspaces, revoking a grant and stopping the extension end pending authorization. A cancellation after a local commit cannot undo it. On `stale`, re-read before offering another change. On `offline` or `not_downloaded`, preserve draft input and retry after reconnection. If the feature is missing, retain a user-visible description and ask the user to select the target again.

Create up to 128 anchors per carrier per extension. Transfers and concurrent merges may bring together more existing anchors. Lookup permits up to 128 candidate carriers in one note. Notes over 65,536 blocks, paths deeper than 256 blocks and unrestricted lookups across more than 65,536 shared roots can return `limit`. Supply a known carrier to narrow a lookup.

Anchor data lives separately from normal record keys. Disabling or uninstalling the extension leaves readable notes and preserves the anchors. Reinstalling under the same extension ID can recover them with fresh grants. Removing the extension's shared data through the native manager also removes its anchors.
