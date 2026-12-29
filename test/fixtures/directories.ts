import type {
  DirectoryAccess, DirectoryFile, DirectoryChange, Disposable, PluginContext, WorkspaceInfo,
} from "@hashieh-ext/api";

export function directoriesFixture(ctx: PluginContext, workspace: () => WorkspaceInfo) {
  const api: DirectoryAccess = ctx.directories;
  let watch: Disposable | undefined;
  const changes: DirectoryChange[] = [];
  return {
    foldersSupported: () =>
      ctx.env.supports("directories") && ctx.permissions.has("files.directory"),
    folderSelect: () => api.request(workspace()),
    folderCurrent: () => api.current(workspace()),
    folderPage: (id: string, cursor?: string) =>
      api.list(workspace(), id, {limit: 1, cursor}),
    async folderRead(id: string, file: DirectoryFile) {
      const current = await api.read(workspace(), id, file);
      return {text: await current.text(), name: current.name};
    },
    async folderWatch(id: string) {
      watch?.dispose();
      watch = await api.onDidChange(workspace(), id, event => { changes.push(event); });
    },
    folderChanges: () => changes,
    folderStop: () => watch?.dispose(),
    folderForget: (id: string) => api.forget(workspace(), id),
  };
}
