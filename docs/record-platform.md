# Shared record capabilities

Use these additions with the [structured record store](./structured-records.md) in SDK 1.1.0. They extend existing methods. Each row has an independent client feature name. The names identify support in a build and do not assign a role or enable an operator service.

The [follow-up guide](./record-followup.md) covers the 13 additions, including delegated administration, expanded approvals, persistent caching on supported clients and native background delivery.

## Before the first request

1. Register the type in synchronous `configure()`. Declare required features and the relevant permissions in the package manifest. Use `ctx.env.supports(name)` for optional behavior. A missing feature requires a client update or a different operation.
2. Check local grants with `ctx.permissions.has(name)`. An administrator enrolls the exact release and policy in the connected workspace. Preparing a type needs `records.manage`. An installed package can still have no access to a particular record.
3. Check live availability through the chosen operation. Local storage does not provide the shared worker, review or policy services. Handle `unavailable` for an unsupported operation or missing service, `offline` for a disconnected client where reported, and `permission_denied` for lost access. A configured channel may separately report disabled or unsupported transport.
4. Keep edits for review after a stale revision. Use the same retry key to resolve an uncertain transaction. Never turn a failed authorization into a local write or replay an external side effect under a new identity.

## Find a contract

Method names below are relative to `ctx.records`. Start with `records.read`. The table lists additional grants for each operation. Request a conditional grant only when your extension uses that action. The linked guides cover workspace roles, field access and review. Server roles, native access and current workspace rules apply throughout.

| Guide | Client feature | API | Additional grants | Operational behavior |
| --- | --- | --- | --- | --- |
| [Z04 · Workspace fields](./record-custom-fields.md) | `record-custom-fields` | `loadFields`, `authorize` | `records.authorize`, `records.manage` for review, `records.write` for migration | Connected opt-in. The same release can use different approved optional fields in each workspace. |
| [X01 · Scoped counters](./record-scopes.md) | `record-counters` | `create`, `commit` | `records.write` | Counter issuance belongs to a successful create. Reuse its identity on retry. |
| [X02 · Membership by scope](./record-scopes.md) | `record-scopes` | `authorize`, `policyRevision` | `records.authorize` | An administrator sets memberships within the current release and native roles. |
| [X03 · Permission inheritance](./record-scopes.md) | `record-inheritance` | `hierarchy.move` | `records.write` | Only the declared containment path conveys rights. Recheck both ends of a move. |
| [X04 · Validation rules](./record-scopes.md) | `record-runtime-checks` | `authorize`, `policyRevision` | `records.authorize` | Review a policy revision before publishing. The server applies it to every writer. |
| [X05 · Transitions](./record-scopes.md) | `record-transitions` | `authorize`, `update` | `records.authorize` for policy, `records.write` for edits | Use stable choices. A retired choice can remain on a record until it leaves that state. |
| [X06 · Mandatory approvals](./record-approvals.md) | `record-guards` | `approvals` | `members.read`, `records.approve`, `records.write` for proposals | A decision binds the exact proposal, scope, revision and policy. Changes require a fresh decision. |
| [X07 · Committed event triggers](./record-jobs.md) | `record-triggers` | `jobs.schedule`, `jobs.replay` | `records.manage`, `records.jobs`, `records.write`, `records.history` and the X08 grants for each step | An approved worker consumes committed events with a durable cursor. |
| [X08 · Conditions and action steps](./record-jobs.md) | `record-conditions` | `jobs.schedule` | `records.manage`, `records.jobs`, `records.write`, `records.history` for triggers, `records.share` for mapping values, `records.notify` for alerts, `records.export` and `records.connections` for requests | Review declarative mappings and the identity that runs the approved steps. |
| [X09 · Calendar schedules](./record-jobs.md) | `record-recurrence` | `jobs.occurrences` | `records.manage`, `records.jobs` for previews, plus `records.write` to schedule | Preview the timezone and end conditions before scheduling. |
| [X10 · Notification recipients](./record-delivery.md) | `record-recipients` | `delivery.change` | `records.notify` | A follow is personal. A matching selector still requires consent and current access. |
| [X11 · Browser push](./record-notifications.md) | `record-push` | `delivery.push` | `records.notify` | Check transport status first. Enable in a supported browser through an explicit user gesture. |
| [X12 · Operator webhook mappings](./record-connections.md) | `record-adapters` | `connections.available`, `connections.change` | `records.manage`, `records.connections`, `records.write` for incoming fields, `records.export` for outgoing fields | The operator supplies private profiles. Incoming and outgoing fields require separate grants. |
| [X13 · Bidirectional sync](./record-reconciliation.md) | `record-reconciliation` | `connections.progress`, `connections.reconcile` | `records.manage`, `records.connections`, `records.sync` for setup, progress and reconciliation, `records.write` to receive or accept changes, `records.export` to send or keep local changes, `records.delete` to enable or accept remote deletion or keep a local deletion | Choose which side to retain when revisions diverge. Incoming deletion also requires deletion rights. |
| [X14 · Nested filters](./record-expressions.md) | `record-expressions` | `query` | — | Use bounded predicates over readable fields. |
| [X15 · Relationship filters](./record-expressions.md) | `record-paths` | `query` | — | Every hop requires visibility. Use the live index for existence predicates. |
| [X16 · Grouped results](./record-expressions.md) | `record-groups` | `query` | — | Page aggregate buckets independently of records. |
| [X17 · Effective quotas](./record-quotas.md) | `record-quotas` | `quotas` | Basic read access for limits, `records.authorize` to change policy | Restrict usage figures to authorized administrators and plan recovery before raising limits. |
| [X18 · Historical snapshots](./record-expressions.md) | `record-as-of` | `asOf` | `records.history` | Handle an incomplete interval explicitly. Missing history supplies no count. |
| [X19 · Atomic edits](./record-transactions.md) | `record-mixed-transactions` | `commit`, `receipt` | `records.write`, `records.delete` for removal, `records.share` to create links, `records.files.write` for attachment changes or deleting a record whose type declares attachments | A single review covers the final records and their typed links in one store. |
| [X20 · Temporary offline access](./record-offline.md) | `record-offline` | `cache` | `records.offline` for reads, plus `records.write` and `records.drafts` to queue edits | Cache only approved fields in the current session. A disconnected device learns revocations on reconnect. |
| [X21 · Resumable jobs](./record-jobs.md) | `record-batches` | `jobs.batch`, `jobs.cancelRun` | `records.manage`, `records.jobs`, `records.write` to start, resume or retry | Track committed chunks and remaining work through a pause or worker restart. |
| [X22 · Stable submission endpoints](./record-submissions.md) | `persistent-submissions` | `submissions.renew`, `submissions.rotate` | `records.manage`, `records.submissions`, `records.write` | A stable address still needs a current grant and an active credential. |
