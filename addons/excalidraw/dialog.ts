import type { DocHandle, PluginContext } from "@affine-ext/api";
import {
  needsRepair,
  reveal,
  saveBoard,
  type Board,
  type Canvas,
} from "./canvas";
import { readScene, type BoardEditor, type StartEditor } from "./scene";
import { editorAssets } from "./assets";

async function editorScript(ctx: PluginContext, signal: AbortSignal) {
  const parts = await Promise.all(
    editorAssets.map(async (path) => {
      const response = await fetch(ctx.assetUrl(path), { signal });
      if (!response.ok) {
        throw Error("The bundled Excalidraw editor is incomplete.");
      }
      return response.blob();
    }),
  );
  const stream = new Blob(parts)
    .stream()
    .pipeThrough(new DecompressionStream("deflate"), { signal });
  const script = await new Response(stream, {
    headers: { "Content-Type": "text/javascript" },
  }).blob();
  signal.throwIfAborted();
  return script;
}

// Keep Excalidraw's global keyboard shortcuts and CSS in its own document.
// The frame only receives an already parsed scene, never arbitrary HTML.
async function loadEditor(
  ctx: PluginContext,
  frame: HTMLIFrameElement,
  signal: AbortSignal,
  scene?: string,
) {
  const module = await editorScript(ctx, signal);
  const doc = frame.contentDocument;
  if (!doc) {
    throw Error("The whiteboard was closed.");
  }
  const policy = doc.createElement("meta");
  policy.httpEquiv = "Content-Security-Policy";
  policy.content =
    "default-src 'none'; script-src blob:; style-src 'unsafe-inline' blob: affine-plugin:; font-src data:; img-src blob: data:; connect-src data: blob:; worker-src blob:";
  doc.head.append(policy);
  doc.body.style.margin = "0";
  const drawing = doc.createElement("div");
  drawing.id = "drawing";
  drawing.style.height = "100dvh";
  doc.body.append(drawing);
  const style = doc.createElement("link");
  style.rel = "stylesheet";
  style.href = ctx.assetUrl("assets/editor.css");
  const script = doc.createElement("script");
  script.type = "module";
  // A removed iframe may never emit load or error. Creating the URL in
  // the drawing window also ties its lifetime to that document.
  const win = doc.defaultView!;
  script.src = win.URL.createObjectURL(module);
  try {
    await Promise.all(
      [style, script].map(
        (el) =>
          new Promise<void>((resolve, reject) => {
            el.onload = () => resolve();
            el.onerror = () =>
              reject(Error("The bundled Excalidraw editor could not load."));
            doc.head.append(el);
          }),
      ),
    );
  } finally {
    win.URL.revokeObjectURL(script.src);
  }
  signal.throwIfAborted();
  const start = (win as Window & { startBoardEditor?: StartEditor })
    .startBoardEditor;
  if (!start) {
    throw Error("The bundled Excalidraw editor could not start.");
  }
  return start(scene, matchMedia("(prefers-color-scheme: dark)").matches);
}

export function editBoard(
  ctx: PluginContext,
  doc: DocHandle,
  canvas: Canvas,
  initialName: string,
  onClose: () => void,
  board?: Board,
  file?: File,
) {
  const lifetime = new AbortController();
  const { signal } = lifetime;
  const dialog = document.createElement("dialog");
  dialog.className = "ba-drawing";
  dialog.setAttribute("aria-label", "Edit Excalidraw whiteboard");
  dialog.innerHTML = `
    <header>
      <input aria-label="Board name" dir="auto" maxlength="100" placeholder="Whiteboard">
      <button disabled title="Download .excalidraw">Export</button>
      <button>Cancel</button>
      <button disabled>Save a copy</button>
      <button disabled class="ba-primary">Save board</button>
    </header>
    <div role="status">Opening Excalidraw…</div>
    <iframe title="Excalidraw drawing area"></iframe>`;
  const name = dialog.querySelector("input")!;
  name.value = initialName.slice(0, 100);
  const [download, cancel, copy, save] = dialog.querySelectorAll("button");
  copy.hidden = !board;
  const status = dialog.querySelector("div")!;
  const frame = dialog.querySelector("iframe")!;
  frame.inert = true;
  let editor: BoardEditor | undefined;
  let saving = false;
  let confirming = false;
  const alive = () => dialog.open && !signal.aborted && !ctx.signal.aborted;
  function dispose() {
    if (signal.aborted) {
      return;
    }
    lifetime.abort();
    dialog.close();
    try {
      editor?.dispose();
    } finally {
      editor = undefined;
      dialog.remove();
      onClose();
    }
  }
  function error(reason: unknown) {
    if (alive()) {
      status.textContent = String(reason).replace(/^Error: /, "");
    }
  }
  function busy(value: boolean) {
    saving = value;
    frame.inert = value;
    name.disabled =
      save.disabled =
      copy.disabled =
      cancel.disabled =
      download.disabled =
        value;
  }
  async function commit(asCopy: boolean) {
    if (!editor || saving || confirming || !alive()) {
      return;
    }
    busy(true);
    status.textContent = "Saving…";
    try {
      const drawing = await editor.render();
      // Never replace a good board with a flattened or unreadable image.
      await readScene(drawing.png);
      const bounds = await saveBoard(
        ctx,
        doc,
        canvas,
        drawing,
        asCopy ? `${name.value.slice(0, 93)} (copy)` : name.value,
        alive,
        asCopy ? undefined : board,
      );
      dispose();
      reveal(canvas, bounds);
    } catch (reason) {
      error(reason);
    } finally {
      busy(false);
    }
  }
  async function close() {
    if (saving || confirming) {
      return;
    }
    confirming = true;
    try {
      if (
        !editor ||
        (await ctx.ui.confirm("Discard your unsaved whiteboard changes?"))
      ) {
        dispose();
      }
    } finally {
      confirming = false;
    }
  }
  dialog.oncancel = (event) => {
    event.preventDefault();
    void close();
  };
  window.addEventListener(
    "beforeunload",
    (event) => {
      if (editor && alive()) {
        event.preventDefault();
        event.returnValue = true;
      }
    },
    { signal },
  );
  cancel.onclick = close;
  save.onclick = () => commit(false);
  copy.onclick = () => commit(true);
  download.onclick = () => {
    if (!editor) {
      return;
    }
    const url = URL.createObjectURL(
      new Blob([editor.download()], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `${name.value.trim() || "Whiteboard"}.excalidraw`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };
  document.body.append(dialog);
  dialog.showModal();
  async function open() {
    const input = board ? await ctx.storage.blobs.get(board.sourceId) : file;
    if (board && !input) {
      if (needsRepair(board)) {
        throw Error(
          "On the device where you last saved this board, open Whiteboards and choose Repair sync.",
        );
      }
      throw Error("The drawing has not synced yet. Try again after syncing.");
    }
    const scene = input && (await readScene(input));
    if (!alive()) {
      return;
    }
    const loaded = await loadEditor(ctx, frame, signal, scene);
    if (!alive()) {
      loaded.dispose();
      return;
    }
    editor = loaded;
    const saveShortcut = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === "s"
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        // Move focus out of any active Excalidraw text editor first.
        save.focus();
        requestAnimationFrame(() => void commit(false));
      }
    };
    const options = { capture: true, signal };
    frame.contentWindow?.addEventListener("keydown", saveShortcut, options);
    dialog.addEventListener("keydown", saveShortcut, options);
    status.textContent = "";
    busy(false);
  }
  void open().catch(error);
  return { dispose };
}
