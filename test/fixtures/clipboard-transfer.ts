import type {
  ClipboardTransfer,
  PluginContext,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function clipboardTransferFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const clipboard: ClipboardTransfer = ctx.clipboard;
  const rows = (doc: string) =>
    ctx.docs.readBlocks(workspace(), doc, undefined, { textRuns: true });
  return {
    clipboardTransferSupported: () =>
      ctx.env.supports("clipboard-transfer") &&
      ctx.permissions.has("clipboard.copy") &&
      ctx.permissions.has("editor.observe") &&
      ctx.permissions.has("notes.read") &&
      ctx.permissions.has("storage"),
    async newClipboardPages() {
      const ws = workspace();
      const sourceId = await ctx.storage.blobs.put(
        new Blob(["برگه · native transfer".repeat(2048)], {
          type: "text/plain",
        }),
      );
      const target = await ctx.docs.create(ws, {
        title: "مقصد پیوند",
        blocks: [{ flavour: "affine:paragraph", text: "Target text" }],
      });
      const id = await ctx.docs.create(ws, {
        title: "Native copy · کپی",
        blocks: [
          { flavour: "affine:paragraph", text: "before نگین after" },
          { flavour: "affine:paragraph", text: "Reference " },
          {
            flavour: "affine:attachment",
            props: { sourceId, name: "یادگار.txt" },
          },
        ],
      });
      const destination = await ctx.docs.create(ws, {
        title: "Paste destination",
        blocks: [
          { flavour: "affine:paragraph", text: "Range " },
          { flavour: "affine:paragraph", text: "Blocks " },
        ],
      });
      const source = await rows(id);
      const result = await rows(destination);
      const targetBlock = (await rows(target))?.find(
        (row) => row.text === "Target text",
      )?.id;
      const line = source?.find((row) => row.text === "before نگین after")?.id;
      const link = source?.find((row) => row.text === "Reference ")?.id;
      const file = source?.find((row) => row.props.name === "یادگار.txt")?.id;
      const range = result?.find((row) => row.text === "Range ")?.id;
      const blocks = result?.find((row) => row.text === "Blocks ")?.id;
      if (!line || !link || !file || !range || !blocks || !targetBlock)
        throw new Error("Missing clipboard fixtures");
      await ctx.docs.edit(ws, id, (doc) => {
        doc.formatText(line, 7, 4, { bold: true });
        doc.formatText(link, 0, 9, { link: "mailto:review@example.test" });
      });
      return {
        id,
        target,
        targetBlock,
        destination,
        line,
        link,
        file,
        range,
        blocks,
        sourceId,
      };
    },
    clipboardRange(doc: string, id: string, offset: number, length: number) {
      ctx.selection.set({ workspace: workspace().id, doc, id, offset, length });
    },
    copyPageRange(id: string) {
      return clipboard.requestCopySelection(workspace(), id);
    },
    copyPageBlocks(id: string, ids: string[]) {
      return clipboard.requestCopyBlocks(workspace(), id, ids);
    },
    clipboardRows: rows,
    async pastedFile(id: string, block: string) {
      const sourceId = (await rows(id))?.find((row) => row.id === block)?.props
        .sourceId;
      return typeof sourceId === "string"
        ? (await ctx.storage.blobs.get(sourceId))?.text()
        : undefined;
    },
  };
}
