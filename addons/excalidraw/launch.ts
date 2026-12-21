import type { PluginContext } from "@affine-ext/api";
import { activeCanvas, type Board } from "./canvas";
import { followTheme, icon } from "./controls";
import { releaseEditor, warmEditor } from "./dialog";

// Use AFFiNE's mode switch. A split view with ambiguous headers must be
// switched by the user; never change a different document's mode.
export async function toCanvas(ctx: PluginContext, current: () => boolean) {
  const ws = ctx.workspaces.current;
  const doc = ws?.activeDocId;
  if (!ws || !doc) {
    return;
  }
  const sameDocument = () =>
    current() &&
    ctx.workspaces.current?.id === ws.id &&
    ctx.workspaces.current.activeDocId === doc;
  const visible = (id: string) =>
    [
      ...document.querySelectorAll<HTMLButtonElement>(
        `[data-testid="${id}"]:enabled`,
      ),
    ].filter(
      (el) =>
        el.getClientRects().length &&
        !el.closest("[inert]") &&
        getComputedStyle(el).visibility === "visible",
    );
  const mode = () => visible("switch-edgeless-mode-button");
  let switches = mode();
  if (
    !switches.length &&
    (ctx.env.platform === "mobile" || ctx.env.platform === "android")
  ) {
    // On phones the mode switch mounts only while the document menu is open.
    const buttons = visible("detail-page-header-more-button");
    if (buttons.length !== 1) {
      return;
    }
    buttons[0].click();
    const until = performance.now() + 800;
    while (!switches.length && sameDocument() && performance.now() < until) {
      await new Promise(requestAnimationFrame);
      switches = mode();
    }
  }
  if (!sameDocument() || switches.length !== 1) {
    return;
  }
  if (switches[0].getAttribute("aria-checked") === "false") {
    switches[0].click();
  }
  const deadline = performance.now() + 3000;
  while (sameDocument() && performance.now() < deadline) {
    await new Promise(requestAnimationFrame);
    const canvas = activeCanvas(ctx);
    if (
      canvas &&
      canvas.store.id === doc &&
      canvas.store.workspace.id === ws.id
    ) {
      return canvas;
    }
  }
}

export function canvasActions(
  ctx: PluginContext,
  create: () => void,
  browse: () => void,
  detached: () => void,
) {
  const bar = document.createElement("div");
  ctx.onDispose(followTheme(bar));
  bar.className = "ba-canvas-tools";
  bar.innerHTML = `<button aria-label="Add whiteboard" title="New whiteboard">${icon("add")}Whiteboard</button>
    <button aria-label="Browse whiteboards" title="Browse whiteboards">${icon("down")}</button>`;
  const [add, list] = bar.querySelectorAll("button");
  add.onclick = create;
  list.onclick = browse;
  let root: HTMLElement | undefined;
  let frame = 0;
  let stopReadonly: (() => void) | undefined;
  let hover: ReturnType<typeof setTimeout> | undefined;
  // Only load the editor on intent. Opening an ordinary AFFiNE canvas
  // should never evaluate the entire drawing application.
  function warm() {
    const canvas = activeCanvas(ctx);
    if (canvas && canvas.root === root) {
      warmEditor(ctx, canvas);
    }
  }
  bar.onpointerenter = (event) => {
    if (event.pointerType === "mouse") {
      hover = setTimeout(warm, 160);
    }
  };
  bar.onpointerleave = () => clearTimeout(hover);
  const banner = (viewport: Element) =>
    document.querySelector('[data-testid="mobile-page-header"]') ??
    viewport.closest(".affine-page-viewport")?.parentElement
      ?.previousElementSibling;
  const top = new ResizeObserver(() => {
    const viewport = bar.parentElement;
    if (viewport) {
      const tip = banner(viewport);
      const overlap = tip
        ? tip.getBoundingClientRect().bottom -
          viewport.getBoundingClientRect().top
        : 0;
      viewport.style.setProperty("--ba-top", `${Math.max(0, overlap)}px`);
    }
  });
  function remove() {
    clearTimeout(hover);
    stopReadonly?.();
    stopReadonly = undefined;
    releaseEditor(ctx);
    top.disconnect();
    bar.parentElement?.style.removeProperty("--ba-top");
    bar.remove();
    root = undefined;
  }
  function mount() {
    frame = 0;
    const canvas = activeCanvas(ctx);
    const viewport = canvas?.host.closest(".affine-edgeless-viewport");
    if (canvas && viewport) {
      root = canvas.root;
      stopReadonly?.();
      stopReadonly = canvas.store.readonly$.subscribe((readonly) => {
        add.hidden = readonly;
        if (readonly) {
          releaseEditor(ctx);
        }
      });
      viewport.append(bar);
      // The local-workspace warning can wrap or be dismissed while editing.
      const tip = banner(viewport);
      if (tip) {
        top.observe(tip);
        top.observe(viewport);
      }
    }
  }
  function sync() {
    if (root && !root.isConnected) {
      remove();
      detached();
    }
    if (!bar.isConnected && !frame) {
      frame = requestAnimationFrame(mount);
    }
  }
  // Detect mode switches within the same document. Ignore drawing and
  // text mutations so typing never causes a layout query.
  const observer = new MutationObserver((events) => {
    if (root?.isConnected && bar.isConnected) {
      return;
    }
    if (
      root ||
      events.some((event) =>
        [...event.addedNodes].some(
          (node) =>
            node instanceof Element &&
            (node.matches("affine-edgeless-root") ||
              node.querySelector("affine-edgeless-root")),
        ),
      )
    ) {
      sync();
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
  ctx.docs.onDidChangeActive(() => {
    remove();
    sync();
  });
  ctx.onDispose(() => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    remove();
  });
  sync();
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
