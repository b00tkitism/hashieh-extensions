import type {
  ConfigureHost, PluginContext, RecordAccessScope, RecordApprovalDraft, RecordData,
  RecordPolicy, RecordSchedule, RecordType, RecordValues, WorkspaceInfo,
} from "@hashieh-ext/api";

const examples = [
  { type: "archivePhoto", group: "library", parent: "album", ref: "cover", relation: "copies", file: "image", order: "position" },
  { type: "railStop", group: "region", parent: "station", ref: "transfer", relation: "connections", file: "map", order: "distance" },
] as const;
type Example = typeof examples[number];
type Row = { id: string; version: string };
type Session = { source: Row; target: Row; peer: Row; child: Row; tracker: Row; request: string; staged?: string; link?: RecordSchedule; root?: RecordSchedule };
const code = (error: { code: string }) => error.code;

export function configureReviewFollowup(host: ConfigureHost) {
  for (const { type, group, parent, order, file, ref, relation } of examples) {
    const schema: RecordType = {
      type, version: 1,
      scope: { field: group, inherit: true },
      hierarchy: { parent, order },
      relationships: [{ key: relation, from: "record", to: "record", fromType: type, toType: type, cardinality: "many-to-many" }],
      fields: [
        { key: group, kind: "text" },
        { key: parent, kind: "reference", targetType: type },
        { key: order, kind: "number", required: true },
        { key: ref, kind: "reference", targetType: type },
        { key: file, kind: "attachment" },
        { key: "title", kind: "text" },
        { key: "processed", kind: "boolean" },
        { key: "finished", kind: "boolean" },
      ],
    };
    host.registerRecordType?.(schema);
  }
}

export function reviewFollowupFixture(ctx: PluginContext, workspace: () => WorkspaceInfo) {
  const api = ctx.records;
  const tag = api.allocateId().slice(0, 8);
  const local = "origin" + tag, destination = "arrival" + tag, other = "unrelated" + tag;
  const owner = "writer" + tag, reader = "reviewer" + tag;
  const sessions = new Map<string, Session>();
  let reviewer: string;
  const session = (type: string) => {
    const value = sessions.get(type);
    if (!value) throw new Error("Missing synthetic records");
    return value;
  };
  const entry = async (e: Example, values: RecordValues): Promise<RecordData> => {
    const result = await api.create(workspace(), {
      type: e.type, id: api.allocateId(), values: { [e.order]: 1, title: e.type, ...values },
    });
    if (result.status !== "ok") throw new Error("Invalid synthetic record");
    return result.record;
  };
  return {
    async beginReviewFollowup() {
      if (!["record-expanded-guards", "record-selective-authorization", "record-file-limits",
        "record-retention", "record-capacity", "record-job-chains", "record-schedule-capacity"]
        .every(feature => ctx.env.supports(feature))) throw new Error("Missing review contract");
      const ws = workspace();
      if (ws.kind !== "cloud") return api.approvals.pending(ws, examples[0].type).then(() => "unexpected", code);
      const member = ctx.user.current();
      const others = await ctx.people.search(ws, { limit: 20 });
      const who = others.items.find(person => person.id !== member?.id);
      if (!member || !who) throw new Error("Expected a second fixture member");
      reviewer = who.id;
      return { local, destination, other, reviewer, schemas: examples.map(item => item.type) };
    },
    async configureReviewPolicy(mode: "start" | "guard" | "edit" | "revoke", raised: boolean) {
      const ws = workspace();
      const current = await api.policy(ws);
      const prior: RecordPolicy = current?.policy ?? { enabled: true, roles: [], bindings: [], restrictions: [] };
      const a = { native: "admin", role: owner } as const, b = { accountId: reviewer, role: reader } as const;
      const updated: RecordPolicy = mode === "start" ? {
        ...prior, roles: [...prior.roles, {
          key: owner, actions: ["view", "create", "change", "share", "approve", "administer", "automate", "history"],
        }, { key: reader, actions: ["view", "approve"] }],
        bindings: [...prior.bindings, a, b], scopes: [...(prior.scopes ?? []),
          ...[local, destination, other].map(key => ({ key, bindings: [a, b] }))],
        limits: { ...prior.limits, historyDays: raised ? 45 : 30 },
      } : {
        ...prior, scopes: prior.scopes?.map((scope): RecordAccessScope => {
          if (mode === "guard" && (scope.key === local || scope.key === destination)) return {
            ...scope, policies: examples.map(({ type, group, parent, order, file, ref, relation }) => ({
              type, rules: [{ kind: "approval", required: 1, reviewers: [reader],
                fields: [group, parent, order, file, ref], relationships: [relation] }],
            })),
          };
          if (scope.key === (mode === "edit" ? other : mode === "revoke" ? destination : undefined))
            return { ...scope, bindings: [a] };
          return scope;
        }),
        ...(mode === "edit" ? { limits: { ...prior.limits, historyDays: 21 } } : {}),
      };
      const applied = await api.authorize(ws, { expected: current?.policyVersion ?? null, policy: updated });
      return applied === "cancelled" ? applied : applied.policyVersion;
    },
    async seedReviewFollowup() {
      for (const e of examples) {
        await api.prepare(workspace(), e.type);
        const source = await entry(e, { [e.group]: local });
        const target = await entry(e, { [e.group]: destination });
        const child = await entry(e, { [e.parent]: source.id });
        const peer = await entry(e, { [e.group]: local });
        const tracker = await entry(e, { [e.group]: local });
        sessions.set(e.type, { source, target, child, peer, tracker, request: api.allocateId() });
      }
    },
    async stageReviewFollowup(index: number, raised: boolean) {
      const { type, order, file, relation } = examples[index];
      const ws = workspace(), s = session(type);
      const source = await api.get(ws, { type, id: s.source.id });
      const result = await api.update(ws, source, { [order]: 9 });
      if (result.status !== "invalid" || !result.issues.some(i => i.code === "approval")) throw new Error("Direct edit bypassed a guard");
      const size = raised ? 3 * 1024 * 1024 : 28;
      let completed = 0;
      const progress = ctx.env.supports("record-file-transfers");
      s.staged = await api.stageAttachment(ws, { type, id: source.id, field: file },
        new Blob([new Uint8Array(size).fill(97)], { type: "text/plain" }),
        progress ? { onProgress: part => { completed = part.completed; } } : {});
      if (progress && completed !== size) throw new Error("Missing transfer progress");
      return {
        request: s.request, source: source.id, target: s.target.id, peer: s.peer.id, child: s.child.id,
        staged: s.staged, size, relation, type, tracker: s.tracker.id,
      };
    },
    async submitReviewFollowup(index: number) {
      const e = examples[index], { type } = e;
      const ws = workspace(), s = session(type);
      if (!s.staged) throw new Error("Missing attachment");
      const endpoint = async (id: string) => ({ type, id, version: (await api.get(ws, { type, id })).version });
      const from = await endpoint(s.source.id), to = await endpoint(s.peer.id);
      const draft: RecordApprovalDraft = {
        reviewers: [reviewer], required: "one", expiresAt: Date.now() + 300000,
        updates: [{ id: from.id, version: from.version, destination: { parent: s.target.id, order: 9 },
          values: { [e.file]: s.staged, [e.ref]: to.id } }],
        relationships: [{ action: "link", type, key: e.relation, from, to }],
      };
      const response = await api.approvals.submit(ws, { type, id: s.request, draft });
      return response === "cancelled" ? response : response.state;
    },
    async inspectReviewFollowup(index: number) {
      const e = examples[index], { type } = e;
      const s = session(type), ws = workspace();
      const current = await api.get(ws, { type, id: s.source.id });
      const details = await api.approvals.get(ws, { type, id: s.request }).catch(code);
      const report = await api.quotas(ws, type);
      if (ctx.env.supports("record-write-limits") &&
          ![report.limits.receipts, report.limits.writes].every(Number.isSafeInteger))
        throw new Error("Missing write or receipt limit");
      const readable = await api.readAttachment(ws, {
        type, id: s.source.id, field: e.file, file: s.staged!,
      }).then(() => "published", code);
      return {
        state: typeof details === "string" ? details : details.state,
        file: typeof details !== "string" ? details.effects?.files[0] : undefined,
        endpoints: typeof details !== "string" ? details.relationships?.length : undefined,
        inherited: typeof details !== "string" ? details.effects?.records.some(r => r.inherited && r.id === s.child.id) : undefined,
        unchanged: current.values[e.group] === local && current.values[e.order] === 1 &&
          !current.values[e.file] && !current.values[e.ref] && !current.values[e.parent],
        limits: report.limits, events: report.history?.events, readable,
      };
    },
    async reviewFollowupSchedule(index: number, child: boolean) {
      const { type } = examples[index];
      const s = session(type), ws = workspace();
      const now = Date.now();
      if (!child && !s.link) throw new Error("No downstream consent");
      const result = await api.jobs.schedule(ws, { type, id: api.allocateId(), draft: {
        version: 1, startAt: now - 5000, expiresAt: now + 3600000, timeZone: "UTC", missed: "latest", attempts: 2,
        trigger: { actions: ["update"], fields: [child ? "processed" : "title"], record: s.tracker.id,
          ...(child ? { chainOnly: true as const, delayMinutes: 5 } : { downstream: [{ id: s.link!.id, revision: s.link!.revision }] }) },
        steps: [{ kind: "updateEvent", values: child ? { finished: true } : { processed: true } }],
      }});
      if (result === "cancelled") return result;
      if (child) s.link = result;
      else s.root = result;
      return { id: result.id, state: result.state };
    },
    async triggerReviewFollowup(index: number) {
      const { type } = examples[index];
      const s = session(type), ws = workspace();
      const record = await api.get(ws, { type, id: s.tracker.id });
      return (await api.update(ws, record, { title: "Test trigger" })).status;
    },
    async reviewFollowupExecution(index: number) {
      const { type } = examples[index];
      const s = session(type), ws = workspace();
      if (!s.link || !s.root) throw new Error("Missing execution");
      const parent = (await api.jobs.runs(ws, { type, id: s.root.id })).items[0];
      if (!parent) return;
      const child = (await api.jobs.runs(ws, { type, id: s.link.id })).items[0];
      const row = await api.get(ws, { type, id: s.tracker.id });
      return {
        same: !!parent.chain && parent.chain.execution === child?.chain?.execution,
        job: parent.id, applied: row.values.processed === true && !row.values.finished,
        states: [parent.state, child?.state], stop: parent.chain?.stop,
      };
    },
    async cancelReviewFollowup(index: number, job: string) {
      const { type } = examples[index];
      const s = session(type), ws = workspace();
      const parent = (await api.jobs.list(ws, type)).items.find(item => item.id === s.root?.id);
      if (!parent) throw new Error("Missing parent");
      const result = await api.jobs.cancelChain(ws, { type, id: parent.id, revision: parent.revision }, job);
      return result === "cancelled" ? result : result.state;
    },
  };
}
