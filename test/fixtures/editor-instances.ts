import type {
  Disposable,
  EditorUpdate,
  PluginContext,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function editorInstancesFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  let subscription: Disposable | undefined;
  let stop = new AbortController();
  const updates: EditorUpdate[] = [];
  return {
    editorPlatform: () => ctx.env.platform,
    instancesSupported: () =>
      ctx.env.supports("editor-lifecycle") &&
      ctx.permissions.has("editor.observe") &&
      ctx.permissions.has("notes.read"),
    startWatchingEditors() {
      subscription?.dispose();
      updates.length = 0;
      stop = new AbortController();
      subscription = ctx.editor.watchInstances(
        workspace(),
        update => {
          updates.push(update);
          if (updates.length > 200) updates.shift();
        },
        { signal: stop.signal },
      );
    },
    editorUpdates: () => updates,
    readInstances: () => ctx.editor.instances(workspace()),
    stopWatchingEditors(abort = false) {
      if (abort) stop.abort();
      else subscription?.dispose();
    },
    openEditor(id: string, mode: "page" | "edgeless", beside = false) {
      ctx.docs.open(workspace(), id, { at: beside ? "beside" : "active", mode });
    },
  };
}
