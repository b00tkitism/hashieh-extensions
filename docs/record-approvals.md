# Record approvals

Use `ctx.env.supports("record-approvals")` with `members.read`, `records.read` and `records.approve` in a connected workspace. Submitting or revising also needs `records.write`. The requester must be able to change every proposed field. Each named reviewer needs current workspace membership and the enrolled `view` and `approve` actions on every target and changed field. A reviewer does not inherit the requester’s edit privileges.

Local workspaces return `unavailable`. A disconnected device cannot queue a vote. An accepted request remains on the server if the requester closes the app. Another authorized device can reload the same request and revision.

## Request a decision

Submit up to eight distinct edits of a single type. For updates supply the current row revision. With `record-guards`, use an unused UUID, `version: null` and complete initial values including the scope key for a new [scoped root](./record-scopes.md). The server checks the approval threshold, eligible roles, current policy, participant rights, placement and exact values at commit. A guard may also apply to an otherwise permitted edit or creation. Require `record-expanded-guards` before proposing references, attachments, moves or relationships.

This example assumes a prepared `task` type with a text field called `title`. Persist the allocated request ID with your draft so a lost acknowledgement can be checked later.

```ts
import type {
  PluginContext, RecordApprovalDraft, Workspace,
} from "@hashieh-ext/api";

export async function requestTitle(
  ctx: PluginContext, ws: Workspace, id: string, reviewerId: string,
  requestId: string, title: string, signal: AbortSignal,
) {
  if (!ctx.env.supports("record-approvals")) return "update-client";
  const type = "task";
  const row = await ctx.records.get(ws, {type, id}, {signal});
  const draft: RecordApprovalDraft = {
    reviewers: [reviewerId],
    required: "one",
    expiresAt: Date.now() + 60 * 60 * 1000,
    updates: [{id, version: row.version, values: {title}}],
  };
  return ctx.records.approvals.submit(
    ws, {type, id: requestId, draft}, {signal},
  );
}
```

Generate `requestId` with `ctx.records.allocateId()`. Choose one to eight distinct reviewers other than the requester. Use `required: "one"`, `"all"` or a positive minimum no larger than the reviewer count. A request lasts up to seven days. It cannot outlive an applicable temporary authorization. Updates fit within 32 KiB and each optional reason fits within 512 characters.

Every action opens a fresh host review of the request ID, revision, people, threshold, deadline, exact field changes and reason where supplied. The server binds a single-use ticket to the current connection, account, authorization, proposal revision and action. Changing a reviewer name during the dialog requires a new review. A dismissed dialog returns `"cancelled"` without saving the decision.

## Review a move and link together

Use a [scoped policy](./record-scopes.md) to require approval of particular fields. Include the registered parent, order and scope field names to cover moves. A rule can name registered relationships between records when the declaring type owns at least one endpoint. A relationship rule is unconditional. Use `fields: []` with at least one relationship to guard links alone. Keep conditional field rules separate.

```ts
import type { ScopedPolicy } from "@hashieh-ext/api";

export const guarded: ScopedPolicy = {
  type: "archivePhoto",
  rules: [{
    kind: "approval", required: 1, reviewers: ["curator"],
    fields: ["library", "album", "position", "cover", "image"],
    relationships: ["copies"],
  }],
};
```

This example assumes an inheriting hierarchy with `album` as parent and `position` as order. Both records and their destination must be accessible. The requester needs `records.files.write` to change attachments and `records.share` to create a link. The server requires share and change rights on each transferred row in both scopes. A reviewer needs view access to each reference target and approval rights on every changed or guarded field that takes effect. Reviewers cannot use the preview to download staged content.

```ts
import type { PluginContext, Workspace } from "@hashieh-ext/api";

export async function filePhoto(
  ctx: PluginContext, ws: Workspace, photo: string, cover: string,
  album: string, image: Blob, reviewer: string, requestId: string,
) {
  if (!ctx.env.supports("record-expanded-guards")) return "update-client";
  const api = ctx.records;
  const type = "archivePhoto";
  const point = async (id: string) => ({
    type, id, version: (await api.get(ws, {type, id})).version,
  });
  const from = await point(photo);
  const to = await point(cover);
  const file = await api.stageAttachment(ws, {type, id: photo, field: "image"}, image);
  return api.approvals.submit(ws, {type, id: requestId, draft: {
    reviewers: [reviewer], required: "one", expiresAt: Date.now() + 5 * 60000,
    updates: [{
      id: photo, version: from.version,
      destination: {parent: album, order: 10}, values: {cover, image: file},
    }],
    relationships: [{type, key: "copies", action: "link", from, to}],
  }});
}
```

Supply the destination or its individual placement fields once. Use `{parent: null, order: 10, scope: "west"}` to make an inheriting row a root. For a required reference or attachment on a new row, allocate its ID first and stage the file against that ID. A new endpoint has `version: null` and must have a matching create in this proposal. Use `updates: []` for a link-only decision. Include the current link ID on an unlink. Up to eight link operations may accompany the edits. All links share the request's declaring type. At least one operation is required.

The server returns pending `effects` with record revisions, source and destination scopes, inherited moves, retained references, affected existing links and file metadata. Inspect `updates` and `relationships` for the requested changes. Changed prerequisites can trigger a guard even if the protected value stays the same. The trusted confirmation shows file IDs, byte lengths, content types and SHA-256 digests. A review can include up to 256 records, 256 retained references, 128 existing guarded links and 64 file identities. The effects and entire preview must fit 96 KiB and 128 KiB respectively. A partial preview is refused.

Staged files expire 15 minutes after upload. The decision must expire no later than the earliest staged file. Leave time to vote. Rejection, cancellation, a stale vote or a failed transaction cannot publish a file. Unused stages remain reserved until expiry and the normal file sweep reclaims them. Stage a fresh copy for a later request. No vote can authorize a policy edit, record deletion, external action or link to a note or block. Import, direct edit, batch, worker and synchronization writes still enforce the guards.

## Review on another device

```ts
import type { PluginContext, Workspace } from "@hashieh-ext/api";

export async function reviewTask(
  ctx: PluginContext, ws: Workspace, id: string, signal: AbortSignal,
) {
  const { approvals } = ctx.records;
  const type = "task";
  const current = await approvals.get(ws, {type, id}, {signal});
  if (current.state !== "pending") return current.state;
  if (!current.reviewers.includes(ctx.user.current()?.id ?? "")) {
    return "not-assigned";
  }
  return approvals.decide(ws, {
    type, id, revision: current.revision, decision: "approve",
  }, {signal});
}
```

Reviewers can choose `"approve"` or `"reject"`. A rejection ends the request. A reviewer can withdraw an approval while it remains pending by passing `{type, id, revision, reason?}` to `withdraw`. The requester can use `cancel` with the same shape. A confirmed cancellation returns a request whose state is `"cancelled"`. A revision replaces the pending proposal through `revise(ws, {type, id, revision, draft})`. Previous votes remain in the audit and cannot count on the replacement.

The service records each vote with its account, time and optional reason. Simultaneous votes for the same immutable proposal can count together. Duplicate votes, repeated tickets and stale revisions cannot authorize new writes. At the threshold the server rechecks identities, eligibility, schema, policy, record revisions and ordinary write rules under the enrollment lock. The transaction runs as the requester, once. An `applied` request carries its operation ID. A late validation conflict can yield `failed` with no partial record changes.

## Notices, expiry and recovery

- `pending(ws, type, {first, after})` lists current requests involving this account. `updates` returns durable participant notices for current revisions, newest first. Follow `next` with `after` on the same method. The default is 16 items and the maximum is 32.
- Notices identify the authorized request, event and revision without including record values or reasons. They become visible after commit. This participant inbox is separate from system, email and desktop notifications. Use `get` again before showing details. Terminal requests return no proposed field values.
- Changed targets can yield `invalidated`. Re-read the rows and submit a fresh revision while the request is still open. A change to the applicable rules, grants, package, membership or schema can make an old request inaccessible. [Unrelated policy edits](./record-selective-authorization.md) can preserve pending decisions. Re-establish current authority and submit a new request. An expired request cannot execute.
- If an acknowledgement is lost, inspect the request, its decisions and the inbox. Preserve any unsent draft and avoid automatically repeating an uncertain vote.
- Limits per workspace and extension are 256 open requests, 64 open per requester and 2,048 retained requests. Each request allows eight revisions and each revision up to 32 recorded reviewer actions. The open count excludes expired proposals and superseded policy or record revisions. A newly discovered change such as a removed link can still reserve a slot until expiry. Their decisions still count against the retained audit limit. A bounded worker catches up on expiry and retires terminal requests, proposals, decisions and notices after 90 days.

Back up `extension_record_approvals`, `extension_record_proposals`, `extension_record_decisions` and `extension_approval_inbox` together with workspace authorizations, records, transaction receipts and history. During recovery stop incompatible writers, restore a consistent database snapshot, then recheck current membership and authorization before resuming reviews.
