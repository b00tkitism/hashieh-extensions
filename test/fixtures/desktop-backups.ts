import type {
  DesktopBackupOptions,
  DesktopBackupResult,
  DesktopBackups,
  DesktopBackupSkip,
  DesktopBackupStage,
  PluginContext,
  WorkspaceInfo,
} from "@hashieh-ext/api";

type Action = "settings" | "export" | "import" | "recover";

export function desktopBackupsFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const actions: DesktopBackups = ctx.backups;
  let cancel: AbortController | undefined;
  let result: unknown;
  const stages: DesktopBackupStage[] = [];
  async function run(action: Action, options: DesktopBackupOptions) {
    if (action === "settings") {
      await actions.openBackups(options);
      return "opened";
    }
    const reply: DesktopBackupResult =
      action === "export"
        ? await actions.requestExport(workspace(), options)
        : action === "import"
          ? await actions.requestImport(options)
          : await actions.requestRecovery(options);
    if (
      Object.keys(reply).some(
        (k) => !["status", "skipped", "newWorkspaceId"].includes(k),
      )
    )
      throw new Error("Unexpected backup response");
    const skipped: readonly DesktopBackupSkip[] = reply.skipped;
    const { newWorkspaceId } = reply;
    return {
      status: reply.status,
      skipped,
      ...(newWorkspaceId ? { newWorkspaceId } : {}),
    };
  }
  ctx.subscriptions.push({ dispose: () => cancel?.abort() });
  return {
    desktopBackupsSupported: () =>
      ctx.env.supports("desktop-backups") &&
      ctx.permissions.has("workspaces.export") &&
      ctx.permissions.has("notes.read") &&
      ctx.permissions.has("workspaces.import") &&
      ctx.permissions.has("workspaces.create") &&
      ctx.permissions.has("settings.open"),
    beginDesktopBackup(action: Action) {
      cancel?.abort();
      cancel = new AbortController();
      const options: DesktopBackupOptions = {
        signal: cancel.signal,
        onProgress(stage) {
          stages.push(stage);
        },
      };
      result = undefined;
      stages.length = 0;
      void run(action, options).then(
        (value) => {
          if (options.signal === cancel?.signal) result = { value };
        },
        (error) => {
          if (options.signal === cancel?.signal)
            result = {
              code: error.name === "AbortError" ? error.name : error.code,
              message: error.message,
            };
        },
      );
    },
    cancelDesktopBackup: () => cancel?.abort(),
    desktopBackupState(id?: string) {
      const current = ctx.workspaces.current;
      const known = id && ctx.workspaces.list().find((row) => row.id === id);
      return {
        platform: ctx.env.platform,
        stages: [...stages],
        result,
        current: current && { id: current.id, kind: current.kind },
        known: known && { id: known.id, kind: known.kind, open: known.open },
      };
    },
  };
}
