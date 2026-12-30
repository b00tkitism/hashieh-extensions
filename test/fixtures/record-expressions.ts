import type {
  ConfigureHost, PluginContext, RecordBucket, RecordData, RecordDimension,
  RecordExpression, RecordGroupPage, RecordInterval, RecordPath, RecordQuery,
  RecordSample, RecordSnapshot, RecordSnapshotRequest, RecordType, WorkspaceInfo,
} from "@hashieh-ext/api";

const schemas = [
  { type: "sensor", run: "station", group: "region", choices: ["coast", "ridge"], flag: "outdoor",
    when: "measured", amount: "temperature", parent: "calibratedFrom", kind: "number" },
  { type: "asset", run: "collection", group: "medium", choices: ["film", "print"], flag: "licensed",
    when: "released", amount: "duration", parent: "adaptedFrom", kind: "duration" },
] as const;

export function configureExpressions(host: ConfigureHost) {
  for (const fields of schemas) {
    const { type, run, group, choices, flag, when, amount, parent, kind } = fields;
    const spec: RecordType = {
      type, version: 1,
      fields: [
        { key: run, kind: "text", required: true },
        { key: group, kind: "choice", options: choices },
        { key: flag, kind: "boolean" },
        { key: when, kind: "date" },
        { key: amount, kind },
        { key: parent, kind: "reference", targetType: type },
      ],
    };
    host.registerRecordType?.(spec);
  }
}

export function recordExpressionsFixture(ctx: PluginContext, workspace: () => WorkspaceInfo) {
  return {
    async checkRecordExpressions() {
      const ws = workspace(), api = ctx.records;
      if (!ctx.env.supports("record-expressions") || !ctx.env.supports("record-groups") ||
        !ctx.env.supports("record-paths") || !ctx.env.supports("record-as-of") ||
        !ctx.permissions.has("records.history")) throw new Error("Missing record features");
      const opts = { signal: new AbortController().signal };
      const rejected = (e: { code: string }) => e.code;
      const results = [];
      for (const { type, run, group, choices, flag, when, amount, parent } of schemas) {
        const batch = api.allocateId();
        await api.prepare(ws, type);
        const all: RecordExpression = { field: run, op: "eq", value: batch };
        const oversize: RecordExpression = { op: "or", terms: Array.from({ length: 9 }, () => all) };
        const invalid = await api.query(ws, type, { where: oversize }).then(() => "accepted", rejected);
        const period: RecordInterval = "month";
        const grouping: RecordDimension[] = [{ field: group }, { field: flag }, { field: when, bucket: period }];
        const query: RecordQuery = {
          first: 1, grouping, groupFirst: 1, measure: amount, sort: { by: amount, dir: "asc" },
          where: {
            op: "and", terms: [all, { op: "or", terms: [
              { field: flag, op: "eq", value: true },
              { op: "not", term: { field: amount, op: "empty" } },
            ] }],
          },
        };
        if (ws.kind !== "cloud") {
          results.push({ type, invalid,
            current: await api.query(ws, type, query).then(() => "accepted", rejected),
            past: await api.asOf(ws, type, { at: 0 }).then(() => "accepted", rejected),
          });
          continue;
        }
        const rows: RecordData[] = [];
        for (const [i, value] of [0, 4, 9, undefined].entries()) {
          const outcome = await api.create(ws, { type, id: api.allocateId(), values: {
            [run]: batch, [group]: choices[i < 2 ? 0 : 1], [flag]: i < 2,
            [when]: ["2024-02-01", "2024-02-29", "2024-03-01", "2024-04-01"][i],
            ...(value !== undefined ? { [amount]: value } : {}),
            ...(i === 1 || i === 2 ? { [parent]: rows[i - 1].id } : {}),
          } });
          if (outcome.status !== "ok") throw new Error("Sample record rejected");
          rows.push(outcome.record);
        }
        const first = await api.query(ws, type, query, opts);
        if (!first.next || !first.buckets?.next) throw new Error("Missing independent continuations");
        const second = await api.query(ws, type, { ...query, after: first.next, groupAfter: first.buckets.next });
        if (!second.next || !second.buckets) throw new Error("Missing continuation");
        const third = await api.query(ws, type, { ...query, after: second.next });
        const paths = [];
        for (const direction of ["forward", "reverse"] as const) {
          const path: RecordPath = { kind: "reference", type, field: parent, direction };
          const target = rows[direction === "forward" ? 0 : 2];
          const answer = await api.query(ws, type, { where: {
            op: "exists", path, where: { op: "exists", path, where: { op: "id", value: target.id } },
          } });
          paths.push(answer.total === 1 && answer.items[0]?.id === rows[direction === "forward" ? 2 : 0].id);
        }
        const change = await api.update(ws, rows[0], { [amount]: 5 });
        if (change.status !== "ok") throw new Error("Sample edit rejected");
        const events = await api.history(ws, type, { id: rows[0].id });
        if (events.status !== "page" || events.events.length !== 2) throw new Error("Missing sample history");
        const [start, at] = events.events.map(e => e.at);
        const input: RecordSnapshotRequest = {
          at, query: { where: { op: "id", value: rows[0].id }, measure: amount }, series: [start, at],
        };
        const old: RecordSnapshot = await api.asOf(ws, type, input, opts);
        if (old.status !== "snapshot") throw new Error("Unexpected coverage gap " + old.reason);
        const gap = await api.asOf(ws, type, { ...input, series: [0] });
        const groups: RecordGroupPage = first.buckets;
        const buckets: RecordBucket[] = [...groups.items, ...second.buckets.items];
        const series: RecordSample[] = old.series;
        results.push({
          type, invalid, total: first.total, paths,
          amounts: [first, second, third].map(p => p.items[0]?.values[amount]),
          grouped: buckets.map(b => [b.path, b.parents, b.count, b.measures?.sum]),
          groups: groups.total, last: !second.buckets.next && !third.next,
          expired: gap.status === "gap" ? gap.reason : "accepted",
          changed: await api.query(ws, type, { ...query, groupAfter: groups.next }).then(() => "accepted", rejected),
          point: old.at === at && old.page.total === 1 && old.page.items[0]?.values[amount] === 5,
          series: series.map((item, i) => [item.at === events.events[i].at, item.total, item.measures?.sum]),
        });
      }
      return results;
    },
  };
}
