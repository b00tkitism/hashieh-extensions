# Ask for access to specific notes

Choose the scoped API when a command needs titles, plain text or one reviewed
note action. The app chooses the workspace and displays the note picker. Your
code receives a short-lived handle after the user confirms the scope and actions.
The user can end access immediately in [Review access](publishing.md#review-access).
For a source in a different workspace, use the separate
[cross-workspace request](cross-workspace-notes.md).

## Package and trust

Declare `notes.scoped` and `notes.read` as required capabilities, use SDK
1.1.0 and require the `scoped-notes` feature. A minimal package can register
a command that reads the current page and appends a paragraph.

```json
{
  "id": "org.example.append",
  "name": "Append a review line",
  "version": "1.0.0",
  "sdkVersion": "1.1.0",
  "tier": "stable",
  "requiredFeatures": ["scoped-notes"],
  "main": "dist/renderer.js",
  "platforms": ["desktop", "mobile", "web"],
  "activation": ["onCommand:org.example.append.review"],
  "capabilities": ["notes.scoped", "notes.read", "workspace.write"],
  "contributes": {
    "commands": [
      { "id": "org.example.append.review", "title": "Add review line" }
    ]
  }
}
```

```ts
import type { ScopedPluginContext } from "@hashieh-ext/api";

export function activate(ctx: ScopedPluginContext) {
  ctx.commands.register("org.example.append.review", async () => {
    const notes = await ctx.scopedNotes.request({
      scope: "current",
      actions: ["read", "write"],
      signal: ctx.signal,
    });
    if (!notes) return;
    try {
      const first = (await notes.list()).items[0];
      if (!first) return;
      const note = await notes.read(first.id);
      if (note.truncated) return;
      await notes.append(note.id, {
        version: note.version,
        text: "Ready for review",
      });
    } finally {
      notes.dispose();
    }
  });
}
```

Use the `ScopedPluginContext` entry point throughout the package. It has
the plugin ID and version, an abort signal, platform and feature checks,
permission checks, command registration and the scoped note API. Commands
receive no arguments. Packages can activate on a workspace or a declared
command and contribute 1–16 commands with an ID and title. They cannot
declare dependencies, optional permissions, views, settings, editor hooks,
configuration or migrations. The scoped context exposes no general document,
search, service, network or storage APIs. Removing `notes.scoped` in an
update widens the context. Review this change before shipping. Development
clients require a fresh approval for that update.

This mode limits the SDK surface of a **trusted renderer**. JavaScript still
runs in the app. Deploy only packages you trust. Isolated programs use a
separate execution model and cannot use this API. A note approval grants no
access to server record families.

## Scope of an approval

| Scope | What can be read |
| --- | --- |
| `current` | The active note at the time of the request. Switching notes ends access. |
| `selected` | Up to 20 notes picked by the user. The extension cannot pass in IDs to preselect. |
| `folder` | Readable document links in the chosen folder and physical subfolders. Tag and collection shortcuts are excluded. |
| `collection` | The manual members or current rule matches in the chosen collection. |
| `workspace` | All readable notes in the current workspace, including future notes. |

Folder and collection access includes at most 1,000 candidate notes. The
confirmation shows up to 20 readable titles and makes the scope explicit.
New members never expand that approval. A removal can end the entire handle.
Title rules wait for indexing. Shared-status rules also require `links.read`
and a fresh check of the public page list. A missing tag, changed expression
or filter failure can invalidate a request.
The user can search for a title or note ID and page through the picker.
Closing a review returns `null`. If the selection, account or access changes
during the review the request can reject. A review expires after two minutes.

There is one active approval per extension in each window. It ends after
15 minutes, on `dispose()`, on aborting the request signal, on revocation,
or when the associated workspace, account or extension session ends.
The handle has its own `signal` and absolute `expiresAt` time. A later
approval cannot reactivate it. Host checks continue during use. A cloud
workspace requires a connection and fresh membership, sync and document
rights. A public shared view cannot approve notes.

## Choosing actions

Include `read` once. Only request actions the command actually needs.
Every permission in the corresponding row must be declared and enabled.

| Action | Additional permissions | What happens |
| --- | --- | --- |
| `read` | Both required note capabilities above | `list` returns titles. `read` returns plain text and a single-use version. |
| `write` | `workspace.write` | `append` adds one plain paragraph after checking the latest version and native edit permission. |
| `export` | `notes.export`, plus `storage` for files | `requestExport` uses the [native export review](native-transfer.md). Linked targets must also be in scope and copyable. |
| `share` | `links.read`, `links.publish` | `requestPublication` reviews publication in page or edgeless mode, or revocation of a public link. |
| `manage` | `members.read`, `grants.read`, `grants.manage` | `requestRole` reviews a grant, role change or revocation for an explicit member ID. |

A scope approval cannot override native permissions. Exports, links and role
changes still require a separate host review for each action. Granting
`storage` for the export lets the host include the page’s files. The scoped
extension receives no file handle or raw file bytes.

`list({ limit, after })` defaults to 20 results and accepts 1–50. Pass the
opaque `next` cursor back only to the same approval. At most 128 cursors
stay live. Keep the workspace ID with every note ID. `read` returns at most
131,072 UTF-16 code units from page paragraphs, lists and code, in order.
Check `truncated` before using this as the complete text. The projection
excludes private block records, attachments and whiteboard-only notes.

Keep only the latest read version for each note. Reading again, an intervening
edit, a successful append or expiration invalidates the previous version.
The host retains versions for up to 32 notes per approval. A paragraph must
have 1–8,192 UTF-16 code units without line breaks or NUL. A saved result
means the local change was persisted. Check the note after an interrupted
write before trying again. You can inspect decisions, revocations and writes
in [access history](access-audit.md).
