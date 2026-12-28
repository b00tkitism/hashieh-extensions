import type { Appearance, PluginContext } from "@hashieh-ext/api";

const paths = {
  board:
    "M4 4h16a1 1 0 0 1 1 1v11H3V5a1 1 0 0 1 1-1ZM12 16v4m-5 0h10M6 12l3-4 3 3 3-4 3 4",
  add: "M12 5v14M5 12h14",
  down: "m6 9 6 6 6-6",
  back: "M20 12H4m7-7-7 7 7 7",
  download: "M12 3v12m-5-5 5 5 5-5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4",
  upload: "M12 15V3m-5 5 5-5 5 5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4",
  copy: "M9 9h11v12H9zM5 15H3V3h11v2",
  more: "M5 12h.1M12 12h.1M19 12h.1",
  expand: "M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5",
  locate:
    "M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM12 2v4m0 12v4M2 12h4m12 0h4M12 12h.01",
};

export function icon(name: keyof typeof paths) {
  return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${name === "more" ? 3.4 : 1.7}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
}

// Edgeless can have its own theme. Follow the app's toolbar theme even
// when the underlying document is pinned to a different canvas color.
export function followTheme(
  ctx: PluginContext,
  el: HTMLElement,
  changed?: () => void,
) {
  const sync = ({ theme, direction, locale }: Appearance) => {
    el.dataset.theme = theme;
    el.dir = direction;
    el.lang = locale;
    changed?.();
  };
  sync(ctx.ui.appearance());
  return ctx.ui.onAppearanceChange(sync).dispose;
}

export function drawingControls() {
  const dialog = document.createElement("dialog");
  dialog.className = "ba-drawing";
  dialog.setAttribute("aria-label", "Edit Excalidraw whiteboard");
  dialog.innerHTML = `
    <header>
      <button class="ba-back" aria-label="Cancel" title="Back to canvas">${icon("back")}<span>Canvas</span></button>
      <span class="ba-divider"></span>
      <input disabled aria-label="Board name" dir="auto" maxlength="100" placeholder="Whiteboard">
      <small aria-live="polite"></small>
      <aside hidden aria-live="polite"></aside>
      <button class="ba-expand" aria-label="Expand board" title="Expand board">${icon("expand")}</button>
      <details>
        <summary aria-label="Board options" title="Board options">${icon("more")}</summary>
        <nav aria-label="Board options">
          <button disabled class="ba-export" title="Download .excalidraw">${icon("download")}Export</button>
          <button disabled class="ba-share" title="Share .excalidraw">${icon("upload")}Share drawing</button>
          <button disabled class="ba-copy">${icon("copy")}Save a copy</button>
        </nav>
      </details>
      <button disabled class="ba-primary" aria-label="Save board" title="Save board (Ctrl / ⌘ + S)">Save<span> board</span></button>
    </header>
    <div role="status">Opening whiteboard…</div>
    <div class="ba-file-notice" aria-live="polite"></div>
    <iframe title="Excalidraw drawing area"></iframe>`;
  const button = (selector: string) =>
    dialog.querySelector<HTMLButtonElement>(selector)!;
  const menu = dialog.querySelector("details")!;
  const frame = dialog.querySelector("iframe")!;
  const name = dialog.querySelector("input")!;
  const expand = button(".ba-expand");
  function show(expanded: boolean) {
    if (dialog.open) {
      dialog.close();
    }
    if (expanded) {
      dialog.showModal();
    } else {
      dialog.show();
    }
    expand.title = expanded ? "Return to document" : "Expand board";
    expand.setAttribute("aria-label", expand.title);
  }
  expand.onclick = () => {
    show(!dialog.matches(":modal"));
    frame.focus();
  };
  function open(inline: boolean, signal: AbortSignal) {
    if (!inline) {
      expand.hidden = true;
      show(true);
      return;
    }
    // The sidebar and split panes can leave a much narrower space than
    // the window. Keep the same editor and allow a manual return later.
    const pane = dialog.parentElement!;
    const narrow = () => pane.clientWidth > 0 && pane.clientWidth < 360;
    expand.hidden = narrow();
    show(expand.hidden);
    const observer = new ResizeObserver(() => {
      if (signal.aborted || !dialog.open) {
        return;
      }
      expand.hidden = narrow();
      if (expand.hidden && !dialog.matches(":modal")) {
        const active = document.activeElement;
        show(true);
        if (active instanceof HTMLElement && dialog.contains(active)) {
          active.focus({ preventScroll: true });
        }
      }
    });
    observer.observe(pane);
    signal.addEventListener("abort", () => observer.disconnect(), {
      once: true,
    });
  }
  dialog.onpointerdown = (event) => {
    if (!menu.contains(event.target as Node)) {
      menu.open = false;
    }
  };
  dialog.addEventListener("focusin", (event) => {
    if (!menu.contains(event.target as Node)) {
      menu.open = false;
    }
  });
  menu.onclick = (event) => {
    if ((event.target as Element).closest("button")) {
      menu.open = false;
    }
  };
  dialog.onkeydown = (event) => {
    if (event.key === "Escape" && (event.isComposing || event.repeat)) {
      event.preventDefault();
    } else if (event.key === "Escape" && menu.open) {
      event.preventDefault();
      menu.open = false;
      menu.querySelector("summary")!.focus();
    }
    event.stopPropagation();
  };
  name.onkeydown = (event) => {
    if (event.key === "Enter" && !event.isComposing) {
      frame.focus();
    }
  };
  return {
    open,
    dialog,
    frame,
    name,
    cancel: button(".ba-back"),
    download: button(".ba-export"),
    share: button(".ba-share"),
    save: button(".ba-primary"),
    copy: button(".ba-copy"),
    presence: dialog.querySelector("aside")!,
    status: dialog.querySelector<HTMLElement>("[role=status]")!,
    fileNotice: dialog.querySelector<HTMLElement>(".ba-file-notice")!,
    draftStatus: dialog.querySelector("small")!,
  };
}
