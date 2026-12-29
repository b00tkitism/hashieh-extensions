import type {
  PDFAnnotation,
  PDFRegion,
  PDFTarget,
  PDFView,
  PluginContext,
  WorkspaceInfo,
} from "@hashieh-ext/api";

// ASCII only, so the string offsets are byte offsets in the cross-reference table.
function samplePDF() {
  const page = (stream: number) =>
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 480 640] /Resources << /Font << /F1 3 0 R >> >> /Contents " +
    stream +
    " 0 R >>";
  const content = (line: string) => {
    const data = line
      ? "BT /F1 26 Tf 42 476 Td (" + line + ") Tj ET\n"
      : "q Q\n";
    return "<< /Length " + data.length + " >>\nstream\n" + data + "endstream";
  };
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [4 0 R 6 0 R 8 0 R] /Count 3 >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    page(5),
    content("Native PDF selection"),
    page(7),
    content("Second page reference"),
    page(9),
    content(""),
  ];
  let pdf = "%PDF-1.4\n";
  const refs = ["0000000000 65535 f \n"];
  objects.forEach((value, i) => {
    refs.push(String(pdf.length).padStart(10, "0") + " 00000 n \n");
    pdf += i + 1 + " 0 obj\n" + value + "\nendobj\n";
  });
  const start = pdf.length;
  pdf += "xref\n0 " + refs.length + "\n" + refs.join("");
  pdf +=
    "trailer\n<< /Size " +
    refs.length +
    " /Root 1 0 R >>\nstartxref\n" +
    start +
    "\n%%EOF\n";
  return new Blob([pdf], { type: "application/pdf" });
}

export function pdfFixture(ctx: PluginContext, workspace: () => WorkspaceInfo) {
  return {
    pdfSupported: () =>
      ctx.env.supports("pdf-interaction") &&
      ctx.env.supports("attachment-actions") &&
      ctx.permissions.has("notes.read") &&
      ctx.permissions.has("pdf.read") &&
      ctx.permissions.has("workspace.write") &&
      ctx.permissions.has("storage"),
    async newPDFPage() {
      const ws = workspace();
      const sourceId = await ctx.storage.blobs.put(samplePDF());
      const id = await ctx.docs.create(ws, {
        title: "Native PDF · سند",
        blocks: [
          { flavour: "affine:paragraph", text: "Sample document" },
          {
            flavour: "affine:attachment",
            props: {
              sourceId,
              name: "reading.pdf",
              type: "application/pdf",
              embed: true,
            },
          },
        ],
      });
      const blockId = (await ctx.docs.readBlocks(ws, id))?.find(
        (row) => row.flavour === "affine:attachment",
      )?.id;
      if (!blockId) throw new Error("Missing PDF attachment");
      return { id, blockId, sourceId };
    },
    pdfOpen: (id: string, block: string) =>
      ctx.attachments.open(workspace(), id, block),
    pdfViews: (id: string, block: string): Promise<PDFView[]> =>
      ctx.pdf.views(workspace(), id, block),
    pdfReveal: (id: string, target: PDFTarget, region?: PDFRegion) =>
      ctx.pdf.reveal(workspace(), id, { ...target, region }),
    pdfAnnotations: (id: string, target: PDFTarget) =>
      ctx.pdf.annotations(workspace(), id, target),
    pdfAdd: (id: string, target: PDFTarget, region: PDFRegion, text: string) =>
      ctx.pdf.annotate(workspace(), id, {
        ...target,
        region,
        text,
        color: "green",
        id: "passage",
      }),
    pdfRemove: (
      id: string,
      { viewerId, blockId }: PDFTarget,
      annotation: PDFAnnotation,
    ) =>
      ctx.pdf.removeAnnotation(workspace(), id, {
        viewerId,
        blockId,
        annotation,
      }),
  };
}
