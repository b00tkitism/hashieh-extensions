# Show a native preview

Use `ctx.previews` to open a note, a block or a card for your extension's
data. Check `native-previews` and `workbench.navigate`. Note, block and
block-record previews use `notes.read`. A structured card requires
`record-references-live` and `records.read`. Hide unavailable controls.

| Target | What the user sees |
| --- | --- |
| `{ kind: "note", docId }` | The native note preview in the note's usual mode |
| `{ kind: "block", docId, blockId }` | The page preview, scrolled to that block |
| `{ kind: "record", docId, blockId, key }` | A host-rendered card for one value from this extension's `doc.records(blockId)` |
| `{ kind: "structured", type, id, titleField, previewField? }` | A card from the current readable text fields of one `ctx.records` row |

## Follow one preview

Offer a command or button that the user can activate with a keyboard or
touch. The promise resolves after the requested viewer mounts and the host
rechecks access. Keep the handle to observe dismissal or cancel your own
request. The handle exposes no editor, content or other preview.

```ts
import type {
  PluginContext,
  PreviewHandle,
  PreviewTarget,
  Workspace,
} from "@hashieh-ext/api";

export async function showPreview(
  ctx: PluginContext,
  ws: Workspace,
  target: PreviewTarget,
  signal: AbortSignal,
  onDismissed: () => void,
): Promise<PreviewHandle | undefined> {
  if (
    !ctx.env.supports("native-previews") ||
    (target.kind === "structured"
      ? !ctx.env.supports("record-references-live") || !ctx.permissions.has("records.read")
      : !ctx.permissions.has("notes.read")) ||
    !ctx.permissions.has("workbench.navigate")
  ) return;
  const handle = await ctx.previews.open(ws, target, { signal });
  void handle.closed.then(() => onDismissed());
  return handle;
}
```

The note and block viewers use a read-only view of the current content.
The editor behind the preview keeps its own editing permissions. Open the
note in the workbench to edit it if you have permission. Block navigation can
expand a section locally without changing the saved collapse state. Request
a block reachable in page mode. For whiteboard-only content, offer a note
preview in the note's usual mode.

The user can dismiss the viewer with Escape or its close button. Calling
`handle.close()` repeatedly is safe. Aborting the signal before mount
rejects the request. Aborting it afterwards closes only that preview.
`handle.closed` resolves once with a `reason`.

| Reason | What happened |
| --- | --- |
| `dismissed` | The app or user closed the viewer. |
| `cancelled` | The caller closed the handle or aborted the request. |
| `changed` | The original page, source block or note changed identity or disappeared. |
| `replaced` | Another native preview took over. Its target stays private. |
| `expired` | Access, the account, workspace, connection, extension or provider ended. A structured record was edited, removed or became unreadable. |

## Resolve a structured reference

The workspace passed to `open` and the installed extension supply the
owner. Use a registered type and the record's stable UUID. A scoped counter
is a label and can disappear after a move. For a typed [relationship](record-relationships.md),
take the record endpoint's `type` and `id`. A note or block endpoint already
has the shape of a native preview target.

```ts
import type {
  PluginContext, RelationshipEndpoint, StructuredReference, Workspace,
} from "@hashieh-ext/api";

export async function inspectSource(
  ctx: PluginContext, ws: Workspace, endpoint: RelationshipEndpoint,
) {
  if (endpoint.kind !== "record" || endpoint.type !== "reading" ||
      !ctx.env.supports("native-previews") ||
      !ctx.env.supports("record-references-live") ||
      !ctx.permissions.has("records.read") ||
      !ctx.permissions.has("workbench.navigate")) return;
  const ref: StructuredReference = {
    kind: "structured", type: endpoint.type, id: endpoint.id, titleField: "name",
  };
  return ctx.previews.open(ws, ref);
}
```

The host reads the current row on opening and checks its revision again
after mounting. Select readable, nonempty `text` fields. Missing, hidden or
non-text values prevent display. Omit `previewField` to show only a title.
The host replaces control characters, line breaks and directional overrides
with spaces and limits the title to 140 and the excerpt to 2,048 UTF-16
code units. The same reference works in [global search](access.md#search-structured-records).

Local rows can be read offline. A shared type needs live enrollment and
current visibility. The host closes a card on a policy notice, a change to
the current account's access, loss of a required grant or disconnection.
Shared cards last at most five minutes and expire earlier with their
authorization. Ordinary edits and deletion are checked every 15 seconds
while open. A suspended device can learn about remote changes only after
it resumes. Reopen to see the current projection.

## Contribute a record preview

Register one provider per record key with `notes.read`. The host calls it
only when your extension explicitly requests this kind of preview. Use an
existing record on a reachable block. The host supplies a detached copy
of that one value and a signal that ends with the request. Check the value
because other devices or earlier versions may have written it.

```ts
import type { PluginContext, RecordPreviewProvider } from "@hashieh-ext/api";

export function registerStatusCard(ctx: PluginContext) {
  if (
    !ctx.env.supports("native-previews") ||
    !ctx.permissions.has("notes.read")
  ) return;
  const render: RecordPreviewProvider = (value, signal) => {
    signal.throwIfAborted();
    if (typeof value !== "string" || !value.trim() || value.length > 4096) {
      return { title: "Status unavailable" };
    }
    return { title: "Status", body: value };
  };
  const registration = ctx.previews.registerRecord("status", render);
  ctx.subscriptions.push(registration);
}
```

The host shows the extension's name beside the card and renders all
values as plain text with automatic reading direction. Keep the preview
specific to the supplied record. Avoid fetching remote content or
including data from other notes.

- An extension can register 16 keys. Each key allows up to 128 Unicode
  characters. Use letters, numbers, underscores, periods, colons or
  hyphens. Combining marks and joiners are also allowed after the first
  character.
- Records allow at most 4,096 JSON values, 32 levels below the root and
  65,536 UTF-16 code units across keys and strings.
- Supply a title up to 140 UTF-16 code units. An optional multiline body
  can contain 4,096. Include up to 16 detail rows, each with a label up
  to 80 and a multiline value up to 512. Omit empty fields. The host
  rejects control characters and bidirectional overrides.
- Finish within five seconds and honor the signal. Replacing or deleting
  the record invalidates the card even if the new value looks identical.
  Disposing the registration closes its viewer. No provider is needed for
  ordinary note or block previews.

## Access and interruptions

The current workspace must permit reading the source. Local workspaces
work offline. A connected workspace needs current membership, read and
sync permissions, with a fresh document check for note-based targets. Shared pages are
excluded. A lost connection or permission change can close a preview.
Request a new one after access returns. Nothing is queued on reconnect
or reopened automatically after reinstalling.

Handle `busy` while a preview is opening or visible. A blocking dialog,
unsupported view or block outside the page can return `unavailable`.
Missing blocks or records can return `not_found`. A changed target can
return `stale` or `closed` during opening. A denied request can return
`permission_denied`. Opening times out after 20 seconds, and individual
steps can time out earlier. Let the user decide whether to retry.
