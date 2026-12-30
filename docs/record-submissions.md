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

For a scoped type, include the scope field in `fixed`. Keep it out of `fields` so callers cannot choose their destination. The server checks view, create and automate rights on the proposed record in that scope for every input, constant and generated key. It checks at preview, approval and delivery. A role held only in another scope cannot satisfy these checks.

## Stable addresses and write credentials

An administrator can retain the public routing ID while replacing the authorization behind it. Check `ctx.env.supports("persistent-submissions")` as well as the existing submission permissions. Omit `persistent` for the original finite endpoint.

```ts
import type {
  PluginContext, SubmissionDraft, SubmissionEndpoint, Workspace,
} from "@hashieh-ext/api";

function lease(): SubmissionDraft & { persistent: true } {
  return {
    type: "feedback",
    persistent: true,
    fields: ["subject", "details"],
    fixed: { reviewed: false },
    audience: "signed-in",
    limit: 100,
    expiresAt: Date.now() + 24 * 60 * 60 * 1000,
  };
}

export async function maintain(
  ctx: PluginContext, ws: Workspace, endpoint?: SubmissionEndpoint,
) {
  if (!ctx.env.supports("persistent-submissions")) return "update-client";
  const api = ctx.records.submissions;
  return endpoint
    ? api.renew(ws, endpoint, lease())
    : api.enable(ws, lease());
}

export async function suspend(ctx: PluginContext, ws: Workspace, item: SubmissionEndpoint) {
  return ctx.records.submissions.suspend(ws, item);
}

export async function replaceKey(ctx: PluginContext, ws: Workspace, item: SubmissionEndpoint) {
  return ctx.records.submissions.rotate(ws, item);
}

export async function changes(ctx: PluginContext, ws: Workspace) {
  return ctx.records.submissions.audit(ws, "feedback");
}
```

Enabling, renewing or rotating a persistent endpoint requires a new native review. Use **Show once** with the keyboard or touchscreen. Save the displayed credential privately before confirming. The host generates a fresh 256-bit value and sends its verifier to the server. No management method returns the credential. The native input disappears when the dialog closes. Cancelling leaves the current configuration unchanged, and the proposed credential cannot be used. If a response is lost, inspect the current list and audit trail. Replace the credential again if its status is uncertain.

- `rotate` requires the original owner, a currently active endpoint and unchanged authority. It immediately invalidates the previous credential and keeps the remaining allowance and expiry.
- `suspend` stops new deliveries and recognized retries. The public ID remains reserved. A currently authorized administrator can suspend or revoke an endpoint even after its original owner loses access.
- `renew` requires the original owner to have current administrator, create and automate authority. Resubmit the same type, ordered input keys, audience, invitation and fixed values. Compatible optional schema additions are permitted. An incompatible participating field, placement rule, generated key or required field requires a new endpoint. Review the new limit and expiry. Renewal replaces the old credential, resumes the endpoint and resets the lease allowance. A changed package, membership or policy cannot silently regain its earlier authority.
- Every successful management operation uses a new revision. Refresh `list` after a competing operation before reviewing another change. `audit` returns the latest 64 management actions for a type from the last 90 days. Each item reports the endpoint ID, action, time, whether the current administrator performed it and the preceding accepted count. It contains no submitted data, invitation address, credential or account identifier.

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

Persistent callers must also include the current 64-character lowercase hexadecimal write credential as the top-level `credential` property in the JSON body. Preserve the same delivery ID and content on retry, including across renewal or rotation. Use HTTPS and a private delivery channel for credentials. Keep them out of URLs, logs, extension settings and public form code. Supplying a credential to an ordinary endpoint is rejected.

The server returns HTTP 202 with `{"accepted":true}` after a successful commit or a recognized retry from the same caller with the same content. Anonymous callers share one anonymous identity for duplicate handling. Changed content under a used delivery ID is refused. Rejections from the endpoint return HTTP 400 with `{"accepted":false}`. The server's authentication and rate guards can also refuse requests. No record ID, membership, validation details, record lookup, follow-up, download or list operation is exposed to callers.

The destination type, creator and protected values are bound to the reviewed endpoint. Accepted records are created under the approving administrator's current authority. The record, audit entry, durable history event, duplicate receipt and quota count commit in one transaction. Repeating an authorized delivery does not repeat those effects. A connection failure can leave the result unknown. Retry the identical delivery while the endpoint remains authorized.

## Limits and revocation

- Each workspace and extension can hold 16 configurations, including reserved and expired ones awaiting cleanup. Each lease lasts at most 30 days, with 1–1,000 accepted records. Persistent endpoints accept at most 1,000 new deliveries per rolling 24 hours across renewals. The server also enforces a 60-attempt per-minute endpoint window and HTTP throttling.
- Expired persistent endpoints cannot receive submissions. A 30-day grace period reserves the address for reviewed renewal. After that, create a new endpoint. Receipts remain eligible for duplicate recognition across renewals and rotations and enter cleanup after 30 days. Use fresh delivery IDs for new requests.
- Each write checks the owner, build, workspace policy, membership generation, enrollment, schema and expiry. The `active` field is a snapshot. A later permission change can stop writes immediately. Obtain a fresh review when an endpoint's authority changes.
- Revocation requires a new review. It stops new writes and retries and deletes the configuration and its duplicate receipts. Expiry stops writes even while the worker is down. The maintenance worker clears expired settings and receipts after restart. Accepted records retain the normal history and deletion controls.
- If a management request is interrupted after dispatch, refresh the list before trying again. A signal can stop waiting after the server has committed.

## Deployment and testing

Apply migrations `20261229155500_extension_submissions` and `20261230113000_extension_submission_renewal` before using the matching API, sync and worker versions. The API role owns the public POST route, the realtime server owns administrator decisions and the worker owns expiry cleanup. For rollback, stop new management and intake, revoke active and suspended endpoints, and preserve the endpoint, receipt and audit tables together with the corresponding records. Reverting to earlier handlers requires disabling persistent intake until all roles support it again. Retain the additive tables until their retention requirements are met. Removing those tables would discard configuration and duplicate receipts.

The SDK test kit can check feature detection, field validation, grant denial and local unavailability. Test real submissions only on a disposable server with synthetic accounts and a fresh endpoint. Exercise refused and replayed requests, revocation, expired invitations, and a failure before commit.
