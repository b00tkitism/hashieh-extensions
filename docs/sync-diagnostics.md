# Sync diagnostics

Check `ctx.env.supports("sync-diagnostics")` on SDK 1.1.0 or later. Use `ctx.sync` in the current workspace on desktop, mobile or web. On an older host, keep the built-in sync status available.

## Choose a scope

| Operation | Extension grants |
| --- | --- |
| Check workspace connectivity | `sync.read` |
| Include named notes | `sync.read` and `notes.read` |
| Request a cloud workspace refresh | `sync.read` and `sync.retry` |
| Request a retry for one note | `sync.read`, `notes.read`, `sync.retry` and `workspace.write` |

Cloud reads require a signed-in account with current workspace read and sync permissions. Note checks require current access to every requested note. A note retry also requires current update rights. Shared public pages have no access. Local workspaces can check device saves offline.

Without `docIds` a query shows connectivity only. Supply up to 32 distinct active note IDs from the current workspace to include their delivery status. Counts cover only that set. The host checks metadata without opening the notes. It returns no other IDs, content, peer details, raw errors or workspace-wide totals.

```ts
import type {
  PluginContext, SyncSnapshot, WorkspaceInfo,
} from "@hashieh-ext/api";

export function monitor(
  ctx: PluginContext,
  ws: WorkspaceInfo,
  docIds: readonly string[],
  render: (snapshot: SyncSnapshot) => void,
) {
  if (!ctx.env.supports("sync-diagnostics") ||
      !ctx.permissions.has("sync.read")) return;
  const ids = ctx.permissions.has("notes.read") ? docIds : [];
  return ctx.sync.watch(ws, { docIds: ids }, render);
}
```

Dispose the returned subscription on unmount. For a single reading, use `await ctx.sync.status(ws, { docIds })`. Both methods accept an optional `signal` in the query. The host limits each extension to eight concurrent readings and eight subscriptions. It coalesces changes over 500 ms and skips identical snapshots. A watch ends on disposal, abort, loss of a required extension grant, workspace or account changes, or extension shutdown.

## Read the result

Check `snapshot.status` first. Render a fresh snapshot only for `"ready"`. On `"offline"`, `"permission_denied"` or `"unavailable"`, clear any previously displayed note list and counts. Cloud watches can recheck on reconnect and retry after ten seconds. A direct read can reject with `permission_denied` or `unavailable`. Invalid or repeated IDs report `invalid`. Excess parallel calls report `limit`.

`connection` distinguishes the local device, an online peer, a connecting or reconnecting peer, offline and unknown states. Counts are `null` if no notes were supplied or any note is unknown. A zero is a measured count. Each note appears in request order.

| Note status | Meaning |
| --- | --- |
| `synced` | The host verified the current delivery state. In a local workspace this means saved on this device. |
| `saving`, `syncing` or `waiting` | The note contributes to `pending`. Let normal sync continue or reconnect. |
| `stalled` | The note contributes to `stalled`. Use `problem` and `retry` to offer a next step. |
| `unknown` | There is insufficient information to confirm delivery. Keep unsaved-change warnings visible. |

`lastSuccessAt` is the device time in milliseconds since epoch when the host observed successful delivery. It is `null` before a successful check. At first use the host checks already-synced notes, so the timestamp can be later than the edit. The timestamp can remain visible during a later failure. The summary gives the newest observation across the supplied notes. At most 512 note observations are retained in memory in this extension session.

## Request a retry

Show a localized button for a stalled note only if `retry` is non-null and the extension has all the required grants. Invoke it from the user's action. The host asks for confirmation on each request and checks the target and permissions again.

```ts
const signal = AbortSignal.timeout(60000);
const result = await ctx.sync.requestRetry(
  ws, { kind: "note", docId }, { signal }
);
if (result === "requested") {
  const fresh = await ctx.sync.status(ws, { docIds: [docId], signal });
  el.textContent = fresh.status === "ready" ? fresh.connection : fresh.status;
}
```

- `retry: "local"` asks native storage to try a held save again with all queued edits. Address storage or quota problems first. Load failures and ordinary saves cannot be forced.
- `retry: "note"` asks the native worker to retry the reviewed cloud refusal once after permissions return. A new refusal needs its own review, even if its reason is identical. A size error, removed note or ordinary network wait requires a different remedy. Direct users to the built-in sync controls or the workspace owner.
- `{ kind: "workspace" }` asks the authorized cloud peer to refresh its inventory. Protocol 2 uses the native workspace-state refresh. Protocol 1 checks readable clocks since the previous inventory in one timed request. It accepts up to 128 entries and signals changed items to normal sync. A missing baseline, busy peer or larger batch requires normal sync to catch up first.

Workspace refreshes request metadata only. They neither reset the local store nor discard edits. `"requested"` means the operation was submitted. Use a new snapshot or the watch to confirm delivery. `"cancelled"` leaves the retry unrequested. A recovered or changed target can return `stale` or `unavailable`. Refresh the display and let the user decide again. A request can also fail with `offline`, `permission_denied` or `timeout`. The host never queues a confirmation for replay.
