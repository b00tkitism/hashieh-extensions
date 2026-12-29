import type {
  Disposable,
  PluginContext,
  SyncDiagnostics,
  SyncNoteState,
  SyncQuery,
  SyncRetry,
  SyncRetryResult,
  SyncSnapshot,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function syncDiagnosticsFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const sync: SyncDiagnostics = ctx.sync;
  let latest: SyncSnapshot | undefined;
  let subscription: Disposable | undefined;
  let updates = 0;
  const query = (docId?: string): SyncQuery =>
    docId ? { docIds: [docId] } : {};
  const stop = () => {
    subscription?.dispose();
    subscription = undefined;
  };
  return {
    syncDiagnosticsSupported: () =>
      ctx.env.supports("sync-diagnostics") &&
      ctx.permissions.has("sync.read") &&
      ctx.permissions.has("sync.retry") &&
      ctx.permissions.has("workspace.write") &&
      ctx.permissions.has("notes.read"),
    async newSyncNote() {
      const ws = workspace();
      const id = await ctx.docs.create(ws, {
        title: "Delivery · همگام‌سازی",
        blocks: [{ flavour: "affine:paragraph", text: "Keep these edits" }],
      });
      const blockId = (await ctx.docs.readBlocks(ws, id))?.find(
        (row) => row.text === "Keep these edits",
      )?.id;
      if (!blockId) throw new Error("Missing synchronization example");
      return { id, blockId };
    },
    async updateSyncNote(id: string, blockId: string) {
      await ctx.docs.edit(workspace(), id, (note) =>
        note.replaceText(blockId, 0, 0, "✓ "),
      );
    },
    async syncNoteText(id: string, blockId: string) {
      return (await ctx.docs.readBlocks(workspace(), id))?.find(
        (row) => row.id === blockId,
      )?.text;
    },
    async syncStatus(id?: string) {
      const snapshot: SyncSnapshot = await sync.status(workspace(), query(id));
      return snapshot;
    },
    watchSyncStatus(id: string) {
      stop();
      latest = undefined;
      updates = 0;
      subscription = sync.watch(workspace(), query(id), (snapshot) => {
        updates++;
        latest = snapshot;
      });
    },
    syncObservations() {
      const first: SyncNoteState | undefined = latest?.notes[0];
      return { updates, first };
    },
    stopSyncStatus: stop,
    async retrySync(target: SyncRetry): Promise<SyncRetryResult> {
      return sync.requestRetry(workspace(), target);
    },
  };
}
