import type { PluginContext } from "@affine-ext/api";
import { createWorker, type Worker } from "tesseract.js";
import type * as Node from "./node";
import { title } from "../../shared/ui";
import { action, actionsCSS } from "../../shared/actions";
import { contribute, target } from "../../shared/blocks";
export function activate(ctx: PluginContext<typeof Node>) {
  contribute(ctx, (t) => {
    t.imageText = true;
  });
  ctx.ui.injectStyle(
    actionsCSS +
      `
    .hsh-ocr pre { white-space:pre-wrap; font:inherit; line-height:1.55; margin:4px 0 14px; user-select:text }
    .hsh-ocr h4 { margin:18px 0 4px; font-size:13px; font-weight:500; color:var(--ext-muted) }
    .hsh-ocr h4:first-child { margin-top:0 }
  `,
  );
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
        canvas.toBlob((png) =>
          png ? resolve(png) : reject(Error("PNG conversion failed")),
        ),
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
  const results = async (id?: string) => {
    const ws = ctx.workspaces.current;
    if (!ws?.activeDocId) throw Error("Open a document first");
    const doc = await ctx.docs.get(ws, ws.activeDocId);
    ctx.ui.openPanel(id ? "Image text" : "Recognized image text", (el) => {
      el.classList.add("hsh-ocr");
      const render = () => {
        el.replaceChildren();
        for (const block of doc.blocks()) {
          if (
            (id && block.id !== id) ||
            block.flavour !== "affine:image" ||
            typeof block.props.sourceId !== "string"
          )
            continue;
          const value = ctx.storage.workspace.get(
            "text:" + block.props.sourceId,
          );
          if (typeof value !== "string") continue;
          if (!id) title(el, String(block.props.caption || "Image"));
          const text = document.createElement("pre");
          text.textContent = value || "No text detected";
          el.append(text);
          if (value)
            el.append(
              action(
                "Copy text",
                async () => {
                  await navigator.clipboard.writeText(value);
                  ctx.ui.notify("Text copied");
                },
                "copy",
                "hsh-primary",
              ),
            );
        }
        if (!el.childElementCount)
          el.textContent = "Run image recognition to extract text.";
      };
      render();
      const updates = doc.onDidChange(render);
      const close = ctx.workspaces.onDidClose(() =>
        el.closest("dialog")?.close(),
      );
      return {
        dispose() {
          close.dispose();
          updates.dispose();
          el.replaceChildren();
        },
      };
    });
  };
  ctx.commands.register("ocr.results", () => results());
  async function extract(id?: string) {
    const ws = ctx.workspaces.current;
    if (!ws?.activeDocId) throw Error("Open a document first");
    const doc = await ctx.docs.get(ws, ws.activeDocId);
    const recognized = new Map<string, string>();
    let n = 0,
      skipped = 0;
    for (const block of doc.blocks()) {
      const key = block.props.sourceId;
      if (
        (id && block.id !== id) ||
        block.flavour !== "affine:image" ||
        typeof key !== "string"
      )
        continue;
      let text: string;
      try {
        const cached = id && ctx.storage.workspace.get("text:" + key);
        const existing =
          typeof cached === "string" ? cached : recognized.get(key);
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
    if (id) {
      if (ctx.workspaces.current?.activeDocId !== doc.id) return;
      if (!n) return ctx.ui.notify("Image unavailable");
      return results(id);
    }
    ctx.ui.notify(
      `Recognized ${n} images${skipped ? `, skipped ${skipped}` : ""}`,
    );
  }
  let running: Promise<void> | undefined;
  function run(id?: string) {
    if (running) return ctx.ui.notify("Image recognition is already running");
    running = extract(id).finally(() => {
      running = undefined;
    });
    return running;
  }
  ctx.commands.register("ocr.extract", () => run());
  ctx.commands.register("ocr.image", async (arg) => {
    const at = target(ctx, arg);
    if (!at) return ctx.ui.notify("Select an image first");
    const ws = ctx.workspaces.current!;
    const block = (await ctx.docs.get(ws, at.doc)).block(at.id);
    if (
      block?.flavour !== "affine:image" ||
      ws.id !== ctx.workspaces.current?.id ||
      at.doc !== ctx.workspaces.current?.activeDocId
    )
      return ctx.ui.notify("Select an image first");
    ctx.ui.notify("Reading image on this device…");
    return run(at.id);
  });
}
