# Read a selection in another workspace

A [scoped command](scoped-notes.md) can ask the user to select up to 20
notes in a different workspace. The active workspace stays open. The
extension cannot list workspaces, select a source by ID or access an
unselected page. A separate copy request can create a **new** note in the
active workspace after another review.

Use SDK 1.1.0, require both `scoped-notes` and `cross-workspace-notes`,
and declare `notes.scoped`, `notes.read` and `workspaces.cross`. For
copying also declare `notes.export`, `notes.import`, `workspace.write`
and `storage`. These permissions must be required in the manifest. The
scoped renderer still runs in the app, so deploy only trusted code.

## Read the approved source

```ts
import type { ScopedPluginContext } from "@hashieh-ext/api";

export async function readSelection(ctx: ScopedPluginContext) {
  if (
    !ctx.env.supports("cross-workspace-notes") ||
    !ctx.permissions.has("workspaces.cross")
  ) return;
  const source = await ctx.scopedNotes.requestFromWorkspace({
    signal: ctx.signal,
  });
  if (!source) return;
  try {
    const { items } = await source.list();
    for (const item of items) {
      if (item.workspaceId !== source.workspaceId) continue;
      const note = await source.read(item.id);
      if (note.truncated) continue;
      // Use this text only for the command the user approved.
      return note.text.length;
    }
  } finally {
    source.dispose();
  }
}
```

The workspace picker shows other available workspaces, including
the native service and account for a cloud workspace. The host checks a
cloud membership before opening a temporary reference to that workspace.
The user then chooses the notes and reviews the extension, accounts, both
workspaces, approved titles and actions. Cancelling returns `null`.
Only the approved workspace IDs and note data reach the extension.

Treat `{ workspaceId, id }` as a pair. The source handle interprets every
note ID within `source.workspaceId`. A copy result belongs to
`source.destinationWorkspaceId`. A matching string from a different
workspace cannot substitute for either approval.

The same paging, text limits and 15-minute lifetime as other scoped
approvals apply. The source is read-only. It offers no editing, attachment
download, role, publication or export API. The user can choose **End access**
in [Review access](publishing.md#review-access) at any time. Aborting the request signal,
disabling a required permission, changing accounts, closing either
workspace or switching the active workspace can also end the handle.
Use `source.signal` to stop pending work. A disposed handle cannot obtain
access from a later grant.

## Copy one approved note and its files

Request copy permission up front. A read-only approval cannot be upgraded
in place. Every copy has its own confirmation with source and destination,
titles, original and proposed IDs, a text excerpt, a block count, file names
and sizes, and a warning if extensions have stored data on the page.
The excerpt covers page text. Tables, databases, embedded blocks and
whiteboard content can also travel with the copy.

```ts
import type { ScopedPluginContext } from "@hashieh-ext/api";

export async function copySelection(ctx: ScopedPluginContext) {
  const source = await ctx.scopedNotes.requestFromWorkspace({
    copy: true,
    signal: ctx.signal,
  });
  if (!source) return;
  try {
    const [note] = (await source.list({ limit: 1 })).items;
    if (!note || !source.canRequestCopy) return;
    const result = await source.requestCopy(note.id);
    if (result.status === "copied") {
      return { workspaceId: result.workspaceId, id: result.id, files: result.files };
    }
  } finally {
    source.dispose();
  }
}
```

The source must remain readable and copyable. The destination must still
allow document creation at the time of each write. Changes to the reviewed
note or the effective permissions can invalidate the preview. The extension
cannot supply a replacement body, file or destination ID.

The host stages the [native page archive](native-transfer.md) in memory,
verifies attachment contents, regenerates page and block IDs and remaps
self-references. The source stays intact. Source author and editor IDs
are dropped from block metadata. Mentions, active and resolved comment
marks, attached discussions and attachment footnotes without their named
file block stop the copy before review. A note that references another
page by its native ID is unavailable for this single-note copy. This avoids
linking to an unrelated page with the same ID in the destination. Remote
discussions and workspace settings are outside the archive. The operation
uses the native archive limits, including 32 MiB total, 8 MiB per entry,
4,096 blocks and 128 files. Attachment names and types are presented as
text. An unreadable or incomplete file stops the operation.

A copied result means the destination saved the new note locally. Cloud sync
may finish later. An interrupted transfer can leave verified files in the
destination’s shared content store. Deleting those bytes could break a
different note using them. Check for the reviewed destination ID before
trying again after an interrupted save. Every retry requires a fresh review.
