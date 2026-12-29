# External submissions

A workspace administrator can enable a write-only endpoint for one [registered record type](./structured-records.md). No endpoint exists by default. This is an online feature. A local workspace reports `unavailable`. It accepts new records only. Use managed connections for authenticated service events that require ordering or reconciliation.

Check `ctx.env.supports("record-submissions")` and request `records.read`, `records.write`, `records.manage` and `records.submissions` in the manifest. The user must have current workspace administrator rights, view and administer permission on the type. Enabling or executing an endpoint also requires create and automate permission on all participating fields, including fixed and generated ones. Register the type synchronously, obtain workspace enrollment for this build and policy, and prepare the type before enabling submissions.

## Management

```ts
import type {
  ConfigureHost, PluginContext, SubmissionEndpoint, Workspace,
} from "@hashieh-ext/api";

export function configure(host: ConfigureHost) {
  host.registerRecordType?.({
    type: "feedback",
    version: 1,
    fields: [
      { key: "subject", kind: "text", required: true },
      { key: "details", kind: "text" },
      { key: "code", kind: "text", unique: true, required: true },
      { key: "reviewed", kind: "boolean", read: "admin", write: "admin" },
    ],
  });
}

export async function offer(
  ctx: PluginContext, ws: Workspace, signal: AbortSignal,
) {
  if (!ctx.env.supports("record-submissions")) return "update-client";
  return ctx.records.submissions.enable(ws, {
    type: "feedback",
    fields: ["subject", "details"],
    fixed: { reviewed: false },
    audience: "signed-in",
    limit: 100,
    expiresAt: Date.now() + 24 * 60 * 60 * 1000,
  }, { signal });
}

export async function currentEndpoints(ctx: PluginContext, ws: Workspace) {
  return ctx.records.submissions.list(ws, "feedback");
}

export async function stop(
  ctx: PluginContext, ws: Workspace, endpoint: SubmissionEndpoint,
) {
  return ctx.records.submissions.revoke(ws, endpoint);
}
```

The host reviews the server, workspace, type, creator, audience, allowed fields, constants, generated keys, expiry and quota before enabling. A cancelled review makes no change. Share the public `endpoint` UUID and the field instructions with the intended callers. Keep the opaque `version` in the management interface. A fresh list supplies current revisions. A list never returns invitation emails, fixed values or submissions.

Choose an audience explicitly.

| Audience | Who may submit |
| --- | --- |
| `signed-in` | A currently registered, enabled account on this server. Workspace membership is unnecessary. |
| `invited` | One signed-in account whose current verified email matches the required `inviteEmail`. The server stores a digest and sends no email. |
| `anonymous` | Anyone who knows the public routing ID. A session is optional. |

Allow one to sixteen distinct input fields. Admin-only and policy-protected fields cannot be external inputs. Fixed values come from the approved configuration, cannot overlap input fields and are limited to 4 KiB. Required unique text keys receive random UUIDs on the server. Other unique fields, references, attachments and uploads cannot be supplied by callers or as constants. The configuration must cover every required field. Normal record validation and create permissions apply to every submission.

## Caller contract

Send an uncompressed JSON `POST` to `/api/extension-submissions` on the configured API server. Supply the public routing ID, a fresh UUID named `deliveryId` for one delivery and only the declared fields. Keep the same delivery ID and content when retrying that delivery. The endpoint accepts at most 16 KiB for the whole body. Do not send query parameters.

```json
{
  "endpoint": "d6ee706a-5073-49ea-9272-30330a8243eb",
  "deliveryId": "55141d21-7d69-47d7-b5bc-50d181ac07f3",
  "fields": {
    "subject": "Opening hours",
    "details": "Please include holiday hours."
  }
}
```

The server returns HTTP 202 with `{"accepted":true}` after a successful commit or a recognized retry from the same caller with the same content. Anonymous callers share one anonymous identity for duplicate handling. Changed content under a used delivery ID is refused. Rejections from the endpoint return HTTP 400 with `{"accepted":false}`. The server's authentication and rate guards can also refuse requests. No record ID, membership, validation details, record lookup, follow-up, download or list operation is exposed to callers.

The destination type, creator and protected values are bound to the reviewed endpoint. Accepted records are created under the approving administrator's current authority. The record, audit entry, durable history event, duplicate receipt and quota count commit in one transaction. Repeating an authorized delivery does not repeat those effects. A connection failure can leave the result unknown. Retry the identical delivery while the endpoint remains authorized.

## Limits and revocation

- Each workspace and extension can hold 16 endpoint configurations, including expired ones awaiting cleanup. An endpoint lasts at most 30 days, with a lifetime quota of 1–1,000 accepted records. The server also enforces a 60-attempt per-minute endpoint limit and its HTTP throttling rules.
- Each write checks the owner, build, workspace policy, membership generation, enrollment, schema and expiry. The `active` field is a snapshot. A later permission change can stop writes immediately. Obtain a fresh review when an endpoint's authority changes.
- Revocation requires a new review. It stops new writes and retries and deletes the configuration and its duplicate receipts. Expiry stops writes even while the worker is down. The maintenance worker clears expired settings and receipts after restart. Accepted records retain the normal history and deletion controls.
- If a management request is interrupted after dispatch, refresh the list before trying again. A signal can stop waiting after the server has committed.

## Deployment and testing

Apply migration `20261229155500_extension_submissions` before using the matching API, sync and worker versions. The API role owns the public POST route, the realtime server owns administrator decisions and the worker owns expiry cleanup. For rollback, revoke active endpoints before reverting the services. Retain the additive tables until their retention requirements are met. Removing those tables would discard configuration and duplicate receipts.

The SDK test kit can check feature detection, field validation, grant denial and local unavailability. Test real submissions only on a disposable server with synthetic accounts and a fresh endpoint. Exercise refused and replayed requests, revocation, expired invitations, and a failure before commit.
