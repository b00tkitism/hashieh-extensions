# Managed record connections

Check `ctx.env.supports("record-connections")` before using `ctx.records.connections`. A connection is an operator-configured service account that a workspace administrator explicitly authorizes for one enrolled release, record type and account. The extension sees the service name, account label, public connection ID and approved scope. Only the server and the participating service hold the signing keys.

The client needs `records.read`, `records.manage` and `records.connections`. Enabling incoming events also needs `records.write`. Enabling outgoing fields needs `records.export`. On the server, the owner must hold the native administrator role and the enrolled `administer` and `view` actions. An active connection also requires `automate` and permission to view each selected field. Grant the relevant create, change, delete or export rights for each direction. The owner can revoke without retaining the export or write grants. Local workspaces return `unavailable`. A disconnected device cannot queue a future decision.

## Request a connection

The example assumes an operator-provisioned service for the prepared `task` type with one required text field, `title`. Show the profiles returned by `available` to the owner and pass the explicitly chosen ID. A profile describes the maximum permitted fields. Request only the fields needed for this link.

```ts
import type {
  PluginContext, RecordConnectionChange, Workspace,
} from "@hashieh-ext/api";

export async function connectTasks(
  ctx: PluginContext, ws: Workspace, id: string, signal: AbortSignal,
) {
  if (!ctx.env.supports("record-connections")) return "update-client";
  const { connections } = ctx.records;
  const type = "task";
  const profiles = await connections.available(ws, type, {signal});
  const profile = profiles.find(row => row.id === id);
  if (!profile?.receive.includes("title")) return "select-another-service";
  const prior = (await connections.list(ws, type, {signal}))
    .find(row => row.id === id);
  const fields = {
    id, receive: ["title"], send: [],
    expiresAt: Math.min(profile.expiresAt, Date.now() + 24 * 60 * 60 * 1000),
  };
  const step: RecordConnectionChange = prior
    ? {...fields, action: "renew", revision: prior.revision}
    : {...fields, action: "link"};
  return connections.change(ws, {type, step}, {signal});
}
```

An empty `receive` or `send` list disables that direction. Enable at least one direction. Ordinary incoming events create one new record and must supply every required field. An operator can also configure [two-way synchronization](record-reconciliation.md) with separate, reviewed change and deletion policies. An update-only receiver can accept a limited set of fields without create rights or the other fields required for a new record. Attachments and references are excluded. Outgoing fields cap the data available to a separately approved delivery. Authorizing these fields alone does not schedule any exports.

The native review shows the workspace, extension, service, service account, connection ID, record type, exact fields, outgoing HTTPS origin if enabled, expiry and next incoming position if applicable. Cancellation returns `"cancelled"`. A link or renewal requires a fresh review when authorization, profile or incoming position changes. Revocation binds the account, authorization and exact connection revision even if another event arrives during the review. The maximum term is 90 days and cannot exceed the service profile or a temporary role. If acknowledgement is lost, reload `list` and compare the current revision and fields before offering a new review.

## Restrict a connection to a record scope

With `record-selective-authorization`, include `recordScope` on the link and on each renewal. The native confirmation displays the scope. The service must stay in that scope for inbound changes, reconciliation and outbound delivery. The scope must exist, the type must declare it and the account needs the applicable role there. Changing or removing the boundary requires a separate connection ID. Omit it only when the intended authorization spans the type. See the [scoped example and review rules](./record-selective-authorization.md).

## Health, renewal and revocation

`list` returns the current owner's connections. An `active` state means authorization is current. It does not guarantee that the external service is online. Optional `lastReceivedAt` and `lastSentAt` report successful activity in Unix milliseconds. States also include `expired`, `suspended`, `renewal_required`, `unavailable` and `revoked`. When a credential, release, membership generation, schema or workspace policy changes, a new review can be required. A missing profile stops both directions. An invalid profile store prevents new authorizations and deliveries.

```ts
import type { PluginContext, RecordConnection, Workspace } from "@hashieh-ext/api";

export async function stopTasks(
  ctx: PluginContext, ws: Workspace, row: RecordConnection, signal: AbortSignal,
) {
  return ctx.records.connections.change(ws, {
    type: "task",
    step: {action: "revoke", id: row.id, revision: row.revision},
  }, {signal});
}
```

Revocation blocks subsequent events and deliveries. Already committed records remain. Renewal replaces the authorization and changes its revision, including after suspension or revocation. A previous delivery subscription cannot silently inherit a new authorization. The incoming position and duplicate receipts remain tied to the connection. A different service account must have its own connection ID.

Workspace authorization continues when the app closes. Local permission changes stop future SDK calls on the affected device. To stop the service itself, revoke its connection, disable the workspace enrollment or remove the provider profile. The server verifies the recorded owner, enrollment, account membership, current policy, schema and consent again when processing an event.

## Operator provisioning

Leave `AFFINE_RECORD_CONNECTIONS_FILE` unset to configure no services. When enabled, set this environment variable on participating API, realtime and worker processes to the same private, absolute, canonical file path. Keep it outside public directories and repositories. Use a regular file owned by the service user or root, mode `0600`, without symlinks or extra hard links. Replace it atomically. The server reads a fresh bounded snapshot on each use. Never put signing keys in extension manifests, extension storage, HTTP query strings, logs or client settings.

The UTF-8 JSON root has `version: 1` and a `profiles` array. It accepts at most 256 profiles and 256 KiB. Each profile has these fields.

| Field | Meaning |
| --- | --- |
| `id` | Unique lowercase UUID for the service connection. Keep it stable. |
| `workspaceId`, `ownerId`, `extensionId`, `type` | Exact workspace, owner account, extension and record type. |
| `service`, `account` | Non-secret labels for the native review, up to 96 characters each. |
| `expiresAt` | Operator deadline in Unix milliseconds. |
| `receive` | Optional object with `fields` and `key`. |
| `send` | Optional object with `fields`, `key` and `url`. |

Supply at least one direction. Each direction has 1–32 distinct field keys. Provision independent random 32-byte keys encoded as 64 lowercase hexadecimal characters. Reusing any key in the file is refused. Rotate credentials by replacing the private file and reviewing the new authorization. Outgoing destinations require a canonical HTTPS URL without user information, custom port, query or fragment. Only the HTTPS origin appears in the review. The server's safe transport checks the approved hostname and public network destination, refuses redirects, caps response size and uses a short deadline. Reserved `.invalid` test destinations never initiate a lookup or delivery.

## Incoming service events

The service sends an uncompressed UTF-8 JSON `POST` to `/api/extension-events/{id}` with no query string, at most 32 KiB. The service operator obtains the active public revision through the authorized owner. Supply these headers.

| Header | Value |
| --- | --- |
| `Content-Type` | `application/json` |
| `X-Affine-Connection-Revision` | Current lowercase UUID from the reviewed connection. |
| `X-Affine-Timestamp` | Current Unix milliseconds in 13 decimal digits, within five minutes of server time. |
| `X-Affine-Signature` | Lowercase hexadecimal HMAC-SHA256 using the decoded receive key. |

The signed bytes are the UTF-8 header `v1\nin\n{id}\n{revision}\n{timestamp}\n` with one line feed at each `\n`, immediately followed by the exact request bytes. The JSON object contains only `eventId`, `sequence` and `values`. The event ID is a lowercase UUIDv7 created within the last 30 days, allowing up to five minutes of positive clock skew. Sequence numbers are contiguous positive safe integers starting at 1. The server selects the workspace and account from the authorization and allocates the record ID. The normal record validation, uniqueness, policy and schema checks still apply.

- HTTP 200 returns `accepted` or `duplicate` and the next required position, `next`. A retry may refresh the signature and timestamp but must keep the original event ID, sequence and field values.
- HTTP 409 returns `gap` when a preceding position is missing. Resend from `next` in order. A `conflict` means a position or ID was reused with a different event, or the position has already passed outside the receipt window. Reconcile with the service's own log.
- Invalid authentication, disabled connections and invalid records cannot advance the cursor. Correct the data or authorization before retrying. Back off after HTTP 429 or 503. Each connection accepts at most 2,048 new events per rolling day, subject to shared record quotas.

Use `receipts(ws, {type, id, first, before}, {signal})` on an active incoming connection to reconcile the last 30 days. Pages contain only event IDs, positions and acceptance timestamps, newest first. The default page size is 25 and the maximum is 50. Pass a page's optional `next` as `before` to continue toward older events. The connection's own `next` always points forward. The cursor, receipt and record commit atomically. Receipt cleanup after 31 days retains the cursor. History records the owner and connection ID as the change origin. An origin is a routing hint and does not authenticate a sender.

## Map another signed JSON format

When `ctx.env.supports("record-adapters")` is true, a public profile can include `mapped: true`. The operator controls the actual mapping in the private file. The SDK still selects typed fields and actions. Changing a mapping invalidates the old authorization.

For example, the following `receive.adapter` maps warehouse events with a non-UUID batch identifier. The direction must declare exactly `code` and `estimate` as its fields.

```json
{
  "signature": {
    "algorithm": "sha512", "encoding": "base64url",
    "revision": "x-warehouse-channel", "timestamp": "x-warehouse-time",
    "signature": "x-warehouse-proof"
  },
  "eventId": ["arrival", "batch"],
  "issuedAt": ["arrival", "when"],
  "sequence": ["counter"],
  "fields": [
    {"field":"code", "path":["pallet", "barcode"]},
    {"field":"estimate", "path":["pallet", "weight"]}
  ],
  "response": {"status":"decision", "next":"resume", "accepted":202}
}
```

- Sign the same bytes described above. Use `sha256` or `sha512` for HMAC and `hex` or unpadded `base64url` for encoding. Configure three distinct lowercase `x-` headers. The server rejects reserved authentication, forwarding and routing names.
- A path names 1–6 own JSON object keys. Each starts with an ASCII letter, uses at most 48 letters, digits, underscores or hyphens, and cannot name a prototype property. Paths must be distinct and cannot contain each other. Each approved field must appear once in the profile. Absent fields are omitted. Additional provider data is ignored. The normal required fields, types and quotas still apply.
- Without `issuedAt`, the event path must yield a UUIDv7. With it, send a stable 1–192 character event ID using ASCII letters, numbers, dots, tildes, underscores or hyphens, and its original Unix creation time in milliseconds. These determine the receipt ID. Do not refresh creation time on retry. The optional response map names the status and next-position properties and chooses HTTP 200, 201 or 202 for a successful receipt.
- A `send.adapter` supplies the same signature description and fields array for the outgoing direction. Supply destination paths for `eventId`, `id`, `action` and `at` instead of `sequence`, `issuedAt` and `response`. The server writes only the approved event properties to the selected paths, signs the resulting bytes and refuses payloads over 64 KiB. It posts only to the configured endpoint. No templates, code or arbitrary HTTP requests are accepted.
- For [two-way synchronization](record-reconciliation.md), include an extra `binding` path in each adapter for the complete service binding object. Leave it out for ordinary events. Protocols needing a different authentication scheme, challenge exchange, data transformation or sequencing rule require a separate trusted adapter outside the host.

## Operations and verification

Back up `extension_record_connections`, `extension_connection_audit` and `extension_incoming_events` together with policies, record types, records, transaction receipts and history. Back up operator files separately under restricted access. Up to 32 linked or retained connections are available per owner and record type in a workspace extension. Connection audit entries retain the selected scopes and decision metadata for 90 days. The worker retires revoked entries once their audit window and incoming receipts have expired, freeing their slots. A retired profile requires a fresh link and begins with sequence 1. Stop incompatible processors before restore, reconcile the external service position, verify current authorizations and renew profiles before resuming delivery.

The verification fixture uses disposable credentials and a reserved `.invalid` service. Gateway tests authenticate signed synthetic events, reconcile gaps, check concurrent duplicates and inspect outgoing requests through an in-process test adapter. Browser and native checks exercise the account review, dismissal, revocation and renewal without calling a live service.
