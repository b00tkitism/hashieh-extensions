import type { PluginContext, Json, Disposable } from "@affine-ext/api";
import { active, button } from "../../shared/ui";
type Page = { blobId: string; page: number; width: number; height: number; transform: number[] };
type Mark = { x: number; y: number; width: number; height: number; note: string; id: string };
function bounds(rect: DOMRect, start: PointerEvent, end: PointerEvent) {
  function axis(a: number, b: number, length: number) {
    const min = Math.max(0, Math.min(a, b, Math.max(0, length - 4)));
    const max = Math.min(length, Math.max(a, b, min + 4));
    return [min / length, (max - min) / length];
  }
  const [x, width] = axis(start.clientX - rect.left, end.clientX - rect.left, rect.width);
  const [y, height] = axis(start.clientY - rect.top, end.clientY - rect.top, rect.height);
  return { x, y, width, height };
}
function position(el: HTMLElement, area: Pick<Mark, "x" | "y" | "width" | "height">) {
  const { x, y, width, height } = area;
  Object.assign(el.style, {
    left: `${x * 100}%`,
    top: `${y * 100}%`,
    width: `${width * 100}%`,
    height: `${height * 100}%`,
  });
}
export function activate(ctx: PluginContext) {
  ctx.ui.slots.register<Page>("annotation.layer", (el, page) => {
    const layer = document.createElement("div");
    layer.style.cssText = "position:absolute;inset:0;pointer-events:none";
    el.append(layer);
    let preview: HTMLElement | undefined;
    const reset = () => {
      preview?.remove();
      preview = undefined;
      layer.onpointerup = layer.onpointermove = null;
      layer.style.pointerEvents = "none";
      layer.style.touchAction = "";
      layer.style.cursor = "";
    };
    layer.onpointercancel = reset;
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
          reset();
          layer.replaceChildren();
          const toggle = button("Highlight", () => {
            if (layer.style.pointerEvents === "auto") return reset();
            layer.style.pointerEvents = "auto";
            layer.style.cursor = "crosshair";
            layer.style.touchAction = "none";
          });
          toggle.style.cssText +=
            ";position:absolute;top:0;right:4px;pointer-events:auto;background:white;color:black";
          layer.append(toggle);
          for (const m of marks()) {
            const rect = document.createElement("button");
            rect.title = m.note;
            rect.setAttribute("aria-label", m.note || "Highlight");
            rect.style.cssText =
              "position:absolute;background:#ffdc005c;pointer-events:auto;min-width:0;padding:0;border:0";
            position(rect, m);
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
          if (e.target !== layer || !e.isPrimary || e.button !== 0) return;
          const r = layer.getBoundingClientRect();
          if (!r.width || !r.height) return;
          layer.setPointerCapture(e.pointerId);
          preview = document.createElement("div");
          preview.style.cssText =
            "position:absolute;pointer-events:none;background:#ffdc005c;outline:1px dashed #997400";
          layer.append(preview);
          layer.onpointermove = (event) => {
            if (preview && event.pointerId === e.pointerId) position(preview, bounds(r, e, event));
          };
          layer.onpointerup = async (end) => {
            if (end.pointerId !== e.pointerId) return;
            reset();
            const note = await ctx.ui.input("Annotation");
            if (disposed || note === null) return;
            save([
              ...marks(),
              {
                id: crypto.randomUUID(),
                note,
                ...bounds(r, e, end),
              },
            ]);
          };
        };
        draw();
        subscription = doc.onDidChange(({ changed, removed }) => {
          if (removed.includes(block.id)) layer.remove();
          else if (changed.includes(block.id)) draw();
        });
      })
      .catch(ctx.log.error);
    return {
      dispose() {
        disposed = true;
        reset();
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
