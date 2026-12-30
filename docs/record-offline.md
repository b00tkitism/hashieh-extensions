# Temporary access to shared records

A cache holds a small, approved subset for a brief interruption in connectivity. It lasts only in the current app session. A disconnected device cannot learn about a remote revocation instantly. Keep sensitive types online-only whenever immediate revocation matters.

## Enable a subset

Check `ctx.env.supports("record-offline")` and request `records.read` and `records.offline`. Creating a cache requires an online shared workspace, Web Crypto, a live access subscription and a prepared type. A local workspace reports `unavailable`. An offline acquisition reports `offline`. Both an approved workspace policy and current read permission are required. No offline policy is enabled by default.

An administrator with `records.authorize` can include `offline: [{ type: "sample", fields: ["title"], seconds: 120 }]` in the complete policy reviewed by `ctx.records.authorize`. Preserve the existing roles, restrictions, scopes, quotas and other offline rules when updating it. Choose one to 32 scalar fields and one to 900 seconds per opted-in type. Scope keys, attachments, references and multi-select values cannot be selected. A role expiry can shorten the lease.

```ts
import type { PluginContext, RecordCache, Workspace } from "@hashieh-ext/api";

export async function preparePage(ctx: PluginContext, ws: Workspace, title: string) {
  if (!ctx.env.supports("record-offline")) return;
  const page = await ctx.records.cache(ws, "sample", {
    first: 10,
    filters: [{ field: "title", op: "eq", value: title }],
  });
  return { page, count: page.count, expires: new Date(page.expiresAt) };
}

export async function suggest(
  ctx: PluginContext, ws: Workspace, page: RecordCache, title: string,
) {
  const [row] = await page.read();
  if (!row) return;
  return ctx.records.drafts.queue(ws, {
    action: "update", type: row.type, id: row.id, version: row.version,
    values: { title },
  });
}
```

`cache` selects a single page of at most 50 rows, subject to the [page allocation](./record-quotas.md) and 512 KiB response bound. Sort, search and filter keys must be in the approved subset. Relationship paths, cursors, snapshots, measures and grouping are unavailable here. The server intersects the approved fields with current row and field visibility. Each returned row has an ID, type, schema version, opaque edit version and visible values. It omits creator details, timestamps, counters, links and files.

## Lifetime and recovery

Hold at most four handles per activation. The host keeps encrypted pages in memory with separate, nonextractable keys. It measures the lease from before dispatch using both the wall clock and a monotonic timer. Suspending the device or delaying a response cannot extend authorization. A known permission or membership change, reconnect, account or workspace switch, logout, disabling the extension, caller cancellation or expiration closes the handle. Call `page.dispose()` as soon as the page is no longer needed. Each `read()` returns a fresh copy. The host cannot retract copies already handed to trusted extension code. Remove displayed rows on invalidation and avoid copying them into persistent storage.

Editing is a separate choice. Request `records.write` and `records.drafts` for the second function. Queue only the proposed patch, preserving the original row version. After reconnect, use [draft recovery](./structured-records.md#drafts-for-shared-workspaces) to submit with fresh authorization and review. A stale version leaves the draft in conflict and preserves the shared record. Recover the proposed fields while still authorized, load the latest shared record, then offer a separate merge or discard decision. Cached contents are never replayed automatically.
