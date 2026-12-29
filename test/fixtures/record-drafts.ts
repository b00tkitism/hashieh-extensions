import type {
  PluginContext,
  RecordDraft,
  RecordDrafts,
  RecordData,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function recordDraftsFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const api = ctx.records;
  const drafts: RecordDrafts = api.drafts;
  const opts = { signal: new AbortController().signal };
  const code = (e: { code: string }) => e.code;
  let parent: RecordData;
  let fresh: string;
  let attempt: Promise<unknown>;
  const queued: RecordDraft[] = [];
  return {
    async prepareRecordDrafts() {
      if (
        !ctx.env.supports("record-drafts") ||
        !ctx.permissions.has("records.drafts")
      )
        throw new Error("Missing record drafts");
      if (workspace().kind !== "cloud")
        return drafts.list(workspace()).then(() => "local", code);
      const p = await api.create(workspace(), {
        type: "linked",
        id: api.allocateId(),
        values: { name: "پیش‌نویس", stage: "open" },
      });
      if (p.status !== "ok") throw new Error("Missing source");
      parent = p.record;
      fresh = api.allocateId();
      return fresh;
    },
    async queueOfflineDrafts() {
      const ws = workspace();
      queued.push(
        await drafts.queue(
          ws,
          {
            action: "create",
            type: "sample",
            id: fresh,
            values: { code: fresh, title: "ویرایش ذخیره‌شده" },
          },
          opts,
        ),
      );
      queued.push(
        await drafts.queue(ws, {
          action: "update",
          type: "linked",
          id: parent.id,
          version: parent.version,
          values: { name: "offline change" },
        }),
      );
      queued.push(
        await drafts.queue(ws, {
          action: "create",
          type: "linked",
          id: api.allocateId(),
          values: { name: "linked", stage: "open", source: parent.id },
        }),
      );
      const token = queued[0].token;
      return {
        items: queued,
        list: await drafts.list(ws, opts),
        submit: await drafts
          .submit(ws, token, opts)
          .then(() => "submitted", code),
        recover: await drafts
          .recover(ws, token, opts)
          .then(() => "available", code),
      };
    },
    async restoredDrafts() {
      const ws = workspace();
      const moved = await api.update(ws, parent, { stage: "closed", size: 5 });
      if (moved.status !== "ok") throw new Error("Concurrent change failed");
      const stale = await drafts.submit(ws, queued[1].token).catch(code);
      const rejected = await drafts.submit(ws, queued[2].token).catch(code);
      const list = await drafts.list(ws);
      const state = queued.map(
        (q) => list.find((d) => d.token === q.token)?.state,
      );
      const proposed = await drafts.recover(ws, queued[0].token, opts);
      const conflict = await drafts.recover(ws, queued[1].token);
      const actual = await api.get(ws, parent);
      return {
        stale,
        rejected,
        state,
        title: proposed.values.title,
        proposed: conflict.values.name,
        current: actual.values.name,
      };
    },
    startDraftDecision(index: number, discard: boolean) {
      const token = queued[index].token;
      attempt = (
        discard
          ? drafts.discard(workspace(), token, opts)
          : drafts.submit(workspace(), token, opts)
      ).catch(code);
    },
    finishDraftDecision: () => attempt,
    async finalDraftState() {
      const list = await drafts.list(workspace());
      return {
        remaining: list.filter((x) => queued.some((q) => q.token === x.token))
          .length,
        title: (await api.get(workspace(), { type: "sample", id: fresh }))
          .values.title,
      };
    },
  };
}
