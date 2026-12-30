# Record subscriptions and outgoing events

SDK 1.1 exposes `ctx.records.delivery`. Check `record-delivery` first and check `record-notifications` for the inbox. This API requires a connected workspace, an administrator-approved package, a prepared record type and current account permissions. If a feature is missing, offer an update. A local workspace or a server without the operation returns `unavailable`. Keep a draft of the user's choices and ask them to review again online. No unapproved setting is queued locally.

For a live callback while an extension is running, see [record history and subscriptions](record-history.md). For personal inbox behavior and platform support, see [record notifications](record-notifications.md). [Record jobs](record-jobs.md) can create a separate, scheduled delivery.

## Follow one record

Declare `records.read` and `records.notify`. The subscriber is always the authenticated account. It must still be able to view the record at delivery and when opening it. The acting account needs authority to notify. You cannot supply a recipient list, a message body or a URL. An update to fields hidden from the subscriber does not trigger a new alert.

```ts
async function watchRecord(type: string, record: string) {
  if (!ctx.env.supports("record-delivery") ||
      !ctx.env.supports("record-notifications")) return "update-client";
  const { delivery } = ctx.records;
  const [before] = await delivery.list(ws, type, "follow");
  return delivery.change(ws, {
    type,
    change: {
      action: "follow",
      id: before?.id ?? ctx.records.allocateId(),
      revision: before?.revision,
      record,
      channels: ["inbox", "desktop", "mobile"],
      actions: ["update", "scheduled"],
    },
  });
}
```

Omit `record` to follow permitted records of a type. Select one or more events from `create`, `update` and `scheduled`. Channels always include `inbox`. Add `desktop` or `mobile` for foreground app alerts, `email` for configured, eligible accounts or `push` for [opted-in browsers](record-notifications.md#background-web-push) or [native devices](record-notifications.md#native-background-push). The inbox displays only a generic preview. Opening a notice fetches a fresh, filtered record.

A follow applies to one account and type. Each account can keep 32 subscriptions across workspaces. Each workspace extension can have 128 subscriptions per type. Changing the selection, audience or channels requires a new review. Changes apply to future events. Muting, replacing or removing a subscription withdraws earlier tickets and pending alerts. Resuming requires confirming the full desired settings and current revision again. A new role, package, membership generation or policy can invalidate a subscription. Refresh the list before showing controls.

### Choose who qualifies

Check `ctx.env.supports("record-recipients")` before adding `selectors` to a
personal follow. The user approves every selector. The subscriber qualifies
when any one matches, subject to the optional single `record` filter.
Duplicates count once. Use up to eight distinct selectors.

| Selector | Match |
| --- | --- |
| `{ kind: "member", field: "reviewer" }` | A registered text field contains the subscriber’s exact native account ID on both the committed snapshot and current record. The sender needs view and notify rights on the field. |
| `{ kind: "role", role: "reader" }` | The subscriber has that exact approved role and it grants view access in this record’s scope and inherited restrictions. |
| `{ kind: "subscription", records: [id] }` | The record belongs to this user’s selected set of 1–32 distinct, readable records. One set per follow is allowed. |

The service resolves these conditions on the server. Other users must opt
in separately. An account ID in a field cannot create a subscription.
If a record leaves every selected condition, the inbox, unread count,
history, alert and open action no longer expose it. The delivery history
contains no member directory or subscriber list. Role and field restrictions
also apply when the user opens a previously delivered notice.

### Enable a browser for push

A follow with `channels: ["inbox", "push"]` selects which events may wake an enrolled browser. Each browser needs separate consent. Use a button for enabling or disabling delivery. Keep `records.read` and `records.notify` and check for the optional feature first.

```ts
async function browserAlerts(type: string, action: "status" | "enable" | "disable") {
  if (!ctx.env.supports("record-push")) return "update-client";
  const result = await ctx.records.delivery.push(ws, type, { action });
  if (result === "cancelled") return "cancelled";
  if (!result.supported) return "unsupported";
  if (result.transport !== "configured") return result.transport;
  if (result.permission === "denied") return "permission-denied";
  return result.enabled ? "on" : "off";
}
```

Status never registers a device. `disabled` means the operator has no valid transport configured. `unavailable` means the client cannot determine the transport state. A browser permission of `default` means no decision yet. The host asks for permission only on acceptance of an enable request. Disabling affects this browser session across record types. To stop a single follow, mute it or remove its push channel instead. The SDK never receives a subscription URL, device identifier or private key.

### Enable an Android or Linux device

Follow the same `inbox` and `push` channels. The host passes only the signed-in origin, account and requested operation to its native adapter. Use a user action for each enable or disable request. Check the actual status before offering a device switch. A denied permission may require a change in Android settings. Never repeat a declined prompt automatically.

```ts
import type { PluginContext, Workspace } from "@hashieh-ext/api";

export async function nativeAlerts(
  ctx: PluginContext, ws: Workspace, type: "sample" | "reading",
  action: "status" | "enable" | "disable",
) {
  const feature = "record-native-push";
  if (!ctx.env.supports(feature)) return "update-client";
  if (!ctx.env.compatibility([feature]).supported) return "unsupported";
  const result = await ctx.records.delivery.push(ws, type, { action });
  if (result === "cancelled") return result;
  if (!result.native || !result.supported) return "unsupported";
  if (result.transport !== "configured") return result.transport;
  if (result.permission === "denied") return "permission-denied";
  return { channel: result.native, enabled: result.enabled };
}
```

The optional `native` field identifies `android` or `linux`. A supported host can still lack a distributor or a server profile. Registration covers the native account on this device across record types. Changing a follow remains a separate decision. The SDK cannot specify credentials, message text, destination addresses, or a different account. See [operator setup and limits](record-notifications.md#native-background-push).

## Approve a service destination

Declare `records.read`, `records.manage`, `records.export` and `records.connections`. A workspace administrator must hold the matching administer, automation, export and view rights. [Link a managed connection](record-connections.md) first. The host shows the account, HTTPS origin, events, fields and expiration. No credentials or configurable URL pass through the SDK. There can be one outgoing rule per connection and up to 32 per type.

```ts
async function approveDestination(type: string, connection: string, field: string) {
  if (!ctx.env.supports("record-delivery")) return "update-client";
  const { delivery } = ctx.records;
  const existing = (await delivery.list(ws, type, "send")).find(
    item => item.settings?.action === "send" &&
      item.settings.connection === connection
  );
  return delivery.change(ws, {
    type,
    change: {
      action: "send",
      id: existing?.id ?? ctx.records.allocateId(),
      revision: existing?.revision,
      connection,
      fields: [field],
      actions: ["create", "update"],
    },
  });
}
```

Choose 1–16 distinct fields permitted by the connection. For [managed synchronization](record-reconciliation.md), include every approved send field and select only approved send actions. References and attachments cannot be sent. A change to another field does not cause an update delivery. A delete event is optional and carries an empty values object. The receiver gets `eventId`, `action`, `id`, `at` in milliseconds, and `values`. Only declared fields can appear. Access is checked for the rule owner and actor. Renewal or revocation invalidates the pinned connection revision. Review the rule again after renewing. If the route is inactive and redacted, remove it before replacing it.

## Inspect, mute or remove

```ts
import type { RecordDeliveryRoute } from "@hashieh-ext/api";

async function pauseRoute(item: RecordDeliveryRoute, signal: AbortSignal) {
  const { type, kind, id, revision } = item;
  const result = await ctx.records.delivery.change(
    ws, {type, change: {action: "mute", kind, id, revision}}, {signal}
  );
  if (result === "cancelled") return "unchanged";
  return result;
}

async function attempts(type: string, after?: string) {
  return ctx.records.delivery.history(ws, type, "send", { first: 12, after });
}
```

Use `remove` with the same four identifiers to stop permanently. Removal returns `removed`. Other accepted changes return the saved route. Declining returns `cancelled` without changing anything. Pass an AbortSignal to stop waiting before commitment. A lost reply after approval requires reloading the list. An old revision yields `stale`. A conflicting creation or repeat mute can return `conflict`. Refresh consent on `permission_denied`. Report `limit` rather than looping.

History pages contain 1–32 entries when results are available. Pass `next` back as `after`. Entries expose a stable event ID, channel, attempts, timestamps and status, without payloads or credentials. `queued` is an accepted native mail job. `sent` on email means transport acceptance. Neither confirms that the recipient read it. The account's follow history is scoped to its issued tickets. A service owner can inspect their own outgoing attempts while authorized.

## Delivery and recovery

- Database changes, history and the intent to deliver commit together. Workers read committed rows in PostgreSQL. Rollback creates no visible changes or requests. A network delivery cannot be rolled back, and failures never undo committed records. See [atomic records](record-transactions.md).
- Deduplication uses event, recipient or destination, and channel. If a job explicitly requests the same service for a change, its exact field selection takes priority. A matching ordinary subscription takes priority over a scheduled notice for the same change.
- Workers reclaim abandoned attempts after 45 seconds. Temporary errors retry after 15 seconds, 1 minute, 4 minutes and 16 minutes. Five attempts are allowed. A final transport failure suspends the destination. An outage can leave a receiver with a request whose acknowledgement was lost. Receivers should deduplicate by `eventId`. Network delivery may repeat.
- Up to 8,192 initial deliveries are admitted per workspace per UTC day. Replays and secondary channels do not consume additional slots. The worker admits a committed change and each scheduled notification or request independently, even when they share an event ID. If one of these operations would exceed the available slots, all its new initial deliveries wait until the next UTC day. Smaller operations can still use the remaining slots. Pending delivery eligibility ends one day after the event. Delivery receipts and inbox entries have a 30-day window. Configuration audit entries last 90 days. Up to 2,048 routine changes per workspace extension per day are accepted. Mute and removal remain available at this limit.
- A personal uninstall stops the frontend. A server rule continues under its explicitly approved workspace scope until stopped, expired or invalidated. Review enabled rules before disabling a package or withdrawing access. Restore the complete PostgreSQL database, managed connection configuration and mail ledger together. Apply the delivery and receipt migrations before enabling workers. During downgrade stop the workers and retain the additive tables. Reconcile already accepted remote requests before resuming.
