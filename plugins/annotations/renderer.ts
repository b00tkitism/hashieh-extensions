import type { PluginContext, Disposable } from "@hashieh-ext/api";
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
/** A point as a share of the page, and how large a pixel is there. */
type Point = Record<"x" | "y", { at: number; pixel: number }>;
/** Undefined while the page has no size. */
function pointAt(layer: HTMLElement, event: PointerEvent): Point | undefined {
  const { left, top, width, height } = layer.getBoundingClientRect();
  if (!width || !height) {
    return;
  }
  return {
    x: { at: (event.clientX - left) / width, pixel: 1 / width },
    y: { at: (event.clientY - top) / height, pixel: 1 / height },
  };
}
function bounds(start: Point, end: Point) {
  function axis(key: "x" | "y") {
    const a = start[key].at;
    const { at: b, pixel } = end[key];
    const min = Math.max(0, Math.min(a, b, Math.max(0, 1 - 4 * pixel)));
    const max = Math.min(1, Math.max(a, b, min + 4 * pixel));
    return [min, max - min];
  }
  const [x, width] = axis("x");
  const [y, height] = axis("y");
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
    button.hsh-action.hsh-highlight { position:absolute; top:10px; right:12px; pointer-events:auto;
      background:var(--affine-v2-layer-background-primary,Canvas); box-shadow:var(--affine-menu-shadow,0 1px 5px #0002) }
    button.hsh-action.hsh-highlight[aria-pressed=true] { background:var(--affine-v2-button-primary,#1e96eb); color:white }
    .hsh-annotation p { user-select:text; white-space:pre-wrap; border-inline-start:3px solid #ffd35a;
      padding:10px 14px; margin:2px 0 16px; background:var(--affine-v2-layer-background-secondary,#8881); border-radius:4px 8px 8px 4px; line-height:1.6 }
    .hsh-annotation .hsh-controls { justify-content:space-between; flex-wrap:wrap }
    .hsh-annotation-form textarea { display:block; line-height:1.55; resize:vertical; min-height:86px; max-height:40dvh; padding:10px 12px }
    .hsh-annotation-form [role=alert]:not(:empty) { display:block; color:var(--affine-v2-input-border-error,#c64a4a); font-size:13px; margin-top:10px }
    .hsh-annotation-form .hsh-footer { align-items:center; flex-wrap:wrap; margin-top:14px; gap:6px }
    .hsh-colors { display:flex; gap:2px; margin-inline-end:auto }
    .hsh-colors button[type=button] { width:34px; min-height:34px; padding:0; display:grid; place-items:center; background:none }
    .hsh-colors button::before { content:""; width:21px; height:21px; border-radius:50%; background:var(--mark); box-shadow:inset 0 0 0 1px #0001 }
    .hsh-colors button[aria-pressed=true]::before { outline:2px solid var(--affine-v2-text-primary,currentColor); outline-offset:2px }
    .hsh-colors button:hover::before { box-shadow:inset 0 0 0 2px #0003 }
    .hsh-pdf-mark { cursor:pointer; border-radius:2px }
    .hsh-pdf-mark:is(:hover,:focus-visible) { outline:2px solid var(--affine-v2-button-primary,#1e96eb) }
    @media (pointer:coarse), (max-width:480px) {
      .hsh-colors { width:100%; margin-bottom:6px }
      .hsh-colors button[type=button] { width:42px; min-height:42px }
    }
  `,
  );
  function panel(
    title: string,
    render: (body: HTMLElement) => void,
    options?: { draft: string },
  ) {
    ctx.ui.openPanel(
      title,
      (body) => {
        render(body);
        return { dispose: () => body.replaceChildren() };
      },
      options,
    );
  }
  /** `draft` names the highlight, so that a note that was not saved is back. */
  function editNote(
    draft: string,
    initial: string,
    accept: (note: string, color: keyof typeof colors) => string | undefined,
    color: keyof typeof colors = "Yellow",
  ) {
    const render = (body: HTMLElement) => {
      const form = document.createElement("form");
      form.className = "hsh-annotation-form";
      const field = ctx.ui.controls.textarea("Annotation", initial);
      field.rows = 4;
      field.autofocus = true;
      field.placeholder = "Add a note to this highlight…";
      const submit = ctx.ui.controls.button("Save note", {
        kind: "primary",
        submit: true,
      });
      submit.title = "Save note (Ctrl / ⌘ + Enter)";
      field.onkeydown = (event) => {
        if (
          event.key === "Enter" &&
          (event.ctrlKey || event.metaKey) &&
          !event.isComposing
        ) {
          event.preventDefault();
          event.stopPropagation();
          form.requestSubmit();
        }
      };
      const error = document.createElement("span");
      error.setAttribute("role", "alert");
      const palette = document.createElement("div");
      palette.className = "hsh-colors";
      palette.setAttribute("role", "group");
      palette.setAttribute("aria-label", "Highlight color");
      const choices = (Object.keys(colors) as (keyof typeof colors)[]).map(
        (key) => {
          const choice = document.createElement("button");
          choice.type = "button";
          choice.title = key;
          choice.style.cssText = `--mark:${colors[key]}`;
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
      const footer = ctx.ui.controls.footer([
        palette,
        action("Cancel", () => ctx.ui.dismiss(body)),
        submit,
      ]);
      footer.classList.add("hsh-footer");
      form.append(field, error, footer);
      form.onsubmit = (event) => {
        event.preventDefault();
        try {
          const reason = accept(field.value, color);
          if (reason) {
            error.textContent = `${reason} Copy your draft before closing.`;
            return;
          }
          ctx.ui.dismiss(body);
        } catch (cause) {
          if (!ctx.signal.aborted) {
            ctx.log.warn("Could not save highlight", cause);
            error.textContent =
              "Could not save the highlight. Copy your draft before closing.";
          }
        }
      };
      body.append(form);
    };
    panel("Annotation", render, { draft });
  }
  ctx.ui.slots.register<Page>("annotations.layer", (el, page) => {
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
        if (disposed) {
          return;
        }
        const block = doc
          .blocks()
          .find((b) => b.props.sourceId === page.blobId);
        if (!block) {
          return;
        }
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
          const problem = saveHighlight(
            doc,
            block.id,
            page.page,
            mark,
            original,
          );
          // For references to this highlight, such as those of Linked blocks.
          if (!problem && ctx.env.supports("plugin-services")) {
            ctx.plugins.emit("labels", { doc: doc.id, block: block.id });
          }
          return problem;
        };
        const draw = () => {
          reset();
          layer.replaceChildren();
          const toggle = action(
            "Highlight",
            () => {
              if (layer.style.pointerEvents === "auto") {
                return reset();
              }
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
            rect.className = "hsh-pdf-mark";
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
                const close = () => ctx.ui.dismiss(body);
                const note = document.createElement("p");
                note.dir = "auto";
                note.style.borderColor = colors[m.color ?? "Yellow"];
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
                      await ctx.clipboard.writeText(`((${block.id}#${m.id}))`);
                      close();
                      ctx.ui.notify("Annotation reference copied");
                    },
                    "copy",
                  ),
                );
                if (doc.canWrite) {
                  controls.append(
                    action(
                      conflict ? "Resolve changes" : "Edit note",
                      () => {
                        const notes = highlight.versions.flatMap((v) =>
                          v ? [v.note] : [],
                        );
                        editNote(
                          `highlight:${doc.id}:${block.id}:${m.id}`,
                          [...new Set(notes)].join("\n\n"),
                          (note, color) => {
                            const reason = save(
                              { ...m, note, color },
                              highlight,
                            );
                            if (!reason) {
                              close();
                            }
                            return reason;
                          },
                          m.color,
                        );
                      },
                      "edit",
                    ),
                    action(
                      "Delete",
                      () => {
                        const reason = save(null, highlight);
                        close();
                        if (reason) {
                          ctx.ui.notify(reason);
                        }
                      },
                      "trash",
                      "hsh-danger",
                    ),
                  );
                }
                body.append(controls);
              });
            layer.append(rect);
          }
        };
        layer.onpointerdown = (e) => {
          if (e.target !== layer || !e.isPrimary || e.button !== 0) {
            return;
          }
          // Zooming can resize the page during the drag. Measure each point on
          // the page as it is then, so the start stays where it was drawn.
          const start = pointAt(layer, e);
          if (!start) {
            return;
          }
          let last = start;
          layer.setPointerCapture(e.pointerId);
          preview = document.createElement("div");
          preview.style.cssText =
            "position:absolute;pointer-events:none;background:#ffdc005c;outline:1px dashed #997400";
          layer.append(preview);
          layer.onpointermove = (event) => {
            if (preview && event.pointerId === e.pointerId) {
              last = pointAt(layer, event) ?? last;
              position(preview, bounds(start, last));
            }
          };
          layer.onpointerup = (end) => {
            if (end.pointerId !== e.pointerId) {
              return;
            }
            reset();
            const area = bounds(start, pointAt(layer, end) ?? last);
            editNote(`highlight:${doc.id}:${block.id}`, "", (note, color) =>
              save({
                id: crypto.randomUUID(),
                note,
                color,
                ...area,
              }),
            );
          };
        };
        draw();
        subscription = doc.onDidChange(({ changed, removed }) => {
          if (removed.includes(block.id)) {
            layer.remove();
          } else if (changed.includes(block.id)) {
            draw();
          }
        });
      })
      .catch(ctx.log.error);
    return {
      // Marks and a highlight in progress are shares of the page, so another
      // page size needs no new layer.
      update: (next: Page) =>
        next.blobId === page.blobId && next.page === page.page,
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
      if (!ws) {
        return;
      }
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
