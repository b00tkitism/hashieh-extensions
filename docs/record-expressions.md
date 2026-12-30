# Filter, group and reconstruct records

Start with a [prepared record type](./structured-records.md) on an authorized release in a connected workspace. Check each client feature you use. `records.read` and the workspace `view` action are required throughout. Point queries additionally require `records.history` and the `history` action. A server must understand the requested operations and have the corresponding database migrations. Local collections retain simple pages ordered by ID.

| Feature | Public API |
| --- | --- |
| `record-expressions` | `ctx.records.query` with `where` |
| `record-paths` | Existence tests in `where` |
| `record-groups` | `grouping`, `groupFirst`, `groupAfter` and returned `buckets` |
| `record-as-of` | `ctx.records.asOf` with optional historical checkpoints |

## Choose the rows

Suppose a collection has a boolean field named `enabled`, a choice named `region`, a date named `sampled` and a numeric field named `value`. This query includes every enabled reading with an absent or nonnegative value.

```ts
import type {
  PluginContext, RecordQuery, Workspace,
} from "@hashieh-ext/api";

export async function totals(
  ctx: PluginContext, workspace: Workspace, type: string, signal?: AbortSignal,
) {
  if (!ctx.env.supports("record-expressions") ||
      !ctx.env.supports("record-groups")) return "update-client";
  const query: RecordQuery = {
    where: { op: "and", terms: [
      { field: "enabled", op: "eq", value: true },
      { op: "not", term: { field: "value", op: "lt", value: 0 } },
    ] },
    measure: "value",
    grouping: [{ field: "region" }, { field: "sampled", bucket: "month" }],
    first: 1, groupFirst: 20,
  };
  const page = await ctx.records.query(workspace, type, query, { signal });
  const result = [...(page.buckets?.items ?? [])];
  let next = page.buckets?.next;
  while (next) {
    const more = await ctx.records.query(workspace, type, {
      ...query, groupAfter: next,
    }, { signal });
    result.push(...(more.buckets?.items ?? []));
    next = more.buckets?.next;
  }
  return result;
}
```

- Combine `where`, the existing flat `filters` and `search` by conjunction. Use `and` or `or` with 1–8 terms, `not` with one term, `id` with an exact record UUID, a typed field predicate or an existence test.
- Only `empty` succeeds on an absent field. Negating a failed comparison returns true even on an absent field. Empty text, false and zero are present values. An explicitly cleared field becomes absent.
- All branches undergo authorization first, including alternatives and negated terms. A globally denied field causes `permission_denied`. A row whose field is restricted is excluded from that selection before evaluating the expression. Counts, measures, sorting and pagination all use the same authorized selection.
- An expression allows 32 nodes, six levels including the root and 16 KiB of serialized UTF-8 JSON. The separate flat list still accepts up to 12 predicates. Invalid field/operator combinations, excessive complexity and malformed values produce `invalid`.
- Continue records with `after: page.next`. Ties in a field sort break by stable record ID. A changed visible result invalidates continuations. On `stale`, discard previous pages and restart. Keep the query and account fixed while paging.

## Follow declared links

For a self-reference named `parent`, this selection finds rows with a readable parent whose own readable parent has the supplied ID.

```ts
import type { PluginContext, RecordPath, Workspace } from "@hashieh-ext/api";

export function grandchildren(
  ctx: PluginContext, ws: Workspace, type: string, id: string,
) {
  if (!ctx.env.supports("record-paths")) return null;
  const path: RecordPath = { kind: "reference", type, field: "parent", direction: "forward" };
  return ctx.records.query(ws, type, {
    where: { op: "exists", path, where: {
      op: "exists", path, where: { op: "id", value: id },
    } },
  });
}
```

For references and declared record-to-record edges, `type` identifies the next record type. `forward` follows a field or an edge from source to target. `reverse` starts on the target. An edge path also specifies the declaring type in `owner` and the declaration in `key`. Native documents and blocks use [the relationship API](./record-relationships.md) with their own permission checks.

Omitting the inner `where` tests whether any permitted path exists. A hidden or absent counterpart cannot satisfy that path. Every intermediate row needs current read access. Multiple paths to a match count the starting row once. A cycle in ordinary references or edges can visit a record again only through the steps written in the expression. A hierarchy path follows `ancestors` or `descendants` through 1–8 generations, excluding the starting row. Hierarchies reject cycles on write. Each expression allows four paths and 12 traversal steps in total, charging a hierarchy path its requested depth.

## Read the groups

Request one to three dimensions using `grouping`. Each item in `buckets.items` represents a distinct path, with a record count and optional numeric measures. For a three-part path, `parents` contains the count under its first key and the count under its first two keys. These counts include matches on other pages. `buckets.total` counts paths. The page's `total` counts records.

- Group on a single choice, boolean, reference, number, duration or date. Each missing dimension produces a null key. Keys sort in ascending database order, outermost first and null last.
- Dates are calendar values. Use `day`, `week`, `month`, `quarter` or `year` for their start date. Weeks begin Monday. A clock dimension such as `{ clock: "createdAt", bucket: "day", zone: "Asia/Tehran" }` uses the server's IANA time zone rules at each instant. The other clock is `updatedAt`. The default zone is UTC.
- Use `measure` with a number or duration. Missing values contribute to the missing count. The average of no present values is null and their sum is zero. Values use JavaScript number precision. A multidimensional sum outside the safe magnitude fails with `limit`.
- Request 1–50 paths per page with `groupFirst`, default 25. Send `buckets.next` as `groupAfter`. Record and path continuations advance independently. The older `groupBy` still returns a single unpaged group list and cannot be combined with `grouping`.
- [Saved views](./record-views.md) preserve the typed query within their 4 KiB definition limit. Pass paging options only to `views.open`. Include the view version as `expected` on every continuation. A protected literal or unreadable nested field can hide a saved view. A live query watches the first page.
- Each continuation uses another [query allowance](./record-quotas.md). For large selections, display one group page at a time and let the user request the next one.

### Total the visible children of one record

For a reference named `parent` and a numeric field named `estimate`, use the child type as the query root. The measure includes all matching visible records, even with a one-row result page.

```ts
import type { PluginContext, Workspace } from "@hashieh-ext/api";

export async function visibleTotal(
  ctx: PluginContext, ws: Workspace, type: string, parentId: string,
) {
  if (!ctx.env.supports("record-query")) return;
  const page = await ctx.records.query(ws, type, {
    first: 1,
    filters: [{ field: "parent", op: "eq", value: parentId }],
    measure: "estimate",
  });
  return page.measures;
}
```

Group the child type on `parent` to compare many parents. Repeat the query after moves, removals and access changes or use `watchQuery` for the first page. Treat a missing group as no visible inputs. It cannot establish whether a hidden parent exists. Do not copy a privileged reader's total into a field visible to everyone.

## Ask about a past state

```ts
import type { PluginContext, Workspace } from "@hashieh-ext/api";

export async function compare(
  ctx: PluginContext, ws: Workspace, type: string, earlier: number, at: number,
) {
  if (!ctx.env.supports("record-as-of")) return "update-client";
  const result = await ctx.records.asOf(ws, type, {
    at, query: { measure: "value" }, series: [earlier, at],
  });
  if (result.status === "gap") return result.reason;
  return result.series.map(s => ({ at: s.at, rows: s.total, sum: s.measures?.sum }));
}
```

Use inclusive UTC epoch milliseconds, at or before server time. For a transaction with several events the last event time defines the cut for all its effects. Request up to 12 strictly increasing checkpoints at or before `at`. The page describes the state at `at`. Each series item gives the matching total and requested measures at one checkpoint. A page may be empty only when coverage is known. Existence tests need today's relationship index and are rejected for historical queries.

Each request checks current view and history rights before returning any material. Past revisions are read-only. Deleted unscoped rows can appear under current ID restrictions. A deleted scoped row no longer has a trusted access path and is omitted. After a scope move the current access path controls earlier values. Never infer earlier rights from the snapshot.

The server projects earlier keys through the verified [migration ledger](./record-migrations.md) into today's schema. Newly introduced optional fields remain absent until written. A rollback must preserve the existing migration guarantees. The retained original events remain unchanged.

Coverage starts when the type is prepared or the historical-query migration is applied, whichever is later. [Retention](./record-history.md#review-retention) defaults to 30 days within operator bounds. A request returns a single `gap` if any requested point is expired, evidence is missing or the schema chain cannot be established. The corresponding reasons are `expired`, `missing` and `schema`. Display missing coverage explicitly. Never replace a gap with an empty chart or zero.

## Operations

Deploy `20261230110000_extension_query_paths` after the record, relationship and history migrations. Keep the record tables, scope and release policies, relationship indexes, migration ledger, audit and event journal consistent during backup and restore. Stop newer operations before reverting handlers and retain the additive data. A server without these handlers can reject the request as unsupported. Keep the requested selection for retry on `offline`, timeouts or temporary unavailability. On a confirmed denial remove data shown under the previous rights.

Equality and multi-choice membership use the JSON containment index. References and edges use the workspace, extension, declaration and endpoint indexes in either direction. A hierarchy walk computes a bounded frontier once for the selection. Substring search, ranges, grouping and custom sort may still scan the type. The default is 10,000 live rows per type. Shared workspaces can use [higher operator limits](./record-quotas.md). Prefer selective equality or path conditions and request only the checkpoints you need.
