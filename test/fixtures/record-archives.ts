import type {
  PluginContext,
  RecordArchiveField,
  RecordArchiveOptions,
  RecordArchiveProgress,
  RecordArchiveResult,
  RecordArchives,
  RecordArchiveSummary,
  RecordAttachmentRef,
  RecordAttachmentTarget,
  RecordData,
  RecordImportOptions,
  RecordImportPage,
  RecordImportPageOptions,
  RecordImportPreview,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function recordArchivesFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const archive: RecordArchives = ctx.records;
  const type = "sample";
  let saved: RecordData | undefined;
  let parentId: string | undefined;
  let staged: string | undefined;
  let preview: RecordImportPreview | undefined;
  let page: RecordImportPage | undefined;
  const progress: RecordArchiveProgress[] = [];
  const opts = (): RecordArchiveOptions => ({
    signal: new AbortController().signal,
    onProgress({ stage, type, completed, total }: RecordArchiveProgress) {
      progress.push({ stage, type, completed, total });
    },
  });
  const summary = ({
    types,
    records,
    files,
    bytes,
    relationships,
  }: RecordArchiveSummary) => ({
    ...(relationships ? { relationships } : {}),
    types,
    records,
    files,
    bytes,
  });
  const readFile = async (row: RecordData) => {
    const file = row.values.asset;
    if (typeof file !== "string") throw new Error("Missing file");
    const ref: RecordAttachmentRef = {
      type: row.type,
      id: row.id,
      field: "asset",
      file,
    };
    return (
      await archive.readAttachment(workspace(), ref, {
        signal: new AbortController().signal,
      })
    ).text();
  };
  return {
    async seedRecordArchive() {
      if (
        !ctx.env.supports("record-archives") ||
        !ctx.permissions.has("records.files.write") ||
        !ctx.permissions.has("records.files.read") ||
        !ctx.permissions.has("records.export")
      )
        throw new Error("Archives unavailable");
      const ws = workspace();
      parentId = ctx.records.allocateId();
      const parent = await ctx.records.create(ws, {
        type,
        id: parentId,
        values: { code: parentId, title: "Parent · والد" },
      });
      if (parent.status !== "ok") throw new Error("Parent not created");
      const id = ctx.records.allocateId();
      const target: RecordAttachmentTarget = { type, id, field: "asset" };
      staged = await archive.stageAttachment(
        ws,
        target,
        new Blob(["Attached · سند"], { type: "text/plain" }),
        { signal: new AbortController().signal },
      );
      const result = await ctx.records.create(ws, {
        type,
        id,
        values: {
          code: id,
          title: "Copy · نسخه",
          asset: staged,
          parentRef: parentId,
        },
      });
      if (result.status !== "ok") throw new Error("Attachment not linked");
      saved = result.record;
      return {
        id,
        parentId,
        file: await readFile(saved),
        platform: ctx.env.platform,
      };
    },
    async exportRecordArchive() {
      progress.length = 0;
      const result: RecordArchiveResult = await archive.exportArchive(
        workspace(),
        opts(),
      );
      return {
        ...summary(result),
        status: result.status,
        warnings: result.warnings,
        progress,
      };
    },
    async editArchivedRecord() {
      if (!saved) throw new Error("No archive target");
      const change = await ctx.records.update(workspace(), saved, {
        title: "Changed · تغییر",
        asset: null,
        parentRef: null,
      });
      if (change.status !== "ok") throw new Error("Cannot edit archive target");
      return change.record.id;
    },
    async inspectRecordArchive() {
      progress.length = 0;
      const rename: RecordArchiveField = { type, from: "title", to: "title" };
      const options: RecordImportOptions = {
        ...opts(),
        duplicates: "merge",
        fields: [rename],
      };
      const found = await archive.previewImport(workspace(), options);
      if (found === "cancelled" || !saved)
        throw new Error("Missing record preview");
      preview = found;
      let offset = 0;
      for (;;) {
        const args: RecordImportPageOptions = {
          offset,
          first: 16,
          signal: new AbortController().signal,
        };
        page = await found.page(args);
        const item = page.items.find((row) => row.id === saved?.id);
        if (item) {
          const current = await ctx.records.get(workspace(), saved);
          return {
            summary: summary(found.summary),
            version: found.extensionVersion,
            format: found.formatVersion,
            referenceUpdates: found.referenceUpdates,
            stage: page.stage,
            status: item.status,
            skipped: page.skipped.length,
            title: current.values.title,
            asset: current.values.asset ?? null,
            progress,
          };
        }
        page.dispose();
        if (page.next === undefined) throw new Error("Missing record");
        offset = page.next;
      }
    },
    async applyRecordArchive() {
      if (!page || !saved) throw new Error("No reviewed page");
      const outcome = await page.apply({
        signal: new AbortController().signal,
      });
      try {
        const current = await ctx.records.get(workspace(), saved);
        return {
          status: outcome.status,
          id: current.id,
          title: current.values.title,
          parentId: current.values.parentRef,
          file: await readFile(current),
          renewed: current.values.asset !== staged,
        };
      } finally {
        outcome.dispose();
      }
    },
    async restoreRecordRelationships(offset: number) {
      if (!preview) throw new Error("No reviewed archive");
      return preview.restoreRelationships({
        offset,
        first: 16,
        signal: new AbortController().signal,
      });
    },
    closeRecordArchive() {
      page?.dispose();
      preview?.dispose();
    },
  };
}
