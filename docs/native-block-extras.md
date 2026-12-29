# Add a badge or command to a native page block

Use `ctx.ui.registerBlockExtras` with SDK 1.1.0. Check
`ctx.env.supports("native-block-extras")` first. The host draws the extra
content around the existing block and keeps it out of the note, native text
selection and undo history. Disabling the extension leaves the note intact.

The example below adds a badge and an action to one paragraph. Register the
command handler first. Supply translated labels in the user's language.

```ts
import type {
  PluginContext,
  Selection,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export async function showReview(
  ctx: PluginContext,
  workspace: WorkspaceInfo,
  docId: string,
  paragraphId: string,
  review: (target: Selection) => void,
) {
  if (
    !ctx.env.supports("native-block-extras") ||
    !ctx.permissions.has("notes.read")
  ) return;

  const id = ctx.plugin.id + ".review";
  const command = ctx.commands.add<[Selection]>({
    id,
    title: "Review paragraph",
    editor: {
      selection: "block",
      surfaces: ["more"],
      flavours: ["affine:paragraph"],
    },
    run: review,
  });

  try {
    const extras = await ctx.ui.registerBlockExtras(workspace, docId, [
      {
        blockId: paragraphId,
        badge: "Draft",
        before: "Ready for review",
        after: "Check the date before publishing.",
        actions: [id],
      },
    ]);
    return {
      dispose() {
        extras.dispose();
        command.dispose();
      },
    };
  } catch (error) {
    command.dispose();
    throw error;
  }
}
```

## Where extras appear

The active note can appear in more than one pane. Each real page editor has
its own buttons. An action targets that pane's whole block even if the user
has selected text in a different block. A missing block or a block without a
native container is skipped. Paragraphs, lists, callouts and other native
page blocks with a container can display extras. Previews, embedded editors,
published pages, whiteboards and individual cells have no extras.

The host places a badge and `before` above the block. The `after` text and
buttons go below it. A button can be clicked, tapped or activated with Enter
or Space when focused. The host uses plain text, supports right-to-left labels
and names each group with the extension ID for screen readers. Markup stays
literal. A badge can contain 60 UTF-16 units. Each other text field allows
256. Use nonempty, single-line strings without control characters.

Each entry needs a distinct `blockId` and at least one of the four fields.
There can be at most 128 entries per note, one registration per extension
per note and eight registered notes per extension. Dispose a registration
before replacing it. The host copies entries at registration. A duplicate
or restore that gives a note or block a new ID needs fresh entries.

## Access and commands

Declare `notes.read` in the manifest. Each block accepts up to three distinct
IDs of your own registered editor commands. A command that sets
`editor.write` also requires `workspace.write` and is hidden when the user
cannot edit. Read actions and labels can still appear in a readable,
read-only note.

Use `editor.selection: "block"` or omit the selection rule. Keep at least one
ordinary `editor.surfaces` placement. The host checks flavour restrictions and
calls an optional presenter with source `"block"`. A presenter can change
the title, set `active` for a toggle or return `false` to hide the action.
Disabled commands and commands with submenus are omitted. Use
`presenter.refresh()` after local state changes. A command with
`editor.multiple` receives a one-element array.

The handler receives a whole-block target with `offset` equal to -1 and an
empty `selected` string. The host checks the active pane, block revision,
command registration, capabilities, membership and note access again before
dispatch. A changed target cancels the click. For delayed edits, check
`ctx.selection.isValid([target])` inside the edit and use the ordinary
document APIs to preserve undo and concurrent changes.

## Lifecycle and errors

Local notes work offline. Cloud notes need a live membership and note access
check. Nothing is queued. Disconnecting, losing access, switching account or
workspace, revoking a required permission or stopping the extension removes
the registration. Register again after access returns. Disposing a handler
also removes its buttons. A new handler with the same ID needs a fresh
registration.

Invalid fields or inappropriate commands raise `invalid`. Duplicate blocks
or registrations raise `conflict`, and exceeding the open-note limit raises
`limit`. Undeclared permissions raise `missing_capability`. Denied grants or
inaccessible notes raise `permission_denied`. A changed workspace can raise
`closed`. A cloud check can fail with `offline`, `timeout` or `unavailable`.
On older hosts, keep the command accessible through its ordinary editor menu.
