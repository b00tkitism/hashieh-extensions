# Desktop workspace backups

Use `ctx.backups` to let a person save an entire local workspace, import a
backup file or recover an archived workspace. The desktop app owns the
file pickers, archive list and confirmation. The extension sees the
outcome and the ID of a newly imported or recovered workspace. Paths,
file names, archive metadata, database bytes and private selection handles
stay inside the app.

Check `ctx.env.supports("desktop-backups")`, the platform and the grants
for the action. The API reports `unavailable` outside the desktop app.
Shared links do not support workspace backups.

| Action                       | Required grants                          | User choice                                                                                                                   |
| ---------------------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `openBackups(options)`       | `settings.open`                          | Opens Settings → Archived workspaces. Any further action there belongs to the user.                                           |
| `requestExport(ws, options)` | `workspaces.export`, `notes.read`        | Choose where to save a full backup of the current local workspace as an `.affine` file, then review the source and file name. |
| `requestImport(options)`     | `workspaces.import`, `workspaces.create` | Select a supported `.affine` or `.db` database and confirm creation of a new local workspace.                                 |
| `requestRecovery(options)`   | `workspaces.import`, `workspaces.create` | Choose an archived desktop workspace by name, ID, date and size, then confirm a local copy.                                   |

## Save a local workspace

A full backup can contain private notes, attached files, trash and
extension records. Anyone with the file may be able to read it. The user
should keep it in a trusted location. Save pending changes first.

Desktop backups include data stored inside native documents. Save a separate
[record archive](./record-archives.md) for private structured records and their
attached files, which live outside the native workspace database.

```ts
import type {
  DesktopBackupStage,
  PluginContext,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export async function saveBackup(
  ctx: PluginContext,
  workspace: WorkspaceInfo,
  signal: AbortSignal,
  onProgress: (stage: DesktopBackupStage) => void,
) {
  if (
    !ctx.env.supports("desktop-backups") ||
    ctx.env.platform !== "desktop" ||
    workspace.kind !== "local" ||
    !ctx.permissions.has("workspaces.export") ||
    !ctx.permissions.has("notes.read")
  )
    return;
  return ctx.backups.requestExport(workspace, { signal, onProgress });
}
```

Whole-workspace export is limited to the active local workspace. A cloud
cache can be incomplete or include material the current account cannot
copy. For a cloud page use [native page transfer](native-transfer.md),
which checks read and copy access.

## Import or recover a copy

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function restoreCopy(
  ctx: PluginContext,
  source: "file" | "archive",
  signal: AbortSignal,
) {
  if (
    !ctx.env.supports("desktop-backups") ||
    ctx.env.platform !== "desktop" ||
    !ctx.permissions.has("workspaces.import") ||
    !ctx.permissions.has("workspaces.create")
  )
    return;
  const result =
    source === "archive"
      ? await ctx.backups.requestRecovery({ signal })
      : await ctx.backups.requestImport({ signal });
  if (result.status === "cancelled") return;
  if (result.status === "skipped") return { skipped: result.skipped };
  return { workspaceId: result.newWorkspaceId };
}
```

A completed import or recovery adds a new local workspace without
opening it. The current workspace and original file or archive stay in
place. The app copies the selected database as a unit and checks its
schema and root before registering the new ID. This check does not
inspect the content of every page. To let the user open that workspace
separately, use [workspace navigation](workspace-lifecycle.md).

A `skipped` result lists the reason in `skipped`. `unsupported-file` covers
unsupported names, private app locations and unsafe save destinations,
including open SQLite journals. `invalid-workspace` means a database or
its workspace root failed validation. `missing-archive` means the archive
is no longer available. A cancelled picker or declined review returns
`cancelled`. A successful export returns `completed` without a workspace ID.

## Cancellation and retries

`onProgress` receives the stage name as the app checks access, obtains the
user's choice and writes the copy. A complete copy follows `checking`,
`selecting`, `review`, `writing`, `done`. Opening settings uses `checking`
and `done`. A skipped or cancelled request can end earlier.

A signal abort rejects the caller's request. Before dispatch the app
discards any pending choice when grants, account or active workspace
change. An OS picker can remain visible until the user dismisses it.
Once the approved copy has started the app can finish it even if the
extension stops waiting. Check the workspace list or destination before
retrying. A `busy` error means another operation, unsaved work or an open
dialog needs attention. A `stale` error requires a fresh selection and
review.
