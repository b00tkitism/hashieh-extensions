# Add actions to the whiteboard

Use SDK 1.1.0 and check `ctx.env.supports("canvas-actions")`. On an older host, keep the built-in whiteboard controls available. Use `ctx.canvas.current()` while the intended editor is mounted. A handle belongs to that editor. Register again after the user opens a different editor.

Both `notes.read` and `editor.observe` are required. The host checks the active account and note. Local workspaces can use local content offline. A cloud note needs a live access check, including the right to copy for exports. A missing answer cannot authorize a download or a callback.

## Add a frame action

```ts
import type { PluginContext } from "@hashieh-ext/api";

export function watchFrames(ctx: PluginContext, show: (ids: string[]) => void) {
  if (
    !ctx.env.supports("canvas-actions") ||
    !ctx.permissions.has("notes.read") ||
    !ctx.permissions.has("editor.observe")
  ) return;
  const board = ctx.canvas.current();
  if (!board) return;
  ctx.subscriptions.push(
    board.registerAction({
      id: "inspect",
      title: "Inspect frames",
      placement: "frame",
      run({ ids, signal }) {
        if (!signal.aborted) show(ids);
      },
    }),
    board.watchTools(update => {
      if (update.status === "unavailable") {
        show([]);
        return;
      }
      const frame = update.state.presentation?.frameId;
      if (frame) show([frame]);
      else if (update.changes.includes("end")) show([]);
    }),
  );
}
```

Localize the title for the user's language. Give each action on this board a unique ID. Use `placement: "selection"` for selected elements, or `"frame"` for a frame-only selection. Supply `kinds` if every selected item must be one of those kinds. The native menu stays in charge of selection and editing. A write command must declare `write: true`, have `workspace.write`, and target editable, unlocked elements. Use the usual document editing methods for changes.

Each callback receives the original `workspaceId`, `docId`, a copy of the selected `ids` and an abort `signal`. Check the signal after asynchronous work. Callbacks have 30 seconds. A repeated click while one is running cannot start another copy of that action. A changed target or replaced registration can return `stale`. Let the user reopen the menu. Registration stops on disposal, editor closure or session loss. Dispose the returned subscription early if you no longer need it.

## Follow the current tool

Read `await board.toolState({ signal })` once or use `board.watchTools(listener, { signal })`. A ready update starts with `initial`. Later updates can include several changes together. The state includes the tool, selection, editing and read-only flags. Only your own tool can have an `ownTool` name. `presentation` is null outside a slideshow. On start it can briefly lack a frame ID. Watch `present`, `frame` and `end`. Temporarily panning during a slideshow keeps its current frame.

Clear any displayed private information on `status: "unavailable"`. A denial ends the watch. Transient errors can recover on a later update. Cloud watches also recheck access every 15 seconds when idle. Each handle supports eight listeners. The native editor accepts 64 registered actions in total, and selection reads and actions support up to 128 selected IDs.

## Request an image or PDF

Declare `canvas.export` in addition to the two read permissions. Register an action with `placement: "export"` and `format: "png"`, `"svg"` or `"pdf"`. The host asks the user each time and checks the target and access again before delivering a `Blob` in `target.file`. Declining skips the callback. Drawings and frames must still match the approved request. Keep the requested content small. The host limits export to 2,000 elements including descendants, and allows 60 seconds for rendering.

The same review and permissions apply to direct `board.render(options)`. Before calling it, check `canvas-actions` and `canvas.export` even if an earlier host advertised `canvas-render`. Direct cancellation rejects with `AbortError`. A pending review can return `busy`, loss of permission can return `permission_denied` and missing cloud access can return `offline`. Keep the user's work and let them decide whether to retry. An approval only applies to that request.
