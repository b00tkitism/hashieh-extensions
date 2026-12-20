import type { PluginContext } from "@affine-ext/api";
import { createWorker, type Worker } from "tesseract.js";
import type * as Node from "./node";
import { button, title } from "../../shared/ui";
export function activate(ctx: PluginContext<typeof Node>) {
  let worker: Worker | undefined;
  let stopped = false;
  ctx.onDispose(() => {
    stopped = true;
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
      if (stopped) throw Error("OCR stopped");
      // Pin the single language file. The library appends "/eng.traineddata";
      // a fragment keeps that suffix out of network and offline blob URLs.
      worker = await createWorker("eng", 1, {
        workerPath: url("worker.min.js"),
        langPath: url("eng.traineddata") + "#",
        gzip: false,
        corePath: url("tesseract-core-lstm.wasm.js"),
        cacheMethod: "none",
        errorHandler: (error: unknown) => ctx.log.warn("OCR worker", error),
      });
      if (stopped) {
        await worker.terminate();
        throw Error("OCR stopped");
      }
    }
    return (await worker.recognize(blob)).data.text;
  }
  ctx.search.registerContentProvider(({ blobId }) =>
    blobId ? String(ctx.storage.workspace.get("text:" + blobId) ?? "") : "",
  );
  ctx.commands.register("ocr.results", async () => {
    const ws = ctx.workspaces.current;
    if (!ws?.activeDocId) throw Error("Open a document first");
    const doc = await ctx.docs.get(ws, ws.activeDocId);
    ctx.ui.openPanel("Recognized image text", (el) => {
      const render = () => {
        el.replaceChildren();
        for (const block of doc.blocks()) {
          if (block.flavour !== "affine:image" || typeof block.props.sourceId !== "string")
            continue;
          const value = ctx.storage.workspace.get("text:" + block.props.sourceId);
          if (typeof value !== "string") continue;
          title(el, String(block.props.caption || block.id));
          const text = document.createElement("pre");
          text.style.cssText = "white-space:pre-wrap;max-width:70ch";
          text.textContent = value || "No text detected";
          el.append(
            text,
            button("Copy text", () => navigator.clipboard.writeText(value)),
          );
        }
        if (!el.childElementCount) el.textContent = "Run image recognition to extract text.";
      };
      render();
      const updates = doc.onDidChange(render);
      const close = ctx.workspaces.onDidClose(() => el.closest("dialog")?.close());
      return {
        dispose() {
          close.dispose();
          updates.dispose();
          el.replaceChildren();
        },
      };
    });
  });
  async function extract() {
    const ws = ctx.workspaces.current;
    if (!ws?.activeDocId) throw Error("Open a document first");
    const doc = await ctx.docs.get(ws, ws.activeDocId);
    const recognized = new Map<string, string>();
    let n = 0,
      skipped = 0;
    for (const block of doc.blocks()) {
      const key = block.props.sourceId;
      if (block.flavour !== "affine:image" || typeof key !== "string") continue;
      let text: string;
      try {
        const existing = recognized.get(key);
        if (existing !== undefined) text = existing;
        else {
          const blob = await ctx.storage.blobs.get(key);
          if (!blob) throw Error("Image unavailable");
          text = await recognize(blob);
          recognized.set(key, text);
        }
      } catch (error) {
        ctx.log.warn("Skipping image", block.id, error);
        skipped++;
        continue;
      }
      if (stopped || ctx.workspaces.current?.id !== ws.id) return;
      if (doc.block(block.id)?.props.sourceId !== key) continue;
      // Check the document permission before publishing the workspace index.
      doc.transact(() => {
        ctx.storage.workspace.set("text:" + key, text);
        doc.ext(block.id).set("ocr", text);
      });
      n++;
    }
    ctx.ui.notify(`Recognized ${n} images${skipped ? `, skipped ${skipped}` : ""}`);
  }
  let running: Promise<void> | undefined;
  ctx.commands.register("ocr.extract", () => {
    if (running) return ctx.ui.notify("Image recognition is already running");
    running = extract().finally(() => {
      running = undefined;
    });
    return running;
  });
}
