import type { PluginContext, Json, Disposable } from "@affine-ext/api";
import { active, button } from "../../shared/ui";
type Page = { blobId: string; page: number; width: number; height: number; transform: number[] };
type Mark = { x: number; y: number; width: number; height: number; note: string; id: string };
export function activate(ctx: PluginContext) {
  ctx.ui.slots.register<Page>("annotation.layer", (el, page) => {
    const layer = document.createElement("div");
    layer.style.cssText = "position:absolute;inset:0;pointer-events:none";
    el.append(layer);
    let disposed = false,
      subscription: Disposable | undefined;
    active(ctx)
      .then((doc) => {
        if (disposed) return;
        const block = doc.blocks().find((b) => b.props.sourceId === page.blobId);
        if (!block) return;
        const key = "page:" + page.page,
          ext = doc.ext(block.id);
        const marks = () => (ext.get(key) ?? []) as unknown as Mark[];
        const save = (data: Mark[]) => doc.transact(() => ext.set(key, data as unknown as Json));
        const draw = () => {
          layer.replaceChildren();
          const toggle = button("Highlight", () => {
            layer.style.pointerEvents = "auto";
            layer.style.cursor = "crosshair";
          });
          toggle.style.cssText +=
            ";position:absolute;top:0;right:4px;pointer-events:auto;background:white;color:black";
          layer.append(toggle);
          for (const m of marks()) {
            const rect = document.createElement("button");
            rect.title = m.note;
            rect.setAttribute("aria-label", m.note || "Highlight");
            rect.style.cssText = `position:absolute;background:#ffdc005c;pointer-events:auto;left:${100 * m.x}%;top:${100 * m.y}%;width:${100 * m.width}%;height:${100 * m.height}%`;
            rect.onclick = async () => {
              const choice = await ctx.ui.quickPick(["Copy reference", "Edit note", "Delete"]);
              if (choice === "Copy reference")
                await navigator.clipboard.writeText(`((${block.id}#${m.id}))`);
              if (choice === "Delete") save(marks().filter((mark) => mark.id !== m.id));
              if (choice === "Edit note") {
                const note = await ctx.ui.input("Annotation", m.note);
                if (note !== null)
                  save(marks().map((mark) => (mark.id === m.id ? { ...mark, note } : mark)));
              }
            };
            layer.append(rect);
          }
        };
        layer.onpointerdown = (e) => {
          if (e.target !== layer) return;
          const r = layer.getBoundingClientRect();
          layer.setPointerCapture(e.pointerId);
          layer.onpointerup = async (end) => {
            layer.style.pointerEvents = "none";
            layer.style.cursor = "";
            layer.onpointerup = null;
            const note = await ctx.ui.input("Annotation");
            if (note === null) return;
            save([
              ...marks(),
              {
                id: crypto.randomUUID(),
                note,
                x: (Math.min(e.clientX, end.clientX) - r.left) / r.width,
                y: (Math.min(e.clientY, end.clientY) - r.top) / r.height,
                width: Math.max(4, Math.abs(end.clientX - e.clientX)) / r.width,
                height: Math.max(4, Math.abs(end.clientY - e.clientY)) / r.height,
              },
            ]);
          };
        };
        draw();
        subscription = doc.onDidChange(draw);
      })
      .catch(ctx.log.error);
    return {
      dispose() {
        disposed = true;
        subscription?.dispose();
        layer.remove();
      },
    };
  });
  return {
    async resolve(docId: string, block: string, anchor: string) {
      const ws = ctx.workspaces.current;
      if (!ws) return;
      const doc = await ctx.docs.get(ws, docId);
      for (const [key, value] of Object.entries(doc.ext(block).entries())) {
        if (!key.startsWith("page:") || !Array.isArray(value)) continue;
        const mark = (value as unknown as Mark[]).find((m) => m.id === anchor);
        if (mark)
          return `${doc.block(block)?.props.name ?? "PDF"} · p. ${Number(key.slice(5)) + 1} · ${mark.note}`;
      }
    },
  };
}
export type Annotations = ReturnType<typeof activate>;
