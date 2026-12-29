import type {
  PluginContext,
  RecordData,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function recordRemoveFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const api = ctx.records;
  let record: RecordData;
  let answer: Promise<string>;
  const status = (e: { code: string }) => e.code;
  return {
    async prepareRecordRemoval() {
      if (
        !ctx.env.supports("record-removal") ||
        !ctx.permissions.has("records.delete")
      )
        throw new Error("Missing record removal");
      const id = api.allocateId();
      const key = { type: "sample", id };
      const asset = await api.stageAttachment(
        workspace(),
        { ...key, field: "asset" },
        new Blob(["فایل"], { type: "text/plain" }),
      );
      const result = await api.create(workspace(), {
        ...key,
        values: { code: id, title: "متن برای حذف", asset },
      });
      if (result.status !== "ok") throw new Error("Seed failed");
      record = result.record;
      return { id, asset };
    },
    startRecordRemoval() {
      answer = api
        .remove(workspace(), record, { signal: new AbortController().signal })
        .catch(status);
    },
    finishRecordRemoval: () => answer,
    async removedRecordState() {
      const row = await api.get(workspace(), record).then(() => "ok", status);
      const file = await api
        .readAttachment(workspace(), {
          type: record.type,
          id: record.id,
          field: "asset",
          file: String(record.values.asset),
        })
        .then((value) => value.text(), status);
      if (row === "ok") return { row, file };
      const staged = await api
        .stageAttachment(
          workspace(),
          { type: record.type, id: record.id, field: "asset" },
          new Blob(["فایل"], { type: "text/plain" }),
        )
        .then(() => "ok", status);
      if (staged !== "stale")
        throw new Error("Retired attachment target returned " + staged);
      const reuse = await api
        .create(workspace(), {
          type: record.type,
          id: record.id,
          values: { code: record.id, title: "stale" },
        })
        .then(() => "accepted", status);
      return { row, file, reuse };
    },
  };
}
