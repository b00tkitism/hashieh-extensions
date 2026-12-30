import type {
  PluginContext,
  RecordDelivery,
  RecordDeliveryRoute,
  RecordDeliveryReceipt,
  RecordDeliveryKind,
  RecordRouteChange,
  RecordRecipientSelector,
  RecordPushStatus,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function recordDeliveryFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const service: RecordDelivery = ctx.records.delivery;
  const type = "sample";
  const current: Partial<Record<RecordDeliveryKind, RecordDeliveryRoute>> = {};
  let connection: string;
  let marker: string;
  let record: string;
  const refresh = async (kind: RecordDeliveryKind) => {
    const list = await service.list(workspace(), type, kind);
    const item = list.find(
      (item) =>
        kind === "follow" ||
        (item.settings?.action === "send" &&
          item.settings.connection === connection),
    );
    current[kind] = item;
    return item;
  };
  return {
    async nativeAlerts(
      schema: "reading" | "sample",
      action: "status" | "enable" | "disable",
    ) {
      const feature = "record-native-push";
      if (!ctx.env.supports(feature)) return "update-client";
      if (!ctx.env.compatibility([feature]).supported) return "unsupported";
      const status = await service.push(workspace(), schema, { action });
      if (status === "cancelled") return status;
      if (!status.native || !status.supported) return "unsupported";
      if (status.transport !== "configured") return status.transport;
      if (status.permission === "denied") return "permission-denied";
      return { channel: status.native, enabled: status.enabled };
    },
    async probeBackgroundAlerts() {
      const status: RecordPushStatus | "cancelled" = await service.push(
        workspace(),
        type,
        { action: "status" },
      );
      if (status === "cancelled") throw new Error("Status requested consent");
      return {
        supported: status.supported,
        transport: status.transport,
        permission: status.permission,
        enabled: status.enabled,
      };
    },
    async startDeliveryTests() {
      if (
        !ctx.env.supports("record-delivery") ||
        !ctx.env.supports("record-recipients") ||
        !ctx.env.supports("record-push") ||
        !ctx.env.supports("record-notifications") ||
        !ctx.permissions.has("records.notify") ||
        !ctx.permissions.has("records.connections") ||
        !ctx.permissions.has("records.export")
      )
        throw new Error("Missing delivery surface");
      const ws = workspace();
      if (ws.kind !== "cloud")
        return {
          local: true,
          result: await refresh("follow").catch(
            (e: { code: string }) => e.code,
          ),
        };
      const links = await ctx.records.connections.list(ws, type);
      const fixture = links.find(
        (item) =>
          item.service === "Synthetic checkpoint service" &&
          item.account === "Fixture reader" &&
          item.origin === "https://records.qa.invalid" &&
          item.state === "active",
      );
      if (!fixture)
        throw new Error("Run the reviewed service connection setup first");
      connection = fixture.id;
      await refresh("follow");
      await refresh("send");
      record = ctx.records.allocateId();
      marker = "خبر " + record.slice(0, 8);
      const row = await ctx.records.create(ws, {
        id: record,
        type,
        values: { code: record, title: "Initial" },
      });
      if (row.status !== "ok") throw new Error("No delivery target");
      return { local: false, record, marker, connection };
    },
    async reviewDelivery(
      kind: RecordDeliveryKind,
      action: "save" | "mute" | "remove",
    ) {
      const before = current[kind];
      const id = before?.id ?? ctx.records.allocateId();
      const revision = before?.revision;
      const selectors: RecordRecipientSelector[] = [
        { kind: "member", field: "code" },
        { kind: "role", role: "owners" },
        { kind: "subscription", records: [record] },
      ];
      const change: RecordRouteChange =
        action !== "save"
          ? { action, id, revision: revision!, kind }
          : kind === "follow"
            ? {
                id,
                revision,
                action: "follow",
                actions: ["update"],
                record,
                selectors,
                channels: ["inbox", "mobile", "desktop"],
              }
            : {
                id,
                revision,
                action: "send",
                connection,
                actions: ["update"],
                fields: ["amount"],
              };
      const result = await service.change(workspace(), { type, change });
      const saved = await refresh(kind);
      if (result === "cancelled") {
        if (saved?.revision !== revision)
          throw new Error("Declining modified a rule");
        return result;
      }
      if (result === "removed") {
        if (saved) throw new Error("Removal did not persist");
        return result;
      }
      if (
        !saved ||
        saved.revision === revision ||
        saved.revision !== result.revision ||
        saved.kind !== kind ||
        saved.state !== result.state
      )
        throw new Error("Inconsistent saved rule");
      if (
        action === "save" &&
        kind === "follow" &&
        (saved.settings?.action !== "follow" ||
          JSON.stringify(saved.settings.selectors) !==
            JSON.stringify(selectors))
      )
        throw new Error("Missing recipient conditions");
      return saved.state;
    },
    async makeDelivery() {
      const ws = workspace();
      const key = { type, id: record };
      const before = await ctx.records.get(ws, key);
      const result = await ctx.records.update(
        ws,
        { ...key, version: before.version },
        { title: marker },
      );
      return result.status;
    },
    async deliveryReceipts(kind: RecordDeliveryKind) {
      const result = await service.history(workspace(), type, kind, {
        first: 8,
      });
      return result.items.map((row: RecordDeliveryReceipt) => ({
        channel: row.channel,
        state: row.state,
        attempts: row.attempts,
      }));
    },
  };
}
