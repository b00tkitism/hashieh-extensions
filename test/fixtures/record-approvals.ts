import type {
  PluginContext,
  RecordApproval,
  RecordApprovalDetails,
  RecordApprovalDraft,
  RecordApprovalNotice,
  RecordApprovalOptions,
  RecordApprovalRef,
  RecordApprovals,
  RecordApprovalUpdate,
  RecordDecision,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function recordApprovalsFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const api: RecordApprovals = ctx.records.approvals;
  const type = "sample";
  let requestId: string;
  let recordId: string;
  let reviewer: string;
  let current: RecordApproval | undefined;
  const key = () => ({ type, id: requestId });
  const ref = (): RecordApprovalRef => {
    if (!current) throw new Error("Missing active request");
    return { ...key(), revision: current.revision };
  };
  const draft = async (title: string): Promise<RecordApprovalDraft> => {
    const row = await ctx.records.get(workspace(), { type, id: recordId });
    const update: RecordApprovalUpdate = {
      id: row.id,
      version: row.version,
      values: { title },
    };
    return {
      reviewers: [reviewer],
      required: "all",
      expiresAt: Date.now() + 3600_000,
      updates: [update],
    };
  };
  const code = (error: { code: string }) => error.code;
  return {
    async beginRecordApproval() {
      if (
        !ctx.env.supports("record-approvals") ||
        !ctx.permissions.has("records.approve") ||
        !ctx.permissions.has("members.read") ||
        !ctx.permissions.has("records.read") ||
        !ctx.permissions.has("records.write")
      )
        throw new Error("Missing approval capability");
      const ws = workspace();
      if (ws.kind !== "cloud")
        return { local: true, result: await api.pending(ws, type).catch(code) };
      current = undefined;
      const member = ctx.user.current();
      const others = await ctx.people.search(ws, { limit: 20 });
      const candidate = others.items.find((person) => person.id !== member?.id);
      if (!member || !candidate)
        throw new Error("Expected an eligible workspace reviewer");
      reviewer = candidate.id;
      recordId = ctx.records.allocateId();
      requestId = ctx.records.allocateId();
      const row = await ctx.records.create(ws, {
        type,
        id: recordId,
        values: { code: recordId, title: "Original · ابتدا" },
      });
      if (row.status !== "ok") throw new Error("Approval fixture not prepared");
      return { local: false, recordId, requestId, reviewer };
    },
    async changeRecordApproval(action: "submit" | "revise" | "cancel") {
      const opts = { signal: new AbortController().signal };
      const ws = workspace();
      const result =
        action === "submit"
          ? await api.submit(
              ws,
              { ...key(), draft: await draft("Review A") },
              opts,
            )
          : action === "revise"
            ? await api.revise(
                ws,
                { ...ref(), draft: await draft("Review B") },
                opts,
              )
            : await api.cancel(
                ws,
                { ...ref(), reason: "Fixture complete" },
                opts,
              );
      if (result === "cancelled") return "declined";
      current = result;
      return result.state;
    },
    async checkRecordApproval() {
      const ws = workspace();
      const options: RecordApprovalOptions = {
        signal: new AbortController().signal,
        first: 32,
      };
      const open = await api.pending(ws, type, options);
      const inbox = await api.updates(ws, type, options);
      const pending = open.items.some((r) => r.id === requestId);
      const names = (item: RecordApprovalNotice) =>
        item.eventId &&
        item.at > 0 &&
        item.revision === current?.revision &&
        item.type === type &&
        item.id === requestId
          ? item.kind
          : undefined;
      const events = inbox.items.map(names).filter(Boolean);
      if (inbox.next)
        await api.updates(ws, type, { ...options, after: inbox.next });
      if (!current) return { pending, events };
      const details: RecordApprovalDetails = await api.get(ws, key());
      const shown = details.updates[0];
      const row = await ctx.records.get(ws, { type, id: recordId });
      const reference = ref();
      const decisions = details.decisions.map((vote: RecordDecision) => ({
        member: vote.reviewer,
        decision: vote.kind,
        at: vote.at,
        reason: vote.reason,
      }));
      return {
        pending,
        events,
        state: details.state,
        revision: details.revision,
        decisions,
        same:
          details.type === reference.type &&
          details.id === reference.id &&
          details.revision === reference.revision &&
          details.expiresAt > Date.now() &&
          details.reviewers[0] === reviewer &&
          details.required === 1 &&
          details.requester === ctx.user.current()?.id &&
          !details.operationId,
        before: shown?.before.title ?? null,
        after: shown?.values.title ?? null,
        row: row.values.title,
      };
    },
    async rejectSelfDecision() {
      const input = ref(),
        ws = workspace();
      return [
        await api
          .decide(ws, { ...input, decision: "approve", reason: "Self review" })
          .catch(code),
        await api
          .withdraw(ws, { ...input, reason: "Self withdrawal" })
          .catch(code),
      ];
    },
  };
}
