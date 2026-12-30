import type {
  PluginContext,
  RecordCache,
  RecordData,
  RecordQuotaReport,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function recordOfflineFixture(ctx: PluginContext, workspace: () => WorkspaceInfo) {
  const api = ctx.records;
  const opts = { signal: new AbortController().signal };
  const reason = (e: { code: string }) => e.code;
  let cache: RecordCache;
  let token: string;
  let created: RecordData;
  let cleanup: Promise<unknown>;
  return {
    async persistentSupport() {
      if (!ctx.env.supports("record-persistent-cache")) return "unavailable";
      return api.cacheSupport(workspace());
    },
    async savePersistent(type: "sample" | "reading") {
      const fields = type === "sample" ? ["title"] : ["value"];
      const page = await api.cache(workspace(), type, { first: 3 }, { ...opts, persist: { fields } });
      try {
        return { count: page.count, expiresAt: page.expiresAt, persistent: page.persistent };
      } finally {
        page.dispose();
      }
    },
    async reopenPersistent(type: "sample" | "reading") {
      const page = await api.restoreCache(workspace(), type, opts);
      try {
        return (await page.read()).map(row => Object.keys(row.values));
      } finally {
        page.dispose();
      }
    },
    forgetPersistent(type: "sample" | "reading") {
      return api.forgetCache(workspace(), type, opts);
    },
    async primeOfflinePage() {
      if (
        !ctx.env.supports("record-quotas") ||
        !ctx.env.supports("record-offline") ||
        !ctx.permissions.has("records.offline") ||
        !ctx.permissions.has("records.drafts")
      )
        throw new Error("Missing offline support");
      const ws = workspace();
      if (ws.kind !== "cloud")
        return {
          quotas: await api.quotas(ws, "sample").then(() => "local", reason),
          cache: await api.cache(ws, "sample").then(() => "local", reason),
        };
      const id = api.allocateId();
      const title = "آزمون " + id;
      const result = await api.create(ws, {
        id,
        type: "sample",
        values: { title, code: id, amount: 42 },
      });
      if (result.status !== "ok") throw new Error("Unable to create the cache source");
      created = result.record;
      const report: RecordQuotaReport = await api.quotas(ws, "sample", opts);
      cache = await api.cache(
        ws,
        "sample",
        { first: 1, filters: [{ field: "title", op: "eq", value: title }] },
        opts,
      );
      return {
        support: await api.cacheSupport(ws),
        persistent: cache.persistent,
        count: cache.count,
        active: cache.expiresAt > Date.now() && cache.expiresAt <= Date.now() + 120000,
        capacity:
          report.limits.pageSize >= 1 && report.limits.rows > 0 && report.limits.rowBytes > 0,
        reset: report.resetsAt % 86400000 === 0,
      };
    },
    async readOfflinePage() {
      const ws = workspace();
      const [row] = await cache.read();
      if (!row || row.id !== created.id || row.values.title !== created.values.title)
        throw new Error("Offline selection changed");
      const draft = await api.drafts.queue(ws, {
        action: "update",
        type: row.type,
        id: row.id,
        version: row.version,
        values: { title: "Local edit" },
      });
      token = draft.token;
      return {
        id: row.id,
        token,
        fields: Object.keys(row.values),
        keys: Object.keys(row).sort(),
        state: draft.state,
        remote: await api.quotas(ws, row.type).then(() => "online", reason),
      };
    },
    async checkOfflineReconnect(workspaceId: string, pending: string) {
      // Workspace binding may be replaced as the server connection returns.
      // An entirely new activation has no cache from the old session.
      const ws = ctx.workspaces.current;
      if (!ws || ws.id !== workspaceId || ws.kind !== "cloud") return false;
      if (
        cache &&
        (await cache.read().then(
          () => true,
          () => false,
        ))
      )
        return false;
      try {
        await api.quotas(ws, "sample");
        return (await api.drafts.list(ws)).some(
          (d) => d.token === pending && d.state === "pending",
        );
      } catch (error) {
        if (
          ["closed", "offline", "unavailable", "timeout", "stale"].includes(
            reason(error as { code: string }),
          )
        )
          return false;
        throw error;
      }
    },
    async recoverOfflineConflict(pending: string, id: string) {
      const ws = workspace();
      token = pending;
      cache?.dispose();
      // Obtain an edit version from the new session. The queued proposal
      // still has its original version and must conflict after this commit.
      const before = await api.get(ws, { type: "sample", id });
      const update = await api.update(ws, before, { title: "Shared edit" });
      if (update.status !== "ok") throw new Error("Conflict setup failed");
      const submit = await api.drafts.submit(ws, token);
      const state = (await api.drafts.list(ws)).find((d) => d.token === token)?.state;
      const edit = await api.drafts.recover(ws, token);
      const current = await api.get(ws, before);
      return {
        state,
        stale:
          typeof submit === "object" && submit.status === "rejected" && submit.code === "stale",
        edit: edit.values.title,
        current: current.values.title,
      };
    },
    discardOfflineConflict() {
      cleanup = api.drafts.discard(workspace(), token).catch(reason);
      return token;
    },
    async confirmOfflineCleanup() {
      await cleanup;
      return !(await api.drafts.list(workspace())).some((d) => d.token === token);
    },
  };
}
