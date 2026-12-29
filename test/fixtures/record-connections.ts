import type {
  PluginContext,
  RecordConnection,
  RecordConnectionChange,
  RecordConnectionProfile,
  RecordConnectionReceipt,
  RecordConnectionReceipts,
  RecordConnections,
  RecordConnectionScope,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function recordConnectionsFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const api: RecordConnections = ctx.records.connections;
  const type = "sample";
  const opts = { signal: new AbortController().signal };
  let profile: RecordConnectionProfile;
  let previous: RecordConnection | undefined;
  const current = async () => {
    const items: RecordConnection[] = await api.list(workspace(), type, opts);
    return items.find((item) => item.id === profile.id);
  };
  return {
    async beginRecordConnections() {
      if (
        !ctx.env.supports("record-connections") ||
        !ctx.permissions.has("records.connections") ||
        !ctx.permissions.has("records.manage") ||
        !ctx.permissions.has("records.read") ||
        !ctx.permissions.has("records.write") ||
        !ctx.permissions.has("records.export")
      )
        throw new Error("Missing record connection capability");
      const ws = workspace();
      if (ws.kind !== "cloud")
        return {
          local: true,
          result: await api
            .available(ws, type, opts)
            .catch((error: { code: string }) => error.code),
        };
      const accounts: RecordConnectionProfile[] = await api.available(
        ws,
        type,
        opts,
      );
      const fixture = accounts.find(
        (item) =>
          item.service === "Synthetic checkpoint service" &&
          item.account === "Fixture reader" &&
          item.origin === "https://records.qa.invalid",
      );
      if (
        !fixture ||
        fixture.receive.join(",") !== "title,code,amount" ||
        fixture.send.join(",") !== "title,amount"
      )
        throw new Error("Missing synthetic service profile");
      profile = fixture;
      previous = await current();
      return {
        local: false,
        id: profile.id,
        service: profile.service,
        account: profile.account,
        origin: profile.origin,
        existing: !!previous,
      };
    },
    async changeRecordConnection(mode: "begin" | "revoke" | "restore") {
      const { id } = profile;
      const scope: RecordConnectionScope = {
        receive: ["title", "code", "amount"],
        send: mode === "begin" ? [] : ["title", "amount"],
        expiresAt: Math.min(profile.expiresAt, Date.now() + 3600000),
      };
      const step: RecordConnectionChange =
        mode === "revoke"
          ? { action: "revoke", id, revision: previous!.revision }
          : previous
            ? { action: "renew", id, revision: previous.revision, ...scope }
            : { action: "link", id, ...scope };
      const response = await api.change(workspace(), { type, step }, opts);
      const saved = await current();
      if (response === "cancelled") {
        if (saved?.revision !== previous?.revision)
          throw new Error("Cancelled decision changed the connection");
        return response;
      }
      if (
        !saved ||
        saved.revision === previous?.revision ||
        saved.revision !== response.revision ||
        saved.state !== response.state ||
        saved.account !== profile.account ||
        saved.service !== profile.service ||
        saved.next !== response.next ||
        saved.lastReceivedAt !== response.lastReceivedAt ||
        saved.lastSentAt !== response.lastSentAt
      )
        throw new Error("Unexpected service state");
      previous = saved;
      return {
        state: saved.state,
        receive: saved.receive,
        send: saved.send,
        origin: saved.origin ?? null,
        next: saved.next,
      };
    },
    async checkRecordConnection() {
      const saved = await current();
      if (!saved) throw new Error("Missing connection");
      const page: RecordConnectionReceipts = await api.receipts(
        workspace(),
        { type, id: saved.id, first: 2, before: saved.next },
        opts,
      );
      const items = page.items.map((row: RecordConnectionReceipt) => ({
        id: row.eventId,
        sequence: row.sequence,
        at: row.at,
      }));
      return { items, next: page.next ?? null, state: saved.state };
    },
  };
}
