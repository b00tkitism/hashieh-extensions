import type {
  Disposable,
  NativePreviews,
  PluginContext,
  PreviewEnd,
  PreviewHandle,
  PreviewOptions,
  PreviewTarget,
  RecordPreview,
  RecordPreviewProvider,
  WorkspaceInfo,
} from "@hashieh-ext/api";
import { liveReferencesFixture } from "./record-references-live.js";

export function nativePreviewsFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const previews: NativePreviews = ctx.previews;
  const events: Array<{ id: string; reason: PreviewEnd["reason"] }> = [];
  let provider: Disposable | undefined;
  let latest: PreviewHandle | undefined;
  let cancel: AbortController | undefined;
  let delivered = 0;
  let released = 0;
  const key = "خلاصه";
  const dispose = () => {
    latest?.close();
    provider?.dispose();
    provider = undefined;
    cancel?.abort();
  };
  ctx.subscriptions.push({ dispose });
  const render: RecordPreviewProvider = (value, signal): RecordPreview => {
    if (typeof value !== "string" || signal.aborted)
      throw new Error("Missing record");
    delivered++;
    signal.addEventListener("abort", () => released++, { once: true });
    return {
      title: "پیش‌نمایش · Example",
      body: value,
      details: [{ label: "مرحله", value: "Review" }],
    };
  };
  return {
    ...liveReferencesFixture(ctx, workspace),
    nativePreviewsSupported: () =>
      ctx.env.supports("native-previews") &&
      ctx.permissions.has("workbench.navigate") &&
      ctx.permissions.has("notes.read"),
    async newPreviewPages() {
      dispose();
      events.length = delivered = released = 0;
      const ws = workspace();
      const source = await ctx.docs.create(ws, {
        title: "Preview origin",
        blocks: [{ flavour: "affine:paragraph", text: "Keep my place" }],
      });
      const docId = await ctx.docs.create(ws, {
        title: "پیش‌نمایش سند",
        blocks: [
          { flavour: "affine:paragraph", text: "First preview line" },
          ...Array.from({ length: 60 }, (_, index) => ({
            flavour: "affine:paragraph" as const,
            text: "قبل از مقصد · " + index,
          })),
          { flavour: "affine:paragraph", text: "این بلوک · Destination" },
        ],
      });
      const block = (await ctx.docs.readBlocks(ws, docId))?.find(
        (row) => row.text === "این بلوک · Destination",
      );
      if (!block) throw new Error("Missing destination block");
      const sourceBlock = (await ctx.docs.readBlocks(ws, source))?.find(
        (row) => row.text === "Keep my place",
      );
      if (!sourceBlock) throw new Error("Missing origin block");
      return {
        source,
        sourceBlock: sourceBlock.id,
        docId,
        blockId: block.id,
        key,
      };
    },
    previewRange(doc: string, id: string, offset: number, length: number) {
      ctx.selection.set({ workspace: workspace().id, doc, id, offset, length });
    },
    async savePreviewRecord(docId: string, blockId: string, text: string) {
      await ctx.docs.edit(workspace(), docId, (doc) =>
        doc.records(blockId).set(key, text),
      );
    },
    registerPreviewProvider() {
      provider?.dispose();
      provider = previews.registerRecord(key, render);
    },
    async requestNativePreview(target: PreviewTarget) {
      const current = new AbortController();
      const options: PreviewOptions = { signal: current.signal };
      const handle: PreviewHandle = await previews.open(
        workspace(),
        target,
        options,
      );
      cancel = current;
      latest = handle;
      const { id } = handle;
      void handle.closed.then(({ reason }: PreviewEnd) =>
        events.push({ id, reason }),
      );
      return id;
    },
    previewStatus: () => ({ events: events.slice(), delivered, released }),
    abortNativePreview: () => cancel?.abort(),
    closeNativePreview: () => latest?.close(),
    disposePreviews: dispose,
  };
}
