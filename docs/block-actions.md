# Request native block actions

Use `ctx.blockActions` with SDK 1.1.0. Declare `notes.read` to check a
rendered block in the active page. To change it, also declare
`workspace.write`. The current user must be able to edit the note.
Published pages, embedded previews, whiteboards and individual cells are
outside this API. A read-only page has no available actions.

## Offer an action

Read the block when the user asks for an action. Pass its exact `blockId`
and `version` to the request. This example turns a line into a task and
returns the resulting ID, which can differ from the original.

```ts
import type { PluginContext, WorkspaceInfo } from "@hashieh-ext/api";

export async function makeTask(
  ctx: PluginContext,
  ws: WorkspaceInfo,
  docId: string,
  blockId: string,
  signal: AbortSignal,
) {
  if (
    !ctx.env.supports("native-block-actions") ||
    !ctx.permissions.has("notes.read") ||
    !ctx.permissions.has("workspace.write")
  ) return;

  const state = await ctx.blockActions.get(ws, docId, blockId, { signal });
  if (!state.types.includes("todo")) return;
  const result = await ctx.blockActions.request(
    ws,
    docId,
    { blockId, version: state.version, action: "turn-into", type: "todo" },
    { signal },
  );
  if (result.status === "applied") return result.blockId;
}
```

| Action | What changes |
| --- | --- |
| `turn-into` | Choose a `type` from `state.types`. Paragraphs support `text`, `quote` and `h1` through `h6`. Lists support `bulleted`, `numbered` and `todo`. Crossing between paragraph and list creates a new ID. |
| `duplicate` | Copy the block and its descendants immediately below the original. |
| `indent` | Put the block under the preceding paragraph or list item. |
| `outdent` | Move the block after its parent. Following siblings become children of the outdented block, as in the editor. |
| `fold`, `unfold` | Collapse or expand a supported heading, list or code block. Unfold a heading before asking for a structural action. |
| `move-to-note` | Specify a different note ID as `destination`. The host asks for confirmation before appending the block and its descendants to that page. |

Use `state.actions` to decide which actions to offer at this location.
A successful request returns `docId`, the resulting root `blockId`, and
`ids` with a `{ from, to }` pair for the root and every copied descendant.
An unchanged root ID maps to itself. Internal block links in a copied tree
follow the new IDs. References in other blocks and notes stay unchanged.
Update any saved IDs or block extras your extension maintains after an
action. Normal edits are one native undo step. A conversion carries a
single selected block or a single range of its text to the replacement.
Finish typing with an input method before applying an action.

## Move a block safely

Both notes must be writable and in the same workspace. The host shows the
user both notes, the number of blocks and a short excerpt. The decision
expires after two minutes. A declined request returns
`{ status: "cancelled" }` without changing either note.

Each note has a separate undo history. The host saves the destination
before removing the original. In a cloud workspace it waits for server
delivery too. It checks access, placement and the full source and copy
again. If the copy was saved but the original could no longer be safely
removed, a readable result has status `"copied"`. If access was lost the
request can reject. After any interruption, check both notes before
offering another move. Never retry a move automatically.

## Scope and limits

- A request consumes its version. The host keeps the 128 most recently
  read versions per extension. A changed block, subtree, location, active
  editor, workspace, account or grant can invalidate a version. On `stale`
  or `busy`, refresh after the current action and let the user choose again.
- Supported trees contain paragraphs, lists, callouts, code, dividers,
  equations, images or attachments. A detached, multiply attached or
  unsupported block is refused. Up to 128 blocks and 32 nested levels are
  supported. Each text allows 65,536 UTF-16 units. The tree allows
  262,144 units and 64 distinct referenced notes. Copying allows up to
  1,000,000 units of serialized data.
- The host preserves rich text, plugin records and file references.
  Blocks containing comments, mentions, unknown inline objects or
  unfinished media cannot be copied or moved. To move a footnote that
  cites an attachment, include that attachment in the same subtree.
- Cloud operations need current access to the notes they use. A failed
  check can return `permission_denied`, `read_only` or `offline`.
  Malformed requests fail with `invalid`. Oversized trees fail with
  `limit`. Pass an optional `signal` to stop waiting for a request.
  A write that already started can still finish saving.
