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
    async prepareScopedArchive(source: boolean) {
      const ws = workspace();
      const enrollment = await ctx.records.policy(ws);
      if (!enrollment) throw new Error("Missing destination policy");
      for (const spec of enrollment.definitions)
        await ctx.records.prepare(ws, spec.type);
      const put = async (type: string, values: RecordData["values"]) => {
        const row = await ctx.records.create(ws, {
          type, id: ctx.records.allocateId(), values,
        });
        if (row.status !== "ok") throw new Error("Missing archive seed");
        return row.record;
      };
      const entry = await put("reading", {
        station: "east", state: "fresh", value: source ? 12 : 48,
      });
      if (entry.counters?.sample !== 1) throw new Error("Unexpected counter");
      if (!source) return null;
      const parent = await put("parcelTree", {label: "Depot", area: "west", slot: 1});
      const child = await put("parcelTree", {label: "نمونه", inside: parent.id, slot: 2});
      return {entry: entry.id, parent: parent.id, child: child.id};
    },
    async restoreScopedArchive() {
      const result = await archive.previewImport(workspace());
      if (result === "cancelled") throw new Error("Missing archive");
      const ids: string[] = [];
      let offset: number | undefined = 0;
      try {
        do {
          const batch: RecordImportPage = await result.page({offset});
          try {
            if (batch.skipped.length || !batch.items.length ||
                batch.items.some(item => item.action !== "create" || item.status !== "ready"))
              throw new Error("Invalid fresh import " + JSON.stringify(batch.items.map(i => [i.type, i.status, i.issues])));
            const committed = await batch.apply();
            try {
              if (committed.status !== "finished" || committed.items.some(i=>i.status !== "saved"))
                throw new Error("Archive did not commit");
              ids.push(...committed.items.map(item => item.id));
            } finally { committed.dispose(); }
            offset = batch.next;
          } finally { batch.dispose(); }
        } while (offset !== undefined && ids.length < 4);
        return ids.sort();
      } finally { result.dispose(); }
    },
    async checkScopedArchive(ids: {entry:string; parent:string; child:string}) {
      const ws = workspace();
      const entry = await ctx.records.get(ws, {type:"reading",id:ids.entry});
      const child = await ctx.records.get(ws, {type:"parcelTree",id:ids.child});
      const ancestors = await ctx.records.hierarchy.ancestors(ws, child);
      const guard = await ctx.records.previewBulk(ws, [{
        type:entry.type, id:entry.id, action:"update",
        version:entry.version, values:{correction:"review"},
      }]);
      try {
        return {
          value:entry.values.value, counter:entry.counters?.sample,
          label:child.values.label, parent:ancestors.items[0]?.id,
          issue:guard.items[0].issues?.[0],
        };
      } finally { guard.dispose(); }
    },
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
