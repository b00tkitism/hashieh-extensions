# Record archives and attachments

Use `ctx.env.supports("record-archives")` before offering these commands. Register and prepare the [record types](./structured-records.md) in both workspaces. A local workspace can use the device database offline. Shared workspaces need an online service with the record file and query handlers, a current enrollment and permission for the active account. An unsupported client should keep the source data intact and offer an upgrade.

| Operation | Extension grants |
| --- | --- |
| Read an attached file | `records.read`, `records.files.read` |
| Stage, attach, replace or detach a file | `records.read`, `records.write`, `records.files.write` |
| Export | `records.read`, `records.export` and `records.files.read` for types declaring attachments |
| Verify and import | `records.read`, `records.write` and `records.files.write` for types declaring attachments. Merging and checking an already attached file also needs `records.files.read`. |

A package can declare both local and [scoped server types](./record-scopes.md). A local archive includes every locally prepared type. It omits server-only schemas and refuses to export if a local type depends on one, or if an older stored type would be left out. A connected import rechecks active rules and approval requirements at each write. Record counters are allocated for new rows by the server. A scoped import requires a matching scope field, including any explicit rename, and the same containment semantics. The destination must authorize the exact proposed creation. A denied read never establishes that an ID is free. The destination policy controls visibility, required fields, transitions and decisions, including after a change of workspace.

## Keep files with their records

Declare `{key:"asset", kind:"attachment"}` on a record type. Choose a record UUID before staging the file, including for a new record. The example uses an existing row and conditional update.

```ts
import type { PluginContext, RecordData, Workspace } from "@hashieh-ext/api";

export async function attach(
  ctx: PluginContext, ws: Workspace, row: RecordData, file: Blob,
  signal: AbortSignal,
) {
  if (!ctx.env.supports("record-archives")) return "update-client";
  const { type, id } = row;
  const target = { type, id, field: "asset" };
  const asset = await ctx.records.stageAttachment(ws, target, file, { signal });
  const result = await ctx.records.update(ws, row, { asset }, { signal });
  if (result.status !== "ok") return result;
  return ctx.records.readAttachment(ws, { ...target, file: asset }, { signal });
}
```

A staged UUID binds to the extension, workspace, type, record, field and actor. The shared service also checks the enrollment, policy and current native permission generation. A different actor cannot publish another person's staged file. The record and file link commit together. Until then, nobody can download the staged bytes. Downloads check that the record still holds the exact UUID in that field and the caller can still see both. Files live in private record storage. Attaching a note blob ID, a path or a URL is unsupported.

Choose a nonempty file. The local limit is 2 MiB. Shared workspaces default to 2 MiB and can allow up to 8 MiB per file. Check `ctx.env.supports("record-file-limits")` and use `(await ctx.records.quotas(ws, type)).limits.fileSize` before uploading. The service checks that size alongside `files` and `fileBytes` under the type lock. A concurrent upload can still consume the final slot. A lower allowance preserves authorized reads and exports of previously published files.

Staging reserves a file slot and its full byte count immediately. Lowering the aggregate allocation blocks new uploads above the limit. An existing stage that still has authorization can finish publishing because the reservation already counts toward usage. Publication rechecks the individual file limit and original expiry.

Supply a MIME type without parameters, such as `image/png`, or omit it to use `application/octet-stream`. Treat untrusted file contents as data. Each type can hold up to 512 files and 64 MiB in total, including live and staged bytes. Publish within 15 minutes. Replaced or detached files reenter staging for 15 minutes so the same actor can request a [reviewed undo](./record-bulk.md). Expired stages cannot be published. The retention worker removes them in batches of 64. Another upload for the type clears any remaining expired stages before checking usage. Disabling an extension preserves its published records and files.

## Save a complete archive

```ts
import type { PluginContext, Workspace } from "@hashieh-ext/api";

export async function saveRecords(
  ctx: PluginContext, ws: Workspace, signal: AbortSignal,
) {
  if (!ctx.env.supports("record-archives")) return "update-client";
  return ctx.records.exportArchive(ws, { signal });
}
```

The host reads all prepared, registered types for this extension in the active workspace. A shared export needs permission for the complete selection, including each field, reference and file. A missing field grant, unreadable file, omitted stored type or changing snapshot stops the operation. The host checks the same snapshots again after approval. The review identifies the extension, account where available, workspace, type names, record and file counts and total bytes. It supports keyboard and touch. Cancelling leaves the file unsaved. On success a native saver can report `saved`. A browser reports `started` after handing the download to the browser. Confirm that the download finished before removing any originals.

The `.affine-records` file contains the format version, extension ID and version, export time, type definitions and schema versions, stable record IDs, field values, reference IDs and attached bytes. Where available, source timestamps and sequence numbers are preserved in the archive for inspection. The destination assigns its own timestamps, actor, sequences, file handles and edit revisions. The export excludes uncommitted uploads, grant policies, credentials, note contents, workspace blobs, device settings and unrelated storage collections. Treat the archive as private. Its SHA-256 checks detect corruption. They do not authenticate the publisher or encrypt the contents.

The host bounds each archive to 20,000 rows, 1,024 attachments, 4,096 payload chunks and 128 MiB overall. A larger selection fails with `limit` and no file is offered. Use a complete database backup for larger shared collections. An older host can reject archives containing files over its own limit. Keep the originals. Export warnings include `transition` for protected relationship conditions and workflow states that cannot be used when creating a record, and `references` when the data includes record links. A fresh destination may require administrator-assisted restoration for protected states.

## Check and import a user-selected file

Call `previewImport` directly from a button or command gesture. It opens the host picker. The example forwards each dry page to your interface for review before requesting the host's decisions.

```ts
import type {
  PluginContext, RecordImportPage, Workspace,
} from "@hashieh-ext/api";

export async function restoreRecords(
  ctx: PluginContext,
  ws: Workspace,
  signal: AbortSignal,
  approvePage: (page: RecordImportPage) => Promise<boolean>,
) {
  if (!ctx.env.supports("record-archives")) return "update-client";
  const preview = await ctx.records.previewImport(ws, {
    duplicates: "skip", signal,
  });
  if (preview === "cancelled") return preview;
  try {
    let offset = 0;
    for (;;) {
      const page = await preview.page({ offset, first: 8, signal });
      try {
        if (page.items.some(item =>
          item.status !== "ready" && item.status !== "unchanged"
        )) return page.items;
        if (!(await approvePage(page))) return "cancelled";
        const result = await page.apply({ signal });
        try {
          if (result.status !== "finished") return result.items;
        } finally {
          result.dispose();
        }
        if (page.next === undefined) break;
        offset = page.next;
      } finally {
        page.dispose();
      }
    }
    if (preview.summary.relationships) {
      if (!ctx.env.supports("record-relationships")) return "update-client";
      let cursor = 0;
      for (;;) {
        const batch = await preview.restoreRelationships({ offset: cursor, signal });
        if (batch.status === "cancelled") return "cancelled";
        if (batch.next === undefined) break;
        cursor = batch.next;
      }
    }
    return "finished";
  } finally {
    preview.dispose();
  }
}
```

The dry run verifies the container and each chunk, the extension ID, compatible destination types, value constraints, distinct IDs, links and attachment ownership. It checks type readiness without creating a schema. Use `fields: [{ type: "entry", from: "headline", to: "title" }]` to map a renamed field. Unmapped fields keep their keys. Mappings must be one-to-one, preserve field kind and reference target type, and retain read restrictions. A newer source schema requires a compatible destination. Imported files are bound to their mapped fields.

Choose a duplicate policy before opening the picker. The default `reject` reports a conflict on encountering an existing record ID. `skip` lists those IDs under `page.skipped`. `merge` conditionally updates only supplied values against the current destination revision. A different record holding the same unique value can still cause a conflict at commit. A page reports its proposed changes through `items`. File bytes and record contents remain in the host until approval. Loading a new page closes the prior one. Use the returned `next` offset, as an attachment or dependency can shorten a page. Request 1–16 records at a time and lower `first` if the combined comparison exceeds the [bulk review limit](./record-bulk.md).

The host orders targets before their dependents and uses separate pages when necessary. Optional links in cycles can require later `references` pages. Check `preview.referenceUpdates` and follow `next` until it is absent. Those updates have separate approvals. Skipped existing records remain untouched. Unresolvable required cycles, impossible planned relationship conditions and attempts to create a record directly in a protected workflow state stop before any writes. Ordinary writes always obey current transition rules.

A page with new files first asks for approval to stage them. The file decision shows the exact destination, MIME type, size and digest of each file. A second review shows the proposed record changes. Declining the second decision leaves the unpublished files to expire. Pages and records commit independently. Inspect every outcome, especially after cancellation or disconnection. Read affected IDs again before retrying and keep the original archive. An acknowledged earlier save can survive a later error.

Allow one active archive operation per extension. The import preview expires after five minutes, or sooner if access or workspace state changes. Use `signal` to cancel and dispose abandoned previews and outcomes. `onProgress` reports completed and total rows by type for export, and completed and total verified chunks on import.

## Server backup, upgrade and rollback

Apply `20261229135500_extension_files` after the [record store, authority and query migrations](./structured-records.md), before enabling the file handler. Keep authorization, record and file handlers on compatible versions. For records with links, include the reference migration too.

For operational recovery, take a consistent database backup containing `extension_record_files` together with record types, records, unique keys, references, workspace policies, enrollments, access audit, permission generations and any installed history, change receipts and outbox tables. Preserve staging metadata and expiry times. Test restoration in isolation, including an attached file, a detached file and a denied field. A user export preserves approved content and cannot replace this administrative backup.

Before rolling back, stop incompatible handlers and writers. Retain the tables and staged metadata. Keep affected record types unavailable until the service can enforce current authorization, reference and attachment checks. Never redirect private files into workspace or document blob storage.

The host suite includes native save adapters and chooser simulation. Browser checks cover download, selection, dry run and restored content. Unattended desktop and phone app checks cover a real staged file and cancellation before the operating system saver opens.
## Other extension data and test coverage

Use [storage archives](./storage-archives.md) separately for device values, local collections, synced maps, selected note records, anchors and workspace files. The browser test downloads and reopens a synthetic record archive. Isolated Electron and Android verification uses the same test-only file-boundary probe described for storage archives. It exercises record and file restoration without opening an OS dialog.

## Typed relationships

An export includes the authorized [typed relationships](./record-relationships.md) of all registered types. For a type with native note or block endpoints, export also requires `notes.read` and `notes.export`. The host checks read and copy rights on linked pages and validates referenced blocks. A missing endpoint or incompatible schema stops export. Resolve broken links before trying again. Only IDs are included for native endpoints. The notes themselves stay in their workspace.

`summary.relationships` is present when the archive contains links. The reviewed row pages do not create these links. Call `restoreRelationships` after restoring the rows. It handles up to 16 links from one owner type at a time, independently of the row offset. Follow its `next` cursor until absent. Each batch requires separate link approval and new edge IDs. The default duplicate policy requires the related records to have been created by this import session. Explicit `"skip"` or `"merge"` also allows links to matching existing records. Existing links remain protected by uniqueness checks. Cancellation or a later failed batch leaves previously approved pages intact.

Record-only links can move between workspaces when imported record IDs are preserved. Archives carrying native note or block IDs must match the original workspace and server. Every link still needs current authorization and user review.
