import type { Disposable, DocHandle, PluginContext } from "@hashieh-ext/api";
import {
  checkWrite,
  needsRepair,
  readOnly,
  reveal,
  saveBoard,
  title,
  type Board,
  type Canvas,
} from "./canvas";
import { readScene, type BoardEditor, type StartEditor } from "./scene";
import { editorAssets } from "./assets";
import { drawingControls, followTheme, icon } from "./controls";
import { autosave, drawingName, type Recovery } from "./drafts";
import {
  history,
  prepareRevision,
  replay,
  type Basis,
  type Saved,
} from "./history";
import { collaborate, hasLiveChanges, hasLivePeers, notShared } from "./live";
import { message, offerExport } from "./recovery";
import { deliveryStatus } from "./status";

const scripts = new WeakMap<PluginContext, Promise<string>>();

export function editorScript(ctx: PluginContext) {
  let pending = scripts.get(ctx);
  if (!pending) {
    pending = unpack(ctx, ctx.signal);
    scripts.set(ctx, pending);
    void pending.catch(() => scripts.delete(ctx));
  }
  return pending;
}

async function unpack(ctx: PluginContext, signal: AbortSignal) {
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
  // Keep the URL stable across fresh editor documents so the browser can
  // reuse compiled code. Its lifetime ends with this approved plugin version.
  const url = URL.createObjectURL(script);
  signal.addEventListener("abort", () => URL.revokeObjectURL(url), {
    once: true,
  });
  return url;
}

// Keep Excalidraw's global keyboard shortcuts and CSS in its own document.
// The frame only receives an already parsed scene, never arbitrary HTML.
async function loadEditor(
  ctx: PluginContext,
  frame: HTMLIFrameElement,
  signal: AbortSignal,
) {
  const module = await editorScript(ctx);
  signal.throwIfAborted();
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
  const win = doc.defaultView!;
  script.src = module;
  // A removed frame may never emit load or error.
  await Promise.all(
    [style, script].map(
      (el) =>
        new Promise<void>((resolve, reject) => {
          const abort = () => reject(signal.reason);
          signal.addEventListener("abort", abort, { once: true });
          el.onload = () => {
            signal.removeEventListener("abort", abort);
            resolve();
          };
          el.onerror = () => {
            signal.removeEventListener("abort", abort);
            reject(Error("The bundled Excalidraw editor could not load."));
          };
          doc.head.append(el);
        }),
    ),
  );
  signal.throwIfAborted();
  const start = (win as Window & { startBoardEditor?: StartEditor })
    .startBoardEditor;
  if (!start) {
    throw Error("The bundled Excalidraw editor could not start.");
  }
  return start;
}

function applyTheme(frame: HTMLIFrameElement, dialog: HTMLDialogElement) {
  const doc = frame.contentDocument!;
  const theme = getComputedStyle(frame);
  for (const [key, token] of Object.entries({
    accent: "--affine-v2-button-primary",
    border: "--affine-v2-layer-insideBorder-border",
    surface: "--affine-v2-dialog-background-primary",
    text: "--affine-v2-text-primary",
    font: "--affine-font-family",
  })) {
    doc.documentElement.style.setProperty(
      `--ba-${key}`,
      theme.getPropertyValue(token),
    );
  }
  const dark = dialog.dataset.theme === "dark";
  doc.documentElement.style.colorScheme = dark ? "dark" : "light";
  return dark;
}

// Never share a React tree or an editor document between boards. Prepare
// at most one empty document while the user is browsing this canvas.
function prepare(ctx: PluginContext, canvas: Canvas) {
  const controls = drawingControls();
  const { dialog, frame } = controls;
  const lifetime = new AbortController();
  const inline =
    ctx.env.platform !== "mobile" && ctx.env.platform !== "android";
  dialog.dataset.platform = ctx.env.platform;
  dialog.className = "ba-prepared";
  if (inline) {
    const overlay = canvas.mount(dialog);
    lifetime.signal.addEventListener("abort", () => overlay.dispose(), {
      once: true,
    });
  } else {
    document.body.append(dialog);
  }
  const ready = loadEditor(ctx, frame, lifetime.signal);
  return { controls, lifetime, ready, inline, canvas };
}

const prepared = new WeakMap<PluginContext, ReturnType<typeof prepare>>();

export function releaseEditor(ctx: PluginContext) {
  const empty = prepared.get(ctx);
  if (empty) {
    prepared.delete(ctx);
    empty.lifetime.abort();
    empty.controls.dialog.remove();
  }
}

export function warmEditor(ctx: PluginContext, canvas: Canvas) {
  if (
    ctx.signal.aborted ||
    !canvas.active ||
    canvas.suspended ||
    canvas.readonly ||
    document.hidden ||
    prepared.has(ctx)
  ) {
    return;
  }
  const empty = prepare(ctx, canvas);
  prepared.set(ctx, empty);
  void empty.ready.catch(() => {
    if (prepared.get(ctx) === empty) {
      releaseEditor(ctx);
    }
  });
}

export function editBoard(
  ctx: PluginContext,
  doc: DocHandle,
  canvas: Canvas,
  initialName: string,
  onClose: () => void,
  board?: Board,
  file?: File,
  recovery?: Recovery,
) {
  const empty = prepared.get(ctx);
  if (empty && (empty.canvas !== canvas || !empty.controls.frame.isConnected)) {
    releaseEditor(ctx);
  }
  const { controls, lifetime, ready, inline } =
    prepared.get(ctx) ?? prepare(ctx, canvas);
  prepared.delete(ctx);
  const { signal } = lifetime;
  const {
    dialog,
    frame,
    name,
    cancel,
    download,
    share,
    copy,
    save,
    presence,
    status,
    fileNotice,
    draftStatus,
  } = controls;
  dialog.className = "ba-drawing";
  name.value = initialName.slice(0, 100);
  // Imports and recovery views need an explicit save before publication.
  // A legacy preview may be the only copy on this device.
  const automatic = !file && !recovery && (!board || !needsRepair(board));
  const creating = automatic && !board;
  copy.hidden = !board;
  frame.inert = true;
  let editor: BoardEditor | undefined;
  let draft: ReturnType<typeof autosave> | undefined;
  let basis: Basis | undefined;
  let live: ReturnType<typeof collaborate> | undefined;
  let reviewPreview = false;
  let savedSettings: string;
  let dirty = !!file || !!recovery;
  let unsaved: Disposable | undefined;
  let edits = 0;
  let previewTimer: ReturnType<typeof setTimeout> | undefined;
  let previewTask: Promise<void> | undefined;
  let saving = false;
  let confirming = false;
  let denied = false;
  const alive = () =>
    dialog.open && dialog.isConnected && !signal.aborted && !ctx.signal.aborted;
  const stopTheme = followTheme(ctx, dialog, () => {
    if (editor && alive()) {
      editor.setTheme(applyTheme(frame, dialog));
    }
  });
  signal.addEventListener("abort", stopTheme, { once: true });
  const tools = dialog.parentElement?.querySelector<HTMLElement>(
    ":scope > .ba-canvas-tools",
  );
  if (tools) {
    tools.hidden = true;
  }
  function dispose(discard = false) {
    if (signal.aborted) {
      return;
    }
    clearTimeout(previewTimer);
    draft?.close(discard);
    unsaved?.dispose();
    live?.dispose();
    dialog.close();
    inputLock.dispose();
    if (tools) {
      tools.hidden = false;
    }
    try {
      editor?.dispose();
    } finally {
      lifetime.abort();
      editor = undefined;
      dialog.remove();
      onClose();
    }
  }
  function warnBeforeLeaving() {
    if (dirty && alive()) {
      unsaved ??= ctx.ui.unsavedWork(name.value.trim() || "Whiteboard");
    } else {
      unsaved?.dispose();
      unsaved = undefined;
    }
  }
  function error(reason: unknown) {
    if (alive()) {
      let text = message(reason);
      if (text === readOnly) {
        text += " Export your drawing to keep it.";
      }
      // Every stroke can fail for the same reason. Open the menu once.
      const known = status.textContent === text;
      status.className = "ba-error";
      status.textContent = text;
      if (known) {
        return;
      }
      if (
        (!copy.hidden && status.textContent.includes("Save a copy")) ||
        status.textContent.includes("Export")
      ) {
        dialog.querySelector("details")!.open = true;
      }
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
      share.disabled =
        value;
  }
  function needsPreview() {
    if (!board) {
      return !!editor?.elements().some((shape) => !shape.isDeleted);
    }
    return dirty || hasLiveChanges(doc, board.id);
  }
  // The name, background and grid are not part of the live strokes.
  const renamed = () => name.value !== basis?.name;
  const restyled = () => editor?.settings() !== savedSettings;
  // Another editor saved this board. Go on from their version, but keep what
  // this person has set and not saved yet.
  function follow(target: Board, saved: Saved, heads: string[]) {
    const next = {
      heads,
      scene: JSON.stringify(saved),
      source: target.sourceId,
      name: title(target),
    };
    if (!renamed()) {
      name.value = next.name;
    }
    if (!restyled()) {
      editor!.adopt(saved.appState);
      savedSettings = editor!.settings();
    }
    basis = next;
    // Two saves at the same time: the picture shows only one of them.
    reviewPreview = heads.length > 1;
    draft?.saved({
      id: target.id,
      caption: target.caption,
      sourceId: target.sourceId,
      heads,
    });
    if (dirty) {
      draft?.changed();
    }
  }
  function showAutosave() {
    presence.classList.toggle("ba-lost", denied);
    presence.textContent = denied ? "Not saved" : "Autosave on";
    presence.title = denied
      ? "You can no longer edit this note."
      : "Draw to add this board automatically, or choose Save board to place a blank board.";
  }
  // Somebody can take the right to edit away, or give it back, at any time.
  const rights = doc.onDidChangeWritable((writable) => {
    denied = !writable;
    if (!alive() || !editor) {
      return;
    }
    if (denied && edits) {
      // What was drawn offline may be saved here only, and is now refused.
      dirty = true;
      warnBeforeLeaving();
      draft?.changed();
      draft?.flush();
    }
    if (live) {
      live.recheck();
    } else if (automatic) {
      showAutosave();
      if (writable) {
        status.className = status.textContent = "";
        queuePreview();
      } else {
        try {
          checkWrite(ctx, doc, canvas, alive);
        } catch (reason) {
          error(reason);
        }
      }
    }
  });
  signal.addEventListener("abort", () => rights.dispose(), { once: true });
  function startLive(target: Board, source: BoardEditor) {
    let failed = false;
    let label = "Live";
    let delivery = "";
    let timing = "";
    function renderPresence() {
      const lost = label === notShared;
      presence.classList.toggle("ba-lost", lost);
      const text = lost ? label : label + delivery;
      if (text !== presence.textContent) {
        presence.textContent = text;
      }
      presence.title = lost
        ? "Your drawing edits do not reach other editors of this board."
        : `${text}. Your pointer and drawing edits are shared with other editors of this board.${timing}`;
    }
    live = collaborate(
      ctx,
      doc,
      canvas,
      target,
      source,
      alive,
      (message) => {
        if (label === notShared && failed) {
          // What was wrong is over, and all strokes are on their way.
          failed = false;
          status.className = status.textContent = "";
        }
        label = message;
        renderPresence();
        queuePreview();
      },
      (reason) => {
        failed = true;
        error(reason);
      },
      basis?.heads,
      (saved, heads) => follow(target, saved, heads),
    );
    // Avoid flashing a status on every point of a healthy drag.
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pending = 0;
    const showPending = () => {
      delivery = ` · ${pending} pending`;
      renderPresence();
    };
    const subscription = doc.watchDelivery((state) => {
      pending = state.pending;
      const settled = deliveryStatus(state);
      if (!settled) {
        timer ??= setTimeout(showPending, 750);
        if (delivery) {
          showPending();
        }
        return;
      }
      clearTimeout(timer);
      timer = undefined;
      delivery = settled.label;
      timing = settled.detail;
      renderPresence();
    });
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        subscription.dispose();
      },
      { once: true },
    );
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden && !saving) {
          try {
            live?.flush();
          } catch (reason) {
            error(reason);
          }
        }
      },
      { signal },
    );
    queuePreview();
  }
  function queuePreview() {
    clearTimeout(previewTimer);
    if (automatic && alive() && !saving && !confirming) {
      previewTimer = setTimeout(() => {
        if (previewTask || editor?.isEditing()) {
          queuePreview();
          return;
        }
        previewTask = refreshPreview().finally(() => {
          previewTask = undefined;
        });
      }, 2000);
    }
  }
  async function refreshPreview() {
    if (!editor || !automatic || !alive() || saving || confirming) {
      return;
    }
    const source = editor;
    const version = edits;
    const session = live;
    const current = () =>
      alive() &&
      edits === version &&
      !source.isEditing() &&
      (!session || session.alone());
    let paused = false;
    try {
      if (!current() || !needsPreview()) {
        return;
      }
      await session?.pause();
      paused = true;
      if (!current()) {
        return;
      }
      const { saved, revision, scene } = await write(source, false, current);
      // The write guard and live session both refer to this board. Advance
      // only our own base; a peer's save must still invalidate stale writes.
      if (board) {
        Object.assign(board, saved);
      } else {
        board = saved;
      }
      basis = {
        source: saved.sourceId,
        heads: [revision.id],
        scene,
        name: name.value,
      };
      reviewPreview = false;
      if (session) {
        session.saved(basis.heads);
      } else if (alive()) {
        // The new image now has a stable block ID. Keep the same Excalidraw
        // instance and Undo history while attaching the live session.
        copy.hidden = false;
        startLive(board, source);
      }
      if (alive() && edits === version) {
        dirty = false;
        warnBeforeLeaving();
        savedSettings = source.settings();
        draft?.saved({
          id: board.id,
          caption: board.caption,
          sourceId: board.sourceId,
          heads: basis.heads,
        });
        if (!draftStatus.classList.contains("ba-error")) {
          draftStatus.title = draftStatus.textContent = "Saved to board";
        }
        status.textContent = "";
      }
    } catch (reason) {
      if (current()) {
        error(reason);
      }
    } finally {
      if (paused) {
        session?.resume();
      }
    }
  }
  async function write(
    source: BoardEditor,
    asCopy: boolean,
    current: () => boolean,
  ) {
    // Others can draw or save while this drawing is being stored. Take that in
    // and store again. Who draws without a pause must not hold up a save, so
    // strokes after that stay as changes to the new picture.
    for (let attempt = 1; ; attempt++) {
      try {
        return await store(source, asCopy, current, attempt > 2);
      } catch (reason) {
        if (asCopy || attempt > 5 || !current() || !live?.take()) {
          throw reason;
        }
      }
    }
  }
  async function store(
    source: BoardEditor,
    asCopy: boolean,
    current: () => boolean,
    partly: boolean,
  ) {
    const drawing = await source.render();
    // Never replace a good board with a flattened or unreadable image.
    const scene = await readScene(drawing.png);
    const revision = await prepareRevision(scene, asCopy ? undefined : basis);
    const saved = await saveBoard(
      ctx,
      doc,
      canvas,
      drawing,
      asCopy ? `${name.value.slice(0, 93)} (copy)` : name.value,
      current,
      asCopy ? undefined : board,
      revision,
      asCopy
        ? undefined
        : () => {
            if (live) {
              return live.finish(partly);
            }
            if (
              board &&
              (hasLiveChanges(doc, board.id) || hasLivePeers(doc, board.id))
            ) {
              throw Error(
                "This board has shared edits. Save a copy to keep this version.",
              );
            }
            return () => {};
          },
    );
    return { saved, revision, scene };
  }
  async function commit(asCopy: boolean) {
    if (!editor || saving || confirming || !alive()) {
      return;
    }
    clearTimeout(previewTimer);
    busy(true);
    status.className = "";
    status.textContent = "Saving…";
    try {
      await previewTask;
      if (!alive()) {
        return;
      }
      if (!asCopy) {
        await live?.pause();
        if (live && !reviewPreview && !needsPreview()) {
          if (creating && board) {
            reveal(canvas, board.bounds);
          }
          dispose(true);
          return;
        }
        const older = live?.older() ?? [];
        if (older.length) {
          // A new picture would cut them off. Everything drawn is already in
          // the note, and whoever leaves last refreshes the picture.
          if (renamed() || restyled()) {
            throw Error(
              `The board name and canvas settings are still local. ${older.join(", ")} has this board open in an older version that cannot go on after a save. Try again when they have left, or Save a copy.`,
            );
          }
          dispose(true);
          return;
        }
      }
      const { saved } = await write(editor, asCopy, alive);
      dispose(true);
      reveal(canvas, saved.bounds);
    } catch (reason) {
      live?.resume();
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
      if (live || (automatic && !board && needsPreview())) {
        clearTimeout(previewTimer);
        busy(true);
        try {
          await previewTask;
          if (!alive() || !editor) {
            return;
          }
          if (needsPreview()) {
            await live?.pause();
          }
          const absent = needsPreview() ? (live?.absent() ?? []) : [];
          if (
            absent.length &&
            (await ctx.ui.confirm({
              title: "Save the preview without waiting?",
              message: `${absent.join(", ")} lost the connection more than a minute ago. The preview may miss what they drew since. Their changes sync when they reconnect.`,
              confirmLabel: "Save preview",
              cancelLabel: "Keep the old preview",
              signal,
            }))
          ) {
            live?.release();
          }
          if (!alive()) {
            return;
          }
          const current = () => alive() && (!live || live.alone());
          if (current() && needsPreview()) {
            const { saved } = await write(editor, false, current);
            if (creating) {
              reveal(canvas, saved.bounds);
            }
          } else if (
            board &&
            live &&
            !live.alone() &&
            (renamed() || restyled())
          ) {
            // Live records carry shapes and images only. The last editor
            // cannot recover another participant's name or background edits.
            throw Error(
              "The board name and canvas settings are still local. Save a copy or wait for the other editors to leave.",
            );
          } else if (creating && board) {
            reveal(canvas, board.bounds);
          }
        } catch (reason) {
          live?.resume();
          error(reason);
          if (!alive()) {
            return;
          }
          if (!(await draft?.checkpoint())) {
            error(
              "Could not save your board or a recovery draft. Export the drawing before leaving.",
            );
            return;
          }
          if (
            alive() &&
            (await ctx.ui.confirm({
              title: "Leave without saving?",
              message:
                "The board preview could not be saved. A recovery draft stays on this device.",
              confirmLabel: "Leave",
              cancelLabel: "Keep editing",
              signal,
            }))
          ) {
            // The draft is now the only copy. Not every browser can promise
            // to keep it.
            ctx.storage.local.persist().catch(console.warn);
            dispose();
          }
          return;
        } finally {
          busy(false);
        }
        dispose(true);
        return;
      }
      if (!editor || !dirty) {
        dispose(true);
        return;
      }
      const discard = await ctx.ui.confirm({
        title: "Leave whiteboard?",
        message: "Your changes haven’t been saved to the canvas.",
        confirmLabel: "Discard changes",
        cancelLabel: "Keep editing",
        danger: true,
        signal,
      });
      if (discard && alive()) {
        dispose(true);
      }
    } catch (reason) {
      error(reason);
    } finally {
      confirming = false;
    }
  }
  dialog.oncancel = (event) => {
    event.preventDefault();
    void close();
  };
  cancel.onclick = close;
  save.onclick = () => commit(false);
  copy.onclick = () => commit(true);
  async function exportDrawing(sharing: boolean) {
    if (!editor) {
      return;
    }
    fileNotice.textContent = "";
    const data = new Blob([editor.download()], { type: "application/json" });
    const filename = drawingName(name.value);
    if (sharing) {
      const result = await ctx.files.share(filename, data);
      if (result === "unsupported" && alive()) {
        fileNotice.textContent =
          "Sharing isn’t available here. Choose Export to save the drawing, then share the file.";
      }
    } else {
      await ctx.files.save(filename, data);
    }
  }
  download.onclick = () => exportDrawing(false).catch(error);
  share.onclick = () => exportDrawing(true).catch(error);
  controls.open(inline, signal);
  const inputLock = canvas.suspendInput();
  // Handle failures even if the scene read exits before awaiting the frame.
  void ready.catch(error);
  async function open() {
    let scene: string | undefined;
    let notice = "";
    if (board) {
      const { sourceId } = board;
      const records = doc.records(board.id);
      const { heads, revisions } = history(records);
      const tracked = heads.some(
        (id) => revisions.get(id)?.source === sourceId,
      );
      if (tracked && heads.length > 1) {
        scene = await replay(records, heads);
        reviewPreview = true;
        notice = `Combined ${heads.length} offline versions. Review before saving. Each version remains in History.`;
      } else {
        const input = await ctx.storage.blobs.get(board.sourceId);
        if (input) {
          scene = await readScene(input);
        } else if (tracked) {
          scene = await replay(records, heads);
          reviewPreview = true;
          notice =
            "Recovered from history. Save to refresh the missing preview.";
        } else if (needsRepair(board)) {
          throw Error(
            "On the device where you last saved this board, open Whiteboards and choose Repair sync.",
          );
        } else {
          throw Error(
            "The drawing has not synced yet. Try again after syncing.",
          );
        }
      }
      if (!tracked && heads.length) {
        throw Error(
          "The preview changed outside this history. Open History to recover a copy.",
        );
      }
      basis = { heads, scene, source: board.sourceId, name: initialName };
    } else if (file) {
      scene = await readScene(file);
    }
    if (recovery) {
      scene = await readScene(new Blob([recovery.scene]));
      notice = recovery.draft
        ? board
          ? "Recovered local draft. Review before saving."
          : "Recovered local draft. Save as a new board."
        : "Viewing a previous version. Save to create a separate board.";
    }
    if (!alive()) {
      return;
    }
    const start = await ready;
    if (!alive()) {
      return;
    }
    const dark = applyTheme(frame, dialog);
    const loaded = await start(scene, dark);
    if (!alive()) {
      loaded.dispose();
      return;
    }
    editor = loaded;
    savedSettings = loaded.settings();
    if (dark !== (dialog.dataset.theme === "dark")) {
      loaded.setTheme(applyTheme(frame, dialog));
    }
    if (automatic) {
      if (board) {
        startLive(board, loaded);
        if (live?.waitingForImage()) {
          notice = "A shared image is still syncing.";
        }
      } else {
        showAutosave();
      }
      presence.hidden = false;
      cancel.innerHTML = `${icon("back")}<span>Leave</span>`;
      cancel.setAttribute("aria-label", "Leave");
      cancel.title = "Return to canvas";
      save.title = "Save board now and return to canvas (Ctrl / ⌘ + S)";
    } else if (board && !recovery) {
      notice = "Use Repair sync on the original device to enable live editing.";
    }
    const report = (message: string) => {
      if (alive() && draftStatus.textContent !== message) {
        draftStatus.textContent = message;
        draftStatus.title = message;
        draftStatus.classList.toggle(
          "ba-error",
          message.includes("unavailable"),
        );
      }
    };
    const changed = () => {
      edits++;
      dirty = true;
      warnBeforeLeaving();
      if (draft && !draftStatus.classList.contains("ba-error")) {
        report("Saving draft…");
      }
      draft?.changed();
      queuePreview();
    };
    const stop = loaded.onEdit(changed);
    signal.addEventListener("abort", stop, { once: true });
    const end = loaded.onEditEnd(() => draft?.flush());
    signal.addEventListener("abort", end, { once: true });
    name.addEventListener("input", changed, { signal });
    name.addEventListener("change", () => draft?.flush(), { signal });
    try {
      draft = autosave(
        ctx,
        doc.id,
        () => ({ name: name.value, scene: loaded.snapshot() }),
        report,
        board &&
          basis && {
            id: board.id,
            sourceId: board.sourceId,
            caption: board.caption,
            heads: basis.heads,
          },
        recovery?.draft,
      );
      window.addEventListener("pagehide", draft.flush, { signal });
      document.addEventListener("visibilitychange", draft.flush, { signal });
      if (dirty) {
        warnBeforeLeaving();
        draft.changed();
        draft.flush();
      }
    } catch {
      report("Draft unavailable. Export before leaving.");
    }
    const saveShortcut = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.isComposing &&
        !event.repeat &&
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
    status.textContent = notice;
    busy(false);
  }
  void open().catch(error);
  return {
    /** The canvas goes away. The user did not choose to leave. */
    dispose() {
      // Without access, nobody can open the note and its recovery draft.
      const scene = denied && dirty ? editor?.download() : undefined;
      dispose();
      if (scene && !ctx.signal.aborted) {
        offerExport(ctx, name.value, scene);
      }
    },
    focus: () => frame.focus(),
  };
}
