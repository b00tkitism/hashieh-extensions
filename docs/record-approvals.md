# Record approvals

Use `ctx.env.supports("record-approvals")` with `members.read`, `records.read` and `records.approve` in a connected workspace. Submitting or revising also needs `records.write`. The requester must be able to change every proposed field. Each named reviewer needs current workspace membership and the enrolled `view` and `approve` actions on every target and changed field. A reviewer does not inherit the requester’s edit privileges.

Local workspaces return `unavailable`. A disconnected device cannot queue a vote. An accepted request remains on the server if the requester closes the app. Another authorized device can reload the same request and revision.

## Request a decision

Submit one to eight distinct proposed changes of a single type. For updates supply the current row revision. With `record-guards`, use an unused UUID, `version: null` and complete scalar values including the scope key for a new [scoped root](./record-scopes.md). An update cannot change placement. The server checks the approval threshold and eligible roles, current policy, participant rights, placement and exact values at commit. A guard may also apply to an otherwise permitted edit or creation. The host can review scalar or choice fields. Files, relationship changes, publication, policy changes, deletion, historical restoration and external actions keep their own authorization paths. A request never authorizes one of those operations.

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
- Changed targets can yield `invalidated`. Re-read the rows and submit a fresh revision while the request is still open. Changed policy, membership, package or schema can make an old request inaccessible. Re-establish current authority and submit a new request. An expired request cannot execute.
- If an acknowledgement is lost, inspect the request, its decisions and the inbox. Preserve any unsent draft and avoid automatically repeating an uncertain vote.
- Limits per workspace and extension are 256 open requests, 64 open per requester and 2,048 retained requests. Each request allows eight revisions and each revision up to 32 recorded reviewer actions. Invalidated requests do not consume open slots. Their decisions still count against the retained audit limit. A bounded worker catches up on expiry and retires terminal requests, proposals, decisions and notices after 90 days.

Back up `extension_record_approvals`, `extension_record_proposals`, `extension_record_decisions` and `extension_approval_inbox` together with workspace authorizations, records, transaction receipts and history. During recovery stop incompatible writers, restore a consistent database snapshot, then recheck current membership and authorization before resuming reviews.
