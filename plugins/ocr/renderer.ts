import type { PluginContext } from "@affine-ext/api";
import { createWorker, type Worker } from "tesseract.js";
import type * as Node from "./node";
export function activate(ctx: PluginContext<typeof Node>) {
  let worker: Worker | undefined;
  ctx.onDispose(() => {
    void worker?.terminate();
  });
  const url = (s: string) => ctx.assetUrl("assets/ocr/" + s);
  async function recognize(blob: Blob) {
    // The browser can decode formats that the bundled Leptonica cannot.
    // Rasterize them locally and bound the working image size.
    const image = await createImageBitmap(blob);
    try {
      const ratio = Math.min(1, 4096 / Math.max(image.width, image.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * ratio));
      canvas.height = Math.max(1, Math.round(image.height * ratio));
      const paint = canvas.getContext("2d");
      if (!paint) throw Error("Image decoding unavailable");
      paint.fillStyle = "white";
      paint.fillRect(0, 0, canvas.width, canvas.height);
      paint.drawImage(image, 0, 0, canvas.width, canvas.height);
      blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((png) => (png ? resolve(png) : reject(Error("PNG conversion failed")))),
      );
    } finally {
      image.close();
    }
    if (ctx.node) {
      try {
        return await ctx.node.call(
          "recognize",
          Array.from(new Uint8Array(await blob.arrayBuffer())),
        );
      } catch (err) {
        ctx.log.warn("Using WebAssembly OCR", err);
      }
    }
    if (!worker) {
      // Pin the single language file. The library appends "/eng.traineddata.gz";
      // a fragment keeps that suffix out of network and offline blob URLs.
      worker = await createWorker("eng", 1, {
        workerPath: url("worker.min.js"),
        langPath: url("eng.traineddata.gz") + "#",
        corePath: url("tesseract-core-lstm.wasm.js"),
        cacheMethod: "none",
        errorHandler: (error: unknown) => ctx.log.warn("OCR worker", error),
      });
    }
    return (await worker.recognize(blob)).data.text;
  }
  ctx.search.registerContentProvider(({ blobId }) =>
    blobId ? String(ctx.storage.workspace.get("text:" + blobId) ?? "") : "",
  );
  ctx.commands.register("ocr.extract", async () => {
    const ws = ctx.workspaces.current;
    if (!ws?.activeDocId) return;
    const doc = await ctx.docs.get(ws, ws.activeDocId);
    let n = 0,
      skipped = 0;
    for (const block of doc.blocks()) {
      const key = block.props.sourceId;
      if (block.flavour !== "affine:image" || typeof key !== "string") continue;
      let text: string;
      try {
        const blob = await ctx.storage.blobs.get(key);
        if (!blob) throw Error("Image unavailable");
        text = await recognize(blob);
      } catch (error) {
        ctx.log.warn("Skipping image", block.id, error);
        skipped++;
        continue;
      }
      if (ctx.workspaces.current?.id !== ws.id) break;
      if (doc.block(block.id)?.props.sourceId !== key) continue;
      ctx.storage.workspace.set("text:" + key, text);
      doc.transact(() => doc.ext(block.id).set("ocr", text));
      n++;
    }
    ctx.ui.notify(`Recognized ${n} images${skipped ? `, skipped ${skipped}` : ""}`);
  });
}
