# Temporary access to shared records

A cache holds a small, approved subset for a brief interruption in connectivity. It lasts for the current app session by default. A disconnected device cannot learn about a remote revocation instantly. Keep sensitive types online-only by omitting them from the workspace offline policy.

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

## Keep an approved page across restarts

Check `ctx.env.supports("record-persistent-cache")` before using the additional methods. On an older host, keep the session-only flow above. On a newer host, `cacheSupport(ws)` reports `"persistent"`, `"session"` or `"unavailable"` for this device and workspace. It checks the device's ability to store a nonextractable Web Crypto key in IndexedDB. Workspace approval and current server support are still required.

Persistent pages require an embedded Android or desktop deployment, the same protected native sign-in and a workspace the extension can open offline. The host checks a local session fingerprint and caps the grant at the earlier of the refresh deadline and absolute session expiry. A new login cannot inherit it, even for the same account. Checking a saved page never refreshes a credential. An expired session or a device with no secure native sign-in store cannot open the copy.

The workspace extension policy must have previously been checked online and permit offline activation. A default restriction, any restriction rule, or a pinned extension version requires an online policy check. A missing or paused policy history also blocks offline activation. The host never starts a web session from saved credentials or consults a remote extension catalog to recover data. Web, mobile web, iOS and manually installed packages retain session-only behavior. `ctx.env.compatibility(["record-persistent-cache"])` checks the platform and runtime. Call `cacheSupport(ws)` to check the current deployment, workspace and protected storage.

An administrator may add `persistent: true` to an offline rule in the complete reviewed workspace policy. For example, a rule for a temperature log could be `{ type: "reading", fields: ["value", "minimum"], seconds: 300, persistent: true }`. Leaving out the flag permits session-only pages. Request the exact fields to save. A persistent query may filter, search and sort only on that selection. The server independently checks visibility, role expiry and the selected fields. Older servers cannot acknowledge a persistent request. The host asks for fresh device consent, showing the type, fields, row count, server, workspace, account, extension and expiry. Declining rejects with `permission_denied`. An unsupported device rejects explicit persistence with `unavailable`. Do not retry a refused prompt automatically.

```ts
import type { PluginContext, Workspace } from "@hashieh-ext/api";

export async function keepReadings(ctx: PluginContext, ws: Workspace) {
  if (!ctx.env.supports("record-persistent-cache")) return;
  if ((await ctx.records.cacheSupport(ws)) !== "persistent") return;
  const page = await ctx.records.cache(ws, "reading", { first: 3 }, {
    persist: { fields: ["value"] },
  });
  try {
    return { count: page.count, expires: new Date(page.expiresAt) };
  } finally {
    page.dispose();
  }
}

export async function reopenReadings(ctx: PluginContext, ws: Workspace) {
  if (!ctx.env.supports("record-persistent-cache")) return;
  const page = await ctx.records.restoreCache(ws, "reading");
  try {
    return await page.read();
  } finally {
    page.dispose();
  }
}
```

Call `restoreCache` while the device reports that it is offline. It returns the last saved page for this server, account, workspace, approved package version, digest, installation and type. Each approved save replaces that selection. A missing page reports `not_found`. An expired grant, clock rollback or attempt to reopen while online can report `stale`. Call `forgetCache(ws, "reading")` to remove it explicitly. Disposing a handle leaves the approved saved copy available.

The host stores at most four encrypted pages of up to 544 KiB each across the origin. Each has a separate nonextractable key and authenticated local authorization marker. These pages stay separate from extension collections, drafts and exports. The device must be trusted. Same-origin code and someone controlling the device have the host's privileges. Browser storage may be evicted. While the app is running the host clears the copy on expiry, reconnect, known revocation, sign-out or removal. After a shutdown it rejects expired grants and sweeps old pages at startup. The host never extends the original expiry when reopening a page. An online startup or reconnect requires a newly authorized query before reading shared rows again.

## Lifetime and recovery

Hold at most four handles per activation. Session-only pages stay encrypted in memory with separate, nonextractable keys. The host measures the lease from before dispatch using both the wall clock and a monotonic timer. Suspending the device or delaying a response cannot extend authorization. A known permission or membership change, reconnect, account or workspace switch, logout, disabling the extension, caller cancellation or expiration closes the handle. Call `page.dispose()` as soon as the page is no longer needed. Each `read()` returns a fresh copy. The host cannot retract copies already handed to trusted extension code. Remove displayed rows on invalidation and avoid copying them into persistent storage.

Editing is a separate choice. Request `records.write` and `records.drafts` for the second function. Queue only the proposed patch, preserving the original row version. After reconnect, use [draft recovery](./structured-records.md#drafts-for-shared-workspaces) to submit with fresh authorization and review. A stale version leaves the draft in conflict and preserves the shared record. Recover the proposed fields while still authorized, load the latest shared record, then offer a separate merge or discard decision. Cached contents are never replayed automatically.
