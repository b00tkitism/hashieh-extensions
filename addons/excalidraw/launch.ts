import type {
  Canvas,
  Disposable,
  DocHandle,
  PluginContext,
} from "@hashieh-ext/api";
import { boardAt, prefix, type Board } from "./canvas";
import { followTheme, icon } from "./controls";
import { releaseEditor, warmEditor } from "./dialog";

export function canvasActions(
  ctx: PluginContext,
  create: () => void,
  browse: (id?: string) => void,
  detached: () => void,
) {
  const bar = document.createElement("div");
  followTheme(ctx, bar);
  bar.className = "ba-canvas-tools";
  bar.innerHTML = `<button aria-label="Add whiteboard" title="New whiteboard">${icon("add")}Whiteboard</button>
    <button aria-label="Browse whiteboards" title="Browse whiteboards">${icon("down")}</button>`;
  const [add, list] = bar.querySelectorAll("button");
  add.onclick = create;
  list.onclick = () => browse();
  let mounted: Canvas | undefined;
  let doc: DocHandle | undefined;
  const resources: Disposable[] = [];
  let hover: ReturnType<typeof setTimeout> | undefined;
  // Only load the editor on intent.
  bar.onpointerenter = (event) => {
    if (event.pointerType === "mouse") {
      hover = setTimeout(() => {
        if (mounted?.active) {
          warmEditor(ctx, mounted);
        }
      }, 160);
    }
  };
  bar.onpointerleave = () => clearTimeout(hover);
  function remove() {
    clearTimeout(hover);
    for (const token of resources.splice(0)) {
      token.dispose();
    }
    releaseEditor(ctx);
    mounted = undefined;
    doc = undefined;
  }
  function mount(canvas?: Canvas) {
    if (mounted && mounted !== canvas) {
      remove();
      detached();
    }
    if (!canvas) {
      return;
    }
    if (mounted !== canvas) {
      resources.push(canvas.mount(bar));
      resources.push(canvas.outlineImages(prefix));
      resources.push(
        canvas.onActivate((id) => {
          if (canvas.readonly) {
            return false;
          }
          if (!canvas.suspended) {
            browse(id);
          }
          // A double click must not open the app's picture preview as well.
          return doc !== undefined && boardAt(doc, id) !== undefined;
        }, "affine:image"),
      );
      mounted = canvas;
      doc = undefined;
      ctx.docs
        .current()
        .then((current) => {
          if (mounted === canvas && current?.id === canvas.docId) {
            doc = current;
          }
        })
        .catch((error) => ctx.log.error("canvas note", error));
    }
    add.hidden = canvas.readonly;
    if (canvas.readonly) {
      releaseEditor(ctx);
    }
  }
  ctx.onDispose(remove);
  ctx.canvas.onDidChange(mount);
  mount(ctx.canvas.current());
}

// Load previews only when their row is visible. The image is decoration;
// a missing native blob must not hide repair, history or the board name.
export function thumbnails(ctx: PluginContext, panel: HTMLElement) {
  const urls: string[] = [];
  let disposed = false;
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) {
          continue;
        }
        const el = entry.target as HTMLElement;
        observer.unobserve(el);
        void ctx.storage.blobs
          .get(el.dataset.source!)
          .then((file) => {
            if (disposed || !file || !el.isConnected || ctx.signal.aborted) {
              return;
            }
            const image = new Image();
            image.alt = "";
            image.decoding = "async";
            image.src = URL.createObjectURL(
              file.slice(0, file.size, "image/png"),
            );
            urls.push(image.src);
            image.onload = () => el.replaceChildren(image);
          })
          .catch(() => {});
      }
    },
    { root: panel },
  );
  return {
    add(label: HTMLButtonElement, board: Board) {
      const el = document.createElement("span");
      el.className = "ba-thumbnail";
      el.innerHTML = icon("board");
      el.dataset.source = board.sourceId;
      label.prepend(el);
      observer.observe(el);
    },
    dispose() {
      disposed = true;
      observer.disconnect();
      urls.forEach((url) => URL.revokeObjectURL(url));
    },
  };
}
