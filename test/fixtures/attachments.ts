import type {
  AttachmentAction,
  AttachmentInfo,
  Disposable,
  PluginContext,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function attachmentFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  let registration: Disposable | undefined;
  const events: AttachmentInfo[] = [];
  return {
    nativeAttachmentsSupported: () =>
      ctx.env.supports("attachment-actions") &&
      ctx.permissions.has("notes.read") &&
      ctx.permissions.has("workspace.write") &&
      ctx.permissions.has("storage"),
    async newAttachmentPage(picture: string, pdf: string) {
      const ws = workspace();
      const image = new Blob(
        [Uint8Array.from(atob(picture), (ch) => ch.charCodeAt(0))],
        { type: "image/png" },
      );
      const [sourceId, fileKey, pdfKey] = await Promise.all([
        ctx.storage.blobs.put(image),
        ctx.storage.blobs.put(new Blob(["plain file"], { type: "text/plain" })),
        ctx.storage.blobs.put(new Blob([pdf], { type: "application/pdf" })),
      ]);
      const id = await ctx.docs.create(ws, {
        title: "Native media · رسانه‌ها",
        blocks: [
          { flavour: "affine:paragraph", text: "Native image and files" },
          {
            flavour: "affine:image",
            props: { sourceId, caption: "لوزی طلایی", width: 192, height: 128 },
          },
          {
            flavour: "affine:image",
            props: {
              sourceId,
              caption: "Second image",
              width: 144,
              height: 96,
            },
          },
          {
            flavour: "affine:attachment",
            props: { name: "روایت.txt", sourceId: fileKey },
          },
          {
            flavour: "affine:attachment",
            props: { name: "برگه.pdf", sourceId: pdfKey },
          },
        ],
      });
      const other = await ctx.docs.create(ws, {
        title: "Before opening an attachment",
        blocks: [{ flavour: "affine:paragraph", text: "Continue here" }],
      });
      const doc = await ctx.docs.get(ws, id, { requireContent: true });
      try {
        const blocks = doc.blocks();
        const picture = blocks.find(
          (row) => row.flavour === "affine:image",
        )?.id;
        const text = blocks.find((row) => row.props.name === "روایت.txt")?.id;
        const report = blocks.find((row) => row.props.name === "برگه.pdf")?.id;
        if (!picture || !text || !report)
          throw new Error("Missing native file");
        return { id, other, picture, text, report };
      } finally {
        doc.dispose();
      }
    },
    attachmentInfo: (id: string, blockId: string): Promise<AttachmentInfo> =>
      ctx.attachments.get(workspace(), id, blockId),
    openAttachment: (id: string, blockId: string, expectedVersion?: string) =>
      ctx.attachments.open(workspace(), id, blockId, { expectedVersion }),
    revealAttachment: (id: string, blockId: string, expectedVersion?: string) =>
      ctx.attachments.reveal(workspace(), id, blockId, { expectedVersion }),
    startAttachmentActions() {
      registration?.dispose();
      events.length = 0;
      const action: AttachmentAction = {
        id: "describe-file",
        title: ctx.i18n.locale.startsWith("fa")
          ? "مشخصات پرونده"
          : "Inspect file",
        kinds: ["image", "pdf", "file"],
        run(info, signal) {
          signal.throwIfAborted();
          events.push(info);
        },
      };
      registration = ctx.attachments.registerAction(action);
      return { id: action.id, title: action.title, kinds: action.kinds };
    },
    attachmentEvents: () => [...events],
    stopAttachmentActions() {
      registration?.dispose();
      registration = undefined;
    },
  };
}
