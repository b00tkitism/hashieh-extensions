import type {
  NativeExportFormat,
  NativeExportResult,
  NativeImportResult,
  NativeTransferOptions,
  NativeTransferProgress,
  PluginContext,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function nativeTransferFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  let stop = new AbortController();
  const updates: NativeTransferProgress[] = [];
  const request = (
    cancelAt?: NativeTransferProgress["phase"],
  ): NativeTransferOptions => {
    stop = new AbortController();
    updates.length = 0;
    return {
      signal: stop.signal,
      onProgress(value: NativeTransferProgress) {
        updates.push(value);
        if (value.phase === cancelAt) stop.abort();
      },
    };
  };
  return {
    nativeTransferSupported: () =>
      ctx.env.supports("native-transfer") &&
      ctx.permissions.has("notes.export") &&
      ctx.permissions.has("notes.import") &&
      ctx.permissions.has("notes.read") &&
      ctx.permissions.has("workspace.write") &&
      ctx.permissions.has("storage"),
    transferPlatform: () => ctx.env.platform,
    async newTransferPage() {
      const ws = workspace();
      const sourceId = await ctx.storage.blobs.put(
        new Blob(["محصول ۴۲"], { type: "text/plain" }),
      );
      const id = await ctx.docs.create(ws, {
        title: "Transfer · یادداشت",
        blocks: [
          { flavour: "affine:paragraph", text: "Native page sample" },
          { flavour: "affine:paragraph", text: "عبارت فارسی ۴۲" },
          {
            flavour: "affine:list",
            text: "Ready",
            props: { type: "todo", checked: true },
          },
          {
            flavour: "affine:list",
            text: "Pending",
            props: { type: "todo", checked: false },
          },
          {
            flavour: "affine:attachment",
            props: { sourceId, name: "نسخه.txt" },
          },
        ],
      });
      const first = (await ctx.docs.readBlocks(ws, id))?.find(
        (row) => row.text === "Native page sample",
      );
      if (!first) throw new Error("Missing transfer page");
      await ctx.docs.edit(ws, id, (doc) => {
        doc.formatText(first.id, 0, 6, { bold: true });
        doc.records(first.id).set("stored", "مقدار");
      });
      return { id, sourceId, first: first.id };
    },
    exportNativePage: (
      id: string,
      format: NativeExportFormat,
      cancelAt?: NativeTransferProgress["phase"],
    ): Promise<NativeExportResult> =>
      ctx.transfer.exportPage(workspace(), id, {
        format,
        ...request(cancelAt),
      }),
    importNativeArchive: (): Promise<NativeImportResult> =>
      ctx.transfer.importArchive(workspace(), request()),
    transferProgress: () => [...updates],
    stopTransfer: () => stop.abort(),
    transferContent: (id: string) =>
      ctx.docs.readBlocks(workspace(), id, undefined, {
        textRuns: true,
        records: true,
      }),
  };
}
