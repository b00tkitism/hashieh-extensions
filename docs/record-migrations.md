# Record schema migration

Use `ctx.env.supports("record-migrations")` and declare `records.read`, `records.write` and `records.manage`. A shared workspace needs an online native administrator authorized to administer, view and change the type and all its fields and rows. The user must first approve the new release, digest, definitions and policy through [record access](./structured-records.md). Local migration requires management and write access to the open local workspace.

## Declare the target

Register the new definition during synchronous `configure()`. In this example version 1 used `subject` for the same required unique text field. Version 2 renames it to `title` and adds the optional `estimate` field.

```ts
import type { ConfigureHost } from "@hashieh-ext/api";

export function configure(host: ConfigureHost) {
  host.registerRecordType?.({
    type: "task",
    version: 2,
    fields: [
      { key: "title", kind: "text", required: true, unique: true },
      { key: "estimate", kind: "number" },
    ],
  });
}
```

An empty workspace uses `ctx.records.prepare`. If a type already exists with a different schema, ordinary reads and writes fail with `version`. Keep the existing data and offer an explicit migration. A version number cannot be reused for a different definition, including after rollback.

Supported changes are version increases, field order changes, one-to-one renames to previously unused identifiers and independent optional additions. Keep existing field kinds, uniqueness, required flags, choices, reference types, validation rules, sequence settings and access levels. Rename field references in the same schema's checks and hierarchy together with the fields. Nested structures cannot be retrofitted onto an unchecked reference graph. Incompatible conversions fail before publication. No migration callback or arbitrary extension code runs on the server.

## Review and apply

```ts
import type {
  PluginContext, RecordMigrationProgress, Workspace,
} from "@hashieh-ext/api";

export async function upgradeTasks(
  ctx: PluginContext,
  ws: Workspace,
  signal: AbortSignal,
  report: (progress: RecordMigrationProgress) => void,
) {
  if (!ctx.env.supports("record-migrations")) return "update-client";
  const preview = await ctx.records.previewMigration(ws, "task", {
    fromVersion: 1,
    renames: [{ from: "subject", to: "title" }],
    signal,
  });
  try {
    report({ completed: preview.completed, total: preview.total });
    return await preview.apply({ signal, onProgress: report });
  } finally {
    preview.dispose();
  }
}
```

The preview is read-only. The host review shows the workspace, extension, direction, versions, renamed and optional fields, and validated row count. The user can approve or cancel by keyboard or touch. Application consumes the preview once. Neither an input change in extension code nor another approval can alter that decision.

Validation stores a private cursor after each page of up to 50 records. Shared types with more than 50,000 records validate up to 500 records per page. The host gives these larger migrations a 15-minute window. Each validation step and ordinary publication has a two-minute deadline. Only the final publication of a shared type with more than 50,000 fully validated records gets up to five minutes. This applies when resuming at the publication boundary too. Earlier permission expiry still wins. `completed === total` means validation finished. Only a `"complete"` result confirms publication. The final transaction applies all rows, unique keys, typed references, attachment links and saved view field names together. Record identifiers, sequences and file bytes stay in place. Row and saved view edit tokens change. Refresh open lists and pending edits. Old event payloads retain their original schema version. The migration ledger records the actor, versions, field mapping and source and publication revisions separately.

A shared request uses a fresh authenticated lease and a single-use review token for each page on the same connection. The host checks cancellation before the next page. The service rechecks the enrollment, native generation, permissions, source schema, record revisions and committed cursor under locks. [Shared storage](./record-quotas.md) defaults to 10,000 live rows and 64 MiB per type. Operators can allow up to 500,000 rows and 4 GiB. Rehearse on a copy before upgrading a large type. Publication rewrites the table entries under a transaction lock. Allow space for both versions, indexes, temporary files and transaction logs. Compression can make two types with the same quota usage very different to migrate. Statements during publication have up to 100 seconds for ordinary types or 280 seconds above 50,000 rows. A shorter database timeout still applies. If publication fails, preview again to resume the validated work after checking the cause. Each type still allows 32 fields and 2,048 completed transitions. Saved views are processed in bounded batches.

In a shared workspace, successful publication retains the immediately preceding schema’s synchronization positions for a possible rollback. Older positions and links expire. Rolling back restores the previous positions and removes those for the newer version. Include both checkpoint tables in the backup before approving a migration.

A rename or rollback cannot remove a choice field used as the target of another type’s `related` rule. Both stores check all prepared schemas, including types omitted by the new release. Keep that key and its compatible choices in place. A self-reference in the migrating type may follow its own renamed key.

## Resume or recover

If interrupted, reconnect and call `previewMigration` again with the same target and field mapping. Reconfirm in the host. A matching job resumes at its committed count, even after a client restart. Changing the source, actor, policy, release or privileges can invalidate that cursor. Old clients retain their data. Disabling or uninstalling an extension leaves shared records in the workspace. Do not select permanent data removal during recovery.

If the final acknowledgement was lost, check whether `prepare` with the target definition succeeds before requesting another upgrade. A disconnected caller can miss an already committed publication. When the current client cannot understand the active schema, switch to a compatible release or use the following exact rollback.

## Roll back an unchanged upgrade

First restore the release that declares the original definition and approve its enrollment. Invert every rename. The following example runs under the version 1 release.

```ts
import type { PluginContext, Workspace } from "@hashieh-ext/api";

export async function rollBackTasks(
  ctx: PluginContext, ws: Workspace, signal: AbortSignal,
) {
  if (!ctx.env.supports("record-migrations")) return "update-client";
  const preview = await ctx.records.previewMigration(ws, "task", {
    fromVersion: 2,
    direction: "rollback",
    renames: [{ from: "title", to: "subject" }],
    signal,
  });
  try {
    return await preview.apply({ signal });
  } finally {
    preview.dispose();
  }
}
```

Rollback requires the exact previous upgrade, unchanged record revisions, an inverse field mapping and compatible views. The host refuses rollback if later edits, new data or an incompatible view would be lost. Reopen the current release, export a verified backup and plan a compatible forward upgrade instead.

Back up the migration ledger `extension_record_migrations` alongside the record, permission, view, attachment, reference and history tables. On service recovery, stop incompatible writers, restore one consistent database snapshot, verify the live type definitions against their approved release and check data integrity before restarting workers. Keep the schema migration tables available while any compatible client may resume.
