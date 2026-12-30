# Workspace fields

Use `record-custom-fields` when two connected workspaces need different optional fields on the same installed release. Declare the fixed part during synchronous `configure()`. Keep a shared field key stable, even if its label or position changes. Package definitions cannot supply `custom` metadata.

```ts
import type { ConfigureHost, PluginContext, Workspace } from "@hashieh-ext/api";

export function configure(host: ConfigureHost) {
  host.registerRecordType?.({
    type: "observation",
    version: 1,
    customizable: true,
    fields: [{ key: "title", kind: "text", required: true }],
  });
}

// After initial enrollment and prepare(), the administrator adds a field.
export async function addUnits(ctx: PluginContext, ws: Workspace) {
  if (!ctx.env.supports("record-custom-fields")) return "update-client";
  const current = await ctx.records.policy(ws);
  if (!current) return "enroll-first";
  const { version, fields } = await ctx.records.loadFields(ws, "observation");
  if (fields.some(f => f.key === "units")) return "already-exists";
  // If a rollback has occurred, supply a fresh unused version instead.
  const approval = await ctx.records.authorize(ws, {
    expected: current.policyVersion,
    policy: current.policy,
    customFields: [{
      type: "observation",
      version: version + 1,
      fields: [...fields, { key: "units", kind: "number", custom: { label: "Units" } }],
    }],
  });
  if (approval === "cancelled") return approval;
  const preview = await ctx.records.previewMigration(ws, "observation", {
    fromVersion: version,
  });
  try {
    return await preview.apply();
  } finally {
    preview.dispose();
  }
}
```

## Reads and review

- Read with `records.read`. Call `await ctx.records.loadFields(ws, type)` on opening the connected workspace and again after reauthorization. This selects the approved definition for calls such as validation, query, export and update in this activation. The result contains only the optional workspace fields. No registration changes. No local or disconnected schema edits.
- The server checks the approved release, native role and record policy. It requires visibility of every custom field before returning any of the definition. Restricting even one custom label can therefore prevent a reader loading this type. Keep private fields in the fixed registration if a partial view is needed. Reading a field definition never grants access to a referenced row.
- Adding or changing fields requires `records.authorize`, `records.read` and `records.manage`, an administrator and a native policy review. Supply a complete ordered list for each changed type. Omitted types keep their approved additions on a compatible build. Reload on `stale`. Avoid replaying an obsolete policy over another administrator's edit.
- After approval, an existing table needs a second [schema migration review](./record-migrations.md), including `records.write` and all required native and field permissions. Call `prepare` for a new table. Old writers get `version` or `permission_denied`. If migration stops, reload the approved fields and preview again with the original stored version. A policy approval alone does not publish the data schema.

## Boundaries

Up to 32 fields total per type. The fixed fields come first. Workspace additions can use the existing scalar, fixed choice and same-extension reference kinds. They must be optional, nonunique, without attachments or runtime choice sets. Use [scoped choices](./record-scopes.md) for per-scope choices. Labels use 1–96 UTF-16 code units after trimming. The stable key, type, access and reference target of an existing custom field cannot change. Retire a field by keeping its key and setting `custom.retired: true`. Historical values remain readable. Changing or clearing them returns a `retired` issue.

When opting an existing fixed type into customization, increase its registered version and complete that migration first. Choose a new schema version for each edit, including relabeling, reordering and retirement. After a rollback, skip any previously published version unless reinstating its exact definition. Reusing an old number with different fields fails with `version` before approval. Exact rollback uses the existing ledger and is refused if later edits would be lost. Back up the database before a migration. Keep the registered fields unchanged across routine package updates. When modifying the registered part, provide an explicit compatible target with all existing workspace fields and a fresh version. A deployment cannot silently reinterpret stored data.

See [structured records](./structured-records.md) for grants and [the two-workspace example](../test/integration/record-custom-fields.mjs) for an independent reader and stale approval.
