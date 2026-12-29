import type {
  PluginContext,
  StorageArchives,
  StorageArchiveSelection,
  StorageExport,
  StorageImport,
  StorageSection,
  StorageSectionSummary,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function storageArchivesFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const api: StorageArchives = ctx.storage;
  const collection = "archive-roundtrip";
  let key = "",
    note = "",
    block = "";
  let preview: StorageImport | undefined;
  const select = (): StorageArchiveSelection => ({
    sections: ["device", "local", "documents"],
    notes: [note],
    signal: new AbortController().signal,
  });
  const summary = ({
    section,
    entries,
    history,
    bytes,
    conflicts,
    unchanged,
  }: StorageSectionSummary) => ({
    section,
    entries,
    history,
    bytes,
    conflicts,
    unchanged,
  });
  const read = async () => {
    const local = await ctx.storage.local.open(collection);
    const record = await local.get(key);
    const [prior] = await local.history(key);
    const doc = await ctx.docs.get(workspace(), note);
    try {
      return {
        saved: ctx.storage.device.get(key) ?? null,
        version: record?.value ?? null,
        prior:
          prior?.value instanceof ArrayBuffer
            ? [...new Uint8Array(prior.value)]
            : [],
        pinned: doc.records(block).get(key) ?? null,
      };
    } finally {
      doc.dispose();
    }
  };
  return {
    async seedStorageArchive() {
      if (
        !ctx.env.supports("storage-archives") ||
        !ctx.permissions.has("storage.export") ||
        !ctx.permissions.has("storage.import")
      )
        throw new Error("Missing archive permissions");
      key = "archive." + crypto.randomUUID();
      const ws = workspace();
      note = await ctx.docs.create(ws, {
        title: "Storage archive · داده‌ها",
        mode: "page",
        blocks: [{ flavour: "affine:paragraph", text: "Native paragraph" }],
      });
      const local = await ctx.storage.local.open(collection, { history: 2 });
      await local.commit([{ key, value: new Uint8Array([0, 5, 199]).buffer }]);
      await local.commit([{ key, value: 2 }]);
      ctx.storage.device.set(key, "Private · شخصی");
      const doc = await ctx.docs.get(ws, note);
      try {
        const first = doc
          .blocks()
          .find((item) => item.flavour === "affine:paragraph");
        if (!first) throw new Error("No archive target");
        block = first.id;
        doc.transact(() => doc.records(block).set(key, true));
        await doc.whenSynced({ stage: "local" });
      } finally {
        doc.dispose();
      }
      return { platform: ctx.env.platform, note, values: await read() };
    },
    async exportStorageArchive() {
      const result: StorageExport = await api.exportArchive(
        workspace(),
        select(),
      );
      return {
        status: result.status,
        bytes: result.bytes,
        sections: result.sections.map(summary),
      };
    },
    async removeStorageArchiveSamples() {
      const local = await ctx.storage.local.open(collection);
      await local.commit([{ key, delete: true }]);
      ctx.storage.device.delete(key);
      const doc = await ctx.docs.get(workspace(), note);
      try {
        doc.transact(() => doc.records(block).delete(key));
      } finally {
        doc.dispose();
      }
      return read();
    },
    async inspectStorageArchive() {
      const result = await api.previewImport(workspace(), select());
      if (result === "cancelled") throw new Error("Missing storage preview");
      preview = result;
      return {
        format: result.formatVersion,
        version: result.extensionVersion,
        bytes: result.bytes,
        sections: result.sections.map(summary),
        values: await read(),
      };
    },
    async applyStorageArchive(section: StorageSection) {
      if (!preview) throw new Error("Missing storage preview");
      const status = await preview.restore(section, {
        signal: new AbortController().signal,
      });
      return { status, values: await read() };
    },
    closeStorageArchive() {
      if (preview) preview.dispose();
      preview = undefined;
    },
  };
}
