# Storage archives

Use `ctx.env.supports("storage-archives")` to offer a backup of this extension's data for the current account and workspace. [Structured records and attached files](./record-archives.md) have a separate archive with their own permissions, schema checks and destination mapping. Keep both archives if the extension uses both stores.

The `.affine-storage` file is private. It contains values in clear text, a format version, the extension's ID and release version, a scope fingerprint, selected note IDs, collection schema versions, binary parts and their SHA-256 checksums. The checks detect accidental changes. They provide no encryption or publisher authentication. Import a file only from a trusted source.

## Choose sections

Select at least one section. Both calls require `storage`. Export also needs `storage.export` and import needs `storage.import`. The host checks membership in the open workspace. A shared workspace must be online. Export of selected notes needs `notes.read`, `notes.export` and native copy permission. Restoring to these notes needs `notes.read`, `workspace.write` and native update permission.

| Section | Contents and limits |
| --- | --- |
| `device` | Current account's device map. Restore on another device with the same account and workspace. |
| `local` | This account's workspace collections, live JSON and ArrayBuffer values and their retained history. Each collection keeps its schema version and history depth. Restored versions receive new edit tokens. Resolve pending saves and migrations first. |
| `user` | Private synced map for this account and workspace. |
| `workspace` | This extension's map shared with workspace members. Restore requires `workspace.write`. |
| `documents` | Visible extension records, shared text and live anchors on blocks in the explicitly selected notes. Supply 1 to 16 note IDs. The original notes and blocks must already exist. Text anchors also require unchanged source text. |
| `files` | Content-addressed files held by this extension at workspace scope and on blocks in the selected notes, with their original references. Restore requires `workspace.write`. |

A shared hold alone cannot establish file ownership. Export requires a local receipt for a successful `ctx.storage.blobs.put` under this account, extension and workspace, followed by verification of the bytes. A download, a fabricated hold or an arbitrary blob ID cannot supply that receipt. Historical or remote-only holds can make this section unavailable. Keep their source, re-upload the original files from a trusted copy on this device or omit the section. Files uploaded without a hold are outside the archive.

The host excludes secrets, settings, credentials kept in host secret storage, native page content, deleted values, migration rollback snapshots, unsaved journals and any unselected notes. A credential placed in an ordinary map will be copied like any other value. Keep credentials in `ctx.secrets`. The host does not interpret opaque application values or remap note IDs embedded in them.

## Save a backup

```ts
import type {
  PluginContext, StorageArchiveSelection, Workspace,
} from "@hashieh-ext/api";

export async function saveStorage(
  ctx: PluginContext, ws: Workspace, noteId: string, signal: AbortSignal,
) {
  if (!ctx.env.supports("storage-archives")) return "update-client";
  const selection: StorageArchiveSelection = {
    sections: ["device", "local", "user", "workspace", "documents", "files"],
    notes: [noteId], signal,
  };
  return ctx.storage.exportArchive(ws, selection);
}
```

The host asks the user to confirm the sections, selected note IDs, item and history counts, bytes and archive digest. The host reads the selected sections again in sequence and compares them with the approved archive. A detected difference requires a fresh review. Other clients can still edit a section after that check. The exported file holds the reviewed snapshot. A browser reports `started` after accepting the download. Check that the download finished before removing any originals. An app may report `saved` or `cancelled`. The host limits archives to 32 MiB including a 6 MiB directory, 2,048 binary parts of at most 8 MiB each, 256 collections, 512 files, 4,096 current entries per section and 20 prior local versions per key. A limit error prevents a partial export.

## Verify and restore

Start `previewImport` directly from a user gesture with the same sections and note IDs. The picker supplies the archive to the host. The extension sees aggregate counts and version information. Opening a preview never applies entries.

```ts
import type { PluginContext, Workspace } from "@hashieh-ext/api";

export async function restoreStorage(
  ctx: PluginContext, ws: Workspace, noteId: string, signal: AbortSignal,
) {
  if (!ctx.env.supports("storage-archives")) return "update-client";
  const preview = await ctx.storage.previewImport(ws, {
    sections: ["device", "local", "user", "workspace", "documents", "files"],
    notes: [noteId], signal,
  });
  if (preview === "cancelled") return preview;
  try {
    const conflicts = preview.sections.filter(item => item.conflicts > 0);
    if (conflicts.length) return conflicts;
    for (const section of preview.sections) {
      const result = await preview.restore(section.section, { signal });
      if (result === "cancelled") return result;
    }
    return "restored";
  } finally {
    preview.dispose();
  }
}
```

Each section requires a separate host confirmation. Existing equal entries stay in place. Resolve conflicting keys or mismatched collection versions in the original extension, then prepare a fresh preview. The host rechecks targets and permissions before applying. Previews expire after five minutes, a grant change, a workspace or account switch, or disposal.

The local section commits in one device transaction. Synced changes follow native per-document transactions and ordinary collaboration conflict rules. File restore republishes the reviewed bytes under their original content IDs before attaching missing holds. A disconnect or cancellation can leave earlier sections, earlier note transactions or staged file bytes in place. Keep the backup, reconnect and preview again. The host can skip matching entries and complete missing ones. Keep incompatible old clients closed while restoring. Retain the source until the destination is verified and synced.

## How restoration is tested

Browser checks use a real download and file chooser. In isolated Electron and Android QA profiles, a test-only probe captures the synthetic download at the renderer or the Android FileSaver bridge and supplies those same bytes to the input. This exercises the review, validation and restore paths without opening an OS dialog. It does not certify the physical device's storage chooser or permissions.
