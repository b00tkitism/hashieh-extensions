# Reviewing a group of record changes

Use `ctx.records.previewBulk` after preparing the types described in [Structured records](./structured-records.md). Check `ctx.env.supports("record-bulk")` and declare `records.read` and `records.write`. A shared workspace also needs an enrolled build and an online server that supports checks for the exact proposed fields. Local records can be reviewed and changed offline.

The preview handles 1–32 distinct type and UUID pairs in one workspace. Supply a new ID for a creation and an opaque current version for each update. Omitted fields survive. Use `null` to clear an optional field. The combined serialized input and prior values for the touched fields must fit in 64 KiB. Divide a larger job into pages and review each page separately.

```ts
import type {
  PluginContext, RecordBulkChange, RecordBulkProgress, RecordData, Workspace,
} from "@hashieh-ext/api";

export async function reviewSize(
  ctx: PluginContext,
  ws: Workspace,
  rows: RecordData[],
  signal: AbortSignal,
  onProgress: (progress: RecordBulkProgress) => void,
) {
  if (!ctx.env.supports("record-bulk")) return "update-client";
  const changes: RecordBulkChange[] = rows.map(({ type, id, version }) => ({
    action: "update", type, id, version, values: { size: 2 },
  }));
  const preview = await ctx.records.previewBulk(ws, changes, {
    signal, onProgress,
  });
  try {
    if (preview.items.some(row => row.status !== "ready")) {
      return preview.items;
    }
    return await preview.apply({ signal, onProgress });
  } finally {
    preview.dispose();
  }
}
```

This example requires every row to be ready before requesting review. A caller can also show the per-row issues and explicitly proceed with eligible entries. The host checks the original immutable inputs again. Changing the returned list cannot change what the host will save.

## What users review

The dialog identifies the extension, workspace, account where available, type, record ID and action. It shows the exact changed fields with current and proposed values. `null` in a comparison means no value. Use the localized buttons by keyboard or touch to accept or cancel. An unconfirmed proposal expires after two minutes. Dismissing it changes nothing. Once requested, `apply` cannot be called again, even if the user declined.

A preview is read-only. Check each `item.status` before applying.

| Status | Meaning |
| --- | --- |
| `ready` | Passed local validation and the latest access and revision checks. Uniqueness and storage limits are decided on save. |
| `unchanged` | The supplied update already matches. |
| `invalid` | Inspect the permitted field names and codes in `issues`. |
| `not_found`, `stale`, `conflict` | The original is missing, its revision changed, or a proposed new ID already exists. Read again and reconcile. |
| `denied` | The server denied the comparison. No values are returned or reviewed. |

Only rows that were ready in both previews can be reviewed. The host checks each again after approval and immediately before saving. An update is conditional on its original revision. The server independently checks current access to the record and fields, including fields that were cleared. A changed projection cannot inherit a prior approval. An older server that cannot validate the required fields must be upgraded before use.

## Progress, cancellation and recovery

The call reports `stage`, `completed` and `total` through `onProgress`. The `preview` and `review` stages count all requested rows. The `apply` and `undo` stages count the rows that reached review. A caller can abort before a write is sent. Once dispatched, the host waits for that write’s acknowledgement before stopping. An abort before a preview is available may reject the call with an abort error.

Best-effort changes commit independently. Earlier successes remain after a later failure. Read `outcome.items` by index and stable ID. A `finished` group has only saved or unchanged entries. Check every item after `partial` or `cancelled`. A `saved` row was acknowledged. A `failed` row can have a stable `code` such as `permission_denied`. An `uncertain` row lost its acknowledgement. Later eligible rows remain `cancelled`. Read the original IDs again before retrying. Never allocate replacement IDs to retry an uncertain create. Revocation, workspace closure or a changed account can end the operation with an error. Reconcile any earlier progress when access is restored. The host never queues a server change or stores a private draft in the shared workspace map.

When `outcome.undo` is present, offer it as a new user action. Call `await outcome.undo({ signal, onProgress })` once to request a separate comparison. Successfully updated rows are restored in reverse commit order, conditional on their new revisions. Only fields touched by the original write can be restored. Other people’s later changes, newly created rows and issued sequence numbers remain. A conflict or expired right can prevent individual repairs. Release the handle with `outcome.dispose()` when the action is no longer offered.

Preview and undo handles are private to the current session. A handle expires after five minutes, or sooner on disconnect, access loss, membership changes or expiry of a governing role. Keep at most eight active groups. Dispose unused handles. Uninstall, reload or workspace changes discard pending handles. The host makes no migration and leaves stored records and schema versions intact. For an older client, keep the draft and use a supported client to review it.

The public test kit exercises preview and grant revocation in `test/integration/kit-scenarios.mjs`. The real client test uses a prepared sample type, bilingual data, cancellation, a partial result and approved undo. The host and server tests also cover competing edits, authority expiry, denied fields, lost acknowledgements and recovery.
