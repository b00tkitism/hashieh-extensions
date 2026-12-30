# Structured records and workspace approval

SDK 1.1 uses `structured-records` for the record store and `record-access` for administrator review. Declare both in `requiredFeatures` if the release cannot work without shared records. A client can support the API while the current server lacks the required handlers. In that case preserve the draft and show that the user needs a compatible server.

See the [shared record capability index](./record-platform.md) for individual feature checks and permissions, including connected services and temporary offline reads.

Register only during synchronous `configure`. The host checks at most 32 distinct definitions and 32 fields per type. Keys start with a lowercase ASCII letter and contain up to 48 ASCII letters, digits, underscores or hyphens. Keep keys stable when translating or changing labels. The following example declares a sample type and separates setup from normal editing.

```ts
import type {
  ConfigureHost, PluginContext, RecordType, RecordPolicy, WorkspaceInfo,
} from "@hashieh-ext/api";

const sample: RecordType = {
  type: "sample",
  version: 1,
  sequence: true,
  fields: [
    { key: "code", kind: "text", required: true, unique: true },
    { key: "size", kind: "number" },
    { key: "review", kind: "boolean", read: "admin", write: "admin" },
  ],
};

export function configure(host: ConfigureHost) {
  host.registerRecordType?.(sample);
}

export async function setupShared(ctx: PluginContext, ws: WorkspaceInfo) {
  if (!ctx.env.supports("record-access")) return "update-client";
  const current = await ctx.records.policy(ws);
  const policy: RecordPolicy = {
    enabled: true,
    roles: [
      { key: "maintainers", actions: ["view", "create", "change", "administer"] },
      { key: "readers", actions: ["view"] },
    ],
    bindings: [
      { native: "admin", role: "maintainers" },
      { native: "editor", role: "readers" },
    ],
    restrictions: [
      { type: "sample", field: "review", roles: ["maintainers"] },
    ],
  };
  const result = await ctx.records.authorize(ws, {
    expected: current?.policyVersion ?? null, policy,
  });
  if (result === "cancelled") return result;
  return ctx.records.prepare(ws, sample.type);
}

export async function addSample(ctx: PluginContext, ws: WorkspaceInfo) {
  if (!ctx.env.supports("structured-records")) return "update-client";
  const id = ctx.records.allocateId();
  const values = { code: id, size: 2 };
  const issues = ctx.records.validate(sample.type, values);
  if (issues.length) return issues;
  const made = await ctx.records.create(ws, { type: sample.type, id, values });
  if (made.status === "invalid") return made.issues;
  if (made.record.receiptOnly) return made;
  const item = await ctx.records.get(ws, { type: sample.type, id });
  return ctx.records.update(ws, item, { size: null });
}
```

Use [workspace fields](./record-custom-fields.md) to add optional fields to an opted-in connected type without rebuilding the package.

For runtime membership, inherited access, atomic counters and versioned validation, see [scopes and runtime rules](./record-scopes.md). Scoped definitions require a connected workspace.

## Consent and who can do what

| Permission | Operations |
| --- | --- |
| `records.read` | Check a complete draft and read permitted fields |
| `records.write` | Allocate a random UUID without a connection. Creating and editing also require read access |
| `records.manage` | Prepare an approved definition in the selected workspace. Requires read access and management rights |
| `records.authorize` | Inspect or propose replacement access rules. Requires read access, a connected workspace and native administrator rights |

Call `prepare` once per definition after approval, or directly in a writable local workspace. It is safe to repeat for the identical definition. Local preparation returns `{status:"ready",scope:"local",sequence:false}`. Shared sequences are optional increasing integers assigned on the server for one workspace, extension and type. Each committed creation consumes one number. The stable UUID remains the identity. Clients with restricted row access receive no sequence number because gaps would disclose other allocations.

On a shared workspace an administrator reviews the exact release, registered definitions and access rules. Use `expected:null` for the first approval. To replace or disable a policy, read the current revision, explain the change and use its `policyVersion` as `expected`. Supply the complete replacement. Declining, expiry or a policy change during review prevents the write. Setting `enabled:false` blocks shared access and retains data. Another build of the same extension requires new approval. Moving identical files to a different catalog root also requires approval because the digest includes that URL. Approval is single use and expires after two minutes or when the connection or native permission generation changes. Revoking a personal permission or removing the package on a device ends that installation's use of the API.

The server checks native sync, workspace read and property access, plus document write rights for editing. Native administrators need effective property update, settings update and user management rights. Named account bindings never bypass membership. A guest needs an explicit account binding with an expiry, in milliseconds since the Unix epoch. Native role bindings match exactly. Each request must have the appropriate action and a role that survives all applicable restrictions at type, row, field and row-specific field level. An omitted restriction inherits its parent's decision. An empty role list denies everyone. Only authorized administrators can inspect and replace the policy, including when a policy has locked out its own maintainers.

Each operation uses an internal single-use handle bound to the authenticated connection, account, approved catalog digest, definition, policy revision and native permission generation. Both the negotiated handle and the current database state are checked at use. The digest identifies the approved build. An in-page extension runs with the trust given to the page. A client cannot prove which script made an authenticated request, so the server always limits data to the acting account. Never use an in-page extension as a security boundary between mutually untrusted scripts, or use its name alone as an identity for a background job. Developer-mode packages cannot open this store.

### When access changes during a request

Connected reads and reviews wait for workspace access and record policy notifications to be live. The workspace access channel covers membership, role and owner changes. Reading records does not require access to the member directory. The server applies current permissions before issuing a reply. If an access change reaches the host while the read is still pending, the host discards the reply and reports `stale`. A disconnect stops the read with `offline`. A confirmed refusal reports `permission_denied`. An unavailable check must succeed before a new read can proceed. Discard cached values when a subscription closes for an access change, then request a fresh projection if access returns.

A server commit can precede both revocation and delivery of its receipt. The server projects the saved record using the permissions in force at commit. If the host observes an access change or loses that check while awaiting a successful `create`, `update` or `hierarchy.move`, the result still has `status: "ok"`. Its `record` has `receiptOnly: true`, the type, ID, schema version, opaque revision and an empty `values` object. The host withholds all values, timestamps, attribution and allocation sequence. Successful `prepare` and `stageAttachment` requests retain their acknowledgement or opaque staged file ID. The ID grants no further access. If the operation failed, the host returns `stale` in place of validation issues, existence conflicts or other details from the previous grant.

**Never persist a receipt-only record as the current row.** The empty object does not mean fields were cleared. Keep the receipt separately, avoid repeating a successful change and call `get` for a fresh projection when access permits. Issuing a reply and delivering it to extension code are separate steps. The host cannot retract values already delivered to the extension, copied into its own storage or saved to a file.

## Writes, validation and recovery

Use a lowercase UUID from `allocateId` for a new record. Keep it with the unfinished draft across retries. A conflicting creation returns `conflict`. An unchanged scoped counter creation can return its original result on an exact retry. Read the original to check whether the first write committed. `version` is opaque and bound to the current session, read permission and access policy. After a reload, reconnect or `stale` response, fetch a fresh row and reconcile changes. An update submits only the fields to change. Omitted values survive and `null` clears an optional field. A no-op keeps its revision.

Text is limited to 4,096 UTF-16 code units, or 256 for a unique field. A required string must contain visible non-space text. Use finite numbers within the safe integer range, actual booleans, calendar dates in `YYYY-MM-DD`, nonnegative integer durations or absolute HTTP(S) URLs without credentials. A choice references a declared option key. A multiple-choice value contains distinct keys, with at most 64 choices. Clear an empty selection. Multiple-choice fields do not support uniqueness. Unique values use exact equality, including case. Proposing one requires permission to check the whole relevant index.

`validate` checks a complete draft on the device. Only the authoritative commit can establish uniqueness or issue a sequence. `invalid` outcomes identify permitted fields. `permission_denied` means access is blocked. `version` means the approved definition or stored schema differs. `not_found` can mean a missing type or row. On `offline`, `timeout` or `unavailable`, keep the input for later review. Never copy a failed write to shared workspace storage. Cancelling via `signal` stops waiting. A write already sent could have committed.

## Where the records live

A local workspace uses a device database shared across windows of that browser profile. Committed registrations and records survive disabling or reinstalling the extension. Clearing the browser profile can remove them. Regular note sync, note exports and document backups do not include this separate store. Converting to a cloud workspace leaves the original workspace on the device when it contains private records. The existing warning explains that data was left behind. Revoking access in [Review access](publishing.md#review-access) leaves the records intact. In a development build, **Settings → Plugins** also allows explicit data removal while the extension is off. Deleting the local workspace also removes the data and blocks late writes from other windows.

Connected workspaces store these rows separately in PostgreSQL. Normal record reads are online and no returned record bodies are cached by the host. A workspace can have up to 64 enrolled extensions. Limits include 32 types per extension and 32 KiB of values per row. The [shared defaults](./record-quotas.md) are 10,000 live records and 64 MiB per type. A shared type can issue up to 1,000,000 lifetime IDs. Local limits remain unchanged. The local size limit includes record metadata and the definition. The server counts the PostgreSQL JSON representation of the values. Both are subject to available storage.

Before upgrading a server, back up PostgreSQL and test restoration on an isolated database. Apply the complete ordered migration set from the candidate build before starting any API or worker that handles extension data. It includes records, authority, queries, files, references, workspace policies and durable changes. Back up these tables together with the workspace, including staged files, revisions, audit entries, events, outbox, approvals and retry receipts. Keep servers that lack policy checks away from these tables. When rolling back, stop those handlers and preserve the tables and definitions. Older hosts should leave them untouched. Do not copy records into the synchronized workspace map. No migration from note or extension storage runs automatically.

The test kit exercises local ID creation, permission changes and reopening through `test/integration/kit-scenarios.mjs`. The server's gateway tests use an owner, another owner session, a member and an outsider to exercise independent authorization, scoped uniqueness, concurrent writes and revocation.

## Query records

Check `record-query` and request `records.read`. The server requires a current enrollment and a view role. Call `prepare` as part of initial setup. Users who only read can open an existing collection. Both shared and local workspaces support small pages ordered by ID. Advanced filters, grouping, calculations and sorting require a connected workspace. A local workspace or an older server can return `unavailable` for those options. Keep the current selection so the user can retry.

```ts
import type { PluginContext, RecordQuery, WorkspaceInfo } from "@hashieh-ext/api";

export async function visibleSizes(ctx: PluginContext, ws: WorkspaceInfo, signal: AbortSignal) {
  if (!ctx.env.supports("record-query")) return "update-client";
  const selection: RecordQuery = {
    filters: [{ field: "size", op: "gte", value: 0 }],
    search: { fields: ["code"], text: "example" },
    sort: { by: "size", dir: "desc" },
    measure: "size",
    first: 20,
  };
  const page = await ctx.records.query(ws, "sample", selection, { signal });
  if (!page.next) return [page];
  const next = await ctx.records.query(ws, "sample", { ...selection, after: page.next }, { signal });
  return [page, next];
}
```

- Combine up to 12 filters. Every filter must match. Use `eq` for a typed scalar, `empty` for an absent field and `lt`, `lte`, `gt` or `gte` for numbers, durations and ISO calendar dates. Two bounds select a date range. An empty string is present. For text and URLs, `contains` and `search` use a literal substring after database lowercasing. The search matches any of up to six named text or URL fields. Multiple choices support `contains` with one stable option ID.
- Sort by one text, URL, date, boolean, single-choice, number or duration field. Missing values come last. Record IDs break ties. `first` accepts 1–50 with a default of 25. Pages can end early at 512 KiB. Read `next` to see whether more results remain.
- `total` counts all matching records. Group by one boolean, single choice or reference. More than 65 groups returns `limit`. Narrow the selection to reduce the number of groups. The `null` group represents missing values. Use `measure` on numbers or durations to get a sum, average and present and missing counts for the whole selection and each group. Zero counts as present. Missing values contribute nothing to the sum and are excluded from the average. An empty average is `null`. Results use JavaScript number precision.
- A denied field cannot be used to select, sort or group. A row with a narrower denial on any referenced field is excluded before these calculations. Other restricted fields are omitted. Use a separate export approval to create an archive.
- Reuse the same selection with `after`. A changed visible revision, access policy, native permission generation or selection invalidates the cursor. Discard old pages and restart on `stale`. Send the previous `snapshot` with no cursor to verify the result is still current. Each page rechecks permission. Cancel with an abort signal. A local position ends on reload or loss of the read grant. A server position can survive a reload or renewed personal consent if the server still authorizes the same selection.

The server migration adds a PostgreSQL GIN index on stored values. It doesn't rewrite workspace maps. On rollback, keep incompatible extension handlers and writers stopped and retain the complete database backup. The additive index is safe to retain. Removing only this index later affects performance and preserves data. Keep backups of the record tables with the workspace backup.


## Validate changes and link records

Use `record-rules` and `record-references`. Register these definitions alongside the types they reference during synchronous configure. A reference holds a UUID in the same workspace and extension. Prepare both types before writes. An inverse lookup uses a filter on the reference. Changing a label or record name preserves the link.

```ts
import type { RecordType } from "@hashieh-ext/api";

export const linked: RecordType = {
  type: "entry",
  version: 1,
  fields: [
    { key: "state", kind: "choice", options: ["a", "b"], required: true },
    { key: "size", kind: "number" },
    { key: "source", kind: "reference", targetType: "entry" }
  ],
  checks: {
    version: 1,
    rules: [
      { kind: "transition", field: "state", initial: ["a"],
        edges: [{ from: "a", to: "b", role: "admin" }] },
      { kind: "requiredIf", field: "size", when: "state", equals: "b" },
      { kind: "related", field: "source", targetField: "state", oneOf: ["a"] }
    ]
  }
};
```

Rules version 1 allows 32 checks. Only one of each kind may govern a field. Each transition applies to a required choice with explicit initial values and up to 128 directed edges. Keeping the same value is allowed. A required condition tests a boolean or single choice. A related condition tests a single choice in the linked record. Unknown targets, option IDs and versions fail registration. References cannot point to the source row itself or serve as unique fields.

`validate` checks a proposed complete creation locally. It cannot confirm unique values, the caller's current role or a target's existence. Each write and each reviewed edit uses the actual actor. The storage transaction checks the proposed record against the current row and resolves targets again. A target can change later. That change never rewrites another row. The next edit of a dependent row must satisfy its conditions or clear the optional link. Resolve `reference` errors by selecting an existing target. For `transition` or `condition`, reload current values and choose an allowed change.

A user who cannot read the target does not get its ID. Search and aggregate results also omit relationships to hidden targets. A write dependent on an inaccessible condition can return `permission_denied`. Writes to independent fields preserve unmodified private links. Filters on a reference match the target ID. Group by that field to count or measure inbound relationships. Missing optional links form the null group.

The server keeps an inverse index and foreign keys in `extension_record_references`. Preserve that table and the record store together during backup. Before rollback, stop writers and retain a backup of all affected definitions, rows and links. A server without these rules must leave these types unavailable. Never remove validation checks in place to open data on an older server.


For multiple changes, use [reviewed bulk changes](./record-bulk.md) for per-row results or [record transactions](./record-transactions.md) for an online all-or-nothing commit. [Portable archives](./record-archives.md) carry mapped fields, references and attached files across workspaces.


See [history and live queries](./record-history.md) for cursors, incremental updates, history permissions and retention.


## Drafts for shared workspaces

Check `ctx.env.supports("record-drafts")` and request `records.read`, `records.write` and `records.drafts`. Use a released installation with a signed-in workspace. A local workspace can already save directly and returns `unavailable` for this queue. On a client without the feature, keep the editor open. Never put a private proposal in the workspace map.

```ts
import type { PluginContext, RecordBulkChange, Workspace } from "@hashieh-ext/api";

export async function saveDraft(ctx: PluginContext, ws: Workspace, change: RecordBulkChange) {
  if (!ctx.env.supports("record-drafts")) return null;
  const draft = await ctx.records.drafts.queue(ws, change);
  return draft.token;
}

export async function reviewDraft(ctx: PluginContext, ws: Workspace, token: string) {
  if (!ctx.env.supports("record-drafts")) return null;
  const drafts = ctx.records.drafts;
  const proposed = await drafts.recover(ws, token);
  const outcome = await drafts.submit(ws, token);
  return { proposed, outcome };
}
```

- `queue` saves one immutable create or conditional update without a network request. Supply only the fields being edited. Use a fresh ID for a create and the last read version for an update. The host checks types. Uniqueness, relationships, transitions and authorization are checked again by the server on submission. Stage files separately after reconnecting.
- `list` exposes the token, creation time and state only. It never returns stored record bodies. Keep the token and label the edit as pending. The device holds at most 32 drafts per server, workspace, account, installation and approved release. Each must fit a 64 KiB transaction. The collection has its own record size limits.
- `recover` requires a connection and fresh permission to view references and write the proposed fields. It returns the original proposal, including its original expected version. After a conflict, read the current row separately and let the user reconcile the edits before creating a replacement. A changed policy or incompatible definition can prevent recovery. No draft is sent automatically.
- `submit` uses the reviewed [atomic operation](./record-transactions.md) and returns its result. Only a committed change removes the draft. A declined prompt returns it to `pending`. Reload the list after an error. Reconcile `conflict`, and check access or field validation for `blocked`. Another attempt can hold `review` for up to four minutes after a crash. Retry `uncertain` with the same token while the receipt is valid. The retry key expires 30 days after the attempt started. After expiry, read the destination and reconcile it manually before proposing a new edit.
- `discard` asks for confirmation even offline. It removes that draft from this device and cannot reverse a dispatched request. Revoking any of the three device grants invalidates the queue immediately and requests storage cleanup. When database enumeration is unavailable, inaccessible entries can remain until device data is cleared. A different account, server or release cannot open these drafts. Disabling the extension preserves them on the device. Resolve drafts before an upgrade, uninstall or profile reset. They contain user inputs only, are excluded from exports and are never copied to PostgreSQL by a backup or restore.

## Removing a record

Check `ctx.env.supports("record-removal")`. Pass the current row to `ctx.records.remove(ws, row)` with `records.read`, `records.write`, `records.delete` and the file write grant for types with attachment fields. On the server the actor also needs delete and view rights on the record and fields. Removing an item with an incoming reference or a relationship requires unlinking first. Missing access to check those links can prevent removal. Read the row again on `stale`. The built-in review shows the exact row on every attempt and returns `"cancelled"` or `"removed"`.

Removal releases the stored files, staged uploads and unique values. Both stores retire the ID so no old link or later upload can attach to a replacement. A connected workspace retains the authorized history until [its retention deadline](./record-history.md). Keep `extension_record_removed` with all record tables during backup, restoration and rollback. Stopping or removing a package does not delete shared records.
