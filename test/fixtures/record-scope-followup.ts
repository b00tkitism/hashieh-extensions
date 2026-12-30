import type {
  ConfigureHost, PluginContext, RecordAccessScope, RecordChoiceOption, RecordData,
  RecordPolicy, RecordScopeChange, RecordScopePage, RecordType, WorkspaceInfo,
} from "@hashieh-ext/api";

const samples = [
  { type: "sampleTube", field: "condition", site: "cabinet", counter: "tube" },
  { type: "parcelBag", field: "stage", site: "depot", counter: "bag" },
] as const;
const initial: RecordChoiceOption[] = [
  { id: "before", label: "Before" },
  { id: "next", label: "Next" },
];

export function configureScopeFollowup(host: ConfigureHost) {
  for (const { type, site, field, counter } of samples) {
    const schema: RecordType = {
      type, version: 1,
      scope: { field: site, counters: [{ key: counter }, { key: "privateSequence" }] },
      fields: [
        { key: site, kind: "text", required: true },
        { key: field, kind: "choice", required: true, options: ["before"], runtimeChoices: true },
      ],
    };
    host.registerRecordType?.(schema);
  }
}

export function scopeFollowupFixture(ctx: PluginContext, workspace: () => WorkspaceInfo) {
  const api = ctx.records;
  const tag = api.allocateId().slice(0, 8);
  const scope = "primary" + tag;
  const secondary = "secondary" + tag;
  const writer = "operator" + tag;
  const lead = "lead" + tag;
  const rows = new Map<string, RecordData>();
  let page: RecordScopePage | undefined;
  return {
    async setupScopeFollowup() {
      const ws = workspace();
      if (!ctx.env.supports("record-delegates") || !ctx.env.supports("record-choices") ||
          !ctx.env.supports("record-scope-limits") || !ctx.env.supports("record-counter-visibility"))
        throw new Error("Missing scope administration features");
      if (ws.kind !== "cloud") return api.scopeMembers(ws, { scope }).then(
        () => "unexpected", (e: { code: string }) => e.code);
      const current = await api.policy(ws);
      const prior: RecordPolicy = current?.policy ?? {
        enabled: true, roles: [{ key: "admin", actions: ["view", "create", "change", "administer", "automate", "history"] }],
        bindings: [{ native: "admin", role: "admin" }], restrictions: [],
      };
      const admin = prior.bindings.find(b => b.native === "admin" && prior.roles.some(
        r => r.key === b.role && r.actions.includes("administer")));
      if (!admin) throw new Error("Expected the disposable record administrator");
      const grant = { role: writer, native: "admin" } as const;
      const principal = { role: writer, accountId: "synthetic-lead" };
      const place: RecordAccessScope = {
        key: scope, bindings: [grant, principal],
        delegates: [{
          id: lead, accountId: principal.accountId, actions: ["membership"],
          roles: [writer], expiresAt: Date.now() + 300000, descendants: true,
        }],
        choices: samples.map(({ type, field }) => ({ type, field, options: initial })),
        counterReaders: samples.map(({ type, counter }) => ({ type, counter, roles: [writer] })),
      };
      const policy: RecordPolicy = {
        ...prior, roles: [...prior.roles, { key: writer, actions: ["view", "create", "change"] }],
        bindings: [...prior.bindings, grant, principal],
        scopes: [...(prior.scopes ?? []), place, { key: secondary, parent: scope, bindings: [admin] }],
      };
      const published = await api.authorize(ws, { expected: current?.policyVersion ?? null, policy });
      return published === "cancelled" ? published : published.policyVersion;
    },
    async prepareScopeFollowup() {
      const ws = workspace();
      page = await api.scopeMembers(ws, { scope, first: 1 });
      if (!page.next) throw new Error("Missing second page");
      const second = await api.scopeMembers(ws, { scope, first: 1, after: page.next });
      const results = [];
      for (const { type, site, field, counter } of samples) {
        await api.prepare(ws, type);
        const here = await api.choiceValues(ws, { scope, type, field });
        const there = await api.choiceValues(ws, { scope: secondary, type, field });
        const row = await api.create(ws, {
          type, id: api.allocateId(), values: { [site]: scope, [field]: "next" },
        });
        if (row.status !== "ok") throw new Error("Synthetic creation failed");
        rows.set(type, row.record);
        const count = row.record.counters;
        const selection = { filters: [{ field: site, op: "eq" as const, value: scope }] };
        const query = await api.query(ws, type, selection);
        const watched = await new Promise<RecordData>((resolve, reject) => {
          const stream = api.watchQuery(ws, type, selection, ({ page }) => {
            const item = page.items.find(r => r.id === row.record.id);
            if (item) resolve(item);
            else reject(new Error("Missing synthetic row in live query"));
            stream.dispose();
          }, { signal: AbortSignal.timeout(15000) });
          void stream.closed.then(reason => reject(new Error("Scope watch closed " + reason)));
        });
        const report = await api.quotas(ws, type);
        results.push({
          type, choices: [here.options.length, there.options.length],
          assigned: count?.[counter] === 1 && count.privateSequence === undefined &&
            query.items[0]?.counters?.[counter] === 1 && query.items[0].counters?.privateSequence === undefined &&
            watched.counters?.[counter] === 1 && watched.counters?.privateSequence === undefined,
          limits: report.limits.scopes > 0 && report.limits.scopeBindings > 0,
        });
      }
      return { results, next: second.items[0]?.accountId === "synthetic-lead" && !second.next };
    },
    async editScopeFollowup(operation: "member" | "options") {
      const ws = workspace();
      const { policyVersion } = await api.scopeMembers(ws, { scope });
      const change: RecordScopeChange = operation === "member"
        ? { kind: "add", role: writer, accountId: "synthetic-reader" }
        : { kind: "choices", type: samples[0].type, field: samples[0].field, options: [
          { id: "released", label: "Released" },
          { id: "next", label: "Next", retired: true },
          { id: "before", label: "Renamed" },
        ] };
      const result = await api.updateScope(ws, { scope, expected: policyVersion, change });
      return result === "cancelled" ? result : result.policyVersion;
    },
    async verifyScopeFollowup() {
      const ws = workspace();
      const { type, field, site } = samples[0];
      const saved = rows.get(type);
      if (!saved || !page?.next) throw new Error("Missing previous state");
      const stale = (error: { code: string }) => error.code;
      const cursor = await api.scopeMembers(ws, { scope, after: page.next }).then(() => "unexpected", stale);
      const current = await api.scopeMembers(ws, { scope });
      const set = await api.choiceValues(ws, { scope, type, field });
      const latest = await api.get(ws, { type, id: saved.id });
      const old = await api.create(ws, { type, id: api.allocateId(), values: { [site]: scope, [field]: "next" } });
      const revised = await api.update(ws, latest, { [field]: "released" });
      return {
        cursor, member: current.items.some(b => b.accountId === "synthetic-reader"),
        options: set.options.map(o => [o.id, o.label, !!o.retired]),
        prior: latest.values[field], retired: old.status === "invalid" && old.issues[0]?.code,
        selected: revised.status === "ok" && revised.record.values[field],
      };
    },
  };
}
