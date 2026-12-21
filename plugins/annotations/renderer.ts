import type { PluginContext, Disposable } from "@affine-ext/api";
import {
  colors,
  highlights,
  saveHighlight,
  type Highlight,
  type Mark,
} from "./marks";
import { active } from "../../shared/ui";
import { action, actionsCSS } from "../../shared/actions";
type Page = {
  blobId: string;
  page: number;
  width: number;
  height: number;
  transform: number[];
};
function bounds(rect: DOMRect, start: PointerEvent, end: PointerEvent) {
  function axis(a: number, b: number, length: number) {
    const min = Math.max(0, Math.min(a, b, Math.max(0, length - 4)));
    const max = Math.min(length, Math.max(a, b, min + 4));
    return [min / length, (max - min) / length];
  }
  const [x, width] = axis(
    start.clientX - rect.left,
    end.clientX - rect.left,
    rect.width,
  );
  const [y, height] = axis(
    start.clientY - rect.top,
    end.clientY - rect.top,
    rect.height,
  );
  return { x, y, width, height };
}
function position(
  el: HTMLElement,
  area: Pick<Mark, "x" | "y" | "width" | "height">,
) {
  const { x, y, width, height } = area;
  Object.assign(el.style, {
    left: `${x * 100}%`,
    top: `${y * 100}%`,
    width: `${width * 100}%`,
    height: `${height * 100}%`,
  });
}
export function activate(ctx: PluginContext) {
  ctx.ui.injectStyle(
    actionsCSS +
      `
    /* AFFiNE's file preview disables pointer events on body. The note
       editor and actions are modal dialogs mounted directly under body. */
    body > dialog.affine-ext-panel[open] { pointer-events:auto }
    button.hsh-action.hsh-highlight { position:absolute; top:10px; right:12px; pointer-events:auto;
      background:var(--affine-v2-layer-background-primary,Canvas); box-shadow:var(--affine-menu-shadow,0 1px 5px #0002) }
    button.hsh-highlight[aria-pressed=true] { background:#ffe183; color:#473719 }
    .hsh-annotation p { user-select:text; white-space:pre-wrap; border-inline-start:3px solid #ffd35a; padding-inline-start:12px; margin:2px 0 16px }
    .hsh-annotation .hsh-controls { justify-content:space-between; flex-wrap:wrap }
    .hsh-colors { display:flex; gap:8px; margin:12px 0 }
    .hsh-colors button { width:28px; height:28px; border-radius:50%; border:none }
    .hsh-colors [aria-pressed=true] { outline:2px solid currentColor; outline-offset:2px }
  `,
  );
  // The host mounts plugin dialogs under body. A press there would otherwise
  // count as a click outside the PDF preview and unmount the annotation layer.
  function panel(title: string, render: (body: HTMLElement) => void) {
    ctx.ui.openPanel(title, (body) => {
      const dialog = body.closest("dialog")!;
      dialog.addEventListener("pointerdown", (event) =>
        event.stopPropagation(),
      );
      dialog.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          // The preview prevents the native dialog's Escape default.
          if (!event.isComposing && !event.repeat) {
            event.preventDefault();
            dialog.close();
          }
        }
      });
      render(body);
      return { dispose: () => body.replaceChildren() };
    });
  }
  function editNote(
    initial: string,
    accept: (note: string, color: keyof typeof colors) => string | undefined,
    color: keyof typeof colors = "Yellow",
  ) {
    panel("Annotation", (body) => {
      const dialog = body.closest("dialog")!;
      const form = document.createElement("form");
      const field = document.createElement("textarea");
      field.rows = 4;
      field.dir = "auto";
      field.className = "ext-field";
      field.value = initial;
      field.autofocus = true;
      field.setAttribute("aria-label", "Annotation");
      const footer = document.createElement("div");
      footer.className = "ext-footer";
      const submit = document.createElement("button");
      submit.type = "submit";
      submit.className = "ext-accept";
      submit.textContent = "Save note";
      footer.append(
        action("Cancel", () => dialog.close()),
        submit,
      );
      const error = document.createElement("span");
      error.setAttribute("role", "alert");
      const palette = document.createElement("div");
      palette.className = "hsh-colors";
      const choices = (Object.keys(colors) as (keyof typeof colors)[]).map(
        (key) => {
          const choice = document.createElement("button");
          choice.type = "button";
          choice.title = key;
          choice.style.backgroundColor = colors[key];
          choice.setAttribute("aria-label", key);
          choice.setAttribute("aria-pressed", String(key === color));
          choice.onclick = () => {
            color = key;
            for (const item of choices) {
              item.setAttribute("aria-pressed", String(item === choice));
            }
          };
          return choice;
        },
      );
      palette.append(...choices);
      form.append(field, palette, error, footer);
      form.onsubmit = (event) => {
        event.preventDefault();
        try {
          const reason = accept(field.value, color);
          if (reason) {
            error.textContent = `${reason} Copy your draft before closing.`;
            return;
          }
          dialog.close();
        } catch (cause) {
          if (!ctx.signal.aborted) {
            ctx.log.warn("Could not save highlight", cause);
            error.textContent =
              "Could not save the highlight. Copy your draft before closing.";
          }
        }
      };
      body.append(form);
    });
  }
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
      layer
        .querySelector(".hsh-highlight")
        ?.setAttribute("aria-pressed", "false");
    };
    layer.onpointercancel = reset;
    let disposed = false,
      subscription: Disposable | undefined;
    const workspace = ctx.workspaces.current?.id;
    active(ctx)
      .then((doc) => {
        if (disposed) return;
        const block = doc
          .blocks()
          .find((b) => b.props.sourceId === page.blobId);
        if (!block) return;
        const save = (mark: Mark | null, original?: Highlight) => {
          if (
            disposed ||
            ctx.signal.aborted ||
            ctx.workspaces.current?.id !== workspace ||
            ctx.workspaces.current?.activeDocId !== doc.id ||
            doc.block(block.id)?.props.sourceId !== page.blobId ||
            !doc.canWrite
          ) {
            return "The PDF is no longer available for editing.";
          }
          return saveHighlight(doc, block.id, page.page, mark, original);
        };
        const draw = () => {
          reset();
          layer.replaceChildren();
          const toggle = action(
            "Highlight",
            () => {
              if (layer.style.pointerEvents === "auto") return reset();
              toggle.setAttribute("aria-pressed", "true");
              layer.style.pointerEvents = "auto";
              layer.style.cursor = "crosshair";
              layer.style.touchAction = "none";
            },
            "highlight",
            "hsh-highlight",
          );
          toggle.setAttribute("aria-pressed", "false");
          if (doc.canWrite) {
            layer.append(toggle);
          }
          for (const highlight of highlights(doc, block.id, page.page)) {
            const m = highlight.mark;
            const conflict = highlight.heads.length > 1;
            const rect = document.createElement("button");
            rect.title = conflict ? "Review conflicting changes" : m.note;
            rect.setAttribute("aria-label", m.note || "View highlight");
            rect.style.cssText =
              "position:absolute;pointer-events:auto;min-width:0;padding:0;border:0";
            rect.style.backgroundColor = `${colors[m.color ?? "Yellow"] ?? colors.Yellow}5c`;
            if (conflict) {
              rect.style.outline = "2px dashed #d86711";
            }
            position(rect, m);
            rect.onclick = () =>
              panel(`Annotation · Page ${page.page + 1}`, (body) => {
                body.className += " hsh-annotation";
                const close = () => body.closest("dialog")?.close();
                const note = document.createElement("p");
                note.dir = "auto";
                note.textContent = conflict
                  ? "Conflicting changes. Review all versions before saving."
                  : m.note || "Highlighted area";
                body.append(note);
                if (conflict) {
                  for (const version of highlight.versions) {
                    const item = document.createElement("p");
                    item.dir = "auto";
                    item.textContent = version
                      ? version.note || "Highlighted area"
                      : "Deleted on another device";
                    item.style.borderColor = colors[version?.color ?? "Yellow"];
                    body.append(item);
                  }
                }
                const controls = document.createElement("div");
                controls.className = "hsh-controls";
                controls.append(
                  action(
                    "Copy reference",
                    async () => {
                      await navigator.clipboard.writeText(
                        `((${block.id}#${m.id}))`,
                      );
                      close();
                      ctx.ui.notify("Annotation reference copied");
                    },
                    "copy",
                  ),
                );
                if (doc.canWrite) {
                  controls.append(
                    action(conflict ? "Resolve changes" : "Edit note", () => {
                      const notes = highlight.versions.flatMap((v) =>
                        v ? [v.note] : [],
                      );
                      editNote(
                        [...new Set(notes)].join("\n\n"),
                        (note, color) => {
                          const reason = save({ ...m, note, color }, highlight);
                          if (!reason) {
                            close();
                          }
                          return reason;
                        },
                        m.color,
                      );
                    }),
                    action("Delete", () => {
                      const reason = save(null, highlight);
                      close();
                      if (reason) {
                        ctx.ui.notify(reason);
                      }
                    }),
                  );
                }
                body.append(controls);
              });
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
            if (preview && event.pointerId === e.pointerId)
              position(preview, bounds(r, e, event));
          };
          layer.onpointerup = (end) => {
            if (end.pointerId !== e.pointerId) return;
            reset();
            editNote("", (note, color) =>
              save({
                id: crypto.randomUUID(),
                note,
                color,
                ...bounds(r, e, end),
              }),
            );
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
      const found = highlights(doc, block).find((h) => h.mark.id === anchor);
      if (found) {
        const notes = found.versions.flatMap((v) => (v ? [v.note] : []));
        return `${doc.block(block)?.props.name ?? "PDF"} · p. ${found.page + 1} · ${notes.join(" / ")}`;
      }
    },
  };
}
export type Annotations = ReturnType<typeof activate>;
