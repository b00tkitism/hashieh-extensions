# Runtime diagnostics

In a deployment, use `ctx.diagnostics.runtime()` as shown below. [Review access](publishing.md#review-access) covers personal permissions and activity. The **Performance** panel belongs to [development builds](publishing.md#development-builds). There, open **Settings → Plugins**, expand the extension and choose **Performance → Check runtime status**. The report includes this extension’s task queue, scheduled retries, failed event deliveries, estimated storage use and services missing on the current client. The host offers recovery steps without running them. Closing Performance cancels a pending check.

## Read the same report from an extension

On SDK 1.1.0, check `ctx.env.supports("runtime-diagnostics")` first. The method reads the active workspace. It takes an optional abort signal and never requests grants. Unavailable measurements stay separate from measured zeroes.

```ts
import type { PluginContext, RuntimeReport } from "@hashieh-ext/api";

export async function inspectRuntime(
  ctx: PluginContext,
  signal: AbortSignal,
  render: (report: RuntimeReport | null) => void,
) {
  render(null);
  if (!ctx.env.supports("runtime-diagnostics")) return;
  const report = await ctx.diagnostics.runtime({ signal });
  if (!signal.aborted && !ctx.signal.aborted) render(report);
}
```

Ask for a fresh report after the user retries an operation. Clear earlier results on workspace changes, loss of a grant or cancellation. A second check while one is running rejects with `busy`. A changed workspace or permission during a check can reject with `closed`. Plugin shutdown stops an outstanding read.

## Interpret the measurements

| Field | Scope and meaning |
| --- | --- |
| `device` | Network hint from this app or browser. An online device can still have a disconnected workspace. |
| `workspace` | Current connection from [sync diagnostics](sync-diagnostics.md), including `local` for local workspaces. Requires `sync.read` and the workspace’s own read and sync permissions. No note sample, titles, IDs or peer totals are requested. |
| `queued`, `running`, `stalled` | This extension’s tasks in this window. A stalled task received a cancellation but has yet to exit, possibly from a previous activation. Task names and arguments stay out of this report. |
| `scheduledRetries` | Scheduled retries that actually started in this activation and workspace session. An ordinary periodic run does not count. |
| `retriesWaiting` | Schedules in this window waiting for their retry delay or a connection. A different window can own a schedule. |
| `droppedEvents` | Deliveries where a monitored event callback threw or returned a rejected promise. Abort errors are excluded. The host counts each failed callback separately. A failure says nothing about side effects that callback already performed. This counter does not measure transport packet loss. |
| `deviceStorage` | This extension’s `storage.device` entries for the current account. Requires `storage`. |
| `localCollections` | This extension’s IndexedDB collections for the current account and workspace, including retained history and metadata. Requires `storage`. |
| `unsupported` | Missing client services among `desktop-backups`, `system-shortcuts`, `native-actions`, `mobile-actions` and `local-collections`. Test the specific operation and its permissions before using it. |

Storage estimates count UTF-8 bytes of keys and scalar values, plus binary payload lengths. Database overhead, browser quota, shared notes, blobs and other extensions’ storage are outside the estimate. A read stops at 4 MiB, 20,000 values or 64 nested levels per store. The local scan visits up to 256 rows in two seconds. Clients without IndexedDB database listing report this estimate as unavailable. A `partial` result is a lower bound. On `denied` or `unavailable`, `bytes` is `null`. Public shared pages cannot query workspace connectivity or private storage here.

## Choose a recovery step

The report’s `recovery` array contains stable codes. Translate them for your audience.

| Code | Suggested action |
| --- | --- |
| `refresh`, `reconnect` | Open the workspace, restore connectivity and run the check again. For a stalled note, use the separately authorized sync retry flow. |
| `permissions` | Review the extension’s grants and current workspace rights. Keep restricted fields hidden. |
| `tasks` | Let queued work finish. If a task stays stalled, save current work before restarting the extension. |
| `event-help` | Reload the affected view from its source and inspect listener errors. Avoid blindly replaying side effects. |
| `storage-help` | Inspect local data and device space. A partial estimate alone does not mean the disk is full. |
| `desktop`, `mobile`, `native` | Use a client offering the missing integration. Desktop provides backup and system shortcuts. Mobile menus require a mobile client. Native actions depend on the desktop or Android app. |

For named task timings and subscription counts, use the existing synchronous `ctx.diagnostics.snapshot()`. Runtime checks do not install a recurring timer or change any schedule.
