import type { PluginContext, Json, Disposable } from "@affine-ext/api";
import { active } from "../../shared/ui";
import { action, actionsCSS } from "../../shared/actions";
type Page = {
  blobId: string;
  page: number;
  width: number;
  height: number;
  transform: number[];
};
type Mark = {
  x: number;
  y: number;
  width: number;
  height: number;
  note: string;
  id: string;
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
    .hsh-annotation .hsh-controls { justify-content:space-between }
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
    accept: (note: string) => string | undefined,
  ) {
    panel("Annotation", (body) => {
      const dialog = body.closest("dialog")!;
      const form = document.createElement("form");
      const field = document.createElement("input");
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
      form.append(field, error, footer);
      form.onsubmit = (event) => {
        event.preventDefault();
        try {
          const reason = accept(field.value);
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
        const key = "page:" + page.page,
          ext = doc.ext(block.id);
        const marks = () => (ext.get(key) ?? []) as unknown as Mark[];
        const save = (change: (current: Mark[]) => Mark[] | undefined) => {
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
          const next = change(marks());
          if (!next) {
            return "Highlight changed. Reopen it to see the latest version.";
          }
          doc.transact(() => ext.set(key, next as unknown as Json));
        };
        // Merge with other annotations on the page, but never overwrite an
        // edit or deletion of the highlight that opened this dialog.
        const revise = (original: Mark, note?: string) => {
          return save((current) => {
            const matches = current.filter((mark) => mark.id === original.id);
            if (
              matches.length !== 1 ||
              JSON.stringify(matches[0]) !== JSON.stringify(original)
            ) {
              return;
            }
            return note === undefined
              ? current.filter((mark) => mark.id !== original.id)
              : current.map((mark) =>
                  mark.id === original.id ? { ...mark, note } : mark,
                );
          });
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
          for (const m of marks()) {
            const rect = document.createElement("button");
            rect.title = m.note;
            rect.setAttribute("aria-label", m.note || "View highlight");
            rect.style.cssText =
              "position:absolute;background:#ffdc005c;pointer-events:auto;min-width:0;padding:0;border:0";
            position(rect, m);
            rect.onclick = () =>
              panel(`Annotation · Page ${page.page + 1}`, (body) => {
                body.className += " hsh-annotation";
                const close = () => body.closest("dialog")?.close();
                const note = document.createElement("p");
                note.textContent = m.note || "Highlighted area";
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
                    action("Edit note", () => {
                      editNote(m.note, (note) => {
                        const reason = revise(m, note);
                        if (!reason) {
                          close();
                        }
                        return reason;
                      });
                    }),
                    action("Delete", () => {
                      const reason = revise(m);
                      close();
                      if (reason) {
                        ctx.ui.notify(reason);
                      }
                    }),
                  );
                }
                body.append(note, controls);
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
            editNote("", (note) =>
              save((current) => [
                ...current,
                { id: crypto.randomUUID(), note, ...bounds(r, e, end) },
              ]),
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
